import { AfterViewInit, Component, ElementRef, OnInit, ViewChild, OnDestroy } from '@angular/core';
import { Map, MapLayerMouseEvent } from 'maplibre-gl';
import { MapService } from 'src/app/services/map.service';
import { PrintFormat } from 'src/app/entities/printformat';
import { BehaviorSubject, Subscription } from 'rxjs';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';


interface PrintConfig {
    format: PrintFormat;
    orientation: 'portrait' | 'landscape';
    scale: number;
    dpi: number;
    enableGrid: boolean;
    gridSystem: string;
}

// Füge diese Interface-Definition hinzu
interface GridInterval {
    scale: number;
    interval: number;
    labelFormat: (value: number) => string;
}

// Füge das Interface hinzu
interface Bounds {
    west: number;
    east: number;
    north: number;
    south: number;
}

@Component({
    selector: 'app-printing',
    templateUrl: './printing.component.html',
    styleUrls: ['./printing.component.scss']
})
export class PrintingComponent implements OnInit, AfterViewInit, OnDestroy {
    @ViewChild('renderMap', { static: false }) renderMap!: ElementRef<HTMLDivElement>;
    @ViewChild('printBtn', { static: false }) printBtn!: ElementRef<HTMLButtonElement>;
    @ViewChild('headerInput', { static: false }) headerInput!: ElementRef<HTMLInputElement>;
    @ViewChild('descriptionInput', { static: false }) descriptionInput!: ElementRef<HTMLInputElement>;

    // Add properties to store input values
    headerValue: string = 'Kartenüberschrift';
    descriptionValue: string = 'Kartenbeschreibung';

    // Print Configuration
    printFormats: PrintFormat[] = [
        { name: 'A4', value: 'a4', width: 210, height: 297 },
        { name: 'A3', value: 'a3', width: 297, height: 420 },
        { name: 'A2', value: 'a2', width: 420, height: 594 },
        { name: 'A1', value: 'a1', width: 594, height: 841 }
    ];

    config: PrintConfig = {
        format: this.printFormats[0],  // Default A4
        orientation: 'portrait',
        scale: 25000,                  // Default 1:25000
        dpi: 300,                      // Default 300 DPI
        enableGrid: true,
        gridSystem: 'utm'
    };

    // Current state
    currentSelectionBox: Bounds | null = null;
    originalSelectionBox: Bounds | null = null;
    width: number = 0;
    height: number = 0;

    public requiredSheets: { width: number; height: number; total: number } | null = null;
    private subscriptions: Subscription[] = [];

