import { Component, OnInit, OnDestroy } from '@angular/core';
import { MapService } from 'src/app/services/map.service';

/**
 * Component for controls menu tab
 */
@Component({
  selector: 'app-controls',
  templateUrl: './controls.component.html',
  styleUrls: ['./controls.component.scss']
})
export class ControlsComponent implements OnInit, OnDestroy {
  currentZoom: string = '0.0';
  isTerrainActive: boolean = false;

  /**
   * @ignore
   */
  constructor(public mapService: MapService) { }

  ngOnInit(): void {
    // Warte auf Map Load Event
    if (this.mapService.map) {
      this.setupZoomListener();
    } else {
      // Falls Map noch nicht geladen, warte darauf
      const checkMap = setInterval(() => {
        if (this.mapService.map) {
          this.setupZoomListener();
          clearInterval(checkMap);
        }
      }, 100);
    }
  }

  ngOnDestroy(): void {
    // Clean up event listeners if needed
  }

  private setupZoomListener(): void {
    if (this.mapService.map) {
      this.updateZoomLevel();
      this.mapService.map.on('zoom', () => this.updateZoomLevel());
      this.mapService.map.on('move', () => this.updateZoomLevel());
    }
  }

  private updateZoomLevel(): void {
    if (this.mapService.map) {
      this.currentZoom = this.mapService.map.getZoom().toFixed(1);
    }
  }

  zoomIn(): void {
    if (this.mapService.map) {
      this.mapService.map.zoomIn();
      console.log('Zoom In clicked');
    }
  }

  zoomOut(): void {
    if (this.mapService.map) {
      this.mapService.map.zoomOut();
      console.log('Zoom Out clicked');
    }
  }

  resetNorth(): void {
    if (this.mapService.map) {
      this.mapService.map.resetNorth();
      this.mapService.map.setBearing(0);
      console.log('Reset North clicked');
    }
  }

  toggleTerrain(): void {
    this.isTerrainActive = !this.isTerrainActive;
    console.log('Toggle Terrain clicked, active:', this.isTerrainActive);
    
    if (this.mapService.map) {
      const map = this.mapService.map;
      
      if (this.isTerrainActive) {
        try {
          if (!map.getSource('maptiler-terrain')) {
            map.addSource('maptiler-terrain', {
              type: 'raster-dem',
              url: 'https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=xgS5Nvm8USHqlWT2GNCM',
              tileSize: 512,
              maxzoom: 12
            });
          }
          
          map.setTerrain({ 
            'source': 'maptiler-terrain', 
            'exaggeration': 1.5 
          });
          
          map.easeTo({
            pitch: 60,
            bearing: 20,
            duration: 1500
          });
          
        } catch (error) {
          console.error('Terrain activation failed:', error);
        }
      } else {
        try {
          map.setTerrain(null);
        } catch (error) {
          console.warn('Terrain deactivation failed:', error);
        }
        
        map.easeTo({
          pitch: 0,
          bearing: 0,
          duration: 1500
        });
      }
    }
  }
}
