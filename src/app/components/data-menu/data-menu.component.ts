import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { DataService, UserUpdate } from '../../services/data.service';
import { MapService } from '../../services/map.service';

@Component({
  selector: 'app-data-menu',
  templateUrl: './data-menu.component.html',
  styleUrls: ['./data-menu.component.scss']
})
export class DataMenuComponent implements OnInit, OnDestroy {
  userUpdates: UserUpdate[] = [];
  editingNameId: string | null = null;
  editingNameValue: string = '';
  visibleLayers: Set<string> = new Set();

  // Debounce-Timer für Änderungen
  private colorChangeTimer: any = null;
  private opacityChangeTimer: any = null;

  constructor(
    private dataService: DataService,
    public mapService: MapService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.dataService.getUserUpdates().subscribe(updates => {
      this.userUpdates = updates;
      this.cdr.detectChanges();
    });

    this.dataService.getVisibleLayerIds().subscribe(visibleSet => {
      this.visibleLayers = visibleSet;
      this.userUpdates.forEach(update => {
        this.syncMapLayerVisibility(update.id, this.visibleLayers.has(update.id));
      });
      this.cdr.detectChanges();
    });
  }

  ngOnDestroy(): void {
    // Cleanup Timer
    if (this.colorChangeTimer) {
      clearTimeout(this.colorChangeTimer);
    }
    if (this.opacityChangeTimer) {
      clearTimeout(this.opacityChangeTimer);
    }
  }

  downloadUpdate(update: UserUpdate): void {
    this.dataService.downloadUserUpdate(update);
  }

  removeUpdate(id: string): void {
    if (confirm('Datensatz wirklich löschen?')) {
      this.dataService.removeUserUpdate(id);
      this.mapService.removeGeoJSONLayer(id);
    }
  }

  trackByUpdateId(index: number, update: UserUpdate): string {
    return update.id;
  }

  // TrackBy-Funktionen für Layer-Groups
  trackByGroupId(index: number, group: any): string {
    return group.uuid;
  }

  trackByLayerId(index: number, layer: any): string {
    return layer.uuid;
  }

  showOnMap(update: UserUpdate): void {
    if (!this.isLayerVisible(update.id)) {
      this.toggleLayerVisibility(update.id);
    }
    
    if (this.mapService.fitBoundsToGeoJSON && update.data) {
      this.mapService.fitBoundsToGeoJSON(update.data);
    }
  }

  getFeatureCount(geoJsonData: any): number {
    if (geoJsonData && geoJsonData.features) {
      return geoJsonData.features.length;
    }
    return 0;
  }

  isLayerVisible(layerId: string): boolean {
    return this.visibleLayers.has(layerId);
  }

  toggleLayerVisibility(layerId: string): void {
    this.dataService.toggleLayerVisibility(layerId);
  }

  private syncMapLayerVisibility(layerId: string, isVisible: boolean): void {
    const layerTypes = ['-point', '-line', '-polygon'];
    layerTypes.forEach(type => {
      const fullLayerId = layerId + type;
      if (this.mapService.map?.getLayer(fullLayerId)) {
        this.mapService.map.setLayoutProperty(fullLayerId, 'visibility', isVisible ? 'visible' : 'none');
      }
    });
  }

  // === METHODEN FÜR BENUTZERDEFINIERTE LAYER (UserUpdates) ===
  
  getUserLayerColor(layerId: string): string {
    if (!layerId || !this.mapService.map) {
      return '#3388ff';
    }

    try {
      const defaultColor = '#3388ff';
      const layer = this.mapService.map.getLayer(layerId + '-point') ||
                    this.mapService.map.getLayer(layerId + '-line') ||
                    this.mapService.map.getLayer(layerId + '-polygon');
      
      if (!layer) {
        return defaultColor;
      }

      let color;
      if (layer.type === 'circle') {
        color = this.mapService.map.getPaintProperty(layerId + '-point', 'circle-color');
      } else if (layer.type === 'line') {
        color = this.mapService.map.getPaintProperty(layerId + '-line', 'line-color');
      } else if (layer.type === 'fill') {
        color = this.mapService.map.getPaintProperty(layerId + '-polygon', 'fill-color');
      }

      return (color as string) || defaultColor;
    } catch (error) {
      return '#3388ff';
    }
  }

  getUserLayerOpacity(layerId: string): number {
    if (!layerId || !this.mapService.map) {
      return 0.8;
    }

    try {
      const defaultOpacity = 0.8;
      const layer = this.mapService.map.getLayer(layerId + '-point') ||
                    this.mapService.map.getLayer(layerId + '-line') ||
                    this.mapService.map.getLayer(layerId + '-polygon');
      
      if (!layer) {
        return defaultOpacity;
      }

      let opacity;
      if (layer.type === 'circle') {
        opacity = this.mapService.map.getPaintProperty(layerId + '-point', 'circle-opacity');
      } else if (layer.type === 'line') {
        opacity = this.mapService.map.getPaintProperty(layerId + '-line', 'line-opacity');
      } else if (layer.type === 'fill') {
        opacity = this.mapService.map.getPaintProperty(layerId + '-polygon', 'fill-opacity');
      }

      return (opacity as number) || defaultOpacity;
    } catch (error) {
      return 0.8;
    }
  }

