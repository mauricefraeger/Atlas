import { Component, ElementRef, OnInit, ViewChild, OnDestroy } from '@angular/core';
import { MapService } from 'src/app/services/map.service';
import { DrawingService } from 'src/app/services/drawing.service';
import * as maplibregl from 'maplibre-gl';
//import { GridControl } from '../controls/grid.control';
import { GlobeControl } from '../controls/globe.control';

@Component({
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.scss']
})
export class MapComponent implements OnInit, OnDestroy {
  // ENTFERNEN Sie diese Properties - sie sind jetzt in controls.component:
  // currentZoom: string = '0.0';
  // isTerrainActive: boolean = false;

  isMenuExpanded: boolean = false;
  isDrawing = false;
  isDrawingRectangle = false;
  polygonLayerId = 'polygon-layer';
  polygonSourceId = 'polygon-source';
  rectangleLayerId = 'rectangle-layer';
  rectangleSourceId = 'rectangle-source';
  polygonCoordinates: number[][] = [];
  private startPoint: maplibregl.LngLat | null = null;

  @ViewChild('map', { static: true })
  container!: ElementRef<HTMLDivElement>;

  searchQuery: string = '';
  searchAddress: string = '';
  suggestions: any[] = [];
  coordinates: string = '';
  selectedCoordinateSystem: string = 'EPSG:4326';
  isRoutingMode: boolean = false;
  startAddress: string = '';
  endAddress: string = '';
  startSuggestions: any[] = [];
  endSuggestions: any[] = [];
  startCoords: [number, number] | null = null;
  endPoint: [number, number] | null = null;
  showRoutingBox: boolean = true;
  currentRoute: any = null; // Füge diese Property hinzu
  showRouteInfo: boolean = false;
  routeInfoPosition: { x: number; y: number } = { x: 0, y: 0 };

  // Add these properties to the class
  selectedPoint: maplibregl.LngLat | null = null;
  showPointInfo: boolean = false;
  pointInfoPosition: { x: number; y: number } = { x: 0, y: 0 };
  selectedPointData: { address: string; coordinates: { lat: string; lng: string } } | null = null;

  // Add these properties
  selectedMode: 'driving' | 'cycling' | 'walking' = 'driving';
  showRouteDetails: boolean = false;
  showRecentStartPoints: boolean = false;
  showRecentEndPoints: boolean = false;
  recentStartPoints: Array<{name: string; coordinates: [number, number]; time: Date}> = [];
  recentEndPoints: Array<{name: string; coordinates: [number, number]; time: Date}> = [];

  // draggable search box state
  searchBoxPosition: { x: number; y: number } = { x: 0, y: 20 };
  private dragging = false;
  private dragOffset = { x: 0, y: 0 };

  // bound handlers so we can add/remove them reliably
  private onDragBound = (e: any) => this.onDrag(e);
  private endDragBound = (e: any) => this.endDrag(e);

  constructor(private mapService: MapService, private drawingService: DrawingService) {}

