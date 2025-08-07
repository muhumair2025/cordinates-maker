from fastapi import FastAPI, File, UploadFile, HTTPException, Request, Form, Depends, Response, status
from fastapi.responses import HTMLResponse, FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.security import OAuth2PasswordRequestForm
from contextlib import asynccontextmanager
import json
import os
import shutil
from pathlib import Path
from PIL import Image
import uuid
from typing import Dict, List, Optional
import aiofiles
from datetime import datetime, timedelta
from sqlalchemy.orm import Session

# Import our auth and database modules
from database import create_database, get_db, User, get_user_project_data, save_user_project_data
from auth import (
    authenticate_user, create_access_token, get_current_user, require_auth,
    create_user, get_user, get_user_by_username, ACCESS_TOKEN_EXPIRE_HOURS
)

# Global project data
project_data = {
    "project_info": {
        "name": "Quran Coordinate Mapping",
        "created_date": "",
        "total_pages": 0
    },
    "pages": {}
}

async def load_project_data():
    """Load project data from file on startup"""
    global project_data
    try:
        if os.path.exists("data/project.json"):
            async with aiofiles.open("data/project.json", 'r', encoding='utf-8') as f:
                content = await f.read()
                project_data = json.loads(content)
    except Exception as e:
        print(f"Could not load project data: {e}")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    try:
        create_database()  # Create database tables
        await load_project_data()
        print("✅ Application startup completed successfully")
    except Exception as e:
        print(f"❌ Error during startup: {e}")
        # Still allow app to start even if there are issues
    yield
    # Shutdown (if needed)
    print("🔄 Application shutting down...")
    pass

app = FastAPI(
    title="Quran Coordinate Tracker", 
    description="Tool for mapping Quran ayah coordinates",
    lifespan=lifespan
)

# Create directories
Path("uploads").mkdir(exist_ok=True)
Path("data").mkdir(exist_ok=True)
Path("static").mkdir(exist_ok=True)
Path("templates").mkdir(exist_ok=True)

# Mount static files
app.mount("/static", StaticFiles(directory="static"), name="static")
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# Templates
templates = Jinja2Templates(directory="templates")

# Authentication routes
@app.get("/", response_class=HTMLResponse)
async def main_interface(request: Request, current_user: Optional[User] = Depends(get_current_user)):
    """Main coordinate tracking interface"""
    if not current_user:
        return RedirectResponse(url="/login", status_code=status.HTTP_302_FOUND)
    return templates.TemplateResponse("index.html", {
        "request": request, 
        "user": current_user
    })

@app.get("/login", response_class=HTMLResponse)
async def login_page(request: Request, current_user: Optional[User] = Depends(get_current_user)):
    """Login page"""
    if current_user:
        return RedirectResponse(url="/", status_code=status.HTTP_302_FOUND)
    return templates.TemplateResponse("login.html", {"request": request})

@app.get("/register", response_class=HTMLResponse)
async def register_page(request: Request, current_user: Optional[User] = Depends(get_current_user)):
    """Registration page"""
    if current_user:
        return RedirectResponse(url="/", status_code=status.HTTP_302_FOUND)
    return templates.TemplateResponse("register.html", {"request": request})

@app.post("/register")
async def register_user(
    request: Request,
    email: str = Form(...),
    username: str = Form(...),
    full_name: str = Form(...),
    password: str = Form(...),
    confirm_password: str = Form(...),
    db: Session = Depends(get_db)
):
    """Register a new user"""
    # Validation
    if password != confirm_password:
        return templates.TemplateResponse("register.html", {
            "request": request,
            "error": "Passwords do not match"
        })
    
    if len(password) < 6:
        return templates.TemplateResponse("register.html", {
            "request": request,
            "error": "Password must be at least 6 characters long"
        })
    
    # Check if user already exists
    if get_user(db, email):
        return templates.TemplateResponse("register.html", {
            "request": request,
            "error": "Email already registered"
        })
    
    if get_user_by_username(db, username):
        return templates.TemplateResponse("register.html", {
            "request": request,
            "error": "Username already taken"
        })
    
    try:
        # Create user
        user = create_user(db, email, username, full_name, password)
        
        # Create access token
        access_token_expires = timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
        access_token = create_access_token(
            data={"sub": user.email}, expires_delta=access_token_expires
        )
        
        # Set cookie and redirect
        response = RedirectResponse(url="/", status_code=status.HTTP_302_FOUND)
        response.set_cookie(
            key="access_token",
            value=access_token,
            max_age=ACCESS_TOKEN_EXPIRE_HOURS * 3600,
            httponly=True,
            secure=False  # Set to True in production with HTTPS
        )
        return response
        
    except Exception as e:
        return templates.TemplateResponse("register.html", {
            "request": request,
            "error": f"Registration failed: {str(e)}"
        })

