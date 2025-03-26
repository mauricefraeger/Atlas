import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import * as maplibregl from 'maplibre-gl';

@Injectable({
  providedIn: 'root'
})
export class DrawingService {
  public isDrawingBbox = false;
  private aspectRatio: number = 1;

  private drawingState = new Subject<boolean>();
  drawingState$ = this.drawingState.asObservable();

  private polygonGeoJSON = new Subject<GeoJSON.FeatureCollection>();
  polygonGeoJSON$ = this.polygonGeoJSON.asObservable();

  private currentMap: maplibregl.Map | null = null;
  private start: maplibregl.LngLat | null = null;
  private bboxLayerId = 'bbox-layer';
  private bboxSourceId = 'bbox-source';
  private draw: any; // Map drawing tool for advanced features

  constructor() {
    // Remove the click handler from constructor as we'll set it in setMap
  }

  setMap(map: maplibregl.Map) {
    this.currentMap = map;
    // Add click handler to map
    this.currentMap.on('click', (e) => {
      // Check if we clicked on the bbox
      const features = this.currentMap?.queryRenderedFeatures(e.point, {
        layers: [this.bboxLayerId]
      }) || [];
      
      // Only remove if click was outside the bbox
      if (features.length === 0 && !this.isDrawingBbox) {
        this.removeBoundingBox();
      }
    });
  }

  setAspectRatio(ratio: number): void {
    this.aspectRatio = ratio;
  }

  startBboxDrawing(aspectRatio?: number) {
    if (!this.currentMap) return;
    
    // Bestehende Box entfernen bevor neue gezeichnet wird
    this.removeBoundingBox();
    
    // Zustand zurücksetzen
    this.start = null;
    this.isDrawingBbox = true;
    this.drawingState.next(true);
    
    this.currentMap.dragPan.disable();
    this.currentMap.doubleClickZoom.disable();
    this.currentMap.boxZoom.disable();
    
    this.currentMap.getCanvas().style.cursor = 'crosshair';
    
    // Event Listener hinzufügen
    this.currentMap.on('mousedown', this.onMouseDown);
    this.currentMap.on('mousemove', this.onMouseMove);
    this.currentMap.on('mouseup', this.onMouseUp);
  }

  stopBboxDrawing() {
    if (!this.currentMap) return;
    
    this.isDrawingBbox = false;
    this.drawingState.next(false);
    this.start = null; // Reset start point
    
    // Event Listener entfernen
    this.currentMap.dragPan.enable();
    this.currentMap.doubleClickZoom.enable();
    this.currentMap.boxZoom.enable();
    
    this.currentMap.getCanvas().style.cursor = '';
    
    this.currentMap.off('mousedown', this.onMouseDown);
    this.currentMap.off('mousemove', this.onMouseMove);
    this.currentMap.off('mouseup', this.onMouseUp);
    
    // Explizit die vorherige Box entfernen
    this.removeBoundingBox();
  }

  private onMouseDown = (e: maplibregl.MapMouseEvent) => {
    if (!this.isDrawingBbox) return;
    this.start = e.lngLat;
    this.removeBoundingBox();
  };

  private onMouseMove = (e: maplibregl.MapMouseEvent) => {
    if (!this.isDrawingBbox || !this.start || !this.currentMap) return;
    this.updateBoundingBox(this.start, e.lngLat);
  };

  private onMouseUp = (e: maplibregl.MapMouseEvent) => {
    if (!this.isDrawingBbox || !this.start) return;
    const bounds = this.getBoundingBoxCoords(this.start, e.lngLat);
    const bbox = [bounds.west, bounds.south, bounds.east, bounds.north];
    const geojson = this.createBBoxGeoJSON(bbox);
    this.polygonGeoJSON.next(geojson);
    // Don't remove the box after drawing
    this.isDrawingBbox = false;
    this.drawingState.next(false);
    this.start = null;
    
    // Re-enable map controls
    if (this.currentMap) {
      this.currentMap.dragPan.enable();
      this.currentMap.doubleClickZoom.enable();
      this.currentMap.boxZoom.enable();
      this.currentMap.getCanvas().style.cursor = '';
      
      // Remove event listeners
      this.currentMap.off('mousedown', this.onMouseDown);
      this.currentMap.off('mousemove', this.onMouseMove);
      this.currentMap.off('mouseup', this.onMouseUp);
    }
    
    e.preventDefault();
  };