  ngOnInit(): void {
    console.log('=== MAP COMPONENT INIT START ===');
    console.log('Container element:', this.container);
    console.log('Container nativeElement:', this.container.nativeElement);
    
    if (!this.container.nativeElement) {
      console.error('Map-Container ist nicht definiert.');
      return;
    }
    
    console.log('Calling mapService.createMap...');
    this.mapService.createMap(this.container.nativeElement);
    
    console.log('Map service after createMap:', this.mapService.map);
    
    // Nur die Map-Event-Handler einrichten:
    this.mapService.map?.once('load', () => {
      // Entfernen Sie alle automatisch hinzugefügten Controls
      this.removeAllMapLibreControls();
    });

    this.drawingService.drawingState$.subscribe(isDrawing => {
      if (this.mapService.map) {
        if (isDrawing) {
          this.mapService.map.dragPan.disable();
          this.mapService.map.boxZoom.disable();
        } else {
          this.mapService.map.dragPan.enable();
          this.mapService.map.boxZoom.enable();
        }
      }
    });

    this.mapService.map?.on('click', (e) => this.onMapClick(e));
    this.mapService.map?.on('dblclick', (e) => {
      // Prevent double click zoom if we're in drawing mode
      if (this.isDrawing) {
        e.preventDefault();
      }
    });

    this.setupMapClickHandler();

    const savedStartPoints = localStorage.getItem('recentStartPoints');
    if (savedStartPoints) {
        this.recentStartPoints = JSON.parse(savedStartPoints);
    }
    
    const savedEndPoints = localStorage.getItem('recentEndPoints');
    if (savedEndPoints) {
        this.recentEndPoints = JSON.parse(savedEndPoints);
    }

    // initial placement: top-right (approx), adjust to viewport width
    const initialRightMargin = 20;
    const boxWidth = 400;
    this.searchBoxPosition.x = Math.max(8, window.innerWidth - boxWidth - initialRightMargin);
    this.searchBoxPosition.y = 20;
  }

  ngOnDestroy(): void {
    // remove global listeners if component is destroyed
    window.removeEventListener('mousemove', this.onDragBound);
    window.removeEventListener('touchmove', this.onDragBound);
    window.removeEventListener('mouseup', this.endDragBound);
    window.removeEventListener('touchend', this.endDragBound);
  }

  // --- ADDED: Drag / Touch helpers ---
  private getEventPoint(e: MouseEvent | TouchEvent): { x: number; y: number } {
    const te = e as TouchEvent;
    if (te.touches && te.touches.length > 0) {
      return { x: te.touches[0].clientX, y: te.touches[0].clientY };
    }
    const me = e as MouseEvent;
    return { x: me.clientX, y: me.clientY };
  }

  // called from template (mousedown / touchstart)
  startDrag(e: MouseEvent | TouchEvent): void {
    const target = (e as any).target as HTMLElement | null;

    // START ONLY WHEN GRIP/HANDLE WAS TARGETED — prevents input conflict
    if (!target || !target.closest('.drag-handle')) {
      return;
    }

    // only left button for mouse
    if ((e as MouseEvent).button !== undefined && (e as MouseEvent).button !== 0) return;
    // stop propagation so map / other handlers don't interfere
    e.stopPropagation?.();
    e.preventDefault();

    const p = this.getEventPoint(e);
    this.dragging = true;
    this.dragOffset.x = p.x - this.searchBoxPosition.x;
    this.dragOffset.y = p.y - this.searchBoxPosition.y;

    window.addEventListener('mousemove', this.onDragBound);
    window.addEventListener('touchmove', this.onDragBound, { passive: false });
    window.addEventListener('mouseup', this.endDragBound);
    window.addEventListener('touchend', this.endDragBound);
  }

  private onDrag(e: MouseEvent | TouchEvent): void {
    if (!this.dragging) return;
    e.preventDefault();
    const p = this.getEventPoint(e);
    const newX = p.x - this.dragOffset.x;
    const newY = p.y - this.dragOffset.y;

    // clamp within viewport
    const boxWidth = 400;
    const boxHeight = 120;
    const minX = 8;
    const minY = 8;
    const maxX = Math.max(minX, window.innerWidth - boxWidth - 8);
    const maxY = Math.max(minY, window.innerHeight - boxHeight - 8);

    this.searchBoxPosition.x = Math.min(Math.max(newX, minX), maxX);
    this.searchBoxPosition.y = Math.min(Math.max(newY, minY), maxY);
  }

  private endDrag(_e?: MouseEvent | TouchEvent): void {
    this.dragging = false;
    window.removeEventListener('mousemove', this.onDragBound);
    window.removeEventListener('touchmove', this.onDragBound);
    window.removeEventListener('mouseup', this.endDragBound);
    window.removeEventListener('touchend', this.endDragBound);
  }
  // --- END ADDED ---
  
