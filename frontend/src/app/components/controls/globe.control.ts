import * as maplibregl from 'maplibre-gl';

export class GlobeControl implements maplibregl.IControl {
  private container?: HTMLElement;
  private map?: maplibregl.Map;
  private button?: HTMLButtonElement;
  private is3DMode: boolean = false;
  private terrainSourceId: string = 'terrain-source';
  private atmosphereLayerId: string = 'atmosphere-layer';

  constructor() {}

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;
    this.container = document.createElement('div');
    this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    
    this.button = document.createElement('button');
    this.button.className = 'maplibregl-ctrl-terrain';
    this.button.type = 'button'; // Set type directly instead of setAttribute
    this.button.title = 'Toggle 3D Terrain';
    this.button.setAttribute('aria-label', 'Toggle 3D Terrain');
    
    // Add a mountain icon element explicitly
    const iconElement = document.createElement('span');
    iconElement.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 21h-20l4-8 3 4 5-8 8 12z" />
      </svg>
    `;
    iconElement.style.display = 'flex';
    iconElement.style.alignItems = 'center';
    iconElement.style.justifyContent = 'center';
    iconElement.style.width = '100%';
    iconElement.style.height = '100%';
    
    this.button.appendChild(iconElement);
    
    this.button.addEventListener('click', () => {
      this.toggle3DView();
    });
    
    this.container.appendChild(this.button);
    this.setupTerrainSource();
    
    return this.container;
  }

  onRemove(): void {
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.map = undefined;
  }

  private toggle3DView(): void {
    if (!this.map) return;
    
    this.is3DMode = !this.is3DMode;
    
    if (this.is3DMode) {
      this.enable3DMode();
      this.button?.classList.add('active');
    } else {
      this.disable3DMode();
      this.button?.classList.remove('active');
    }
  }

  public setupTerrainSource(): void {
    if (!this.map) return;
    
    // Add terrain source if it doesn't exist
    if (!this.map.getSource(this.terrainSourceId)) {
      try {
        this.map.addSource(this.terrainSourceId, {
          type: 'raster-dem',
          url: 'https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=ilF7e6KPtrXikZN22Uya',
          tileSize: 256
        });
        console.log('Terrain source added successfully');
      } catch (error) {
        console.error('Failed to add terrain source:', error);
      }
    }
  }

  private enable3DMode(): void {
    if (!this.map) return;
    
    // Make sure the terrain source exists
    this.setupTerrainSource();
    
    // Set terrain if supported
    try {
      this.map.setTerrain({
        source: this.terrainSourceId,
        exaggeration: 1.5
      });
      console.log('Terrain set successfully');
    } catch (error) {
      console.error('Failed to set terrain (may not be supported in this version):', error);
    }
    
    // Instead of sky (which might not be supported), add a blue atmosphere layer
    try {
      if (!this.map.getLayer(this.atmosphereLayerId)) {
        this.map.addLayer({
          id: this.atmosphereLayerId,
          type: 'background',
          paint: {
            'background-color': '#87CEEB',
            'background-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              0, 0.8,
              22, 0.2
            ]
          }
        }, this.map.getStyle().layers[0].id); // Add as first layer
        console.log('Atmosphere background layer added');
      }
    } catch (error) {
      console.error('Failed to add atmosphere layer:', error);
    }
    
    // Animate to 3D view
    this.map.easeTo({
      pitch: 70,
      bearing: -30,
      duration: 1500
    });
  }

  private disable3DMode(): void {
    if (!this.map) return;
    
    // Remove terrain if supported
    try {
      this.map.setTerrain(null);
      console.log('Terrain removed successfully');
    } catch (error) {
      console.error('Failed to remove terrain:', error);
    }
    
    // Remove atmosphere layer
    if (this.map.getLayer(this.atmosphereLayerId)) {
      this.map.removeLayer(this.atmosphereLayerId);
      console.log('Atmosphere layer removed');
    }
    
    // Restore previous style if it exists
    const previousStyle = this.map.getCanvasContainer().getAttribute('data-previous-style');
    if (previousStyle && previousStyle !== '') {
      try {
        const center = this.map.getCenter();
        const zoom = this.map.getZoom();
        
        this.map.setStyle(previousStyle);
        
        // After style loads, restore view
        this.map.once('style.load', () => {
          this.map?.jumpTo({
            center: center,
            zoom: zoom
          });
        });
        console.log('Previous style restored:', previousStyle);
      } catch (error) {
        console.error('Failed to restore previous style:', error);
      }
    }
    
    // Reset view
    this.map.easeTo({
      pitch: 0,
      bearing: 0,
      duration: 1000
    });
  }
}