    private standardScales: number[] = [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
    private targetScale: number = 25000;  // Gewünschter Maßstab
    scaleOptions$ = new BehaviorSubject<number[]>(this.standardScales);

    public dpis: number[] = [96, 150, 300, 600];
    public gridInterval: number = 1000;
    public isScaleLocked: boolean = false;
    public lockedScale: number = 25000;

    // Add this property
    public currentDate: Date = new Date();
    
    constructor(
        private mapService: MapService,
    ) {}

    ngOnInit(): void {
        this.updateDimensions();
        
        // Optionally update the date every minute
        setInterval(() => {
            this.currentDate = new Date();
        }, 60000);
    }

    ngAfterViewInit(): void {
        // Implement view initialization logic here
    }

    ngOnDestroy(): void {
        // Clean up subscriptions when component is destroyed
        this.subscriptions.forEach(subscription => subscription.unsubscribe());
    }
    /**
     * Updates physical dimensions based on format and orientation
     */
    private updateDimensions(): void {
        const format = this.config.format;
        if (this.config.orientation === 'portrait') {
            this.width = format.width;
            this.height = format.height;
        } else {
            this.width = format.height;
            this.height = format.width;
        }
    }

    /**
     * Updates scale based on user input
     */
    private updateScaleFromInput(newScale: number): void {
        if (isNaN(newScale) || newScale <= 0) return;
        
        this.targetScale = this.findNearestStandardScale(newScale);
        this.adjustPrintAreaToScale();
    }

    /**
     * Finds the nearest standard scale
     */
    private findNearestStandardScale(scale: number): number {
        return this.standardScales.reduce((prev, curr) => {
            return Math.abs(curr - scale) < Math.abs(prev - scale) ? curr : prev;
        });
    }

    /**
     * Adjusts the print area to match the target scale
     */
    private adjustPrintAreaToScale(): void {
        if (!this.currentSelectionBox || !this.mapService.map) return;

        try {
            // Berechne die tatsächliche geografische Ausdehnung für den gewählten Maßstab
            const paperWidthMeters = this.width / 1000 * this.targetScale;
            const paperHeightMeters = this.height / 1000 * this.targetScale;

            // Wenn der Bereich zu groß ist, zeige Vorschau für das erste Blatt
            if (this.requiredSheets && this.requiredSheets.total > 1) {
            } else {
                // Zentriere die Karte auf dem ausgewählten Bereich
                const center = {
                    lng: this.originalSelectionBox ? (this.originalSelectionBox.west + this.originalSelectionBox.east) / 2 : 0,
                    lat: this.originalSelectionBox ? (this.originalSelectionBox.south + this.originalSelectionBox.north) / 2 : 0
                };

                // Berechne die neue Bounding Box
                const latDiff = (paperHeightMeters / 111319.9);
                const lonDiff = (paperWidthMeters / (111319.9 * Math.cos(center.lat * Math.PI / 180)));

                // Aktualisiere die Boundingbox
                this.currentSelectionBox = {
                    west: center.lng - (lonDiff / 2),
                    east: center.lng + (lonDiff / 2),
                    north: center.lat + (latDiff / 2),
                    south: center.lat - (latDiff / 2)
                };
            }

            // Aktualisiere die Kartenansicht
            this.updateMapView();

        } catch (error) {
            console.error('Error adjusting print area to scale:', error);
        }
    }


    /**
     * Updates the map view based on current selection box
     */
    private updateMapView(): void {
        if (!this.currentSelectionBox || !this.mapService.map) return;

        this.mapService.map.fitBounds([
            [this.currentSelectionBox.west, this.currentSelectionBox.south],
            [this.currentSelectionBox.east, this.currentSelectionBox.north]
        ], {
            padding: 20,
            duration: 500
        });
    }

    // Format selection handlers
    setFormat(event: { value: string }): void {
        this.config.format = this.printFormats.find(f => f.value === event.value) || this.printFormats[0];
        this.updateDimensions();
    }


    public setDPI(event: Event): void {
        const target = event.target as HTMLSelectElement;
        this.config.dpi = parseInt(target.value);
    }


    private createGridLine(coordinates: number[][]): any {
        return {
            type: 'Feature',
            geometry: {
                type: 'LineString',
                coordinates: coordinates
            },
            properties: { 
                gridtype: 'line'
            }
        };
    }

    /**
     * Creates a grid label feature
     */
    private createGridLabel(coordinates: number[], value: string, position: string): any {
        return {
            type: 'Feature',
            geometry: {
                type: 'Point',
                coordinates: coordinates
            },
            properties: {
                gridtype: 'label',
                value: value,
                labelPosition: position
            }
        };
    }


    // Füge diese Methoden zur Klasse hinzu

    /**
     * Initiates the print process
     */
    public printMap(): void {
        try {
            // Deaktiviere den Drucken-Button während des Druckvorgangs
            if (this.printBtn && this.printBtn.nativeElement) {
                this.printBtn.nativeElement.disabled = true;
                this.printBtn.nativeElement.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Wird erstellt...';
            }
            
            console.log('Starting print process');
            
            // Mache den Render-Map-Container sichtbar (aber außerhalb des Viewports)
            const renderMapElement = document.getElementById('render-map');
            if (renderMapElement) {
                renderMapElement.style.display = 'block';
                renderMapElement.style.position = 'absolute';
                renderMapElement.style.left = '-9999px';
                renderMapElement.style.top = '0';
                renderMapElement.style.backgroundColor = 'white';
                renderMapElement.style.overflow = 'hidden';
            }
            
            // Get the map container and prepare it
            const mapContainer = document.querySelector('#render-map .map-container') as HTMLElement;
            if (!mapContainer) {
                console.error('Map container not found');
                this.resetPrintButton();
                return;
            }
            
            // Prepare all elements
            this.prepareRenderElements();
            
            // Verwende die aktuelle Bounding Box oder die Kartenansicht
            const center = this.currentSelectionBox ? {
                lng: (this.currentSelectionBox.west + this.currentSelectionBox.east) / 2,
                lat: (this.currentSelectionBox.south + this.currentSelectionBox.north) / 2
            } : this.mapService.getCenter();
            
            // Berechne den Zoom-Level basierend auf Maßstab
            const zoom = this.calculateZoomFromScale(this.config.scale);
            
            console.log(`Creating print map with center: ${center.lng}, ${center.lat}, zoom: ${zoom}`);
            
            // Create a new map instance for printing with explicit dimensions
            const printMap = new Map({
                container: mapContainer,
                // Use the existing map's style if available, otherwise fallback to undefined
                style: this.mapService.map ? this.mapService.map.getStyle() : undefined,
                center: center,
                zoom: zoom,
                interactive: false,
                preserveDrawingBuffer: true,
                attributionControl: false,
                fadeDuration: 0,
                renderWorldCopies: false
            });
            
            // Set safety timeout to prevent interface from getting stuck
            const safetyTimeout = setTimeout(() => {
                console.error('Map print operation timed out');
                this.resetPrintButton();
                try {
                    if (printMap) printMap.remove();
                } catch (e) {
                    console.error('Error removing map:', e);
                }
            }, 30000); // 30-second timeout
            
            // Wait for map to load
            printMap.on('load', () => {
                console.log('Print map loaded');
                this.handleMapLoaded(printMap, safetyTimeout);
            });
            
            // Handle load errors
            printMap.on('error', (e) => {
                console.error('Error loading print map:', e);
                clearTimeout(safetyTimeout);
                this.resetPrintButton();
            });
        } catch (error) {
            console.error('Error in printMap:', error);
            this.resetPrintButton();
        }
    }

    private resetPrintButton(): void {
        if (this.printBtn && this.printBtn.nativeElement) {
            this.printBtn.nativeElement.disabled = false;
            this.printBtn.nativeElement.innerHTML = 'Karte erzeugen';
        }
    }
    
/**
 * Prepares render elements for the print output
 */
private prepareRenderElements(): void {
    try {
        // Hide the print area visualization before rendering
        if (this.mapService.map) {
            // Hide the print area selection before printing
            if (this.mapService.map.getLayer('print-area-fill')) {
                this.mapService.map.setLayoutProperty('print-area-fill', 'visibility', 'none');
            }
            if (this.mapService.map.getLayer('print-area-outline')) {
                this.mapService.map.setLayoutProperty('print-area-outline', 'visibility', 'none');
            }
        }

        // Existing code...
        // Set dimensions for the render container based on paper size
        const renderContainer = document.querySelector('.render-container') as HTMLElement;
        if (renderContainer) {
            renderContainer.style.width = `${this.width}mm`;
            renderContainer.style.height = `${this.height}mm`;
            renderContainer.style.backgroundColor = 'white';
        }
        
        // Rest of the existing code...
    } catch (error) {
        console.error('Error preparing render elements:', error);
    }
}

    /**
     * Calculates the appropriate zoom level based on map scale
     * @param scale The map scale (e.g., 25000 for 1:25000)
     * @returns The corresponding zoom level
     */
    private calculateZoomFromScale(scale: number): number {
        // This formula converts scale to zoom level
        // The constants are calibrated to match typical web map behavior
        // Scale = C * 2^(24 - zoom) where C is a constant ≈ 40075016.686 / 256
        const C = 156543.03392;
        
        // Solve for zoom: zoom = 24 - log2(scale / C)
        let zoom = 19 - Math.log2(scale / 1000);
        
        // Ensure zoom is within reasonable bounds (typically 0-22)
        zoom = Math.max(0, Math.min(22, zoom));
        
        console.log(`Scale 1:${scale} converted to zoom level: ${zoom}`);
        
        return zoom;
    }

/**
 * Cleanup after generation is complete
 */
private cleanupAfterGeneration(printMap: Map): void {
    setTimeout(() => {
        try {
            // Entferne die temporäre Karteninstanz
            if (printMap) {
                printMap.remove();
            }
    
            // Verstecke den Render-Container
            const renderMap = document.getElementById('render-map');
            if (renderMap) {
                renderMap.style.display = 'none';
            }
    
            // Entferne den geklonten Render-Container, falls vorhanden
            const clonedRenderMap = document.querySelector('#render-map:not(#collapsePrint #render-map)');
            if (clonedRenderMap) {
                clonedRenderMap.parentNode?.removeChild(clonedRenderMap);
            }
    
    
            // Aktiviere den Drucken-Button wieder
            this.resetPrintButton();
    
            console.log('Cleanup completed, ready for new print job');
        } catch (error) {
            console.error('Error during cleanup:', error);
            this.resetPrintButton();
        }
    }, 1000);
}
    
    /**
     * Handles what happens after the print map is loaded
     */

    private addGridToPrintMap(printMap: Map): void {
        if (!this.config.enableGrid) {
            console.log('Grid is disabled, skipping');
            return;
        }

        try {
            // Cleanup existing grid first to prevent any issues
            this.cleanupExistingGrid(printMap);
            
            // Verwende explizit die Bounding Box der Print-Selection für das Grid
            let boundingBox;
            
            if (this.currentSelectionBox) {
                // Verwende die ausgewählte Bounding Box für das Gitter
                boundingBox = {
                    north: this.currentSelectionBox.north,
                    south: this.currentSelectionBox.south,
                    east: this.currentSelectionBox.east,
                    west: this.currentSelectionBox.west
                };
                
                console.log('Using print selection for grid bounds:', boundingBox);
            } else {
                // Fallback: Verwende die aktuellen Kartengrenzen
                const bounds = printMap.getBounds();
                boundingBox = {
                    north: bounds.getNorth(),
                    south: bounds.getSouth(),
                    east: bounds.getEast(),
                    west: bounds.getWest()
                };
                
                console.log('Using map bounds for grid:', boundingBox);
            }
            
            // Check bounds validity
            if (!this.isValidBoundingBox(boundingBox)) {
                console.error('Invalid bounding box for grid:', boundingBox);
                return;
            }

            // Berechne optimale Intervallgröße basierend auf dem Maßstab der DIN-Norm
            const gridInterval = this.getOptimalGridInterval(this.config.scale);
            
            console.log(`Using grid interval: ${gridInterval.interval} for scale 1:${this.config.scale}`);
            
            // Erzeuge Grid-Features mit dem berechneten Intervall
            const features = this.generateGridFeatures(boundingBox, gridInterval);
            console.log(`Generated ${features.length} grid features`);
            
            // Add grid to map
            printMap.addSource('print-grid', {
                'type': 'geojson',
                'data': {
                    'type': 'FeatureCollection',
                    'features': features
                }
            });
            
            // Füge Grid-Linien-Layer hinzu
            this.addGridLinesLayer(printMap);
            
            // Füge Grid-Beschriftungs-Layer hinzu
            this.addGridLabelsLayer(printMap);
            
            console.log('Grid added successfully to print map');
        } catch (error) {
            console.error('Error adding grid to print map:', error);
        }
    }

/**
 * Generiert verbesserte Grid-Features mit optimierten Intervallen und reduzierten Beschriftungen
 */
private generateGridFeatures(bounds: any, interval: GridInterval): any[] {
    const features: any[] = [];
    
    // Kleine Verringerung des Puffers für bessere Lesbarkeit
    const bufferFactor = 0.05; // 5% Puffer
    const width = bounds.east - bounds.west;
    const height = bounds.north - bounds.south;
    
    const extendedBounds = {
        west: bounds.west - width * bufferFactor,
        east: bounds.east + width * bufferFactor,
        north: bounds.north + height * bufferFactor,
        south: bounds.south - height * bufferFactor
    };
    
    // Berechne Start- und End-Werte für Linien und runde auf das nächste Intervall
    const startLng = Math.floor(extendedBounds.west / interval.interval) * interval.interval;
    const endLng = Math.ceil(extendedBounds.east / interval.interval) * interval.interval;
    const startLat = Math.floor(extendedBounds.south / interval.interval) * interval.interval;
    const endLat = Math.ceil(extendedBounds.north / interval.interval) * interval.interval;
    
    console.log(`Grid range: Lng ${startLng} to ${endLng}, Lat ${startLat} to ${endLat}, interval ${interval.interval}`);
    
    // Zähler für die Beschriftungen (nur jede zweite Linie)
    let countLng = 0;
    let countLat = 0;
    
    // Vertikale Linien (Längengrade)
    for (let lng = startLng; lng <= endLng; lng += interval.interval) {
        // Runde auf die Anzahl der Dezimalstellen im Intervall
        const roundedLng = parseFloat(lng.toFixed(10));
        
        features.push(this.createGridLine([
            [roundedLng, extendedBounds.south],
            [roundedLng, extendedBounds.north]
        ]));
        
        // Beschriftungen nur bei jeder zweiten Linie
        if (countLng % 2 === 0) {
            // Beschriftungen mit verbessertem Offset - NICHT direkt am Rand
            const lngLabel = interval.labelFormat(roundedLng);
            
            // Beschriftung am unteren Rand - mit Abstand vom Rand
            features.push(this.createGridLabel(
                [roundedLng, bounds.south + (height * 0.03)],  // Leicht vom Rand nach innen versetzt
                lngLabel,
                'bottom'
            ));
            
            // Beschriftung am oberen Rand - mit Abstand vom Rand
            features.push(this.createGridLabel(
                [roundedLng, bounds.north - (height * 0.03)],  // Leicht vom Rand nach innen versetzt
                lngLabel,
                'top'
            ));
        }
        
        countLng++;
    }
    
    // Horizontale Linien (Breitengrade)
    for (let lat = startLat; lat <= endLat; lat += interval.interval) {
        // Runde auf die Anzahl der Dezimalstellen im Intervall
        const roundedLat = parseFloat(lat.toFixed(10));
        
        features.push(this.createGridLine([
            [extendedBounds.west, roundedLat],
            [extendedBounds.east, roundedLat]
        ]));
        
        // Beschriftungen nur bei jeder zweiten Linie
        if (countLat % 2 === 0) {
            // Beschriftungen mit verbessertem Offset
            const latLabel = interval.labelFormat(roundedLat);
            
            // Beschriftung am linken Rand - mit Abstand vom Rand
            features.push(this.createGridLabel(
                [bounds.west + (width * 0.03), roundedLat],  // Leicht vom Rand nach innen versetzt
                latLabel,
                'left'
            ));
            
            // Beschriftung am rechten Rand - mit Abstand vom Rand
            features.push(this.createGridLabel(
                [bounds.east - (width * 0.03), roundedLat],  // Leicht vom Rand nach innen versetzt
                latLabel,
                'right'
            ));
        }
        
        countLat++;
    }
    
    return features;
}

 /**
 * Bestimmt das optimale Grid-Intervall basierend auf dem Maßstab
 * Angepasst für verbesserte Lesbarkeit mit optimierten Intervallabständen
 */
private getOptimalGridInterval(scale: number): GridInterval {
    // Weiter optimierte Intervalle für verschiedene Maßstabsbereiche
    if (scale <= 500) {
        return {
            scale: 500,
            interval: 0.0002, // ca. 20m - weniger dicht
            labelFormat: (v: number) => v.toFixed(4)
        };
    } else if (scale <= 1000) {
        return {
            scale: 1000,
            interval: 0.0005, // ca. 50m - weniger dicht
            labelFormat: (v: number) => v.toFixed(4)
        };
    } else if (scale <= 2500) {
        return {
            scale: 2500,
            interval: 0.001, // ca. 100m - weniger dicht
            labelFormat: (v: number) => v.toFixed(3)
        };
    } else if (scale <= 5000) {
        return {
            scale: 5000,
            interval: 0.002, // ca. 200m - weniger dicht
            labelFormat: (v: number) => v.toFixed(3)
        };
    } else if (scale <= 10000) {
        return {
            scale: 10000,
            interval: 0.005, // ca. 500m - weniger dicht
            labelFormat: (v: number) => v.toFixed(3)
        };
    } else if (scale <= 25000) {
        return {
            scale: 25000,
            interval: 0.01, // ca. 1km - weniger dicht
            labelFormat: (v: number) => v.toFixed(2)
        };
    } else if (scale <= 50000) {
        return {
            scale: 50000,
            interval: 0.02, // ca. 2km
            labelFormat: (v: number) => v.toFixed(2)
        };
    } else if (scale <= 100000) {
        return {
            scale: 100000,
            interval: 0.1, // ca. 10km
            labelFormat: (v: number) => v.toFixed(1)
        };
    } else if (scale <= 250000) {
        return {
            scale: 250000,
            interval: 0.2, // ca. 20km
            labelFormat: (v: number) => v.toFixed(1)
        };
    } else {
        return {
            scale: 500000,
            interval: 1.0, // ca. 100km
            labelFormat: (v: number) => v.toFixed(0)
        };
    }
}

    /**
     * Verbesserte Methode zum Hinzufügen der Gitternetzlinien
     */
    private addGridLinesLayer(map: Map): void {
        map.addLayer({
            id: 'print-grid-lines',
            type: 'line',
            source: 'print-grid',
            filter: ['==', ['get', 'gridtype'], 'line'],
            paint: {
                'line-color': '#666666',
                'line-opacity': 0.6,
                'line-width': 0.75,
                'line-dasharray': [2, 0] // Durchgezogene Linie
            }
        });
    }

  /**
 * Verbesserte Methode zum Hinzufügen der Gitternetz-Beschriftungen mit besserer Lesbarkeit
 */
private addGridLabelsLayer(map: Map): void {
    map.addLayer({
        id: 'print-grid-labels',
        type: 'symbol',
        source: 'print-grid',
        filter: ['==', ['get', 'gridtype'], 'label'],
        layout: {
            'text-field': ['get', 'value'],
            'text-size': 12,  // Größerer Text für bessere Lesbarkeit
            'text-font': ['Open Sans Regular'],
            'text-allow-overlap': false,
            'text-ignore-placement': false,
            'text-anchor': [
                'match',
                ['get', 'labelPosition'],
                'top', 'bottom',
                'bottom', 'top',
                'left', 'left',
                'right', 'right',
                'center'
            ],
            'text-offset': [
                'match',
                ['get', 'labelPosition'],
                'top', ['literal', [0, -0.5]],      // Größerer Abstand
                'bottom', ['literal', [0, 0.5]],    // Größerer Abstand
                'left', ['literal', [-0.5, 0]],     // Größerer Abstand
                'right', ['literal', [0.5, 0]],     // Größerer Abstand
                ['literal', [0, 0]]
            ],
            'text-justify': 'center',
            'text-padding': 5  // Mehr Padding
        },
        paint: {
            'text-color': '#333333',
            'text-halo-color': '#ffffff',
            'text-halo-width': 2  // Breiterer Halo für bessere Lesbarkeit
        }
    });
}

    public setFileFormat(event: Event): void {
        const target = event.target as HTMLSelectElement;
        this.config.format.value = target.value.toLowerCase();
    }


    public toggleScaleLocked(): void {
        this.isScaleLocked = !this.isScaleLocked;
        if (this.isScaleLocked) {
            this.lockedScale = this.config.scale;
        }
    }


    // Note: The primary cleanupAfterGeneration implementation is already defined above

    /**
     * Berechnet die physikalische Größe der Karte in Metern basierend auf Format und Maßstab
     */
    private calculateMapSizeInMeters(): { width: number, height: number } {
        // Berechne die Kartengröße in Metern basierend auf dem Maßstab
        // Beispiel: A4 = 210mm × 297mm, bei 1:25000 entspricht das 5250m × 7425m
        const widthInMeters = (this.width / 1000) * this.config.scale;
        const heightInMeters = (this.height / 1000) * this.config.scale;
        
        return { width: widthInMeters, height: heightInMeters };
    }

   /**
 * Erstellt eine maßstabstreue Bounding Box um den aktuellen Kartenmittelpunkt
 * oder behält die Position einer bestehenden Box bei
 */
public createScaleAwareBoundingBox(): void {
    if (!this.mapService.map) {
        console.error('Map is not available');
        return;
    }
    
    // Bestimme das Zentrum - verwende bestehendes Zentrum falls vorhanden
    let center;
    
    if (this.currentSelectionBox) {
        // Wenn bereits eine Box existiert, behalte ihr Zentrum bei
        center = {
            lng: (this.currentSelectionBox.west + this.currentSelectionBox.east) / 2,
            lat: (this.currentSelectionBox.south + this.currentSelectionBox.north) / 2
        };
        console.log('Using existing selection center:', center);
    } else {
        // Sonst verwende den aktuellen Kartenmittelpunkt
        center = this.mapService.getCenter();
        console.log('Using current map center:', center);
    }
    
    // Wichtig: originalSelectionBox setzen, damit es später verfügbar ist
    if (!this.originalSelectionBox) {
        this.originalSelectionBox = {
            west: center.lng - 0.01,  // Kleine Ausgangsbox erstellen
            east: center.lng + 0.01,
            north: center.lat + 0.01,
            south: center.lat - 0.01
        };
    }
    
    // Berechne die Größe der Karte in Metern
    const { width: widthInMeters, height: heightInMeters } = this.calculateMapSizeInMeters();
    
    // Berechne die entsprechenden Breiten- und Längengrade
    const metersPerDegreeLat = 111320; // ca. 111.32 km pro Grad Breite
    const metersPerDegreeLon = 111320 * Math.cos(center.lat * Math.PI / 180);
    
    const latDelta = (heightInMeters / 2) / metersPerDegreeLat;
    const lonDelta = (widthInMeters / 2) / metersPerDegreeLon;
    
    // Erstelle Bounds-Objekt mit dem berechneten Zentrum
    const bounds = {
        north: center.lat + latDelta,
        south: center.lat - latDelta,
        east: center.lng + lonDelta,
        west: center.lng - lonDelta
    };
    
    // Setze aktuelle Auswahl und passe Karte entsprechend an
    this.currentSelectionBox = bounds;
    
    // Visualisiere die Bounding Box auf der Karte
    this.visualizePrintArea(bounds);
    
    console.log('Created scale-aware bounding box:', bounds);
    console.log(`Map size in meters: ${widthInMeters.toFixed(0)}m × ${heightInMeters.toFixed(0)}m at scale 1:${this.config.scale}`);
}

    /**
     * Zeigt den Druckbereich auf der Karte an und macht ihn verschiebbar
     */
    private visualizePrintArea(bounds: any): void {
        if (!this.mapService.map) return;
        
        // Entferne vorherige Druckbereich-Layer und EventListener, falls vorhanden
        this.removePrintAreaFromMap();
        
        // Füge neuen Druckbereich hinzu
        this.mapService.map.addSource('print-area', {
            'type': 'geojson',
            'data': {
                'type': 'Feature',
                'geometry': {
                    'type': 'Polygon',
                    'coordinates': [[
                        [bounds.west, bounds.north],
                        [bounds.east, bounds.north],
                        [bounds.east, bounds.south],
                        [bounds.west, bounds.south],
                        [bounds.west, bounds.north]
                    ]]
                },
                'properties': {}
            }
        });
        
        // Füge Layer für Füllung hinzu
        this.mapService.map.addLayer({
            'id': 'print-area-fill',
            'type': 'fill',
            'source': 'print-area',
            'layout': {},
            'paint': {
                'fill-color': '#0080ff',
                'fill-opacity': 0.1
            }
        });
        
        // Füge Layer für Umriss hinzu
        this.mapService.map.addLayer({
            'id': 'print-area-outline',
            'type': 'line',
            'source': 'print-area',
            'layout': {},
            'paint': {
                'line-color': '#0080ff',
                'line-width': 2
            }
        });
        
        // Füge Drag-Funktionalität hinzu
        this.makePrintAreaDraggable(bounds);
    }

    /**
     * Entfernt den Druckbereich von der Karte
     */
    private removePrintAreaFromMap(): void {
        if (!this.mapService.map) return;
    
        // Entferne die Event-Listener für Drag
        if (this.dragStartListener) {
            this.mapService.map.off('mousedown', 'print-area-fill', this.dragStartListener);
            this.dragStartListener = null;
        }
    
        if (this.dragEndListener) {
            this.mapService.map.off('mouseup', this.dragEndListener);
            this.dragEndListener = null;
        }
    
        if (this.dragMoveListener) {
            this.mapService.map.off('mousemove', this.dragMoveListener);
            this.dragMoveListener = null;
        }
    
        // Entferne die Layer und Quelle
        if (this.mapService.map.getSource('print-area')) {
            this.mapService.map.removeLayer('print-area-fill');
            this.mapService.map.removeLayer('print-area-outline');
            this.mapService.map.removeSource('print-area');
        }
    }

    // Füge diese Properties zur Klasse hinzu
    private dragStartListener: any = null;
    private dragEndListener: any = null;
    private dragMoveListener: any = null;
    private isDragging: boolean = false;
    private dragStartCoords: { x: number, y: number } | null = null;

    /**
     * Macht den Druckbereich verschiebbar
     */
    private makePrintAreaDraggable(bounds: any): void {
        if (!this.mapService.map) return;
        
        // Cursor-Stil ändern, wenn die Maus über dem Bereich ist
        this.mapService.map.on('mouseenter', 'print-area-fill', () => {
            this.mapService.map!.getCanvas().style.cursor = 'move';
        });
        
        this.mapService.map.on('mouseleave', 'print-area-fill', () => {
            this.mapService.map!.getCanvas().style.cursor = '';
        });
        
        // Drag starten
        this.dragStartListener = (e: MapLayerMouseEvent) => {
            // Verhindere das Standardverhalten der Karte
            e.preventDefault();
            
            this.isDragging = true;
            this.dragStartCoords = { x: e.point.x, y: e.point.y };
            
            // Ändere den Cursor während des Ziehens
            this.mapService.map!.getCanvas().style.cursor = 'grabbing';
        };
        
        // Drag beenden
        this.dragEndListener = () => {
            if (!this.isDragging) return;
            
            this.isDragging = false;
            this.dragStartCoords = null;
            
            // Zurücksetzen des Cursors
            this.mapService.map!.getCanvas().style.cursor = '';
        };
        
        // Drag bewegen
        this.dragMoveListener = (e: MapLayerMouseEvent) => {
            if (!this.isDragging || !this.dragStartCoords || !this.currentSelectionBox) return;
            
            // Berechne die Verschiebung in Pixeln
            const dx = e.point.x - this.dragStartCoords.x;
            const dy = e.point.y - this.dragStartCoords.y;
            
            // Pixelverschiebung in Längen- und Breitengrade umrechnen
            const startPoint = this.mapService.map!.unproject([this.dragStartCoords.x, this.dragStartCoords.y]);
            const currentPoint = this.mapService.map!.unproject([e.point.x, e.point.y]);
            
            const dLng = currentPoint.lng - startPoint.lng;
            const dLat = currentPoint.lat - startPoint.lat;
            
            // Aktualisiere die Bounding Box
            const newBounds = {
                west: this.currentSelectionBox.west + dLng,
                east: this.currentSelectionBox.east + dLng,
                north: this.currentSelectionBox.north + dLat,
                south: this.currentSelectionBox.south + dLat
            };
            
            this.currentSelectionBox = newBounds;
            
            // Aktualisiere die GeoJSON-Daten für den Druckbereich
            const source = this.mapService.map!.getSource('print-area') as maplibregl.GeoJSONSource;
            if (source) {
                source.setData({
                    'type': 'Feature',
                    'geometry': {
                        'type': 'Polygon',
                        'coordinates': [[
                            [newBounds.west, newBounds.north],
                            [newBounds.east, newBounds.north],
                            [newBounds.east, newBounds.south],
                            [newBounds.west, newBounds.south],
                            [newBounds.west, newBounds.north]
                        ]]
                    },
                    'properties': {}
                });
            }
            
            // Aktualisiere den Startpunkt für die nächste Bewegung
            this.dragStartCoords = { x: e.point.x, y: e.point.y };
        };
        
        // Event-Listener hinzufügen
        this.mapService.map.on('mousedown', 'print-area-fill', this.dragStartListener);
        this.mapService.map.on('mouseup', this.dragEndListener);
        this.mapService.map.on('mousemove', this.dragMoveListener);
    }

    /**
     * Wird aufgerufen, wenn der Benutzer das Papierformat ändert
     */
    public setPrintFormat(event: Event): void {
        const target = event.target as HTMLSelectElement;
        const format = this.printFormats.find(f => f.name === target.value);
        if (format) {
            this.config.format = format;
            this.updateDimensions();
            
            // Aktualisiere die Bounding Box, wenn bereits eine Auswahl vorhanden ist
            if (this.currentSelectionBox) {
                this.createScaleAwareBoundingBox();
            }
        }
    }

    /**
     * Wird aufgerufen, wenn der Benutzer die Ausrichtung ändert
     */
    public setOrientation(event: Event): void {
        const target = event.target as HTMLSelectElement;
        this.config.orientation = target.value === 'Hochformat' ? 'portrait' : 'landscape';
        this.updateDimensions();
        
        // Aktualisiere die Bounding Box, wenn bereits eine Auswahl vorhanden ist
        if (this.currentSelectionBox) {
            this.createScaleAwareBoundingBox();
        }
    }

/**
 * Wird aufgerufen, wenn der Benutzer den Maßstab ändert
 */
public onScaleInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    const newScale = parseInt(target.value.replace(/[^0-9]/g, ''));
    
    if (isNaN(newScale) || newScale <= 0) {
        console.error('Invalid scale input');
        return;
    }
    
    // Neuen Maßstab setzen
    this.config.scale = newScale;
    
    if (this.isScaleLocked) {
        this.lockedScale = newScale;
    }
    
    console.log('Scale changed to 1:' + newScale);
    
    // Aktualisiere ohne updateScaleFromInput, da die komplexe Logik 
    // dort zu Problemen führen kann
    if (this.currentSelectionBox) {
        // createScaleAwareBoundingBox verwendet jetzt das Zentrum der bestehenden Box
        this.createScaleAwareBoundingBox();
    }
}