  // NEW: handle simple map click (prevents TS2339 / TS2694)
  private onMapClick(e: maplibregl.MapMouseEvent): void {
    if (!e || !e.lngLat) return;

    // Update coordinates display
    const lat = e.lngLat.lat.toFixed(6);
    const lng = e.lngLat.lng.toFixed(6);
    this.coordinates = `${lat}, ${lng}`;

    // Optionally close popup/info boxes when clicking map
    this.showPointInfo = false;
    this.showRouteInfo = false;
  }
  
  toggleSearchMode(): void {
    this.isRoutingMode = false;
  }

  toggleRoutingMode(): void {
    this.isRoutingMode = true;
  }

  // Neue Methode zum Entfernen aller MapLibre Controls
  private removeAllMapLibreControls(): void {
    const map = this.mapService.map;
    if (!map) return;

    // Entfernen Sie alle Controls außer Scale (falls gewünscht)
    const allControls = [...map._controls]; // Create copy to avoid mutation during iteration
    
    allControls.forEach(control => {
      // Behalten Sie nur Scale Control, entfernen Sie alles andere
      if (!(control instanceof maplibregl.ScaleControl)) {
        try {
          map.removeControl(control);
        } catch (error) {
          console.warn('Control konnte nicht entfernt werden:', error);
        }
      }
    });
  }

  private async fetchSuggestions(query: string): Promise<any[]> {
    // Replace this with your actual API call or logic to fetch suggestions
    return fetch(`https://nominatim.openstreetmap.org/search?q=${query}&format=json`)
      .then(response => response.json())
      .catch(error => {
        console.error('Error fetching suggestions:', error);
        return [];
      });
  }

  onSearchInput(event: Event): void {
    const input = (event.target as HTMLInputElement).value;
    this.searchAddress = input;
    if (input.length > 2) {
      this.fetchSuggestions(input).then((suggestions) => {
        this.suggestions = suggestions;
      });
    } else {
      this.suggestions = [];
    }
  }

  onSearchEnter(): void {
    if (this.suggestions.length > 0) {
      this.selectSuggestion(this.suggestions[0]);
    }
  }

  onStartPointInput(event: Event): void {
    const input = (event.target as HTMLInputElement).value;
    this.startAddress = input;
    if (input.length > 2) {
      this.fetchSuggestions(input).then((suggestions) => {
        this.startSuggestions = suggestions;
      });
    } else {
      this.startSuggestions = [];
    }
  }

  onEndPointInput(event: Event): void {
    const input = (event.target as HTMLInputElement).value;
    this.endAddress = input;
    if (input.length > 2) {
      this.fetchSuggestions(input).then((suggestions) => {
        this.endSuggestions = suggestions;
      });
    } else {
      this.endSuggestions = [];
    }
  }

  selectSuggestion(suggestion: any): void {
    this.searchAddress = suggestion.display_name;
    this.suggestions = [];
    const [lon, lat] = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.mapService.map?.flyTo({ center: [lon, lat], zoom: 15 });

    this.isRoutingMode = true; // Automatically switch to routing mode

    this.endPoint = [lon, lat];
    this.endAddress = suggestion.display_name;

    if (this.mapService.map) {
      new maplibregl.Marker()
        .setLngLat([lon, lat])
        .addTo(this.mapService.map);
    }
  }

  selectStartSuggestion(suggestion: any): void {
    this.startAddress = suggestion.display_name;
    this.startSuggestions = [];
    const [lon, lat] = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.startPoint = new maplibregl.LngLat(lon, lat);
  }

  selectEndSuggestion(suggestion: any): void {
    this.endAddress = suggestion.display_name;
    this.endSuggestions = [];
    const [lon, lat] = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.endPoint = [lon, lat];
  }

