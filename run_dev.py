#!/usr/bin/env python3
"""
Development server runner that avoids Windows multiprocessing issues
"""
import os
import sys
import uvicorn

# Add current directory to Python path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

def main():
    """Run the development server"""
    print("🚀 Starting Quran Coordinates Maker development server...")
    
    # Set development environment variables
    os.environ.setdefault("HOST", "127.0.0.1")
    os.environ.setdefault("PORT", "8000")
    os.environ.setdefault("RELOAD", "false")  # Disable reload to avoid Windows issues
    
    # Import after setting environment
    from main import app
    
    # Run server
    uvicorn.run(
        app,
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", 8000)),
        reload=False,  # Disabled to prevent Windows multiprocessing issues
        log_level="info"
    )

if __name__ == "__main__":
    main()