@app.post("/login")
async def login_user(
    request: Request,
    email: str = Form(...),
    password: str = Form(...),
    db: Session = Depends(get_db)
):
    """Login user"""
    user = authenticate_user(db, email, password)
    if not user:
        return templates.TemplateResponse("login.html", {
            "request": request,
            "error": "Invalid email or password"
        })
    
    # Create access token
    access_token_expires = timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    access_token = create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    
    # Set cookie and redirect
    response = RedirectResponse(url="/", status_code=status.HTTP_302_FOUND)
    response.set_cookie(
        key="access_token",
        value=access_token,
        max_age=ACCESS_TOKEN_EXPIRE_HOURS * 3600,
        httponly=True,
        secure=False  # Set to True in production with HTTPS
    )
    return response

@app.post("/logout")
async def logout_user():
    """Logout user"""
    response = RedirectResponse(url="/login", status_code=status.HTTP_302_FOUND)
    response.delete_cookie(key="access_token")
    return response

@app.post("/upload-image")
async def upload_image(
    file: UploadFile = File(...),
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Upload a Quran page image"""
    if not file.filename.lower().endswith(('.png', '.jpg', '.jpeg')):
        raise HTTPException(status_code=400, detail="Only PNG and JPG images are allowed")
    
    # Generate unique filename
    file_extension = Path(file.filename).suffix
    unique_filename = f"{uuid.uuid4()}{file_extension}"
    file_path = f"uploads/{unique_filename}"
    
    # Save file
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    
    # Get image dimensions
    with Image.open(file_path) as img:
        width, height = img.size
    
    # Get user's project data
    user_project_data = get_user_project_data(db, current_user.id)
    
    # Create page entry with metadata
    page_id = f"page_{len(user_project_data['pages']) + 1:03d}"
    user_project_data["pages"][page_id] = {
        "page_id": page_id,
        "image_file": unique_filename,
        "original_filename": file.filename,
        "image_dimensions": {"width": width, "height": height},
        "created_date": datetime.now().isoformat(),
        "last_modified": datetime.now().isoformat(),
        "ayahs": []
    }
    
    # Update project info
    user_project_data["project_info"]["total_pages"] = len(user_project_data["pages"])
    if not user_project_data["project_info"]["created_date"]:
        user_project_data["project_info"]["created_date"] = datetime.now().isoformat()
    
    # Save user's project data
    save_user_project_data(db, current_user.id, user_project_data)
    
    return {
        "page_id": page_id,
        "filename": unique_filename,
        "dimensions": {"width": width, "height": height}
    }

@app.get("/images/{page_id}")
async def get_image(
    page_id: str,
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Serve image for a specific page"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    if page_id not in user_project_data["pages"]:
        raise HTTPException(status_code=404, detail=f"Page '{page_id}' not found")
    
    filename = user_project_data["pages"][page_id]["image_file"]
    file_path = f"uploads/{filename}"
    
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail=f"Image file '{filename}' not found on disk")
    
    return FileResponse(file_path)

@app.post("/save-coordinates")
async def save_coordinates(
    page_id: str = Form(...),
    ayah_id: str = Form(...),
    surah: int = Form(...),
    ayah: int = Form(...),
    arabic_text: str = Form(""),
    translation: str = Form(""),
    transliteration: str = Form(""),
    is_multipart: str = Form("false"),
    coordinates: str = Form(None),
    x: float = Form(None),
    y: float = Form(None),
    width: float = Form(None),
    height: float = Form(None),
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Save ayah coordinates and metadata"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    if page_id not in user_project_data["pages"]:
        raise HTTPException(status_code=404, detail="Page not found")
    
    # Handle coordinates based on whether it's multipart or not
    if is_multipart == "true" and coordinates:
        # Multi-part ayah with multiple rectangles
        coord_data = json.loads(coordinates)
        coordinates_obj = {
            "type": "multi_rectangle",
            "parts": coord_data
        }
    else:
        # Single rectangle
        coordinates_obj = {
            "type": "rectangle",
            "x": x or 0,
            "y": y or 0,
            "width": width or 0,
            "height": height or 0
        }
    
    # Create ayah data
    ayah_data = {
        "id": ayah_id,
        "surah": surah,
        "ayah": ayah,
        "coordinates": coordinates_obj,
        "arabic_text": arabic_text,
        "translation": translation,
        "transliteration": transliteration
    }
    
    # Check if ayah already exists and update, otherwise add new
    page_ayahs = user_project_data["pages"][page_id]["ayahs"]
    existing_index = next((i for i, a in enumerate(page_ayahs) if a["id"] == ayah_id), None)
    
    if existing_index is not None:
        page_ayahs[existing_index] = ayah_data
    else:
        page_ayahs.append(ayah_data)
    
    # Save user's project data
    save_user_project_data(db, current_user.id, user_project_data)
    
    return {"status": "success", "ayah_id": ayah_id}

@app.get("/coordinates/{page_id}")
async def get_coordinates(
    page_id: str,
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Get all coordinates for a specific page"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    if page_id not in user_project_data["pages"]:
        # Create empty page data for missing pages
        return {
            "image_file": "",
            "original_filename": f"Missing page {page_id}",
            "image_dimensions": {"width": 800, "height": 1200},
            "ayahs": []
        }
    
    return user_project_data["pages"][page_id]

@app.delete("/coordinates/{page_id}/{ayah_id}")
async def delete_coordinates(
    page_id: str, 
    ayah_id: str,
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Delete specific ayah coordinates"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    if page_id not in user_project_data["pages"]:
        raise HTTPException(status_code=404, detail="Page not found")
    
    page_ayahs = user_project_data["pages"][page_id]["ayahs"]
    user_project_data["pages"][page_id]["ayahs"] = [a for a in page_ayahs if a["id"] != ayah_id]
    
    save_user_project_data(db, current_user.id, user_project_data)
    return {"status": "success"}

@app.get("/pages")
async def list_pages(
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Get list of all pages"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    pages = []
    for page_id, page_data in user_project_data["pages"].items():
        pages.append({
            "page_id": page_id,
            "filename": page_data["original_filename"],
            "ayah_count": len(page_data["ayahs"]),
            "dimensions": page_data["image_dimensions"],
            "created_date": page_data.get("created_date", ""),
            "last_modified": page_data.get("last_modified", ""),
            "image_file": page_data["image_file"]
        })
    return {"pages": pages}

@app.delete("/pages/{page_id}")
async def delete_page(
    page_id: str,
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Delete a page and its associated image"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    if page_id not in user_project_data["pages"]:
        raise HTTPException(status_code=404, detail="Page not found")
    
    # Get image filename to delete
    image_file = user_project_data["pages"][page_id]["image_file"]
    image_path = f"uploads/{image_file}"
    
    # Delete image file if it exists
    if os.path.exists(image_path):
        os.remove(image_path)
    
    # Remove page from data
    del user_project_data["pages"][page_id]
    
    # Update total pages count
    user_project_data["project_info"]["total_pages"] = len(user_project_data["pages"])
    
    # Save changes
    save_user_project_data(db, current_user.id, user_project_data)
    
    return {"status": "success", "message": f"Page {page_id} deleted"}

@app.post("/clear-all-data")
async def clear_all_data(
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Clear all project data for fresh start"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    # Delete all user's uploaded images
    import glob
    for page_data in user_project_data["pages"].values():
        image_file = page_data.get("image_file")
        if image_file:
            image_path = f"uploads/{image_file}"
            try:
                if os.path.exists(image_path):
                    os.remove(image_path)
            except:
                pass
    
    # Reset user's project data
    empty_project_data = {
        "project_info": {
            "name": "Quran Coordinate Mapping",
            "created_date": "",
            "total_pages": 0
        },
        "pages": {}
    }
    
    # Save empty project
    save_user_project_data(db, current_user.id, empty_project_data)
    
    return {"status": "success", "message": "All data cleared successfully"}

@app.post("/export-json")
async def export_json(
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Export complete project data as JSON"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    filename = f"quran_coordinates_export_user_{current_user.id}.json"
    filepath = f"data/{filename}"
    
    async with aiofiles.open(filepath, 'w', encoding='utf-8') as f:
        await f.write(json.dumps(user_project_data, indent=2, ensure_ascii=False))
    
    return FileResponse(filepath, filename=filename, media_type='application/json')

@app.post("/export-clean-json")
async def export_clean_json(
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Export clean data format for app integration"""
    user_project_data = get_user_project_data(db, current_user.id)
    
    clean_data = {
        "format_version": "1.0",
        "export_date": datetime.now().isoformat(),
        "total_pages": len(user_project_data["pages"]),
        "total_ayahs": sum(len(page_data["ayahs"]) for page_data in user_project_data["pages"].values()),
        "pages": []
    }
    
    # Sort pages by page_id for consistent ordering
    sorted_pages = sorted(user_project_data["pages"].items(), key=lambda x: x[0])
    
    for page_id, page_data in sorted_pages:
        # Extract page number from page_id (e.g., "page_001" -> 1)
        page_number = int(page_id.split('_')[1])
        
        page_export = {
            "page_number": page_number,
            "image_dimensions": page_data["image_dimensions"],
            "ayah_count": len(page_data["ayahs"]),
            "ayahs": []
        }
        
        # Sort ayahs by surah and ayah number
        sorted_ayahs = sorted(page_data["ayahs"], key=lambda x: (x["surah"], x["ayah"]))
        
        for ayah in sorted_ayahs:
            ayah_export = {
                "surah": ayah["surah"],
                "ayah": ayah["ayah"],
                "coordinates": ayah["coordinates"]
            }
            
            page_export["ayahs"].append(ayah_export)
        
        clean_data["pages"].append(page_export)
    
    filename = f"quran_coordinates_clean_export_user_{current_user.id}.json"
    filepath = f"data/{filename}"
    
    async with aiofiles.open(filepath, 'w', encoding='utf-8') as f:
        await f.write(json.dumps(clean_data, indent=2, ensure_ascii=False))
    
    return FileResponse(filepath, filename=filename, media_type='application/json')

@app.post("/import-json")
async def import_json(
    file: UploadFile = File(...),
    current_user: User = Depends(require_auth),
    db: Session = Depends(get_db)
):
    """Import project data from JSON file"""
    if not file.filename.endswith('.json'):
        raise HTTPException(status_code=400, detail="Only JSON files are allowed")
    
    try:
        content = await file.read()
        imported_data = json.loads(content.decode('utf-8'))
        save_user_project_data(db, current_user.id, imported_data)
        return {"status": "success", "message": "Project data imported successfully"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid JSON file: {str(e)}")

async def save_project_data():
    """Save current project data to file (legacy function - kept for compatibility)"""
    async with aiofiles.open("data/project.json", 'w', encoding='utf-8') as f:
        await f.write(json.dumps(project_data, indent=2, ensure_ascii=False))



if __name__ == "__main__":
    import uvicorn
    import os
    
    # Get port from environment variable (Render sets PORT=10000 by default)
    port = int(os.environ.get("PORT", 8000))
    host = os.environ.get("HOST", "0.0.0.0")  # Bind to 0.0.0.0 for Render
    reload = os.environ.get("RELOAD", "false").lower() == "true"  # Only reload if explicitly set
    
    # Use app object directly instead of string for better compatibility
    uvicorn.run(app, host=host, port=port, reload=reload)