  useCurrentLocation(): void {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((position) => {
        const { latitude, longitude } = position.coords;
        this.startPoint = new maplibregl.LngLat(longitude, latitude);
        this.startAddress = 'Aktueller Standort';
        if (this.mapService.map) {
          this.mapService.map.flyTo({ center: [longitude, latitude], zoom: 15 });

          new maplibregl.Marker()
            .setLngLat([longitude, latitude])
            .addTo(this.mapService.map);
        }

        this.calculateRoute(); // Trigger routing calculation
      }, (error) => {
        console.error('Error getting current location:', error);
        alert('Fehler beim Abrufen des aktuellen Standorts.');
      });
    } else {
      alert('Geolocation wird von diesem Browser nicht unterstützt.');
    }
  }

  public getFormattedDuration(): string {
    if (!this.currentRoute) return '';
    
    const minutes = Math.round(this.currentRoute.duration / 60);
    if (minutes < 60) {
        return `${minutes} Min`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours} Std ${remainingMinutes} Min`;
}

public getFormattedDistance(): string {
    if (!this.currentRoute) return '';
    
    const kilometers = this.currentRoute.distance / 1000;
    return kilometers < 10 
        ? `${kilometers.toFixed(1)} km`
        : `${Math.round(kilometers)} km`;
}

// Aktualisiere die calculateRoute Methode
calculateRoute(): void {
    if (!this.startPoint || !this.endPoint) {
        alert('Bitte Start- und Endpunkt setzen!');
        return;
    }

    const startLng = this.startPoint.lng;
    const startLat = this.startPoint.lat;
    const [endLng, endLat] = this.endPoint;

    const profile = 'driving';
    
    fetch(`http://router.project-osrm.org/route/v1/${profile}/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&alternatives=true&steps=true&annotations=true`)
        .then((res) => res.json())
        .then((data) => {
            if (!data.routes || data.routes.length === 0) {
                alert('Keine Routen gefunden.');
                return;
            }

            this.mapService.removeExistingRoutes();
            this.currentRoute = data.routes[0]; // Speichere die Hauptroute
            this.showRouteInfo = false; // Hide info box initially

            data.routes.forEach((route: any, index: number) => {
                if (route.geometry) {
                    const routeId = `route-${index}`;
                    
                    // Add source
                    this.mapService.map?.addSource(routeId, {
                        type: 'geojson',
                        data: {
                            type: 'Feature',
                            geometry: route.geometry,
                            properties: {
                                routeIndex: index,
                                duration: route.duration,
                                distance: route.distance
                            }
                        }
                    });

                    // Add route layer
                    this.mapService.map?.addLayer({
                        id: routeId,
                        type: 'line',
                        source: routeId,
                        layout: {
                            'line-join': 'round',
                            'line-cap': 'round'
                        },
                        paint: {
                            'line-color': index === 0 ? '#4285F4' : '#90CAF9',
                            'line-width': [
                                'case',
                                ['boolean', ['feature-state', 'hover'], false],
                                8,  // width when hovering
                                index === 0 ? 6 : 4  // default width
                            ],
                            'line-opacity': 0.8
                        }
                    });

                    // Add hover effect
                    let hoveredRouteId: string | null = null;
                    
                    this.mapService.map?.on('mouseenter', routeId, () => {
                        this.mapService.map!.getCanvas().style.cursor = 'pointer';
                        if (hoveredRouteId !== routeId) {
                            if (hoveredRouteId) {
                                this.mapService.map?.setFeatureState(
                                    { source: hoveredRouteId, id: hoveredRouteId },
                                    { hover: false }
                                );
                            }
                            hoveredRouteId = routeId;
                            this.mapService.map?.setFeatureState(
                                { source: routeId, id: routeId },
                                { hover: true }
                            );
                        }
                    });

                    this.mapService.map?.on('mouseleave', routeId, () => {
                        this.mapService.map!.getCanvas().style.cursor = '';
                        if (hoveredRouteId) {
                            this.mapService.map?.setFeatureState(
                                { source: hoveredRouteId, id: hoveredRouteId },
                                { hover: false }
                            );
                        }
                        hoveredRouteId = null;
                    });

                    // Add click handler
                    this.mapService.map?.on('click', routeId, (e) => {
                        if (e.features && e.features[0]) {
                            this.showRouteInfoAtPosition(route, e.lngLat);
                        }
                    });
                }
            });

            // Fit bounds to show the entire route
            const coordinates = data.routes[0].geometry.coordinates;
            const bounds = coordinates.reduce((bounds: maplibregl.LngLatBounds, coord: [number, number]) => {
                return bounds.extend(coord as maplibregl.LngLatLike);
            }, new maplibregl.LngLatBounds(coordinates[0], coordinates[0]));

            this.mapService.map?.fitBounds(bounds, {
                padding: 50,
                duration: 1000
            });
        })
        .catch((error) => {
            console.error('Error fetching route:', error);
            alert('Fehler beim Abrufen der Route.');
        });
}

