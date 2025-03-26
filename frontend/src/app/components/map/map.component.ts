import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { MapService } from 'src/app/services/map.service';
import { DrawingService } from 'src/app/services/drawing.service';
import * as maplibregl from 'maplibre-gl';
import { GridControl } from '../controls/grid.control';
import { GlobeControl } from '../controls/globe.control';  // Import the new control

@Component({
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.scss']
})
export class MapComponent implements OnInit {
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

  constructor(private mapService: MapService, private drawingService: DrawingService) {}

  ngOnInit(): void {
    if (!this.container.nativeElement) {
      console.error('Map-Container ist nicht definiert.');
      return;
    }
    
    // Nur Map erstellen, keine Controls hinzufügen
    this.mapService.createMap(this.container.nativeElement);
    
    // Warten bis die Map geladen ist
    this.mapService.map?.once('load', () => {
      // Controls nur einmal hinzufügen
      if (!this.mapService.controlsAdded) {
        this.addMapControls();
        this.mapService.controlsAdded = true;
      }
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
    this.mapService.map?.on('dblclick', (e) => this.onMapDoubleClick(e));

    // Update subscription to use drawingState$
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
  }

  toggleSearchMode(): void {
    this.isRoutingMode = false;
  }

  toggleRoutingMode(): void {
    this.isRoutingMode = true;
  }

  private addMapControls(): void {
    const map = this.mapService.map;
    if (!map) return;

    // Remove only navigation and grid controls, leave scale control
    const controlsToRemove = map._controls.filter(control => 
        control instanceof maplibregl.NavigationControl || 
        control instanceof GridControl
    );
    
    controlsToRemove.forEach(control => {
        map.removeControl(control);
    });

    // Add navigation control
    const navControl = new maplibregl.NavigationControl();
    map.addControl(navControl, 'bottom-right');

    // Add grid control
    const gridControl = new GridControl();
    map.addControl(gridControl, 'bottom-right');
    
    // Add 3D globe control
    const globeControl = new GlobeControl();
    map.addControl(globeControl, 'bottom-right');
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

  calculateRoute(): void {
    if (!this.startPoint || !this.endPoint) {
      alert('Bitte Start- und Endpunkt setzen!');
      return;
    }

    const startLng = this.startPoint.lng;
    const startLat = this.startPoint.lat;
    const [endLng, endLat] = this.endPoint;

    fetch(`http://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&alternatives=true&steps=true`)
      .then((res) => res.json())
      .then((data) => {
        if (!data.routes || data.routes.length === 0) {
          alert('Keine Routen gefunden.');
          return;
        }

        this.mapService.removeExistingRoutes();

        data.routes.forEach((route: any, index: number) => {
          const routeId = `route-${index}`;
          if (this.mapService.map) {
            this.mapService.map.addSource(routeId, {
              type: 'geojson',
              data: {
                type: 'Feature',
                geometry: route.geometry,
                properties: {},
              },
            });

            this.mapService.map.addLayer({
              id: routeId,
              type: 'line',
              source: routeId,
              layout: {
                'line-join': 'round',
                'line-cap': 'round',
              },
              paint: {
                'line-color': index === 0 ? '#0074D9' : '#FF5733',
                'line-width': index === 0 ? 5 : 3,
                'line-opacity': index === 0 ? 1 : 0.6,
              },
            });

            this.mapService.map.on('click', routeId, () => {
              this.highlightRoute(index);
              this.displayTurnByTurnInstructions(index);
            });

            this.mapService.map.on('mouseenter', routeId, () => {
              if (this.mapService.map) {
                this.mapService.map.getCanvas().style.cursor = 'pointer';
              }
              this.mapService.map?.setPaintProperty(routeId, 'line-width', 7);
            });

            this.mapService.map.on('mouseleave', routeId, () => {
              if (this.mapService.map) {
                this.mapService.map.getCanvas().style.cursor = '';
              }
              this.mapService.map?.setPaintProperty(routeId, 'line-width', index === 0 ? 5 : 3);
            });
          }
        });

        this.mapService.routes = data.routes;
        this.mapService.displayTurnByTurnInstructions(0);
      })
      .catch((error) => {
        console.error('Error fetching route:', error);
        alert('Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.');
      });
  }

  fetchSuggestions(input: string): Promise<any[]> {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(input)}`;
    return fetch(url)
      .then(response => response.json())
      .then(data => data.map((item: any) => ({
        display_name: item.display_name,
        lon: item.lon,
        lat: item.lat
      })));
  }

  highlightRoute(index: number): void {
    // Implement the logic to highlight the selected route
  }

  displayTurnByTurnInstructions(index: number): void {
    // Implement the logic to display turn-by-turn instructions
  }

  onCoordinateSystemChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.selectedCoordinateSystem = select.value;
    // Implement the logic to handle coordinate system change
  }

  toggleRoutingBox(): void {
    this.showRoutingBox = !this.showRoutingBox;
  }

  onMapClick(e: maplibregl.MapMouseEvent): void {
    if (!this.isDrawingRectangle) {
      this.removeRectangle();
    }
    
    if (!this.isDrawing) {
      this.removePolygon();
      return;
    }

    const coords = [e.lngLat.lng, e.lngLat.lat];
    this.polygonCoordinates.push(coords);

    // Show polygon from first point
    if (this.polygonCoordinates.length >= 1) {
      const tempCoords = [...this.polygonCoordinates];
      if (tempCoords.length > 1) {
        tempCoords.push(tempCoords[0]); // Close polygon
      }
      this.updatePolygonLayer(tempCoords);
    }
  }

  onMapDoubleClick(e: maplibregl.MapMouseEvent): void {
    if (this.isDrawing) {
      this.stopDrawing();
    }
  }

  updatePolygonLayer(coordinates: number[][] = this.polygonCoordinates): void {
    if (!this.mapService.map) return;

    const geojsonData = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [coordinates]
        },
        properties: {}
      }]
    } as GeoJSON.FeatureCollection;

    // Remove existing layers/source
    if (this.mapService.map.getLayer(`${this.polygonLayerId}-outline`)) {
      this.mapService.map.removeLayer(`${this.polygonLayerId}-outline`);
    }
    if (this.mapService.map.getLayer(this.polygonLayerId)) {
      this.mapService.map.removeLayer(this.polygonLayerId);
    }
    if (this.mapService.map.getSource(this.polygonSourceId)) {
      this.mapService.map.removeSource(this.polygonSourceId);
    }

    // Add new source and layers
    this.mapService.map.addSource(this.polygonSourceId, {
      type: 'geojson',
      data: geojsonData
    });

    this.mapService.map.addLayer({
      id: this.polygonLayerId,
      type: 'fill',
      source: this.polygonSourceId,
      paint: {
        'fill-color': '#0080ff',
        'fill-opacity': 0.3
      }
    });

    this.mapService.map.addLayer({
      id: `${this.polygonLayerId}-outline`,
      type: 'line',
      source: this.polygonSourceId,
      paint: {
        'line-color': '#0080ff',
        'line-width': 2
      }
    });
  }

  private removeRectangle(): void {
    if (this.mapService.map) {
      if (this.mapService.map.getLayer(`${this.rectangleLayerId}-outline`)) {
        this.mapService.map.removeLayer(`${this.rectangleLayerId}-outline`);
      }
      if (this.mapService.map.getLayer(this.rectangleLayerId)) {
        this.mapService.map.removeLayer(this.rectangleLayerId);
      }
      if (this.mapService.map.getSource(this.rectangleSourceId)) {
        this.mapService.map.removeSource(this.rectangleSourceId);
      }
    }
  }

  getPolygonGeoJSON(): GeoJSON.FeatureCollection<GeoJSON.Geometry> {
    return {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [this.polygonCoordinates]
        },
        properties: {}
      }]
    };
  }

  startDrawing(): void {
    this.isDrawing = true;
    this.polygonCoordinates = [];
    if (this.mapService.map) {
      this.mapService.map.getCanvas().style.cursor = 'crosshair';
      this.mapService.map.boxZoom.disable();
      this.mapService.map.dragPan.disable();
    }
  }

  stopDrawing(): void {
    this.isDrawing = false;
    if (this.mapService.map) {
      this.mapService.map.getCanvas().style.cursor = '';
      this.mapService.map.boxZoom.enable();
      this.mapService.map.dragPan.enable();
    }
  }

  removePolygon(): void {
    if (this.mapService.map) {
      if (this.mapService.map.getLayer(`${this.polygonLayerId}-outline`)) {
        this.mapService.map.removeLayer(`${this.polygonLayerId}-outline`);
      }
      if (this.mapService.map.getLayer(this.polygonLayerId)) {
        this.mapService.map.removeLayer(this.polygonLayerId);
      }
      if (this.mapService.map.getSource(this.polygonSourceId)) {
        this.mapService.map.removeSource(this.polygonSourceId);
      }
      this.polygonCoordinates = [];
    }
  }
}
