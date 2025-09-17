import { Component, ElementRef, OnInit, OnDestroy, ViewChild } from '@angular/core';
import { MapService } from 'src/app/services/map.service';
import { DrawingService } from 'src/app/services/drawing.service';
import * as maplibregl from 'maplibre-gl';
import { GlobeControl } from '../controls/globe.control';
import { DataService, UserUpdate } from 'src/app/services/data.service';
import { Subscription } from 'rxjs';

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

  // Pending save state für empfangene GeoJSON-Routen
  pendingRouteGeoJSON: any | null = null;
  pendingRouteSummary: any | null = null;
  pendingRouteMeta: { start?: [number,number]; end?: [number,number]; mode?: string } | null = null;
  showSaveRoutePrompt = false;

  // keep track of user updates + visibility
  private userUpdatesSub: Subscription | null = null;
  private visibleLayersSub: Subscription | null = null;
  private currentUserUpdates: UserUpdate[] = [];
  private currentVisibleIds: Set<string> = new Set();

  // map of created sources/layers for cleanup: key = update.id
  private userLayerRegistry = new Map<string, { sourceId: string; layerId: string }>();

  constructor(private mapService: MapService, private drawingService: DrawingService, private dataService: DataService) {}

  // Single onMapClick implementation
  private onMapClick(e: maplibregl.MapMouseEvent): void {
    if (this.isDrawing) {
      console.log('Map clicked at:', e.lngLat);
      return;
    }
    // other click handling is done in setupMapClickHandler()
  }

  ngOnInit(): void {
    console.log('=== MAP COMPONENT INIT START ===');
    console.log('Container element:', this.container);
    console.log('Container nativeElement:', this.container.nativeElement);

    if (!this.container.nativeElement) {
      console.error('Map-Container ist nicht definiert.');
      return;
    }

    this.mapService.createMap(this.container.nativeElement);

    // Remove automatically added controls after load
    this.mapService.map?.once('load', () => {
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

    // subscribe to user updates and visible layer ids so routes/layers persist and can be toggled
    this.userUpdatesSub = this.dataService.getUserUpdates().subscribe((updates) => {
      this.currentUserUpdates = updates || [];
      this.syncUserUpdateLayers();
    });

    this.visibleLayersSub = this.dataService.getVisibleLayerIds().subscribe((visible) => {
      this.currentVisibleIds = new Set(visible || []);
      this.syncUserUpdateLayers();
    });
  }

  ngOnDestroy(): void {
    this.userUpdatesSub?.unsubscribe();
    this.visibleLayersSub?.unsubscribe();
    // remove any created layers/sources
    this.userLayerRegistry.forEach((v, id) => this.removeUserLayer(id));
    this.userLayerRegistry.clear();
  }

  // Ensure map shows user updates that are marked visible, and removes those that are not.
  private syncUserUpdateLayers(): void {
    if (!this.mapService.map) return;
    const map = this.mapService.map;

    // add or update visible updates
    for (const update of this.currentUserUpdates) {
      const shouldBeVisible = this.currentVisibleIds.has(update.id);
      const hasLayer = this.userLayerRegistry.has(update.id);
      if (shouldBeVisible && !hasLayer) {
        this.createUserLayer(update);
      } else if (!shouldBeVisible && hasLayer) {
        this.removeUserLayer(update.id);
      } else if (shouldBeVisible && hasLayer) {
        // update source data if changed
        const entry = this.userLayerRegistry.get(update.id)!;
        const src: any = map.getSource(entry.sourceId);
        if (src && typeof src.setData === 'function') {
          try { src.setData(update.data); } catch (e) { /* ignore */ }
        }
      }
    }

    // remove registry entries for updates that no longer exist
    const existingIds = new Set(this.currentUserUpdates.map(u => u.id));
    for (const id of Array.from(this.userLayerRegistry.keys())) {
      if (!existingIds.has(id)) {
        this.removeUserLayer(id);
      }
    }
  }

  private createUserLayer(update: UserUpdate): void {
    if (!this.mapService.map) return;
    const map = this.mapService.map;
    const sourceId = `src-user-${update.id}`;
    const layerId = `layer-user-${update.id}`;

    // if source/layer already exist, register and return
    if (map.getSource(sourceId) || map.getLayer(layerId)) {
      this.userLayerRegistry.set(update.id, { sourceId, layerId });
      return;
    }

    // add source
    try {
      map.addSource(sourceId, { type: 'geojson', data: update.data });
    } catch (e) {
      console.warn('addSource failed', e);
      return;
    }

    // decide layer type from first feature (fallback to line)
    let layer: any = {
      id: layerId,
      source: sourceId,
      type: 'line',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#0074D9', 'line-width': 4, 'line-opacity': 0.9 }
    };

    try {
      const fc = update.data;
      const firstGeomType =
        fc && fc.type === 'FeatureCollection' && fc.features && fc.features[0] && fc.features[0].geometry
          ? fc.features[0].geometry.type
          : null;

      if (firstGeomType === 'Point' || firstGeomType === 'MultiPoint') {
        layer = {
          id: layerId,
          source: sourceId,
          type: 'circle',
          paint: { 'circle-radius': 6, 'circle-color': '#0074D9', 'circle-opacity': 0.95 }
        };
      } else if (firstGeomType === 'Polygon' || firstGeomType === 'MultiPolygon') {
        layer = {
          id: layerId,
          source: sourceId,
          type: 'fill',
          paint: { 'fill-color': '#0074D9', 'fill-opacity': 0.25 }
        };
      } else {
        // keep line as default
      }
    } catch (e) {
      // fallback to default line layer
    }

    try {
      map.addLayer(layer);
      this.userLayerRegistry.set(update.id, { sourceId, layerId });
    } catch (e) {
      console.error('addLayer failed', e);
      // cleanup source if layer creation failed
      try { if (map.getSource(sourceId)) map.removeSource(sourceId); } catch {}
    }
  }

  private removeUserLayer(updateId: string): void {
    if (!this.mapService.map) return;
    const reg = this.userLayerRegistry.get(updateId);
    if (!reg) return;
    try {
      if (this.mapService.map.getLayer(reg.layerId)) this.mapService.map.removeLayer(reg.layerId);
    } catch (e) { /* ignore */ }
    try {
      if (this.mapService.map.getSource(reg.sourceId)) this.mapService.map.removeSource(reg.sourceId);
    } catch (e) { /* ignore */ }
    this.userLayerRegistry.delete(updateId);
  }

  // Toggle visibility of user route layers (example for legacy user-route layers)
  toggleUserRouteVisibility(): void {
    if (!this.mapService.map) return;
    const visible = this.currentVisibleIds.has('user-routes');
    // These legacy layer ids may or may not exist; guard access
    try {
      if (this.mapService.map.getLayer('user-route-line')) {
        this.mapService.map.setLayoutProperty('user-route-line', 'visibility', visible ? 'none' : 'visible');
      }
      if (this.mapService.map.getLayer('user-route-shadow')) {
        this.mapService.map.setLayoutProperty('user-route-shadow', 'visibility', visible ? 'none' : 'visible');
      }
    } catch (e) { /* ignore */ }

    if (visible) this.currentVisibleIds.delete('user-routes'); else this.currentVisibleIds.add('user-routes');
    // Persist new visibility set
    if (typeof this.dataService.setVisibleLayerIds === 'function') {
      this.dataService.setVisibleLayerIds(Array.from(this.currentVisibleIds));
    }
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

    // MapLibre intern: controls stored on _controls; create copy to avoid mutation during iteration
    const allControls = ((map as any)._controls || []).slice();

    allControls.forEach((control: any) => {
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
    return fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json`)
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

    this.isRoutingMode = true;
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

        // build features and add to map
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
                  8,
                  index === 0 ? 6 : 4
                ],
                'line-opacity': 0.8
              }
            });

            // Add hover and click handlers for this route layer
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
        layers: ['route-line', 'route-line-shadow']
      });

      if (routeFeatures && routeFeatures.length > 0) {
        return;
      }

      // Check if we clicked on any GeoJSON features (points, lines, polygons)
      const geoJsonFeatures = this.mapService.map?.queryRenderedFeatures(e.point);

      if (geoJsonFeatures && geoJsonFeatures.length > 0) {
        const actualFeatures = geoJsonFeatures.filter(feature =>
          (feature.layer && typeof feature.layer.id === 'string') &&
          (feature.layer.id.includes('-point') ||
            feature.layer.id.includes('-line') ||
            feature.layer.id.includes('-polygon') ||
            feature.layer.id.includes('geojson'))
        );

        if (actualFeatures.length > 0) {
          this.handleGeoJSONFeatureClick(actualFeatures[0], e.point);
          return;
        }
      }

      // Only show location info for empty map areas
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
    // Extract feature properties
    const properties = feature.properties || {};
    const geometry = feature.geometry;

    // Create info content based on feature properties
    let infoContent = '<div class="feature-info">';
    infoContent += '<h4>Feature Information</h4>';
    infoContent += `<div class="info-row"><strong>Type:</strong> ${geometry.type}</div>`;

    Object.keys(properties).forEach(key => {
      if (properties[key] && key !== 'id' && key !== 'type') {
        const value = properties[key];
        const displayValue = typeof value === 'string' && value.length > 50
          ? value.substring(0, 50) + '...'
          : value;
        infoContent += `<div class="info-row"><strong>${this.formatPropertyName(key)}:</strong> ${displayValue}</div>`;
      }
    });

    infoContent += '</div>';

    if (this.mapService.map) {
      // Remove existing popups
      const existingPopups = document.querySelectorAll('.maplibregl-popup');
      existingPopups.forEach(popup => popup.remove());

      const popup = new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: '300px'
      })
        .setLngLat(this.getFeatureCenter(feature))
        .setHTML(infoContent)
        .addTo(this.mapService.map);

      this.showPointInfo = false;
      this.showRouteInfo = false;
    }
  }

  private getFeatureCenter(feature: any): [number, number] {
    const geometry = feature.geometry;

    switch (geometry.type) {
      case 'Point':
        return geometry.coordinates;
      case 'LineString':
        const coords = geometry.coordinates;
        const middleIndex = Math.floor(coords.length / 2);
        return coords[middleIndex];
      case 'Polygon':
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

  private formatPropertyName(key: string): string {
    return key
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, l => l.toUpperCase())
      .trim();
  }

  private setupGeoJSONHoverEffects(): void {
    if (!this.mapService.map) return;

    this.mapService.map.on('mousemove', (e) => {
      const features = this.mapService.map?.queryRenderedFeatures(e.point);
      const geoJsonFeatures = features?.filter(feature =>
        feature.layer && typeof feature.layer.id === 'string' &&
        (feature.layer.id.includes('-point') ||
          feature.layer.id.includes('-line') ||
          feature.layer.id.includes('-polygon') ||
          feature.layer.id.includes('geojson'))
      );

      if (geoJsonFeatures && geoJsonFeatures.length > 0) {
        this.mapService.map!.getCanvas().style.cursor = 'pointer';
      } else {
        this.mapService.map!.getCanvas().style.cursor = '';
      }
    });
  }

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
      .filter((step: { name?: string; distance?: number }) => step?.name && (step?.distance ?? 0) > 100)
      .map((step: { name?: string }) => step.name as string);

    return [...new Set(mainStreets)]
      .slice(0, 3)
      .join(' → ');
  }

  formatStepDistance(distance: number): string {
    if (distance < 1000) {
      return `${Math.round(distance)}m`;
    }
    return `${(distance/1000).toFixed(1)}km`;
  }

  closeRoutingMode(): void {
    this.clearRoute();

    this.isRoutingMode = false;
    this.showRouteDetails = false;
    this.showRecentStartPoints = false;
    this.showRecentEndPoints = false;

    this.searchAddress = '';
    this.suggestions = [];
  }

  // New handler — wird aufgerufen, wenn RoutingComponent eine Route anfordert
  onRouteRequested(evt: { start: [number,number], end: [number,number], mode: 'driving' | 'cycling' | 'walking' | string, geojson?: any, summary?: any }) {
    if (evt?.geojson) {
      this.pendingRouteGeoJSON = evt.geojson;
      this.pendingRouteSummary = evt.summary || null;
      this.pendingRouteMeta = { start: evt.start, end: evt.end, mode: evt.mode as string };
      this.showSaveRoutePrompt = true;
      return;
    }

    this.selectedMode = (evt.mode as any) || this.selectedMode;
    this.startCoords = evt.start;
    this.endPoint = evt.end;
    this.startPoint = new maplibregl.LngLat(evt.start[0], evt.start[1]);

    try {
      this.calculateRoute();
    } catch (e) {
      console.error('Fehler beim Starten der Routenberechnung:', e);
    }
  }

  // Save / Cancel handlers für das Prompt
  savePendingRoute(name?: string): void {
    if (!this.pendingRouteGeoJSON) return;
    const finalName = name || `Route ${new Date().toLocaleString()}`;
    try {
      this.dataService.addUserRouteFromGeoJSON(this.pendingRouteGeoJSON, finalName);
    } catch (e) {
      console.error('Konnte Route nicht speichern', e);
    }
    this.clearPendingRoutePrompt();
  }

  cancelPendingRoute(): void {
    this.clearPendingRoutePrompt();
  }

  private clearPendingRoutePrompt(): void {
    this.pendingRouteGeoJSON = null;
    this.pendingRouteSummary = null;
    this.pendingRouteMeta = null;
    this.showSaveRoutePrompt = false;
  }
}