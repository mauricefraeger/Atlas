import { Component, Input } from '@angular/core';
import { Layer, LayerGroup } from 'src/app/entities/layergroup';
import { MapService } from 'src/app/services/map.service';
import { DataService, UserUpdate } from 'src/app/services/data.service';
import saveAs from 'file-saver';
import { HttpClient } from '@angular/common/http';

/**
 * Component for layer menu tab,
 * used if selected basemap has no metadata for editor functionality
 */
@Component({
  selector: 'app-layer-editor',
  templateUrl: './layer-editor.component.html',
  styleUrls: ['./layer-editor.component.scss']
})
export class LayerEditorComponent {

  // New input: which subtab to render ('content' | 'add' | 'share')
  @Input() tab: 'content' | 'add' | 'share' | 'find' = 'content';

  importType: 'file' | 'url' = 'file';
  importUrl: string = '';
  urlError: string = '';

  /**
   * @ignore
   */
  constructor(
    public mapService: MapService,
    private dataService: DataService,
    private http: HttpClient
  ) { }

  /**
   * Shows or hides a group
   * @param group Group to show or hide
   */
  toggleGroup(group: LayerGroup) {
    this.mapService.toggleGroup(group)
  }

  /**
   * Shows or hides a layer
   * @param group Group of which layer is a child 
   * @param layer Layer to show or hide
   */
  toggleLayer(group: LayerGroup, layer: Layer) {
    this.mapService.toggleLayer(group, layer)
  }

  /**
   * Changes the color of a layer
   * @param layer Layer for which the color is changed
   * @param event HTML input event with new color
   */
  changeLayerColor(layer: Layer, event: any) {
    this.mapService.changeLayer(layer, 'color', event.target.value)
  }

  /**
   * Changes the opacity of a layer
   * @param layer Layer for which the opacity is changed
   * @param event HTML input event with new opacity
   */
  changeLayerOpacity(layer: Layer, event: any) {
    this.mapService.changeLayer(layer, 'opacity', parseFloat(event.target.value))
  }

  /**
   * Activates or deactivates extrusion for a layer
   * @param layer Layer of which the extrusion is changed
   */
  changeLayer3D(layer: Layer) {
    this.mapService.changeLayer(layer, '3d')
  }

  /**
   * Handler für File Upload - Integration mit DataService
   */
  async onFileSelected(event: any) {
    const file: File = event.target.files && event.target.files[0];
    if (!file) return;
    
    try {
      const text = await file.text();
      const geojson = JSON.parse(text);
      const baseName = file.name.replace(/\.[^/.]+$/, "");
      
      // Erstelle UserUpdate für DataService
      const userUpdate: UserUpdate = {
        id: this.generateId(),
        name: baseName,
        type: 'manual-upload',
        data: geojson,
        timestamp: new Date()
      };
      
      // Füge zu DataService hinzu (wird automatisch im DataMenu angezeigt)
      this.dataService.addUserUpdate(userUpdate);
      
      // Füge zur Karte hinzu
      this.mapService.addGeoJSONLayer(geojson, userUpdate.id);
      
      // Reset input
      event.target.value = '';
      
    } catch (e) {
      console.error('Fehler beim Einlesen der Datei', e);
    }
  }

  /**
   * Import GeoJSON von URL - Integration mit DataService
   */
  async importFromUrl() {
    if (!this.importUrl) return;
    
    this.urlError = '';
    
    try {
      new URL(this.importUrl); // URL validieren
      
      const geojson = await this.http.get(this.importUrl).toPromise();
      
      const url = new URL(this.importUrl);
      const baseName = url.pathname.split('/').pop()?.split('.')[0] || 'url-import';
      
      // Erstelle UserUpdate für DataService
      const userUpdate: UserUpdate = {
        id: this.generateId(),
        name: baseName + ' (URL)',
        type: 'manual-upload',
        data: geojson,
        timestamp: new Date(),
        query: this.importUrl // Speichere die URL als "Query"
      };
      
      // Füge zu DataService hinzu
      this.dataService.addUserUpdate(userUpdate);
      
      // Füge zur Karte hinzu
      this.mapService.addGeoJSONLayer(geojson, userUpdate.id);
      
      // Reset URL input
      this.importUrl = '';
      
    } catch (error) {
      console.error('Error importing GeoJSON from URL:', error);
      this.urlError = error instanceof Error ? error.message : 'Fehler beim Import der Daten';
    }
  }

  private generateId(): string {
    return 'upload_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Adds current center, pitch and bearing to active style and starts the download
   */
  downloadStyle() {
    let json = this.mapService.map?.getStyle()
    if (!json) return
    json.center = this.mapService.map?.getCenter().toArray().map(i => parseFloat(i.toFixed(4)))
    json.pitch = this.mapService.map?.getPitch()
    json.bearing = this.mapService.map?.getBearing()
    saveAs(new Blob([JSON.stringify(json)], { type: "application/json" }), "style_" + new Date().toLocaleTimeString() + ".json");
  }

  /**
   * Create sharing url depending on current config and host
   * @returns An URL with config
   */
  getShareURL() {
    return window.location.origin + window.location.pathname + '?config=' + this.mapService.getConfigurationBase64()
  }

  /**
   * Copy the sharable URL to clipboard
   */
  copyShareURL() {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(this.getShareURL())
    } else {
      let input = document.createElement('input')
      input.setAttribute('value', this.getShareURL())
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy');
      document.body.removeChild(input)
    }
  }
}