private showRouteInfoAtPosition(route: any, clickPos: maplibregl.LngLat): void {
    this.currentRoute = route;
    const point = this.mapService.map?.project(clickPos);
    
    if (point) {
        this.routeInfoPosition = {
            x: point.x,
            y: point.y
        };
    }
    this.showRouteInfo = true;
    this.showPointInfo = false; // Hide point info when showing route info
}

// Add this method
clearRoute(): void {
  // Remove route from map
  this.mapService.removeExistingRoutes();
  
  // Clear route data
  this.currentRoute = null;
  this.startPoint = null;
  this.endPoint = null;
  this.startAddress = '';
  this.endAddress = '';
  
  // Remove markers
  const markers = document.querySelectorAll('.maplibregl-marker');
  markers.forEach(marker => marker.remove());
  
  // Reset routing mode
  this.isRoutingMode = false;
  this.showRouteDetails = false;
}

// Update the setupMapClickHandler to handle GeoJSON features
private setupMapClickHandler(): void {
    if (!this.mapService.map) return;

    this.mapService.map.on('click', async (e) => {
        // Check if we clicked on a route first
        const routeFeatures = this.mapService.map?.queryRenderedFeatures(e.point, {
            layers: ['route-line', 'route-line-shadow'] // Direct layer names instead of getRouteLayers()
        });

        if (routeFeatures && routeFeatures.length > 0) {
            return; // Route click handling remains the same
        }

        // Check if we clicked on any GeoJSON features (points, lines, polygons)
        const geoJsonFeatures = this.mapService.map?.queryRenderedFeatures(e.point);

        if (geoJsonFeatures && geoJsonFeatures.length > 0) {
            // Filter for actual GeoJSON features (exclude base map layers)
            const actualFeatures = geoJsonFeatures.filter(feature => 
                feature.layer.id.includes('-point') || 
                feature.layer.id.includes('-line') || 
                feature.layer.id.includes('-polygon') ||
                feature.layer.id.includes('geojson')
            );

            if (actualFeatures.length > 0) {
                // Handle GeoJSON feature click
                this.handleGeoJSONFeatureClick(actualFeatures[0], e.point);
                return;
            }
        }

        // Only show location info for empty map areas
        // Remove the marker creation and just show location info
        try {
            const response = await fetch(
                `https://nominatim.openstreetmap.org/reverse?lat=${e.lngLat.lat}&lon=${e.lngLat.lng}&format=json`
            );
            const data = await response.json();

            this.pointInfoPosition = {
                x: e.point.x,
                y: e.point.y
            };

            this.showPointInfo = true;
            this.selectedPointData = {
                address: data.display_name,
                coordinates: {
                    lat: e.lngLat.lat.toFixed(6),
                    lng: e.lngLat.lng.toFixed(6)
                }
            };
            this.selectedPoint = e.lngLat;
        } catch (error) {
            console.error('Error getting location info:', error);
        }
    });

    // Add hover effects for GeoJSON features
    this.setupGeoJSONHoverEffects();
}