    /**
     * Handles actions after the map is loaded
     */
    private handleMapLoaded(printMap: Map, safetyTimeout: ReturnType<typeof setTimeout>): void {
        try {
            // Wenn eine Bounding Box ausgewählt wurde, passe die Karte exakt daran an
            if (this.currentSelectionBox) {
                printMap.fitBounds([
                    [this.currentSelectionBox.west, this.currentSelectionBox.south],
                    [this.currentSelectionBox.east, this.currentSelectionBox.north]
                ], {
                    padding: 0,
                    duration: 0 // Keine Animation
                });
                
                // Warte bis die moveend-Event ausgelöst wird, dann füge das Grid hinzu
                printMap.once('moveend', () => {
                    console.log('Map fitted to bounds');
                    this.processMapAfterMove(printMap, safetyTimeout);
                });
                
                // Sicherheitstimer für den Fall, dass moveend nicht ausgelöst wird
                setTimeout(() => {
                    if (printMap.loaded()) {
                        console.log('Using safety timer instead of moveend event');
                        this.processMapAfterMove(printMap, safetyTimeout);
                    }
                }, 2000);
            } else {
                // Ohne spezifische Bounding Box direkt weiter
                this.processMapAfterMove(printMap, safetyTimeout);
            }
        } catch (error) {
            console.error('Error in handleMapLoaded:', error);
            clearTimeout(safetyTimeout);
            this.resetPrintButton();
        }
    }

