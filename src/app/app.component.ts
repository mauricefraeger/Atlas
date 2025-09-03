import { AfterViewInit, Component, OnInit } from '@angular/core';
import { MapService } from './services/map.service';
declare var bootstrap: any

/**
 * Root component of the app
 */
@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements AfterViewInit, OnInit {

  /**
   * Uses mapService to prepare the map view
   * @param mapService Service to interact with the map
   */
  constructor(private mapService: MapService) {
    mapService.prepare()
  }

  /**
   * Enables bootstrap tooltips for html elements
   */
  ngAfterViewInit(): void {
    document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(el => new bootstrap.Tooltip(el))
  }

  ngOnInit() {
    // Get URL parameters
    const params = new URLSearchParams(window.location.search);
    
    // Set map position if provided - aber erst nach Map-Erstellung
    this.mapService.map?.once('load', () => {
      const lng = parseFloat(params.get('lng') || '0');
      const lat = parseFloat(params.get('lat') || '0');
      const zoom = parseFloat(params.get('zoom') || '10');
      const basemapId = parseInt(params.get('basemap') || '0');

      // Set initial map state
      if (lng && lat) {
          this.mapService.map?.setCenter([lng, lat]);
      }
      if (zoom) {
          this.mapService.map?.setZoom(zoom);
      }
      if (basemapId) {
          this.mapService.activeBasemapIndex = basemapId;
      }

      // Restore layer states if provided
      const layerStates = params.get('layers');
      if (layerStates) {
          try {
              const states = JSON.parse(atob(layerStates));
              states.forEach((state: {id: string, visible: boolean}) => {
                  this.mapService.layerGroups.forEach(group => {
                      const layer = group.layers.find(l => l.name === state.id);
                      if (layer) {
                          layer.visible = state.visible;
                          this.mapService.map?.setLayoutProperty(
                              layer.name,
                              'visibility',
                              state.visible ? 'visible' : 'none'
                          );
                      }
                  });
              });
          } catch (e) {
              console.error('Error restoring layer states:', e);
          }
      }
    });
  }
}
