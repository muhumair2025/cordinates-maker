# Quran Coordinate Tracker

A professional web-based tool for mapping Quran ayah coordinates on page images. This tool allows you to create interactive Quran applications by capturing precise coordinates of each ayah (verse) for click detection and translation display.

## Features

### 🎯 Core Functionality
- **Interactive Canvas**: Click and drag to select ayah boundaries
- **Precise Coordinates**: Capture X, Y, width, and height for each ayah
- **Real-time Preview**: Visual feedback with colored overlays
- **Zoom Controls**: Zoom in/out for precise coordinate mapping

### 📊 Data Management
- **JSON Export/Import**: Save and load your progress
- **Multi-page Support**: Handle multiple Quran pages
- **Metadata Storage**: Store Arabic text, translations, and transliterations
- **Real-time JSON Preview**: See your data structure as you work

### 🎨 User Interface
- **Modern Web UI**: Responsive Bootstrap-based interface
- **Dual Modes**: Draw mode for creating, Select mode for editing
- **Visual Overlays**: Color-coded ayah boundaries
- **Progress Tracking**: See mapped ayahs and completion status

### ⚡ Advanced Features
- **Grid Overlay**: Optional grid for alignment
- **Coordinate Validation**: Prevent overlapping ayahs
- **Batch Operations**: Efficient multi-ayah processing
- **Arabic Text Support**: Right-to-left text display

## Quick Start

### Option 1: Easy Start (Windows)
1. Double-click `start.bat`
2. Wait for setup to complete
3. Open your browser to `http://localhost:8000`

### Option 2: Manual Setup
```bash
# Create virtual environment
python -m venv venv

# Activate virtual environment
# Windows:
venv\Scripts\activate
# Linux/Mac:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start the application
python main.py
```

## Usage Guide

### 1. Upload Quran Page Images
- Click "Choose File" in the Upload Image section
- Select PNG or JPG images of Quran pages
- Images will be automatically processed and added to your project

### 2. Map Ayah Coordinates
1. **Select a Page**: Choose from the Pages dropdown
2. **Set Draw Mode**: Click the "Draw" button (default mode)
3. **Draw Rectangle**: Click and drag to select an ayah boundary
4. **Enter Details**: Fill in the ayah information:
   - Surah Number (1-114)
   - Ayah Number
   - Arabic Text (optional)
   - Translation (optional)
   - Transliteration (optional)
5. **Save**: Click "Save Ayah" to store the coordinates

### 3. Edit Existing Ayahs
1. **Select Mode**: Click the "Select" button
2. **Click Ayah**: Click on any colored overlay to select
3. **Edit**: Modify the details in the form
4. **Save**: Update the ayah with your changes

### 4. Export Your Work
- Click "Export JSON" to download your complete mapping data
- Use "Import JSON" to load previously saved work

## JSON Data Structure

```json
{
  "project_info": {
    "name": "Quran Coordinate Mapping",
    "created_date": "2024-01-01",
    "total_pages": 604
  },
  "pages": {
    "page_001": {
      "image_file": "page_001.png",
      "image_dimensions": {"width": 1200, "height": 1600},
      "ayahs": [
        {
          "id": "1_1",
          "surah": 1,
          "ayah": 1,
          "coordinates": {
            "x": 150,
            "y": 200,
            "width": 300,
            "height": 40
          },
          "arabic_text": "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ",
          "translation": "In the name of Allah, the Beneficent, the Merciful",
          "transliteration": "Bismillah ir-Rahman ir-Raheem"
        }
      ]
    }
  }
}
```

## Integration with Your Quran App

Once you have mapped all your pages, you can use the exported JSON data in your Quran application:

```javascript
// Example: Detect ayah clicks
function handlePageClick(x, y, pageData) {
    const clickedAyah = pageData.ayahs.find(ayah => {
        const coords = ayah.coordinates;
        return x >= coords.x && x <= coords.x + coords.width &&
               y >= coords.y && y <= coords.y + coords.height;
    });
    
    if (clickedAyah) {
        displayTranslation(clickedAyah.translation);
    }
}
```

## Keyboard Shortcuts

- **Tab**: Navigate between form fields
- **Enter**: Save current ayah (when form is focused)
- **Escape**: Cancel current selection
- **Ctrl + E**: Export JSON
- **Ctrl + I**: Import JSON

## Technical Details

### Technology Stack
- **Backend**: FastAPI (Python)
- **Frontend**: HTML5 Canvas, JavaScript, Bootstrap
- **Storage**: JSON files
- **Image Processing**: PIL/Pillow

### System Requirements
- Python 3.8 or higher
- Modern web browser with HTML5 Canvas support
- 2GB RAM minimum
- 1GB disk space for images and data

### Project Structure
```
quran-coordinate-tracker/
├── main.py                 # FastAPI backend
├── requirements.txt        # Python dependencies
├── start.bat              # Windows startup script
├── templates/
│   └── index.html         # Main UI template
├── static/
│   ├── css/style.css      # Styling
│   └── js/app.js          # Frontend logic
├── uploads/               # Uploaded images
├── data/                  # JSON data storage
└── README.md             # This file
```

## API Endpoints

- `GET /` - Main interface
- `POST /upload-image` - Upload page images
- `GET /images/{page_id}` - Serve images
- `POST /save-coordinates` - Save ayah coordinates
- `GET /coordinates/{page_id}` - Load page coordinates
- `DELETE /coordinates/{page_id}/{ayah_id}` - Delete ayah
- `GET /pages` - List all pages
- `POST /export-json` - Export project data
- `POST /import-json` - Import project data

## Troubleshooting

### Common Issues

1. **Images not loading**
   - Check image format (PNG/JPG only)
   - Ensure file size is reasonable (<10MB)
   - Verify browser console for errors

2. **Coordinates not saving**
   - Make sure all required fields are filled
   - Check that coordinates are positive numbers
   - Verify network connection

3. **Application won't start**
   - Ensure Python 3.8+ is installed
   - Check that port 8000 is available
   - Try running `pip install -r requirements.txt` manually

### Performance Tips

- Use optimized images (1200px width recommended)
- Clear browser cache if experiencing issues
- Close unused browser tabs for better performance
- Export your work regularly as backup

## Contributing

This tool is designed to be extensible. You can add features like:
- Automatic text detection using OCR
- Batch import of multiple images
- Collaborative editing features
- Integration with Quran databases
- Mobile responsive interface improvements

## License

This project is open source and available under the MIT License.

---

**Need Help?** Check the browser console for error messages or create an issue in the project repository.