    /**
     * Process map after it has been moved to the correct position
     */
/**
 * Process map after it has been moved to the correct position
 */
private processMapAfterMove(printMap: Map, safetyTimeout: ReturnType<typeof setTimeout>): void {
    try {
        // Make sure no print area visualization is added to the print map
        if (printMap.getLayer('print-area-fill')) {
            printMap.removeLayer('print-area-fill');
        }
        if (printMap.getLayer('print-area-outline')) {
            printMap.removeLayer('print-area-outline');
        }
        if (printMap.getSource('print-area')) {
            printMap.removeSource('print-area');
        }

        // Grid hinzufügen wenn aktiviert
        if (this.config.enableGrid) {
            this.addGridToPrintMap(printMap);
        }
        
        // Wait for any pending renders to complete
        setTimeout(() => {
            console.log('Starting output generation');
            this.generateOutputWithRetry(printMap, safetyTimeout);
        }, 2000);
    } catch (error) {
        console.error('Error in processMapAfterMove:', error);
        clearTimeout(safetyTimeout);
        this.resetPrintButton();
    }
}
    
    /**
     * Attempts to generate output with retry logic
     * @param printMap The map instance to generate output from
     * @param safetyTimeout The safety timeout to clear on success or final failure
     * @param retries Number of retries remaining (default: 2)
     */


