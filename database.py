from sqlalchemy import create_engine, Column, Integer, String, DateTime, Text, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
from datetime import datetime
import json

# Database configuration
import os
SQLITE_DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./quran_coordinates.db")

engine = create_engine(
    SQLITE_DATABASE_URL, 
    connect_args={"check_same_thread": False},
    pool_pre_ping=True,  # Verify connections before use
    echo=False  # Set to True for debugging SQL queries
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

class User(Base):
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    username = Column(String, unique=True, index=True, nullable=False)
    full_name = Column(String, nullable=False)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    is_active = Column(Integer, default=1)  # Using Integer for SQLite compatibility
    
    # Relationship to projects
    projects = relationship("Project", back_populates="user")

class Project(Base):
    __tablename__ = "projects"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False, default="Quran Coordinate Mapping")
    created_date = Column(DateTime, default=datetime.utcnow)
    total_pages = Column(Integer, default=0)
    project_data = Column(Text)  # JSON storage for project data
    
    # Relationship
    user = relationship("User", back_populates="projects")

# Database dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Create tables
def create_database():
    Base.metadata.create_all(bind=engine)

# Helper functions for project data
def get_user_project_data(db: Session, user_id: int):
    """Get or create project data for a user"""
    project = db.query(Project).filter(Project.user_id == user_id).first()
    
    if not project:
        # Create default project for new user
        default_data = {
            "project_info": {
                "name": "Quran Coordinate Mapping",
                "created_date": datetime.utcnow().isoformat(),
                "total_pages": 0
            },
            "pages": {}
        }
        
        project = Project(
            user_id=user_id,
            name="Quran Coordinate Mapping",
            project_data=json.dumps(default_data)
        )
        db.add(project)
        db.commit()
        db.refresh(project)
    
    return json.loads(project.project_data) if project.project_data else {
        "project_info": {"name": "Quran Coordinate Mapping", "created_date": "", "total_pages": 0},
        "pages": {}
    }

def save_user_project_data(db: Session, user_id: int, project_data: dict):
    """Save project data for a user"""
    project = db.query(Project).filter(Project.user_id == user_id).first()
    
    if project:
        project.project_data = json.dumps(project_data)
        project.total_pages = project_data.get("project_info", {}).get("total_pages", 0)
        db.commit()
    else:
        # Create new project
        project = Project(
            user_id=user_id,
            name=project_data.get("project_info", {}).get("name", "Quran Coordinate Mapping"),
            project_data=json.dumps(project_data),
            total_pages=project_data.get("project_info", {}).get("total_pages", 0)
        )
        db.add(project)
        db.commit()