  removeBoundingBox() {
    if (!this.currentMap) return;
    if (this.currentMap.getLayer(this.bboxLayerId)) {
      this.currentMap.removeLayer(this.bboxLayerId);
    }
    if (this.currentMap.getSource(this.bboxSourceId)) {
      this.currentMap.removeSource(this.bboxSourceId);
    }
  }

  private getBoundingBoxCoords(start: maplibregl.LngLat, end: maplibregl.LngLat) {
    return {
      north: Math.max(start.lat, end.lat),
      south: Math.min(start.lat, end.lat),
      east: Math.max(start.lng, end.lng),
      west: Math.min(start.lng, end.lng)
    };
  }

  private createBBoxGeoJSON(bbox: number[]): GeoJSON.FeatureCollection<GeoJSON.Geometry> {
    return {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [bbox[0], bbox[1]],
            [bbox[2], bbox[1]],
            [bbox[2], bbox[3]],
            [bbox[0], bbox[3]],
            [bbox[0], bbox[1]]
          ]]
        }
      }]
    };
  }

  private updateBoundingBox(start: maplibregl.LngLat, current: maplibregl.LngLat) {
    if (!this.currentMap) return;
    
    const bounds = this.getBoundingBoxCoords(start, current);
    const bbox = [bounds.west, bounds.south, bounds.east, bounds.north];
    const geojson = this.createBBoxGeoJSON(bbox);

    if (!this.currentMap.getSource(this.bboxSourceId)) {
      this.currentMap.addSource(this.bboxSourceId, {
        type: 'geojson',
        data: geojson
      });
    } else {
      const source = this.currentMap.getSource(this.bboxSourceId) as maplibregl.GeoJSONSource;
      source.setData(geojson);
    }

    if (!this.currentMap.getLayer(this.bboxLayerId)) {
      this.currentMap.addLayer({
        id: this.bboxLayerId,
        type: 'fill',
        source: this.bboxSourceId,
        paint: {
          'fill-color': '#0080ff',
          'fill-opacity': 0.5
        }
      });
    }
  }

  public hideDrawing(): void {
    if (this.currentMap) {
        // Hide drawing and bbox layers
        const layers = ['drawing', 'bbox'];
        layers.forEach(prefix => {
            this.currentMap?.getStyle()?.layers
                .filter(layer => layer.id.includes(prefix))
                .forEach(layer => {
                    this.currentMap!.setLayoutProperty(layer.id, 'visibility', 'none');
                });
        });
    }
  }

  public showDrawing(): void {
    if (this.currentMap) {
        // Show drawing and bbox layers
        const style = this.currentMap.getStyle();
        if (!style) return;
        
        const layers = ['drawing', 'bbox'];
        layers.forEach(prefix => {
            style.layers
                .filter(layer => layer.id.includes(prefix))
                .forEach(layer => {
                    this.currentMap!.setLayoutProperty(layer.id, 'visibility', 'visible');
                });
        });
    }
  }

  public isDrawingVisible(): boolean {
    if (!this.currentMap) return false;
    
    const drawingLayer = this.currentMap.getStyle().layers
        .find(layer => layer.id.includes('drawing') || layer.id.includes('bbox'));
    
    return drawingLayer ? 
        this.currentMap.getLayoutProperty(drawingLayer.id, 'visibility') !== 'none' : 
        false;
  }

  public cleanup() {
    this.stopBboxDrawing();
    this.removeBoundingBox();
    this.start = null;
    this.isDrawingBbox = false;
    this.drawingState.next(false);
  }

  /**
   * Setzt alle Zeichnungen zurück
   */
  public resetDrawing(): void {
    // Entfernen der gezeichneten Features
    if (this.draw) {
        const featureIds = this.draw.getAll().features.map((f: GeoJSON.Feature) => f.id);
        featureIds.forEach((id: string | number) => this.draw.delete(id));
    }
  }

  /**
   * Aktiviert das Zeichnen von Bounding Boxen
   */
  public enableBboxDrawing(): void {
    if (this.draw) {
        this.draw.changeMode('draw_rectangle');
    }
  }
}