    /**
     * Generate output with retry mechanism
     */
    private generateOutputWithRetry(printMap: Map, safetyTimeout: ReturnType<typeof setTimeout>, retries: number = 2): void {
        try {
            const renderContainer = document.querySelector('.render-container') as HTMLElement;
            if (!renderContainer) {
                console.error('Render container not found');
                clearTimeout(safetyTimeout);
                this.resetPrintButton();
                return;
            }
            
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const filename = `karte_${timestamp}`;
            
            // Use html2canvas with improved settings
            const options = {
                backgroundColor: '#FFFFFF',
                scale: 2,
                useCORS: true,
                allowTaint: true,
                logging: true,
                width: renderContainer.offsetWidth,
                height: renderContainer.offsetHeight,
                onclone: (clonedDoc: Document) => {
                    // Make sure cloned elements are visible and positioned correctly
                    const clonedContainer = clonedDoc.querySelector('.render-container') as HTMLElement;
                    if (clonedContainer) {
                        clonedContainer.style.display = 'block';
                        clonedContainer.style.position = 'static';
                        clonedContainer.style.left = '0';
                        clonedContainer.style.top = '0';
                    }
                    return clonedDoc;
                }
            };
            
            console.log('Starting html2canvas rendering');
            
            if (this.config.format.value.toLowerCase() === 'pdf') {
                this.generatePDFWithErrorHandling(renderContainer, options, filename, printMap, safetyTimeout, retries);
            } else {
                this.generatePNGWithErrorHandling(renderContainer, options, filename, printMap, safetyTimeout, retries);
            }
        } catch (error) {
            console.error('Error in generateOutputWithRetry:', error);
            if (retries > 0) {
                console.log(`Retrying output generation, ${retries} attempts left`);
                setTimeout(() => {
                    this.generateOutputWithRetry(printMap, safetyTimeout, retries - 1);
                }, 1000);
            } else {
                console.error('All output generation attempts failed');
                clearTimeout(safetyTimeout);
                this.resetPrintButton();
            }
        }
    }