// New method to handle GeoJSON feature clicks
private handleGeoJSONFeatureClick(feature: any, clickPoint: maplibregl.Point): void {
    console.log('GeoJSON feature clicked:', feature);

    // Extract feature properties
    const properties = feature.properties || {};
    const geometry = feature.geometry;
    
    // Create info content based on feature properties
    let infoContent = '<div class="feature-info">';
    infoContent += '<h4>Feature Information</h4>';
    
    // Add geometry type
    infoContent += `<div class="info-row"><strong>Type:</strong> ${geometry.type}</div>`;
    
    // Add properties
    Object.keys(properties).forEach(key => {
        if (properties[key] && key !== 'id' && key !== 'type') {
            const value = properties[key];
            // Format the value nicely
            const displayValue = typeof value === 'string' && value.length > 50 
                ? value.substring(0, 50) + '...' 
                : value;
            infoContent += `<div class="info-row"><strong>${this.formatPropertyName(key)}:</strong> ${displayValue}</div>`;
        }
    });
    
    infoContent += '</div>';

    // Show popup at click location
    if (this.mapService.map) {
        // Remove existing popups
        const existingPopups = document.querySelectorAll('.maplibregl-popup');
        existingPopups.forEach(popup => popup.remove());

        // Create new popup
        const popup = new maplibregl.Popup({
            closeButton: true,
            closeOnClick: true,
            maxWidth: '300px'
        })
        .setLngLat(this.getFeatureCenter(feature))
        .setHTML(infoContent)
        .addTo(this.mapService.map);

        // Hide other info boxes
        this.showPointInfo = false;
        this.showRouteInfo = false;
    }
}

// Helper method to get center coordinates of a feature
private getFeatureCenter(feature: any): [number, number] {
    const geometry = feature.geometry;
    
    switch (geometry.type) {
        case 'Point':
            return geometry.coordinates;
        case 'LineString':
            // Return middle point of line
            const coords = geometry.coordinates;
            const middleIndex = Math.floor(coords.length / 2);
            return coords[middleIndex];
        case 'Polygon':
            // Calculate centroid of polygon
            const ring = geometry.coordinates[0];
            let x = 0, y = 0;
            ring.forEach((coord: [number, number]) => {
                x += coord[0];
                y += coord[1];
            });
            return [x / ring.length, y / ring.length];
        default:
            return [0, 0];
    }
}

// Helper method to format property names nicely
private formatPropertyName(key: string): string {
    // Convert camelCase and snake_case to readable format
    return key
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, l => l.toUpperCase())
        .trim();
}

// Setup hover effects for better UX
private setupGeoJSONHoverEffects(): void {
    if (!this.mapService.map) return;

    // Set up hover effects for all layers that contain GeoJSON features
    this.mapService.map.on('mousemove', (e) => {
        const features = this.mapService.map?.queryRenderedFeatures(e.point);
        const geoJsonFeatures = features?.filter(feature => 
            feature.layer.id.includes('-point') || 
            feature.layer.id.includes('-line') || 
            feature.layer.id.includes('-polygon') ||
            feature.layer.id.includes('geojson')
        );

        if (geoJsonFeatures && geoJsonFeatures.length > 0) {
            this.mapService.map!.getCanvas().style.cursor = 'pointer';
        } else {
            this.mapService.map!.getCanvas().style.cursor = '';
        }
    });
}

// Update the navigateToPoint method
navigateToPoint(): void {
    if (this.selectedPoint && this.mapService.map) {
        this.isRoutingMode = true;
        this.endPoint = [this.selectedPoint.lng, this.selectedPoint.lat];
        this.endAddress = this.selectedPointData?.address || '';
        
        // Clear any existing routes first
        this.mapService.removeExistingRoutes();
        this.showRouteInfo = false;
        
        if (this.startPoint) {
            this.calculateRoute();
        } else {
            this.useCurrentLocation();
        }
        
        this.showPointInfo = false;
    }
  }

  // Add these methods
  setTransportMode(mode: 'driving' | 'cycling' | 'walking'): void {
    this.selectedMode = mode;
    if (this.startPoint && this.endPoint) {
        this.calculateRoute();
    }
}

