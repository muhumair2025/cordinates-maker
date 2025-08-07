class QuranCoordinateTracker {
    constructor() {
        this.canvas = document.getElementById('imageCanvas');
        this.ctx = this.canvas.getContext('2d');

        this.currentImage = null;
        this.currentPageId = null;
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;


        this.ayahs = [];
        this.selectedAyahId = null;
        this.mode = 'select'; // 'select' or 'draw' mode
        this.showOverlays = true;
        this.showGrid = false;
        this.showDetections = false;
        this.detectedAyahs = [];
        this.detectionCanvas = document.createElement('canvas');
        this.detectionCtx = this.detectionCanvas.getContext('2d');
        
        // Rectangle drawing state
        this.isDrawing = false;
        this.drawStartX = 0;
        this.drawStartY = 0;
        this.drawCurrentX = 0;
        this.drawCurrentY = 0;
        this.previewRect = null;
        
        // Multi-selection state
        this.tempSelections = []; // Temporary rectangles before saving
        this.selectedTempRect = null; // Currently selected temp rectangle
        this.currentAyahParts = []; // Parts of current ayah being built
        
        // Undo/Redo system
        this.history = [];
        this.historyIndex = -1;
        this.maxHistorySize = 50;
        
        // Performance optimization: throttle redraw calls
        this.redrawTimeout = null;
        this.lastRedrawTime = 0;
        this.REDRAW_THROTTLE = 16; // ~60fps
        
        this.initializeEventListeners();
        this.setMode('draw'); // Initialize to draw mode for easy rectangle creation
        this.saveToHistory(); // Initialize history with empty state
        this.loadPages();
    }

    initializeEventListeners() {
        // Image upload
        document.getElementById('imageUpload').addEventListener('change', (e) => {
            this.uploadImage(e.target.files[0]);
        });

        // Page selection
        document.getElementById('pageSelect').addEventListener('change', (e) => {
            if (e.target.value) {
                this.loadPage(e.target.value);
            } else {
                this.updatePageInfo(null);
            }
        });

        // Page management controls
        document.getElementById('deletePageBtn').addEventListener('click', () => this.deletePage());
        document.getElementById('clearAllBtn').addEventListener('click', () => this.clearAllData());
        document.getElementById('refreshPagesBtn').addEventListener('click', () => this.loadPages());

        // Canvas events
        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        this.canvas.addEventListener('mouseleave', () => this.handleMouseLeave());

        // Form submission
        document.getElementById('ayahForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveAyah();
        });

        // Mode switching
        document.getElementById('selectModeBtn').addEventListener('click', () => this.setMode('select'));
        document.getElementById('drawModeBtn').addEventListener('click', () => this.setMode('draw'));
        // Auto detection - Disabled for now
        // document.getElementById('autoDetectBtn').addEventListener('click', () => this.setMode('auto'));
        // document.getElementById('detectAyahsBtn').addEventListener('click', () => this.detectAllAyahs());
        // document.getElementById('detectNumbersBtn').addEventListener('click', () => this.detectAyahNumbers());

        // Undo/Redo controls
        document.getElementById('undoBtn').addEventListener('click', () => this.undo());
        document.getElementById('redoBtn').addEventListener('click', () => this.redo());

        // Zoom controls
        document.getElementById('zoomInBtn').addEventListener('click', () => this.zoom(1.2));
        document.getElementById('zoomOutBtn').addEventListener('click', () => this.zoom(0.8));
        document.getElementById('resetZoomBtn').addEventListener('click', () => this.resetZoom());

        // Overlay toggles
        document.getElementById('showOverlays').addEventListener('change', (e) => {
            this.showOverlays = e.target.checked;
            this.redraw();
        });

        document.getElementById('showGrid').addEventListener('change', (e) => {
            this.showGrid = e.target.checked;
            this.redraw();
        });

        // Auto detection toggle - Disabled for now
        // document.getElementById('showDetections').addEventListener('change', (e) => {
        //     this.showDetections = e.target.checked;
        //     this.redraw();
        // });

        // Export/Import
        document.getElementById('exportBtn').addEventListener('click', () => this.exportJSON());
        document.getElementById('exportCleanBtn').addEventListener('click', () => this.exportCleanJSON());
        document.getElementById('importBtn').addEventListener('click', () => {
            document.getElementById('hiddenImportInput').click();
        });
        document.getElementById('hiddenImportInput').addEventListener('change', (e) => {
            this.importJSON(e.target.files[0]);
        });

        // Selection controls
        document.getElementById('clearSelectionsBtn').addEventListener('click', () => this.clearAllSelections());
        document.getElementById('deleteSelectedBtn').addEventListener('click', () => this.deleteSelectedRect());
        
        // Undo/Redo controls
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'z') {
                e.preventDefault();
                this.undo();
            }
            if (e.ctrlKey && e.key === 'y') {
                e.preventDefault();
                this.redo();
            }
        });

        // Window resize to adjust canvas
        window.addEventListener('resize', () => {
            if (this.currentImage) {
                this.resizeCanvasToImage(this.currentImage);
                this.redraw();
            }
        });


    }

    async uploadImage(file) {
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        try {
            this.showStatus('Uploading image...', 'info');
            const response = await fetch('/upload-image', {
                method: 'POST',
                body: formData
            });

            if (response.ok) {
                const result = await response.json();
                this.showStatus('Image uploaded successfully!', 'success');
                await this.loadPages();
                await this.loadPage(result.page_id);
                
                // Select the new page
                document.getElementById('pageSelect').value = result.page_id;
            } else {
                throw new Error('Upload failed');
            }
        } catch (error) {
            this.showStatus('Error uploading image: ' + error.message, 'error');
        }
    }

    async loadPages() {
        try {
            const response = await fetch('/pages');
            const data = await response.json();
            
            const pageSelect = document.getElementById('pageSelect');
            const currentValue = pageSelect.value; // Preserve selection
            pageSelect.innerHTML = '<option value="">Select a page...</option>';
            
            // Store pages data for reference
            this.pagesData = {};
            
            data.pages.forEach(page => {
                this.pagesData[page.page_id] = page;
                const option = document.createElement('option');
                option.value = page.page_id;
                
                // Format date for display
                const createdDate = page.created_date ? 
                    new Date(page.created_date).toLocaleDateString() : 'Unknown';
                
                option.textContent = `${page.filename} (${page.ayah_count} ayahs) - ${createdDate}`;
                pageSelect.appendChild(option);
            });
            
            // Restore selection if it still exists
            if (currentValue && this.pagesData[currentValue]) {
                pageSelect.value = currentValue;
                this.updatePageInfo(this.pagesData[currentValue]);
            }
            
            document.getElementById('totalPages').textContent = data.pages.length;
            
            // Update delete button visibility
            const deleteBtn = document.getElementById('deletePageBtn');
            deleteBtn.style.display = pageSelect.value ? 'inline-block' : 'none';
            
        } catch (error) {
            console.error('Error loading pages:', error);
            this.showStatus('Error loading pages: ' + error.message, 'error');
        }
    }

    async loadPage(pageId) {
        try {
            this.currentPageId = pageId;
            
            // Clear temporary selections when loading new page
            this.tempSelections = [];
            this.currentAyahParts = [];
            this.selectedTempRect = null;
            this.clearForm();
            
            // Load page data
            const response = await fetch(`/coordinates/${pageId}`);
            const pageData = await response.json();
            
            // Load image
            const img = new Image();
            img.onload = () => {
                this.currentImage = img;
                this.resizeCanvasToImage(img);
                this.ayahs = pageData.ayahs || [];
                this.redraw();
                this.updateAyahList();
                this.updateJSONPreview();
                
                // Update page info with actual loaded ayah count
                this.updatePageInfoAfterLoad(pageId, this.ayahs.length);
            };
            img.src = `/images/${pageId}`;
            
            // Show delete button
            document.getElementById('deletePageBtn').style.display = 'inline-block';
            
        } catch (error) {
            this.showStatus('Error loading page: ' + error.message, 'error');
        }
    }

    updatePageInfo(pageData) {
        const pageInfo = document.getElementById('pageInfo');
        
        if (!pageData) {
            pageInfo.style.display = 'none';
            document.getElementById('deletePageBtn').style.display = 'none';
            return;
        }
        
        pageInfo.style.display = 'block';
        
        // Format creation date
        const createdDate = pageData.created_date ? 
            new Date(pageData.created_date).toLocaleDateString() : 'Unknown';
        
        document.getElementById('pageCreated').textContent = createdDate;
        document.getElementById('pageDimensions').textContent = 
            `${pageData.dimensions.width}×${pageData.dimensions.height}`;
        document.getElementById('pageAyahCount').textContent = pageData.ayah_count;
    }

    updatePageInfoAfterLoad(pageId, actualAyahCount) {
        // Update the displayed info with actual ayah count from loaded data
        if (this.pagesData && this.pagesData[pageId]) {
            const pageData = this.pagesData[pageId];
            const pageInfo = document.getElementById('pageInfo');
            
            pageInfo.style.display = 'block';
            
            // Format creation date
            const createdDate = pageData.created_date ? 
                new Date(pageData.created_date).toLocaleDateString() : 'Unknown';
            
            document.getElementById('pageCreated').textContent = createdDate;
            document.getElementById('pageDimensions').textContent = 
                `${pageData.dimensions.width}×${pageData.dimensions.height}`;
            // Use the actual loaded ayah count, not the cached one
            document.getElementById('pageAyahCount').textContent = actualAyahCount;
            
            // Update the cached data with the correct count
            this.pagesData[pageId].ayah_count = actualAyahCount;
        }
    }

    async deletePage() {
        if (!this.currentPageId) {
            this.showStatus('No page selected', 'error');
            return;
        }
        
        const pageData = this.pagesData[this.currentPageId];
        const confirmMessage = `Are you sure you want to delete page "${pageData.filename}"? This will also delete ${pageData.ayah_count} ayahs and cannot be undone.`;
        
        if (!confirm(confirmMessage)) return;
        
        try {
            const response = await fetch(`/pages/${this.currentPageId}`, {
                method: 'DELETE'
            });
            
            if (response.ok) {
                this.showStatus('Page deleted successfully!', 'success');
                
                // Clear current page
                this.currentPageId = null;
                this.currentImage = null;
                this.ayahs = [];
                this.clearAllSelections();
                
                // Clear canvas
                this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
                
                // Reload pages list
                await this.loadPages();
                
                // Reset page selection
                document.getElementById('pageSelect').value = '';
                this.updatePageInfo(null);
                this.updateAyahList();
                this.updateJSONPreview();
                
            } else {
                throw new Error('Delete failed');
            }
        } catch (error) {
            this.showStatus('Error deleting page: ' + error.message, 'error');
        }
    }

    async clearAllData() {
        const confirmMessage = 'Are you sure you want to clear ALL data? This will delete all pages, images, and ayah mappings. This cannot be undone!';
        
        if (!confirm(confirmMessage)) return;
        
        const secondConfirm = confirm('This action is PERMANENT. Are you absolutely sure?');
        if (!secondConfirm) return;
        
        try {
            const response = await fetch('/clear-all-data', {
                method: 'POST'
            });
            
            if (response.ok) {
                this.showStatus('All data cleared! Starting fresh.', 'success');
                
                // Reset everything
                this.currentPageId = null;
                this.currentImage = null;
                this.ayahs = [];
                this.clearAllSelections();
                this.history = [];
                this.historyIndex = -1;
                
                // Clear canvas
                this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
                
                // Reload pages (should be empty)
                await this.loadPages();
                
                // Reset UI
                document.getElementById('pageSelect').value = '';
                this.updatePageInfo(null);
                this.updateAyahList();
                this.updateJSONPreview();
                this.updateUndoRedoButtons();
                
                // Save initial empty state
                this.saveToHistory();
                
            } else {
                throw new Error('Clear failed');
            }
        } catch (error) {
            this.showStatus('Error clearing data: ' + error.message, 'error');
        }
    }

    resizeCanvasToImage(img) {
        // Get container dimensions
        const container = document.getElementById('canvasContainer');
        const containerWidth = container.clientWidth - 20; // padding
        const containerHeight = container.clientHeight - 20; // padding
        
        // Calculate scale to fit image in container while maintaining aspect ratio
        const scaleX = containerWidth / img.width;
        const scaleY = containerHeight / img.height;
        const scale = Math.min(scaleX, scaleY, 1); // Don't scale up, only down
        
        // Set canvas dimensions to image size
        this.canvas.width = img.width;
        this.canvas.height = img.height;
        
        // Set display size with scale
        this.canvas.style.width = (img.width * scale) + 'px';
        this.canvas.style.height = (img.height * scale) + 'px';
        

        
        this.scale = scale;
        document.getElementById('zoomLevel').textContent = `${Math.round(scale * 100)}%`;
    }

    handleMouseDown(e) {
        const rect = this.canvas.getBoundingClientRect();
        // Calculate actual coordinates relative to the original image size
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;
        const x = (e.clientX - rect.left) * scaleX;
        const y = (e.clientY - rect.top) * scaleY;
        
        if (this.mode === 'select') {
            // First check if clicking on a temporary selection
            const clickedTempRect = this.getTempSelectionAtPosition(x, y);
            if (clickedTempRect) {
                this.selectTempRect(clickedTempRect.id);
                return;
            }
            
            // Then check if clicking on an existing saved ayah
            const clickedAyah = this.getAyahAtPosition(x, y);
            if (clickedAyah) {
                this.selectAyah(clickedAyah.id);
                // Clear temp selection when selecting saved ayah
                this.selectedTempRect = null;
            } else {
                // Clear both selections if clicking empty area
                this.selectedAyahId = null;
                this.selectedTempRect = null;
                this.updateAyahList();
                this.clearForm();
            }
            this.updateSelectionControls();
            this.redraw();
        } else if (this.mode === 'draw') {
            // Check if clicking on a temporary selection first
            const clickedTempRect = this.getTempSelectionAtPosition(x, y);
            if (clickedTempRect) {
                this.selectTempRect(clickedTempRect.id);
                return;
            }
            // Start drawing rectangle
            this.isDrawing = true;
            this.drawStartX = x;
            this.drawStartY = y;
            this.drawCurrentX = x;
            this.drawCurrentY = y;
            this.previewRect = {
                x: Math.min(this.drawStartX, this.drawCurrentX),
                y: Math.min(this.drawStartY, this.drawCurrentY),
                width: Math.abs(this.drawCurrentX - this.drawStartX),
                height: Math.abs(this.drawCurrentY - this.drawStartY)
            };
            this.redraw();
        }
    }

    handleMouseMove(e) {
        // Null safety checks
        if (!this.canvas || !e) return;
        
        const rect = this.canvas.getBoundingClientRect();
        
        // Safety check for canvas dimensions and rect validity
        if (!rect || rect.width === 0 || rect.height === 0 || !this.canvas.width || !this.canvas.height) return;
        
        // Calculate actual coordinates relative to the original image size
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;
        const x = (e.clientX - rect.left) * scaleX;
        const y = (e.clientY - rect.top) * scaleY;
        
        // Update real-time coordinate displays with null safety
        const mouseCoords = document.getElementById('mouseCoords');
        const realTimeCoords = document.getElementById('realTimeCoords');
        const coordinateDisplay = document.getElementById('coordinateDisplay');
        
        if (mouseCoords) mouseCoords.textContent = `${Math.round(x)}, ${Math.round(y)}`;
        if (realTimeCoords) realTimeCoords.textContent = `${Math.round(x)}, ${Math.round(y)}`;
        
        // Show coordinate display when mouse is over canvas
        if (coordinateDisplay) coordinateDisplay.style.display = 'block';
        
        // Handle rectangle drawing
        if (this.mode === 'draw' && this.isDrawing) {
            this.drawCurrentX = x;
            this.drawCurrentY = y;
            this.previewRect = {
                x: Math.min(this.drawStartX, this.drawCurrentX),
                y: Math.min(this.drawStartY, this.drawCurrentY),
                width: Math.abs(this.drawCurrentX - this.drawStartX),
                height: Math.abs(this.drawCurrentY - this.drawStartY)
            };
            
            // Update coordinate display with rectangle info
            if (realTimeCoords) {
                realTimeCoords.textContent = `${Math.round(x)}, ${Math.round(y)} (${Math.round(this.previewRect.width)}×${Math.round(this.previewRect.height)})`;
            }
            
            this.throttledRedraw();
        }
        
        // Update cursor based on what's under the mouse
        this.updateCursor(x, y);
    }

    handleMouseUp(e) {
        if (this.mode === 'draw' && this.isDrawing) {
            // Finish drawing rectangle
            this.isDrawing = false;
            
            // Only create rectangle if it has meaningful size
            if (this.previewRect && this.previewRect.width > 5 && this.previewRect.height > 5) {
                // Create a temporary selection
                const newSelection = {
                    id: `temp_${Date.now()}`,
                    x: this.previewRect.x,
                    y: this.previewRect.y,
                    width: this.previewRect.width,
                    height: this.previewRect.height,
                    isTemp: true
                };
                
                // If this is the first selection, just add it
                if (this.tempSelections.length === 0) {
                    this.tempSelections.push(newSelection);
                    this.currentAyahParts.push(newSelection);
                    this.selectedTempRect = newSelection.id;
                    this.updateFormWithSelection(newSelection);
                    this.updateSelectionControls();
                    this.saveToHistory();
                    this.showStatus('Rectangle created! Draw another or save this ayah.', 'success');
                } else {
                    // Ask user if this is part of the same ayah or a new ayah
                    this.tempSelections.push(newSelection);
                    this.showAyahContinuationDialog(newSelection);
                }
            }
            
            // Clear preview but keep temp selections
            this.previewRect = null;
            this.redraw();
        }
    }

    handleMouseLeave() {
        document.getElementById('mouseCoords').textContent = '0, 0';
        document.getElementById('realTimeCoords').textContent = '0, 0';
        document.getElementById('coordinateDisplay').style.display = 'none';

        // Cancel any ongoing drawing
        if (this.isDrawing) {
            this.isDrawing = false;
            this.previewRect = null;
            this.redraw();
        }
    }

    getAyahAtPosition(x, y) {
        return this.ayahs.find(ayah => {
            const coords = ayah.coordinates;
            
            if (coords.type === 'multi_rectangle' && coords.parts) {
                // Check if point is in any of the parts
                return coords.parts.some(part => 
                    x >= part.x && x <= part.x + part.width &&
                    y >= part.y && y <= part.y + part.height
                );
            } else if (coords.x !== undefined) {
                // Single rectangle hit test
                return x >= coords.x && x <= coords.x + coords.width &&
                       y >= coords.y && y <= coords.y + coords.height;
            }
            return false;
        });
    }



    selectAyah(ayahId) {
        this.selectedAyahId = ayahId;
        this.selectedTempRect = null; // Clear temp selection when selecting saved ayah
        
        const ayah = this.ayahs.find(a => a.id === ayahId);
        if (ayah) {
            // Fill form with ayah data
            document.getElementById('surahNumber').value = ayah.surah;
            document.getElementById('ayahNumber').value = ayah.ayah;
            document.getElementById('arabicText').value = ayah.arabic_text || '';
            document.getElementById('translation').value = ayah.translation || '';
            document.getElementById('transliteration').value = ayah.transliteration || '';
            
            const coords = ayah.coordinates;
            document.getElementById('selectionType').value = 'rectangle';
            document.getElementById('rectangleCoords').style.display = 'block';
            
            if (coords.type === 'multi_rectangle' && coords.parts) {
                // Show first part's coordinates and display all parts
                const firstPart = coords.parts[0];
                document.getElementById('coordX').value = Math.round(firstPart.x);
                document.getElementById('coordY').value = Math.round(firstPart.y);
                document.getElementById('coordWidth').value = Math.round(firstPart.width);
                document.getElementById('coordHeight').value = Math.round(firstPart.height);
                
                // Show multi-part preview
                this.showMultiPartPreview(coords.parts);
            } else {
                // Single rectangle
                document.getElementById('coordX').value = Math.round(coords.x);
                document.getElementById('coordY').value = Math.round(coords.y);
                document.getElementById('coordWidth').value = Math.round(coords.width);
                document.getElementById('coordHeight').value = Math.round(coords.height);
                
                // Remove multi-part preview if it exists
                const previewEl = document.getElementById('multiPartPreview');
                if (previewEl) {
                    previewEl.remove();
                }
            }
        }
        this.updateAyahList();
        this.updateSelectionControls();
        this.redraw();
    }

    async saveAyah() {
        const formData = new FormData();
        formData.append('page_id', this.currentPageId);
        
        // Generate ayah ID
        const surah = document.getElementById('surahNumber').value;
        const ayah = document.getElementById('ayahNumber').value;
        
        if (!surah || !ayah) {
            this.showStatus('Please enter Surah and Ayah numbers', 'error');
            return;
        }
        
        const ayahId = `${surah}_${ayah}`;
        
        formData.append('ayah_id', ayahId);
        formData.append('surah', surah);
        formData.append('ayah', ayah);
        
        // Add rectangle coordinates - handle multiple parts
        formData.append('selection_type', 'rectangle');
        
        if (this.currentAyahParts.length > 1) {
            // Multi-part ayah: send all coordinates
            const allCoordinates = this.currentAyahParts.map(part => ({
                x: part.x,
                y: part.y,
                width: part.width,
                height: part.height
            }));
            formData.append('coordinates', JSON.stringify(allCoordinates));
            formData.append('is_multipart', 'true');
        } else {
            // Single part ayah: send individual coordinates
        formData.append('x', document.getElementById('coordX').value || '0');
        formData.append('y', document.getElementById('coordY').value || '0');
        formData.append('width', document.getElementById('coordWidth').value || '0');
        formData.append('height', document.getElementById('coordHeight').value || '0');
            formData.append('is_multipart', 'false');
        }
        
        formData.append('arabic_text', document.getElementById('arabicText').value);
        formData.append('translation', document.getElementById('translation').value);
        formData.append('transliteration', document.getElementById('transliteration').value);

        try {
            const response = await fetch('/save-coordinates', {
                method: 'POST',
                body: formData
            });

            if (response.ok) {
                this.showStatus('Ayah saved successfully!', 'success');
                
                // Clear temporary selections for this ayah
                this.clearCurrentSelections();
                
                await this.loadPage(this.currentPageId); // Reload to update data
                this.clearForm();
            } else {
                throw new Error('Save failed');
            }
        } catch (error) {
            this.showStatus('Error saving ayah: ' + error.message, 'error');
        }
    }

    clearCurrentSelections() {
        // Remove the rectangles that were saved
        const savedRectIds = this.currentAyahParts.map(p => p.id);
        this.tempSelections = this.tempSelections.filter(s => !savedRectIds.includes(s.id));
        this.currentAyahParts = [];
        this.selectedTempRect = null;
        this.redraw();
    }

    async deleteAyah(ayahId) {
        if (!confirm('Are you sure you want to delete this ayah?')) return;

        try {
            const response = await fetch(`/coordinates/${this.currentPageId}/${ayahId}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                this.showStatus('Ayah deleted successfully!', 'success');
                await this.loadPage(this.currentPageId);
            } else {
                throw new Error('Delete failed');
            }
        } catch (error) {
            this.showStatus('Error deleting ayah: ' + error.message, 'error');
        }
    }

    redraw() {
        if (!this.currentImage) return;

        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        // Draw image
        this.ctx.drawImage(this.currentImage, 0, 0);
        
        // Draw grid if enabled
        if (this.showGrid) {
            this.drawGrid();
        }
        
        // Draw existing ayah overlays
        if (this.showOverlays) {
            this.ayahs.forEach(ayah => {
                this.drawAyahOverlay(ayah, ayah.id === this.selectedAyahId);
            });
        }
        
        // Draw detected ayah overlays - Disabled for now
        // if (this.showDetections) {
        //     this.detectedAyahs.forEach(detection => {
        //         this.drawDetectionOverlay(detection);
        //     });
        // }
        
        // Draw temporary selections
        this.tempSelections.forEach(selection => {
            this.drawTempSelection(selection, selection.id === this.selectedTempRect);
        });

        // Draw rectangle preview while drawing
        if (this.previewRect && this.mode === 'draw') {
            this.drawPreviewRectangle();
        }
    }

    // Throttled redraw for better performance
    throttledRedraw() {
        const now = Date.now();
        if (now - this.lastRedrawTime < this.REDRAW_THROTTLE) {
            if (this.redrawTimeout) {
                clearTimeout(this.redrawTimeout);
            }
            this.redrawTimeout = setTimeout(() => {
                this.redraw();
                this.lastRedrawTime = Date.now();
            }, this.REDRAW_THROTTLE);
        } else {
            this.redraw();
            this.lastRedrawTime = now;
        }
    }

    drawGrid() {
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.1)';
        this.ctx.lineWidth = 1;
        
        const gridSize = 50;
        for (let x = 0; x < this.canvas.width; x += gridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(x, 0);
            this.ctx.lineTo(x, this.canvas.height);
            this.ctx.stroke();
        }
        
        for (let y = 0; y < this.canvas.height; y += gridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(0, y);
            this.ctx.lineTo(this.canvas.width, y);
            this.ctx.stroke();
        }
    }

    drawAyahOverlay(ayah, isSelected = false) {
        const coords = ayah.coordinates;
        
        this.ctx.strokeStyle = isSelected ? '#dc3545' : '#28a745';
        this.ctx.fillStyle = isSelected ? 'rgba(220, 53, 69, 0.1)' : 'rgba(40, 167, 69, 0.1)';
        this.ctx.lineWidth = 2;
        
        if (coords.type === 'multi_rectangle' && coords.parts) {
            // Draw multiple rectangles for multi-part ayah
            coords.parts.forEach((part, index) => {
                // Set consistent colors and opacity for all parts
                this.ctx.strokeStyle = isSelected ? '#dc3545' : '#28a745';
                this.ctx.fillStyle = isSelected ? 'rgba(220, 53, 69, 0.1)' : 'rgba(40, 167, 69, 0.1)';
                this.ctx.lineWidth = 2;
                
                this.ctx.fillRect(part.x, part.y, part.width, part.height);
                this.ctx.strokeRect(part.x, part.y, part.width, part.height);
                
                // Draw part number for multi-part ayahs
                if (coords.parts.length > 1) {
                    this.ctx.fillStyle = isSelected ? '#dc3545' : '#28a745';
                    this.ctx.font = '10px Arial';
                    this.ctx.fillText(`${index + 1}`, part.x + 2, part.y + 12);
                }
            });
            
            // Draw main label on the first part
            const firstPart = coords.parts[0];
            this.ctx.fillStyle = isSelected ? '#dc3545' : '#28a745';
            this.ctx.font = '12px Arial';
            this.ctx.fillText(`${ayah.surah}:${ayah.ayah}`, firstPart.x + 2, firstPart.y - 5);
        } else {
            // Draw single rectangle
            this.ctx.fillRect(coords.x, coords.y, coords.width, coords.height);
            this.ctx.strokeRect(coords.x, coords.y, coords.width, coords.height);
            
            // Draw ayah label
            this.ctx.fillStyle = isSelected ? '#dc3545' : '#28a745';
            this.ctx.font = '12px Arial';
            this.ctx.fillText(`${ayah.surah}:${ayah.ayah}`, coords.x + 2, coords.y - 5);
        }
    }

    drawPreviewRectangle() {
        if (!this.previewRect) return;
        
        // Draw preview rectangle with dashed border
        this.ctx.strokeStyle = '#007bff';
        this.ctx.fillStyle = 'rgba(0, 123, 255, 0.1)';
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([5, 5]);
        
        // Draw rectangle
        this.ctx.fillRect(this.previewRect.x, this.previewRect.y, this.previewRect.width, this.previewRect.height);
        this.ctx.strokeRect(this.previewRect.x, this.previewRect.y, this.previewRect.width, this.previewRect.height);
        
        // Draw dimensions label
        this.ctx.fillStyle = '#007bff';
        this.ctx.font = 'bold 12px Arial';
        this.ctx.setLineDash([]);
        const label = `${Math.round(this.previewRect.width)}×${Math.round(this.previewRect.height)}`;
        const labelX = this.previewRect.x + this.previewRect.width / 2 - (this.ctx.measureText(label).width / 2);
        const labelY = this.previewRect.y + this.previewRect.height / 2 + 6;
        
        // Draw background for label
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        this.ctx.fillRect(labelX - 4, labelY - 12, this.ctx.measureText(label).width + 8, 16);
        
        // Draw label text
        this.ctx.fillStyle = '#007bff';
        this.ctx.fillText(label, labelX, labelY);
        
        // Reset line dash
        this.ctx.setLineDash([]);
    }

    drawTempSelection(selection, isSelected = false) {
        // Draw temporary rectangle selection
        this.ctx.strokeStyle = isSelected ? '#ffc107' : '#17a2b8';
        this.ctx.fillStyle = isSelected ? 'rgba(255, 193, 7, 0.2)' : 'rgba(23, 162, 184, 0.1)';
        this.ctx.lineWidth = isSelected ? 3 : 2;
        this.ctx.setLineDash(isSelected ? [10, 5] : [5, 5]);
        
        // Draw rectangle
        this.ctx.fillRect(selection.x, selection.y, selection.width, selection.height);
        this.ctx.strokeRect(selection.x, selection.y, selection.width, selection.height);
        
        // Draw label
        this.ctx.fillStyle = isSelected ? '#ffc107' : '#17a2b8';
        this.ctx.font = 'bold 12px Arial';
        this.ctx.setLineDash([]);
        const label = `${Math.round(selection.width)}×${Math.round(selection.height)}`;
        this.ctx.fillText(label, selection.x + 2, selection.y - 5);
        
        // Draw selection indicator if selected
        if (isSelected) {
            this.ctx.fillStyle = '#ffc107';
            this.ctx.fillText('✓ Selected', selection.x + 2, selection.y + selection.height - 5);
        }
        
        // Reset line dash
        this.ctx.setLineDash([]);
    }

    getTempSelectionAtPosition(x, y) {
        return this.tempSelections.find(selection => {
            return x >= selection.x && x <= selection.x + selection.width &&
                   y >= selection.y && y <= selection.y + selection.height;
        });
    }

    selectTempRect(tempRectId) {
        this.selectedTempRect = tempRectId;
        this.selectedAyahId = null; // Clear saved ayah selection when selecting temp rect
        
        const selection = this.tempSelections.find(s => s.id === tempRectId);
        if (selection) {
            this.updateFormWithSelection(selection);
        }
        this.updateAyahList();
        this.updateSelectionControls();
        this.redraw();
    }

    updateFormWithSelection(selection) {
        document.getElementById('coordX').value = Math.round(selection.x);
        document.getElementById('coordY').value = Math.round(selection.y);
        document.getElementById('coordWidth').value = Math.round(selection.width);
        document.getElementById('coordHeight').value = Math.round(selection.height);
    }

    showAyahContinuationDialog(newSelection) {
        const dialog = document.createElement('div');
        dialog.className = 'modal fade';
        dialog.innerHTML = `
            <div class="modal-dialog">
                <div class="modal-content">
                    <div class="modal-header">
                        <h5 class="modal-title">Multiple Selections</h5>
                    </div>
                    <div class="modal-body">
                        <p>You've drawn multiple rectangles. How should they be handled?</p>
                        <div class="d-grid gap-2">
                            <button type="button" class="btn btn-primary" id="sameAyahBtn">
                                <i class="fas fa-link me-2"></i>
                                Same Ayah (Multiple Parts)
                                <small class="d-block text-light">Combine all rectangles as one ayah</small>
                            </button>
                            <button type="button" class="btn btn-outline-secondary" id="separateAyahBtn">
                                <i class="fas fa-unlink me-2"></i>
                                Separate Ayah
                                <small class="d-block">Start a new ayah with this rectangle</small>
                            </button>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-danger" id="deleteLastBtn">
                            <i class="fas fa-trash me-1"></i>Delete Last Rectangle
                        </button>
                    </div>
                </div>
            </div>
        `;
        
        document.body.appendChild(dialog);
        const modal = new bootstrap.Modal(dialog);
        
        dialog.querySelector('#sameAyahBtn').addEventListener('click', () => {
            this.currentAyahParts.push(newSelection);
            this.selectedTempRect = newSelection.id;
            this.updateFormWithMultiPartCoordinates();
            this.saveToHistory(); // Save state after adding to same ayah
            this.showStatus('Rectangle added to current ayah.', 'success');
            modal.hide();
        });
        
        dialog.querySelector('#separateAyahBtn').addEventListener('click', () => {
            this.finalizePreviousAyah();
            this.currentAyahParts = [newSelection];
            this.selectedTempRect = newSelection.id;
            this.updateFormWithSelection(newSelection);
            this.clearFormText();
            this.saveToHistory(); // Save state after starting new ayah
            this.showStatus('Started new ayah. Fill in the details and save.', 'info');
            modal.hide();
        });
        
        dialog.querySelector('#deleteLastBtn').addEventListener('click', () => {
            this.tempSelections = this.tempSelections.filter(s => s.id !== newSelection.id);
            this.saveToHistory(); // Save state after deletion
            this.redraw();
            modal.hide();
        });
        
        dialog.addEventListener('hidden.bs.modal', () => {
            document.body.removeChild(dialog);
        });
        
        modal.show();
    }

    updateFormWithMultiPartCoordinates() {
        if (this.currentAyahParts.length === 0) return;
        
        // For multi-part ayahs, show the first part's coordinates as primary
        // but store all parts separately
        const firstPart = this.currentAyahParts[0];
        document.getElementById('coordX').value = Math.round(firstPart.x);
        document.getElementById('coordY').value = Math.round(firstPart.y);
        document.getElementById('coordWidth').value = Math.round(firstPart.width);
        document.getElementById('coordHeight').value = Math.round(firstPart.height);
        
        // Update the coordinate display to show all parts
        this.updateCoordinatePreview();
    }

    updateCoordinatePreview() {
        if (this.currentAyahParts.length > 1) {
            const coordinatesList = this.currentAyahParts.map((part, index) => 
                `Part ${index + 1}: (${Math.round(part.x)}, ${Math.round(part.y)}, ${Math.round(part.width)}×${Math.round(part.height)})`
            ).join('\n');
            
            this.showMultiPartPreview(this.currentAyahParts, `Multi-part Ayah (${this.currentAyahParts.length} parts)`);
        } else {
            const previewEl = document.getElementById('multiPartPreview');
            if (previewEl) {
                previewEl.remove();
            }
        }
    }

    showMultiPartPreview(parts, title = null) {
        const coordinatesList = parts.map((part, index) => 
            `Part ${index + 1}: (${Math.round(part.x)}, ${Math.round(part.y)}, ${Math.round(part.width)}×${Math.round(part.height)})`
        ).join('\n');
        
        // Add a small preview below the coordinates
        let previewEl = document.getElementById('multiPartPreview');
        if (!previewEl) {
            previewEl = document.createElement('div');
            previewEl.id = 'multiPartPreview';
            previewEl.className = 'mt-2 p-2 bg-light border rounded';
            previewEl.style.fontSize = '0.75rem';
            document.getElementById('rectangleCoords').appendChild(previewEl);
        }
        
        const displayTitle = title || `Saved Multi-part Ayah (${parts.length} parts)`;
        previewEl.innerHTML = `
            <strong>${displayTitle}:</strong><br>
            <pre style="margin: 0; font-size: 0.7rem;">${coordinatesList}</pre>
        `;
    }

    finalizePreviousAyah() {
        // This would save the current ayah if there are form details filled
        // For now, just clear the current parts
        this.currentAyahParts = [];
    }

    clearFormText() {
        document.getElementById('surahNumber').value = '';
        document.getElementById('ayahNumber').value = '';
        document.getElementById('arabicText').value = '';
        document.getElementById('translation').value = '';
        document.getElementById('transliteration').value = '';
    }

    clearAllSelections() {
        this.tempSelections = [];
        this.currentAyahParts = [];
        this.selectedTempRect = null;
        this.clearForm();
        this.updateSelectionControls();
        this.saveToHistory(); // Save state after clearing all
        this.redraw();
        this.showStatus('All selections cleared', 'info');
    }

    deleteSelectedRect() {
        if (!this.selectedTempRect) {
            this.showStatus('No rectangle selected', 'error');
            return;
        }
        
        this.tempSelections = this.tempSelections.filter(s => s.id !== this.selectedTempRect);
        this.currentAyahParts = this.currentAyahParts.filter(p => p.id !== this.selectedTempRect);
        this.selectedTempRect = null;
        this.clearForm();
        this.updateSelectionControls();
        this.saveToHistory(); // Save state after deleting selected rectangle
        this.redraw();
        this.showStatus('Selected rectangle deleted', 'info');
    }

    updateSelectionControls() {
        const controls = document.getElementById('selectionControls');
        const hasSelections = this.tempSelections.length > 0;
        
        if (controls) {
            controls.style.display = hasSelections ? 'block' : 'none';
        }
        
        const deleteBtn = document.getElementById('deleteSelectedBtn');
        if (deleteBtn) {
            deleteBtn.disabled = !this.selectedTempRect;
        }
    }

    saveToHistory() {
        // Save current state to history
        const state = {
            tempSelections: JSON.parse(JSON.stringify(this.tempSelections)),
            currentAyahParts: JSON.parse(JSON.stringify(this.currentAyahParts)),
            selectedTempRect: this.selectedTempRect,
            timestamp: Date.now()
        };
        
        // Remove any history after current index
        this.history = this.history.slice(0, this.historyIndex + 1);
        
        // Add new state
        this.history.push(state);
        this.historyIndex++;
        
        // Limit history size
        if (this.history.length > this.maxHistorySize) {
            this.history.shift();
            this.historyIndex--;
        }
        
        console.log('History saved:', {
            index: this.historyIndex,
            total: this.history.length,
            tempSelections: this.tempSelections.length,
            currentParts: this.currentAyahParts.length
        });
        
        this.updateUndoRedoButtons();
    }

    undo() {
        console.log('Undo called:', this.historyIndex, 'of', this.history.length - 1);
        if (this.historyIndex > 0) {
            this.historyIndex--;
            this.restoreState(this.history[this.historyIndex]);
            this.showStatus(`Undone (Step ${this.historyIndex + 1}/${this.history.length})`, 'info');
        } else {
            this.showStatus('Nothing to undo', 'warning');
        }
    }

    redo() {
        console.log('Redo called:', this.historyIndex, 'of', this.history.length - 1);
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            this.restoreState(this.history[this.historyIndex]);
            this.showStatus(`Redone (Step ${this.historyIndex + 1}/${this.history.length})`, 'info');
        } else {
            this.showStatus('Nothing to redo', 'warning');
        }
    }

    restoreState(state) {
        this.tempSelections = JSON.parse(JSON.stringify(state.tempSelections));
        this.currentAyahParts = JSON.parse(JSON.stringify(state.currentAyahParts));
        this.selectedTempRect = state.selectedTempRect;
        
        if (this.selectedTempRect) {
            const selection = this.tempSelections.find(s => s.id === this.selectedTempRect);
            if (selection) {
                this.updateFormWithSelection(selection);
            }
        } else {
            this.clearForm();
        }
        
        this.updateSelectionControls();
        this.updateCoordinatePreview();
        this.updateUndoRedoButtons();
        this.redraw();
    }

    updateUndoRedoButtons() {
        // Update button states if they exist
        const undoBtn = document.getElementById('undoBtn');
        const redoBtn = document.getElementById('redoBtn');
        
        if (undoBtn) {
            undoBtn.disabled = this.historyIndex <= 0;
        }
        if (redoBtn) {
            redoBtn.disabled = this.historyIndex >= this.history.length - 1;
        }
    }



    drawDetectionOverlay(detection) {
        this.ctx.strokeStyle = '#ff6b35';
        this.ctx.fillStyle = 'rgba(255, 107, 53, 0.1)';
        this.ctx.lineWidth = 1;
        this.ctx.setLineDash([3, 3]);
        
        if (detection.type === 'circle') {
            const centerX = detection.x + detection.width / 2;
            const centerY = detection.y + detection.height / 2;
            const radius = detection.width / 2;
            
            this.ctx.beginPath();
            this.ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
            this.ctx.fill();
            this.ctx.stroke();
        } else {
            this.ctx.fillRect(detection.x, detection.y, detection.width, detection.height);
            this.ctx.strokeRect(detection.x, detection.y, detection.width, detection.height);
        }
        
        // Draw confidence score
        this.ctx.fillStyle = '#ff6b35';
        this.ctx.font = '10px Arial';
        this.ctx.setLineDash([]);
        const confidence = Math.round(detection.confidence * 100);
        this.ctx.fillText(`${confidence}%`, detection.x + 2, detection.y - 2);
    }



    updateAyahList() {
        const ayahList = document.getElementById('ayahList');
        
        if (this.ayahs.length === 0) {
            ayahList.innerHTML = '<div class="list-group-item text-center text-muted">No ayahs mapped yet</div>';
            return;
        }
        
        ayahList.innerHTML = '';
        this.ayahs.forEach(ayah => {
            const item = document.createElement('div');
            item.className = `list-group-item ayah-item ${ayah.id === this.selectedAyahId ? 'selected' : ''}`;
            item.innerHTML = `
                <div class="d-flex justify-content-between align-items-start">
                    <div>
                        <h6 class="mb-1">Surah ${ayah.surah}, Ayah ${ayah.ayah}</h6>
                        <p class="mb-1 arabic-text">${ayah.arabic_text || 'No Arabic text'}</p>
                        <small class="text-muted">${ayah.translation || 'No translation'}</small>
                        <div class="ayah-coordinates mt-1">
                            ${this.formatAyahCoordinates(ayah.coordinates)}
                        </div>
                    </div>
                    <div class="btn-group-vertical btn-group-sm">
                        <button class="btn btn-outline-primary btn-sm edit-ayah" data-ayah-id="${ayah.id}">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-outline-danger btn-sm delete-ayah" data-ayah-id="${ayah.id}">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            `;
            
            // Add event listeners
            item.addEventListener('click', (e) => {
                if (!e.target.closest('.btn')) {
                    this.selectAyah(ayah.id);
                }
            });
            
            item.querySelector('.edit-ayah').addEventListener('click', (e) => {
                e.stopPropagation();
                this.selectAyah(ayah.id);
                this.setMode('select');
            });
            
            item.querySelector('.delete-ayah').addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteAyah(ayah.id);
            });
            
            ayahList.appendChild(item);
        });
    }

    formatAyahCoordinates(coordinates) {
        if (coordinates.type === 'multi_rectangle' && coordinates.parts) {
            if (coordinates.parts.length === 1) {
                const part = coordinates.parts[0];
                return `(${Math.round(part.x)}, ${Math.round(part.y)}, ${Math.round(part.width)}×${Math.round(part.height)})`;
            } else {
                return `Multi-part (${coordinates.parts.length} parts): ${coordinates.parts.map((part, i) => 
                    `${i+1}:(${Math.round(part.x)},${Math.round(part.y)},${Math.round(part.width)}×${Math.round(part.height)})`
                ).join(' ')}`;
            }
        } else {
            return `(${Math.round(coordinates.x)}, ${Math.round(coordinates.y)}, ${Math.round(coordinates.width)}×${Math.round(coordinates.height)})`;
        }
    }

    updateJSONPreview() {
        const preview = document.getElementById('jsonPreview');
        if (this.currentPageId && this.ayahs.length > 0) {
            const pageData = {
                page_id: this.currentPageId,
                ayah_count: this.ayahs.length,
                ayahs: this.ayahs
            };
            preview.textContent = JSON.stringify(pageData, null, 2);
        } else {
            preview.textContent = '{\n  "message": "No data to preview"\n}';
        }
    }

    setMode(mode) {
        this.mode = mode;
        
        // Cancel any ongoing drawing
        if (this.isDrawing) {
            this.isDrawing = false;
            this.previewRect = null;
            this.redraw();
        }
        
        // Update mode display
        document.getElementById('currentMode').textContent = mode === 'draw' ? 'Draw' : 'Select';
        
        // Update button states
        if (mode === 'draw') {
            document.getElementById('drawModeBtn').classList.add('btn-primary');
            document.getElementById('drawModeBtn').classList.remove('btn-outline-primary');
            document.getElementById('selectModeBtn').classList.add('btn-outline-primary');
            document.getElementById('selectModeBtn').classList.remove('btn-primary');
            this.canvas.className = 'border draw-mode';
        } else {
        document.getElementById('selectModeBtn').classList.add('btn-primary');
        document.getElementById('selectModeBtn').classList.remove('btn-outline-primary');
            document.getElementById('drawModeBtn').classList.add('btn-outline-primary');
            document.getElementById('drawModeBtn').classList.remove('btn-primary');
        this.canvas.className = 'border select-mode';
        }
        
        // Always show rectangle coordinates
        document.getElementById('rectangleCoords').style.display = 'block';
        document.getElementById('selectionType').value = 'rectangle';
        
        // Update coordinate inputs based on mode
        const coordinateInputs = ['coordX', 'coordY', 'coordWidth', 'coordHeight'];
        coordinateInputs.forEach(id => {
            document.getElementById(id).readOnly = mode === 'select';
        });
        
        // Update drawing hint
        const drawingHint = document.getElementById('drawingHint');
        if (drawingHint) {
            if (mode === 'draw') {
                drawingHint.innerHTML = '<i class="fas fa-hand-pointer me-1"></i>Click and drag to draw rectangle';
            } else {
                drawingHint.innerHTML = '<i class="fas fa-info-circle me-1"></i>Switch to Draw mode to create new rectangles';
            }
        }
        
        // Show/hide selection controls
        this.updateSelectionControls();
    }

    zoom(factor) {
        if (!this.currentImage) return;
        
        // Update scale factor
        this.scale *= factor;
        this.scale = Math.max(0.1, Math.min(5, this.scale));
        
        // Get current canvas dimensions
        const currentWidth = parseInt(this.canvas.style.width);
        const currentHeight = parseInt(this.canvas.style.height);
        
        // Apply zoom to canvas display size
        this.canvas.style.width = (currentWidth * factor) + 'px';
        this.canvas.style.height = (currentHeight * factor) + 'px';
        
        document.getElementById('zoomLevel').textContent = `${Math.round(this.scale * 100)}%`;
        
        // Redraw overlays
        this.redraw();
    }

    resetZoom() {
        if (!this.currentImage) return;
        
        this.resizeCanvasToImage(this.currentImage);
        this.redraw();
    }

    clearForm() {
        document.getElementById('ayahForm').reset();
        ['coordX', 'coordY', 'coordWidth', 'coordHeight'].forEach(id => {
            document.getElementById(id).value = '';
        });
        this.updateSelectionControls();
        this.redraw();
    }

    async exportJSON() {
        try {
            const response = await fetch('/export-json', { method: 'POST' });
            if (response.ok) {
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'quran_coordinates_export.json';
                a.click();
                window.URL.revokeObjectURL(url);
                this.showStatus('Full JSON exported successfully!', 'success');
            } else {
                throw new Error('Export failed');
            }
        } catch (error) {
            this.showStatus('Error exporting JSON: ' + error.message, 'error');
        }
    }

    async exportCleanJSON() {
        try {
            const response = await fetch('/export-clean-json', { method: 'POST' });
            if (response.ok) {
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'quran_coordinates_clean_export.json';
                a.click();
                window.URL.revokeObjectURL(url);
                this.showStatus('Clean JSON exported successfully!', 'success');
            } else {
                throw new Error('Clean export failed');
            }
        } catch (error) {
            this.showStatus('Error exporting clean JSON: ' + error.message, 'error');
        }
    }

    async importJSON(file) {
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        try {
            const response = await fetch('/import-json', {
                method: 'POST',
                body: formData
            });

            if (response.ok) {
                const result = await response.json();
                this.showStatus('JSON imported successfully!', 'success');
                await this.loadPages();
            } else {
                throw new Error('Import failed');
            }
        } catch (error) {
            this.showStatus('Error importing JSON: ' + error.message, 'error');
        }
    }



    async detectAllAyahs() {
        if (!this.currentImage) {
            this.showStatus('Please load an image first', 'error');
            return;
        }

        this.showStatus('Analyzing image for ayah boundaries...', 'info');
        
        try {
            // Setup detection canvas
            this.detectionCanvas.width = this.currentImage.width;
            this.detectionCanvas.height = this.currentImage.height;
            this.detectionCtx.drawImage(this.currentImage, 0, 0);
            
            // Get image data for analysis
            const imageData = this.detectionCtx.getImageData(0, 0, this.currentImage.width, this.currentImage.height);
            
            // Detect text regions using edge detection and contour analysis
            const detectedRegions = this.analyzeImageForText(imageData);
            
            this.detectedAyahs = detectedRegions;
            this.showDetections = true;
            document.getElementById('showDetections').checked = true;
            
            this.redraw();
            this.showStatus(`Found ${detectedRegions.length} potential ayah regions`, 'success');
            
        } catch (error) {
            this.showStatus('Error detecting ayahs: ' + error.message, 'error');
        }
    }

    async detectAyahNumbers() {
        if (!this.currentImage) {
            this.showStatus('Please load an image first', 'error');
            return;
        }

        this.showStatus('Detecting circular ayah numbers...', 'info');
        
        try {
            // Setup detection canvas
            this.detectionCanvas.width = this.currentImage.width;
            this.detectionCanvas.height = this.currentImage.height;
            this.detectionCtx.drawImage(this.currentImage, 0, 0);
            
            const imageData = this.detectionCtx.getImageData(0, 0, this.currentImage.width, this.currentImage.height);
            const circles = this.detectCircularNumbers(imageData);
            
            // Convert circles to ayah regions
            this.detectedAyahs = circles.map((circle, index) => ({
                id: `detected_${index}`,
                type: 'circle',
                x: circle.x - circle.radius,
                y: circle.y - circle.radius,
                width: circle.radius * 2,
                height: circle.radius * 2,
                confidence: circle.confidence
            }));
            
            this.showDetections = true;
            document.getElementById('showDetections').checked = true;
            
            this.redraw();
            this.showStatus(`Found ${circles.length} ayah numbers`, 'success');
            
        } catch (error) {
            this.showStatus('Error detecting numbers: ' + error.message, 'error');
        }
    }

    analyzeImageForText(imageData) {
        const width = imageData.width;
        const height = imageData.height;
        const data = imageData.data;
        const minSize = parseInt(document.getElementById('minAyahSize').value);
        const sensitivity = parseInt(document.getElementById('detectionSensitivity').value) / 100;
        
        // Convert to grayscale and apply threshold
        const gray = new Uint8Array(width * height);
        for (let i = 0; i < data.length; i += 4) {
            const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3;
            gray[i / 4] = brightness < (255 * sensitivity) ? 0 : 255;
        }
        
        // Find connected components (text regions)
        const regions = this.findTextRegions(gray, width, height, minSize);
        
        return regions.map((region, index) => ({
            id: `detected_${index}`,
            type: 'rectangle',
            x: region.minX,
            y: region.minY,
            width: region.maxX - region.minX,
            height: region.maxY - region.minY,
            confidence: region.density
        }));
    }

    findTextRegions(binary, width, height, minSize) {
        const visited = new Array(width * height).fill(false);
        const regions = [];
        
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const idx = y * width + x;
                if (binary[idx] === 0 && !visited[idx]) {
                    const region = this.floodFill(binary, visited, width, height, x, y);
                    if (region.pixels > minSize) {
                        regions.push(region);
                    }
                }
            }
        }
        
        return regions;
    }

    floodFill(binary, visited, width, height, startX, startY) {
        const stack = [{x: startX, y: startY}];
        let minX = startX, maxX = startX, minY = startY, maxY = startY;
        let pixelCount = 0;
        
        while (stack.length > 0) {
            const {x, y} = stack.pop();
            const idx = y * width + x;
            
            if (x < 0 || x >= width || y < 0 || y >= height || visited[idx] || binary[idx] !== 0) {
                continue;
            }
            
            visited[idx] = true;
            pixelCount++;
            
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
            
            // Add neighboring pixels
            stack.push({x: x + 1, y}, {x: x - 1, y}, {x, y: y + 1}, {x, y: y - 1});
        }
        
        return {
            minX, maxX, minY, maxY,
            pixels: pixelCount,
            density: pixelCount / ((maxX - minX + 1) * (maxY - minY + 1))
        };
    }

    detectCircularNumbers(imageData) {
        const width = imageData.width;
        const height = imageData.height;
        const data = imageData.data;
        const circles = [];
        
        // Look for circular patterns (simplified Hough circle detection)
        const minRadius = 15;
        const maxRadius = 40;
        const step = 5;
        
        for (let y = maxRadius; y < height - maxRadius; y += step) {
            for (let x = maxRadius; x < width - maxRadius; x += step) {
                for (let r = minRadius; r <= maxRadius; r += 2) {
                    const score = this.evaluateCircle(data, width, height, x, y, r);
                    if (score > 0.6) {
                        circles.push({x, y, radius: r, confidence: score});
                    }
                }
            }
        }
        
        // Remove overlapping circles (non-maximum suppression)
        return this.removeOverlappingCircles(circles);
    }

    evaluateCircle(data, width, height, centerX, centerY, radius) {
        let edgePoints = 0;
        let totalPoints = 0;
        const circumference = 2 * Math.PI * radius;
        
        for (let angle = 0; angle < 360; angle += 5) {
            const radian = (angle * Math.PI) / 180;
            const x = Math.round(centerX + radius * Math.cos(radian));
            const y = Math.round(centerY + radius * Math.sin(radian));
            
            if (x >= 0 && x < width && y >= 0 && y < height) {
                const idx = (y * width + x) * 4;
                const brightness = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
                
                if (brightness < 128) { // Dark pixel (likely text/border)
                    edgePoints++;
                }
                totalPoints++;
            }
        }
        
        return totalPoints > 0 ? edgePoints / totalPoints : 0;
    }

    removeOverlappingCircles(circles) {
        circles.sort((a, b) => b.confidence - a.confidence);
        const filtered = [];
        
        for (const circle of circles) {
            let overlaps = false;
            for (const existing of filtered) {
                const distance = Math.sqrt(
                    Math.pow(circle.x - existing.x, 2) + Math.pow(circle.y - existing.y, 2)
                );
                if (distance < (circle.radius + existing.radius) * 0.5) {
                    overlaps = true;
                    break;
                }
            }
            if (!overlaps) {
                filtered.push(circle);
            }
        }
        
        return filtered;
    }



    updateCursor(x, y) {
        // Set cursor based on current mode
        if (this.mode === 'draw') {
            this.canvas.className = 'border draw-mode';
        } else {
            // Check if hovering over temporary selections first
            const hoveredTempRect = this.getTempSelectionAtPosition(x, y);
            if (hoveredTempRect) {
                this.canvas.style.cursor = 'pointer';
                return;
            }
            
            // Then check if hovering over an existing saved ayah
            const hoveredAyah = this.getAyahAtPosition(x, y);
            if (hoveredAyah) {
                this.canvas.style.cursor = 'pointer';
            } else {
                this.canvas.style.cursor = 'default';
            }
        }
    }

    showStatus(message, type) {
        const uploadStatus = document.getElementById('uploadStatus');
        uploadStatus.className = `status-${type}`;
        uploadStatus.textContent = message;
        
        setTimeout(() => {
            uploadStatus.textContent = '';
            uploadStatus.className = '';
        }, 5000);
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new QuranCoordinateTracker();
});