    /**
     * Generate PDF with proper error handling
     */
    private generatePDFWithErrorHandling(container: HTMLElement, options: any, filename: string, printMap: Map, safetyTimeout: ReturnType<typeof setTimeout>, retries: number): void {
        html2canvas(container, options)
            .then((renderedCanvas) => {
                console.log('Canvas rendered successfully, creating PDF');
                try {
                    // Create PDF with correct dimensions
                    const pdf = new jsPDF({
                        orientation: this.config.orientation,
                        unit: 'mm',
                        format: [this.width, this.height],
                    });
                    
                    // Add the image with proper dimensions
                    const imgData = renderedCanvas.toDataURL('image/jpeg', 1.0);
                    pdf.addImage(imgData, 'JPEG', 0, 0, this.width, this.height);
                    
                    // Force download
                    pdf.save(`${filename}.pdf`);
                    console.log('PDF saved successfully');
                    
                    // Clean up
                    clearTimeout(safetyTimeout);
                    this.cleanupAfterGeneration(printMap);
                } catch (err) {
                    console.error('Error creating PDF:', err);
                    if (retries > 0) {
                        console.log(`Retrying PDF generation, ${retries} attempts left`);
                        setTimeout(() => {
                            this.generatePDFWithErrorHandling(container, options, filename, printMap, safetyTimeout, retries - 1);
                        }, 1000);
                    } else {
                        clearTimeout(safetyTimeout);
                        this.resetPrintButton();
                    }
                }
            })
            .catch((err) => {
                console.error('Error with html2canvas for PDF:', err);
                if (retries > 0) {
                    console.log(`Retrying html2canvas for PDF, ${retries} attempts left`);
                    setTimeout(() => {
                        this.generatePDFWithErrorHandling(container, options, filename, printMap, safetyTimeout, retries - 1);
                    }, 1000);
                } else {
                    clearTimeout(safetyTimeout);
                    this.resetPrintButton();
                }
            });
    }
    