canCalculateRoute(): boolean {
    return !!this.startPoint && !!this.endPoint;
}

calculateRouteAndShowDetails(): void {
    this.calculateRoute();
    this.showRouteDetails = true;
    
    // Save to recent points
    if (this.startAddress && this.startPoint) {
        this.addToRecentStartPoints({
            name: this.startAddress,
            coordinates: [this.startPoint.lng, this.startPoint.lat],
            time: new Date()
        });
    }
    
    if (this.endAddress && this.endPoint) {
        this.addToRecentEndPoints({
            name: this.endAddress,
            coordinates: this.endPoint,
            time: new Date()
        });
    }
}

addToRecentStartPoints(point: {name: string; coordinates: [number, number]; time: Date}): void {
    this.recentStartPoints = [
        point,
        ...this.recentStartPoints.filter(p => p.name !== point.name).slice(0, 4)
    ];
    localStorage.setItem('recentStartPoints', JSON.stringify(this.recentStartPoints));
}

addToRecentEndPoints(point: {name: string; coordinates: [number, number]; time: Date}): void {
    this.recentEndPoints = [
        point,
        ...this.recentEndPoints.filter(p => p.name !== point.name).slice(0, 4)
    ];
    localStorage.setItem('recentEndPoints', JSON.stringify(this.recentEndPoints));
}

selectRecentStartPoint(point: {name: string; coordinates: [number, number]}): void {
    this.startAddress = point.name;
    this.startPoint = new maplibregl.LngLat(point.coordinates[0], point.coordinates[1]);
    this.showRecentStartPoints = false;
}

selectRecentEndPoint(point: {name: string; coordinates: [number, number]}): void {
    this.endAddress = point.name;
    this.endPoint = point.coordinates;
    this.showRecentEndPoints = false;
}

formatStepDuration(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)} Sek`;
  }
  return `${Math.round(seconds / 60)} Min`;
}

getStepIcon(type: string): string {
  const icons: {[key: string]: string} = {
    'turn-right': '↱',
    'turn-left': '↰',
    'turn-slight-right': '↱',
    'turn-slight-left': '↰',
    'turn-sharp-right': '⮲',
    'turn-sharp-left': '⮳',
    'uturn-right': '⮐',
    'uturn-left': '⮑',
    'straight': '↑',
    'roundabout': '🔄',
    'merge': '⮄',
    'fork': '⋔',
    'arrive': '🏁',
    'depart': '🚗'
  };
  return icons[type] || '↑';
}

getMainStreets(): string {
  if (!this.currentRoute || !this.currentRoute.legs) return '';
  
  const steps: Array<{ name?: string; distance?: number }> = this.currentRoute.legs[0].steps || [];
  const mainStreets = steps
    .filter((step: { name?: string; distance?: number }) => step?.name && (step?.distance ?? 0) > 100)  // Only major streets
    .map((step: { name?: string }) => step.name as string);
  
  // Return unique street names
  return [...new Set(mainStreets)]
    .slice(0, 3)  // Show only first 3 major streets
    .join(' → ');
}

formatStepDistance(distance: number): string {
  if (distance < 1000) {
    return `${Math.round(distance)}m`;
  }
  return `${(distance/1000).toFixed(1)}km`;
}

closeRoutingMode(): void {
  // Clear routing state
  this.clearRoute();
  
  // Reset UI state
  this.isRoutingMode = false;
  this.showRouteDetails = false;
  this.showRecentStartPoints = false;
  this.showRecentEndPoints = false;
  
  // Clear search and suggestions
  this.searchAddress = '';
  this.suggestions = [];
}
}