@echo off
echo Starting Quran Coordinate Tracker...
echo.

REM Check if virtual environment exists
if not exist "venv" (
    echo Creating virtual environment...
    python -m venv venv
)

REM Activate virtual environment
echo Activating virtual environment...
call venv\Scripts\activate

REM Install requirements
echo Installing requirements...
pip install -r requirements.txt

REM Start the application
echo.
echo Starting FastAPI server...
echo Open your browser and go to: http://127.0.0.1:8000
echo Press Ctrl+C to stop the server
echo.
python main.py