    /**
     * Generate PNG with proper error handling
     */
    private generatePNGWithErrorHandling(container: HTMLElement, options: any, filename: string, printMap: Map, safetyTimeout: ReturnType<typeof setTimeout>, retries: number): void {
        html2canvas(container, options)
            .then((renderedCanvas) => {
                console.log('Canvas rendered successfully, creating PNG');
                try {
                    // Use dataURL approach for more reliable downloads
                    const dataURL = renderedCanvas.toDataURL('image/png', 1.0);
                    
                    // Create download link
                    const link = document.createElement('a');
                    link.download = `${filename}.png`;
                    link.href = dataURL;
                    link.style.display = 'none';
                    
                    // Add to document, trigger click and clean up
                    document.body.appendChild(link);
                    link.click();
                    
                    setTimeout(() => {
                        document.body.removeChild(link);
                        console.log('PNG downloaded successfully');
                        
                        // Clean up
                        clearTimeout(safetyTimeout);
                        this.cleanupAfterGeneration(printMap);
                    }, 100);
                } catch (err) {
                    console.error('Error creating PNG:', err);
                    if (retries > 0) {
                        console.log(`Retrying PNG generation, ${retries} attempts left`);
                        setTimeout(() => {
                            this.generatePNGWithErrorHandling(container, options, filename, printMap, safetyTimeout, retries - 1);
                        }, 1000);
                    } else {
                        clearTimeout(safetyTimeout);
                        this.resetPrintButton();
                    }
                }
            })
            .catch((err) => {
                console.error('Error with html2canvas for PNG:', err);
                if (retries > 0) {
                    console.log(`Retrying html2canvas for PNG, ${retries} attempts left`);
                    setTimeout(() => {
                        this.generatePNGWithErrorHandling(container, options, filename, printMap, safetyTimeout, retries - 1);
                    }, 1000);
                } else {
                    clearTimeout(safetyTimeout);
                    this.resetPrintButton();
                }
            });
    }