  changeUserLayerColor(layerId: string, event: any): void {
    if (!layerId || !this.mapService.map || !event?.target?.value) {
      return;
    }

    try {
      const color = event.target.value;
      const pointLayer = this.mapService.map.getLayer(layerId + '-point');
      const lineLayer = this.mapService.map.getLayer(layerId + '-line');
      const polygonLayer = this.mapService.map.getLayer(layerId + '-polygon');

      if (pointLayer) {
        this.mapService.map.setPaintProperty(layerId + '-point', 'circle-color', color);
      }
      if (lineLayer) {
        this.mapService.map.setPaintProperty(layerId + '-line', 'line-color', color);
      }
      if (polygonLayer) {
        this.mapService.map.setPaintProperty(layerId + '-polygon', 'fill-color', color);
      }
    } catch (error) {
      console.error('Error changing user layer color:', error);
    }
  }

  changeUserLayerOpacity(layerId: string, event: any): void {
    if (!layerId || !this.mapService.map || !event?.target?.value) {
      return;
    }

    try {
      const opacity = parseFloat(event.target.value);
      const pointLayer = this.mapService.map.getLayer(layerId + '-point');
      const lineLayer = this.mapService.map.getLayer(layerId + '-line');
      const polygonLayer = this.mapService.map.getLayer(layerId + '-polygon');

      if (pointLayer) {
        this.mapService.map.setPaintProperty(layerId + '-point', 'circle-opacity', opacity);
      }
      if (lineLayer) {
        this.mapService.map.setPaintProperty(layerId + '-line', 'line-opacity', opacity);
      }
      if (polygonLayer) {
        this.mapService.map.setPaintProperty(layerId + '-polygon', 'fill-opacity', opacity);
      }
    } catch (error) {
      console.error('Error changing user layer opacity:', error);
    }
  }

  layerHas3D(layerId: string): boolean {
    return false; // 3D-Features deaktiviert für UserLayers
  }

  getLayer3DState(layerId: string): boolean {
    return false;
  }

  changeUserLayer3D(layerId: string): void {
    // Placeholder - noch nicht implementiert für UserLayers
  }

  // === METHODEN FÜR BASEMAP-LAYER ===

  /**
   * Shows or hides a group (aus Layer-Editor übernommen)
   */
  toggleGroup(group: any): void {
    this.mapService.toggleGroup(group);
  }

  /**
   * Shows or hides a layer (aus Layer-Editor übernommen)
   */
  toggleLayer(group: any, layer: any): void {
    this.mapService.toggleLayer(group, layer);
  }

  /**
   * Changes the color of a basemap layer (aus Layer-Editor übernommen)
   */
  changeLayerColor(layer: any, event: any): void {
    this.mapService.changeLayer(layer, 'color', event.target.value);
  }

  /**
   * Changes the opacity of a basemap layer (aus Layer-Editor übernommen)
   */
  changeLayerOpacity(layer: any, event: any): void {
    this.mapService.changeLayer(layer, 'opacity', parseFloat(event.target.value));
  }

  /**
   * Activates or deactivates extrusion for a basemap layer (aus Layer-Editor übernommen)
   */
  changeLayer3D(layer: any): void {
    this.mapService.changeLayer(layer, '3d');
  }

  /**
   * Gibt das passende Icon für einen Layer-Typ zurück
   */
  getLayerIcon(layer: any): string {
    if (!layer.maplibreLayer) return 'bi bi-question-circle text-muted';
    
    switch (layer.maplibreLayer.type) {
      case 'circle':
        return 'bi bi-circle text-primary';
      case 'line':
        return 'bi bi-bezier text-warning';
      case 'fill':
        return 'bi bi-pentagon text-info';
      case 'fill-extrusion':
        return 'bi bi-box text-purple';
      case 'symbol':
        return 'bi bi-fonts text-success';
      case 'raster':
        return 'bi bi-grid text-secondary';
      case 'heatmap':
        return 'bi bi-thermometer-half text-danger';
      case 'background':
        return 'bi bi-square-fill text-dark';
      default:
        return 'bi bi-layers text-muted';
    }
  }

  /**
   * Gibt den deutschen Namen für einen Layer-Typ zurück
   */
  getLayerTypeName(type: string): string {
    const typeNames: {[key: string]: string} = {
      'circle': 'Punkte',
      'line': 'Linien', 
      'fill': 'Flächen',
      'fill-extrusion': '3D-Flächen',
      'symbol': 'Symbole',
      'raster': 'Raster',
      'heatmap': 'Heatmap',
      'background': 'Hintergrund',
      'hillshade': 'Schummerung'
    };
    
    return typeNames[type] || type;
  }

  // === NAME EDITING ===

  isEditingName(updateId: string): boolean {
    return this.editingNameId === updateId;
  }

  startEditName(update: UserUpdate): void {
    this.editingNameId = update.id;
    this.editingNameValue = update.name || '';
    setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>('input#edit-' + update.id);
      el?.focus();
    });
  }

  saveLayerName(updateId: string): void {
    if (this.editingNameValue.trim()) {
      this.dataService.updateLayerName(updateId, this.editingNameValue.trim());
    }
    this.cancelEditName();
  }

  cancelEditName(): void {
    this.editingNameId = null;
    this.editingNameValue = '';
  }
}