    /**
     * Cleanup existing grid from map
     */
    private cleanupExistingGrid(map: Map): void {
        try {
            if (map.getLayer('print-grid-lines')) {
                map.removeLayer('print-grid-lines');
            }
            
            if (map.getLayer('print-grid-labels')) {
                map.removeLayer('print-grid-labels');
            }
            
            if (map.getSource('print-grid')) {
                map.removeSource('print-grid');
            }
        } catch (error) {
            console.error('Error cleaning up existing grid:', error);
        }
    }

    /**
     * Check if bounding box is valid
     */
    private isValidBoundingBox(box: any): boolean {
        return box && 
            typeof box.north === 'number' && 
            typeof box.south === 'number' && 
            typeof box.east === 'number' && 
            typeof box.west === 'number' &&
            !isNaN(box.north) && 
            !isNaN(box.south) && 
            !isNaN(box.east) && 
            !isNaN(box.west) &&
            box.north > box.south &&
            box.east > box.west;
    }

    /**
     * Schaltet das Koordinatengitter ein oder aus
     */
    public toggleGrid(): void {
        this.config.enableGrid = !this.config.enableGrid;
        console.log(`Grid ${this.config.enableGrid ? 'enabled' : 'disabled'}`);
    }

    /**
     * Ändert das zu verwendende Gittersystem
     */
    public setGridSystem(event: Event): void {
        const target = event.target as HTMLSelectElement;
        this.config.gridSystem = target.value;
        console.log(`Grid system changed to ${this.config.gridSystem}`);
    }
}
