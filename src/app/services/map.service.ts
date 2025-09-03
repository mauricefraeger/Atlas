import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { share } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { Layer, LayerGroup } from '../entities/layergroup';
import { Basemap } from '../entities/basemap';
import { Configuration } from '../entities/configuration';
import {GlobeControl} from '../components/controls/globe.control';
import * as convert from 'color-convert';
import maplibregl from 'maplibre-gl';

/**
 * Service to interact with the map
 */
@Injectable({
  providedIn: 'root'
})
export class MapService {
  public uploadedSourceIds: Set<string> = new Set();
  public chatSourceIds: Set<string> = new Set();

  // FIX: erzwinge globale Map statt maplibre-gl.Map
  private chatLayerNames: globalThis.Map<string, string> = new globalThis.Map();

  // Flag ob map geladen
  private mapLoaded = false;

  /** Initial configuration to create the map */
  config: Configuration = new Configuration()
  /** Metadata for creating layergroups for supported basemaps */
  metaData?: Promise<any>
  /** Map object */
  map: maplibregl.Map | null = null;
  /** Indicates if map is in print mode */
  isInPrintMode: boolean = false
  /** Current brightness level of the map */
  brightness: number = 0
  /** Current saturation level of the map */
  saturation: number = 0
  /** All available basemaps */
  basemaps: Basemap[] = []
  /** Currently active basemap */
  activeBasemap?: Basemap
  /** Index of currently active basemap */
  activeBasemapIndex: number = 0
  /** All layergroups of active basemap */
  layerGroups: LayerGroup[] = []
  /** Current pitch level of the map */
  pitch: number = 0
  /** Current bearing of the map */
  bearing: number = 0
  /** Current zoom level of the map */
  zoom: number = 0
  /** Current longitude of the map */
  lon: number = 0
  /** Current latitude of the map */
  lat: number = 0
  /** Indicates if the routing box is visible */
  showRoutingBox: boolean = true;
  routes: any[] = []

  // new: observable to coordinate the "Daten" tab selection across components
  private dataTabSubject = new BehaviorSubject<'content' | 'add' | 'share' | 'find'>('content');
  dataTab$ = this.dataTabSubject.asObservable();

  setDataTab(tab: 'content' | 'add' | 'share' | 'find'): void {
    this.dataTabSubject.next(tab);
  }

  private layerToChatSubject = new Subject<{ sourceId: string; geojson: any }>();
  layerToChat$ = this.layerToChatSubject.asObservable();

  /**
   * @ignore
   */
  constructor(private http: HttpClient) { }

  enableMapInteraction() {
    if (this.map) {
      this.map.dragPan.enable();
      this.map.scrollZoom.enable();
      this.map.dragRotate.enable();
      this.map.touchZoomRotate.enable();
      this.map.touchPitch.enable();
      this.map.keyboard.enable();
      this.map.doubleClickZoom.enable();
    }
  }
  
  disableMapInteraction() {
    if (this.map) {
      this.map.dragPan.disable();
      this.map.scrollZoom.disable();
      this.map.dragRotate.disable();
      this.map.touchZoomRotate.disable();
      this.map.touchPitch.disable();
      this.map.keyboard.disable();
      this.map.doubleClickZoom.disable();
    }
  }
  /**
   * Prepares the service. Creates config, available basemaps and controls
   */
  prepare() {
    const path = new URLSearchParams(window.location.search)
    if (path.has('config')) {
      try {
        this.config = JSON.parse(atob(path.get('config') ?? "")) as Configuration

      } catch (error) {
        this.config = (environment.config as Configuration)
        console.log("Failed to load configuration")
      }
    } else {
      this.config = (environment.config as Configuration)
    }
    this.pitch = this.config.pitch
    this.bearing = this.config.bearing
    this.zoom = this.config.zoom
    this.lon = this.config.lon
    this.lat = this.config.lat

    this.brightness = this.config.brightness
    this.saturation = this.config.saturation
    this.activeBasemapIndex = this.config.styleID
    environment.basemaps.forEach((basemap: any) => this.basemaps.push(
      new Basemap(
        basemap.name,
        basemap.imgUrl,
        basemap.styling,
        basemap.topPlusBg,
        basemap.topPlusBgBehind ? basemap.topPlusBgBehind : '',
        basemap.useMetaData,
        basemap.isBeta
      ))
    )
    if (this.config.externalStyleURL !== '') {
      this.basemaps.push(
        new Basemap('external', '', this.config.externalStyleURL, false, '', false, false)
      )
      this.setActiveBasemap(this.basemaps[this.basemaps.length - 1],this.basemaps.length - 1)
    } else { 
      this.activeBasemap = this.basemaps[this.activeBasemapIndex]
    }
  }

  /**
   * Updates all layergroups for the selected basemap
   * @param meta Metadata to use for updating layergroups
   */
  updateLayerGroups(meta?: any) {
    if (!this.map || !this.mapLoaded) {
      return; // Karte noch nicht einsatzbereit
    }

    const isInternetSource = (source: string) => {
      if (!source) return false;
      return source.includes('overpass') ||
             source.includes('http') ||
             source.includes('wms') ||
             source.includes('external');
    };

    this.layerGroups = [];
    const basemapsGroup = new LayerGroup('Basemaps', [], true);
    const chatLayersGroup = new LayerGroup('Chat Layers', [], true);
    const userUploadsGroup = new LayerGroup('User Uploads', [], true);
    const internetLayersGroup = new LayerGroup('Internet Layers', [], true);

    if (this.activeBasemap?.useMetaData) {
      // Handle metadata-based layers (your existing metadata handling code)
      // ...existing metadata handling code...
      
      // Add the metadata groups to basemapsGroup
      this.layerGroups.forEach(group => {
        group.layers.forEach(layer => {
          basemapsGroup.layers.push(layer);
        });
      });
      
    } else {
      // Handle non-metadata layers
      const layers = this.map?.getStyle().layers ?? [];
      layers.forEach((layer, id) => {
        const sourceId = (layer as any).source;
        if (!sourceId) return;

        let newLayer = new Layer(layer.id, id, true, layer);

        const layerPaint = (layer as any)['paint'];
        const isSymbolLayer = newLayer.maplibreLayer.type === 'symbol';
        const colorProperty = (isSymbolLayer ? 'text' : layer.type) + "-color";
        const opacityProperty = (isSymbolLayer ? 'text' : layer.type) + "-opacity";
        newLayer.color = this.getHexColor(layerPaint && layerPaint[colorProperty] ? layerPaint[colorProperty] : '#000000');
        newLayer.opacity = layerPaint && parseFloat(layerPaint[opacityProperty]) ? parseFloat(layerPaint[opacityProperty]) : 1;
        newLayer.has3D = layer.type === 'fill-extrusion';
        newLayer.threeDimOff = (newLayer.has3D && layerPaint['fill-extrusion-height'] === 0);
        newLayer.visible = !(layer.hasOwnProperty('layout') && layer.layout?.visibility === 'none');

        // Falls Chat-Layer: Anzeige-Namen ersetzen (entferne Suffix -point/-line/-polygon)
        if (this.chatSourceIds.has(sourceId)) {
          const baseId = sourceId;
          const friendly = this.chatLayerNames.get(baseId) || baseId;
          // Gruppierte Darstellung: jedem der drei Layer denselben freundlichen Namen geben (optional Suffix)
          if (layer.id.endsWith('-point')) newLayer.name = friendly + ' (Punkte)';
          else if (layer.id.endsWith('-line')) newLayer.name = friendly + ' (Linien)';
          else if (layer.id.endsWith('-polygon')) newLayer.name = friendly + ' (Flächen)';
          else newLayer.name = friendly;
          chatLayersGroup.layers.push(newLayer);
          if (newLayer.visible) chatLayersGroup.visible = true;
          return; // WICHTIG: nicht weiter klassifizieren
        }

        if (this.uploadedSourceIds.has(sourceId)) {
          userUploadsGroup.layers.push(newLayer);
          if (newLayer.visible) userUploadsGroup.visible = true;
        } else if (isInternetSource(sourceId)) {
          internetLayersGroup.layers.push(newLayer);
          if (newLayer.visible) internetLayersGroup.visible = true;
        } else {
          basemapsGroup.layers.push(newLayer);
          if (newLayer.visible) basemapsGroup.visible = true;
        }
      });
    }

    if (chatLayersGroup.layers.length > 0) {
      this.layerGroups.push(chatLayersGroup);
    }
    if (userUploadsGroup.layers.length > 0) {
      this.layerGroups.push(userUploadsGroup);
    }
    if (internetLayersGroup.layers.length > 0) {
      this.layerGroups.push(internetLayersGroup);
    }
    if (basemapsGroup.layers.length > 0) {
      this.layerGroups.push(basemapsGroup);
    }
  }

  /**
   * Reads current map configuration and creates a new configuration as base64 string
   * @returns Map configuration as base64 string
   */
  getConfigurationBase64() {
    const config = new Configuration()
    config.styleID = this.activeBasemapIndex
    config.externalStyleURL = this.basemaps.find(bm => bm.name === 'external')?.styling ?? ''
    config.zoom = this.zoom
    config.lon = this.lon
    config.lat = this.lat
    config.pitch = this.pitch
    config.bearing = this.bearing
    config.saturation = this.saturation
    config.brightness = this.brightness

    return btoa(JSON.stringify(config))
  }


  removeExistingRoutes(): void {
    if (!this.map) return;
    
    // Remove all route layers and sources
    const layers = this.map.getStyle().layers;
    layers?.forEach(layer => {
      if (layer.id.includes('route-') || layer.id.includes('marker-')) {
        this.map?.removeLayer(layer.id);
      }
    });

    // Remove sources
    const sources = Object.keys(this.map.getStyle().sources);
    sources.forEach(source => {
      if (source.includes('route-')) {
        this.map?.removeSource(source);
      }
    });
    
    this.routes = [];
  }

  displayTurnByTurnInstructions(index: number): void {
    const route = this.routes[index];
    // Implement the logic to display turn-by-turn instructions
  }
  /**
   * Creates a map in the provided container element. Sets listener for map values and uses config to hide or change layers.
   * @param container
   */
  createMap(container: HTMLElement) {
    console.log('=== MAP SERVICE CREATE MAP START ===');
    console.log('Existing map:', this.map);
    
    // Verhindere Doppelinitialisierung
    if (this.map) {
      console.log('Map already exists, skipping creation');
      return;
    }
    
    console.log('Container element:', container);
    console.log('Active basemap:', this.activeBasemap);
    
    if (!container) {
      console.error('Container ist null oder undefined!');
      return;
    }

    try {
      this.map = new maplibregl.Map({
        container,
        style: this.basemaps[this.activeBasemapIndex].styling,
        pitch: this.pitch,
        bearing: this.bearing,
        zoom: this.zoom,
        preserveDrawingBuffer: true,
        center: [this.lon, this.lat],
        maxZoom: 19,
        maxPitch: 85
      });

      this.map.on('load', () => {
        this.mapLoaded = true;
        // Erst jetzt Layer-Gruppen initialisieren
        this.updateLayerGroups();
      });
    } catch (e) {
      console.error('Map init error', e);
    }
    
    console.log('=== MAP SERVICE CREATE MAP END ===');
  }

  /**
   * Shows or hides a layergroup
   * @param group Group to show or hide
   * @param subgroup If provided, shows or hides subgroup instead of group
   */
  toggleGroup(group: LayerGroup, subgroup?: LayerGroup) {
    if (this.activeBasemap?.useMetaData) {
      if (subgroup) {
        subgroup.visible = !subgroup.visible
        if (subgroup.visible) {
          group.visible = true
        } else {
          group.visible = (group.subgroups.find(s => s.visible) !== undefined)
        }
        subgroup.layers.forEach(layer => {
          layer.visible = subgroup.visible
          this.map?.setLayoutProperty(layer.name, "visibility", layer.visible ? "visible" : "none")
        })
      } else {
        group.visible = !group.visible
        group.subgroups.forEach(sub => {
          sub.visible = group.visible
          sub.layers.forEach(layer => {
            layer.visible = sub.visible
            this.map?.setLayoutProperty(layer.name, "visibility", layer.visible ? "visible" : "none")

          })
        })
      }
    } else {
      group.visible = !group.visible
      group.layers.forEach(layer => {
        layer.visible = group.visible
        this.map?.setLayoutProperty(layer.name, "visibility", layer.visible ? "visible" : "none")
      })
    }
  }

  /**
   * Shows or hides a layer
   * @param group Group of which the layer is a child
   * @param layer Layer to show or hide
   */
  toggleLayer(group: LayerGroup, layer: Layer) {
    layer.visible = !layer.visible
    if (layer.visible) {
      group.visible = true
    } else {
      group.visible = (group.layers.find(l => l.visible) !== undefined)
    }
    this.map?.setLayoutProperty(layer.name, "visibility", layer.visible ? "visible" : "none")

  }

  /**
   * Changes properties for a group
   * @param group Group for which a property is changed
   * @param property Specifies what to change for the group
   * @param metaType Type of the group
   * @param value New value for property
   */
  changeSubgroup(group: LayerGroup, property: 'color' | 'opacity' | '3d', metaType: 'fill' | 'symbol' | 'line' | 'circle', value?: any) {
    group.changed = true
    if (property === '3d') {
      group.threeDimOff = !group.threeDimOff
      group.layers.forEach(layer => {
        layer.threeDimOff = group.threeDimOff
        if (layer.threeDimOff) {
          this.map?.setPaintProperty(layer.name, 'fill-extrusion-height', 0)
        } else {
          this.map?.setPaintProperty(layer.name, 'fill-extrusion-height', ["case", ["has", "hoehe"], ["get", "hoehe"], ["has", "height"], ["get", "height"], 6])
        }
      })
    } else {
      let isColor = property === 'color'
      switch (metaType) {
        case 'fill':
          isColor ? group.fillColor = value : group.fillOpacity = value
          break
        case 'circle':
          isColor ? group.circleColor = value : group.circleOpacity = value
          break
        case 'line':
          isColor ? group.lineColor = value : group.lineOpacity = value
          break
        case 'symbol':
          isColor ? group.symbolColor = value : group.symbolOpacity = value
          break
      }
      group.layers.filter(s => s.metaType === metaType).forEach(layer => {
        isColor ? layer.color = value : layer.opacity = value
        this.map?.setPaintProperty(layer.name, (layer.maplibreLayer.type === 'symbol' ? 'text' : layer.maplibreLayer.type) + '-' + property, value)
      })
    }
  }

  /**
   * Changes properties for a layer
   * @param layer Layer for which a property is changed
   * @param property Specifies what to change for the layer
   * @param value New value for property
   */
  changeLayer(layer: Layer, property: 'color' | 'opacity' | '3d', value?: any) {
    layer.changed = true
    switch (property) {
      case 'color':
        layer.color = value
        this.map?.setPaintProperty(layer.name, (layer.maplibreLayer.type === 'symbol' ? 'text' : layer.maplibreLayer.type) + '-color', layer.color)
        break
      case 'opacity':
        layer.opacity = value
        this.map?.setPaintProperty(layer.name, (layer.maplibreLayer.type === 'symbol' ? 'text' : layer.maplibreLayer.type) + '-opacity', layer.opacity)
        break
      case '3d':
        layer.threeDimOff = !layer.threeDimOff
        if (layer.threeDimOff) {
          this.map?.setPaintProperty(layer.name, 'fill-extrusion-height', 0)
        } else {
          this.map?.setPaintProperty(layer.name, 'fill-extrusion-height', ["case", ["has", "hoehe"], ["get", "hoehe"], ["has", "height"], ["get", "height"], 6])
        }
    }
  }

  /**
   * Sets the active basemap for the map
   * @param basemap New basemap
   * @param index Index of the basemap
   */
  setActiveBasemap(basemap: Basemap, index: number) {
    console.log("INDEX: ", index);
    this.activeBasemap = basemap;
    this.activeBasemapIndex = index;
    this.saturation = 0;
    this.brightness = 0;
    
    // Store if 3D was enabled before style change
    const was3DModeEnabled = this.map?.getTerrain() !== null;
    
    this.map?.setStyle(basemap.styling, { diff: true });
    this.map?.once('styledata', () => {
      this.addBackground();
      
      // Restore terrain if it was active
      if (was3DModeEnabled) {
        // Find the GlobeControl and reapply terrain
        const globeControl = this.map?._controls.find(
          ctrl => ctrl instanceof GlobeControl
        ) as GlobeControl | undefined;
        
        if (globeControl) {
          globeControl.setupTerrainSource();
          this.map?.setTerrain({
            source: 'terrain-source',
            exaggeration: 1.5
          });
        }
      }
      
      if (this.activeBasemap?.useMetaData) {
        this.getMetaData().then(meta => this.updateLayerGroups(meta));
      } else {
        this.updateLayerGroups();
      }
    });
  }

  /**
   * Gets the metadata file
   * @returns The metadata
   */
  getMetaData() {
    if (!this.metaData) {
      this.metaData = this.metaData = this.http.get(environment.metaDataURL).pipe(share()).toPromise()
    }
    return this.metaData
  }

  /**
   * Changes the saturation and brightness of the map
   * @param saturationDelta Change for the saturation
   * @param brightnessDelta Change for the brightness
   */
  changeHSL(saturationDelta: number, brightnessDelta: number) {
    this.saturation += saturationDelta
    this.brightness += brightnessDelta
    const style = this.map!.getStyle()
    for (const layerA of style.layers!) {
      const layer = (layerA as any)
      if (layer.type !== 'raster') {
        const colorType = (layer.type === 'symbol') ? 'text-color' : layer.type + '-color';
        if (layer.paint === undefined) {
          layer.paint = {};
        }
        if (layer.paint[colorType] === undefined) {
          layer.paint[colorType] = 'hsl(0,0%,0%)';
        } else if (!Array.isArray(layer.paint[colorType])) {
          const color = layer.paint[colorType];
          let convertColor = [300, 0, 60];
          if (color.search !== undefined) {
            if (color.search(/^rgb/) === 0) {
              let colorArray = color.substring(color.search(/\(/) + 1, color.length - 1)
                .replace(/ /g, '')
                .split(',');
              let alpha = 1;
              if (color.search(/^rgba/) === 0) {
                alpha = colorArray.pop();
              }
              colorArray = [
                parseInt(colorArray[0], 10),
                parseInt(colorArray[1], 10),
                parseInt(colorArray[2], 10)
              ];
              convertColor = convert.rgb.hsl(colorArray);
              convertColor[1] += saturationDelta;
              convertColor[2] += brightnessDelta;
              layer.paint[colorType] = 'hsla(' + convertColor[0] + ',' + convertColor[1] + '%,' + convertColor[2] + '%,' + alpha + ')';
            } else if (color.search(/^#/) === 0) {
              convertColor = convert.hex.hsl(color.substring(1));
              convertColor[1] += saturationDelta;
              convertColor[2] += brightnessDelta;
              layer.paint[colorType] = 'hsl(' + convertColor[0] + ',' + convertColor[1] + '%,' + convertColor[2] + '%)';
            } else if (color.search(/^hsl/) === 0) {
              let colorArray = color.substring(color.search(/\(/) + 1, color.length - 1)
                .replace(/ /g, '')
                .split(',');
              let alpha = 1;
              if (color.search(/^hsla/) === 0) {
                alpha = colorArray.pop();
              }
              colorArray = [
                parseInt(colorArray[0], 10),
                parseInt(colorArray[1].substring(0, colorArray[1].length - 1), 10) + saturationDelta,
                parseInt(colorArray[2].substring(0, colorArray[2].length - 1), 10) + brightnessDelta
              ];
              layer.paint[colorType] = 'hsla(' + colorArray[0] + ',' + colorArray[1] + '%,' + colorArray[2] + '%,' + alpha + ')';
            }
          }
        }
      }
    }
    this.map!.setStyle(style)
  }

  /**
   * Sets the map in print mode. Activates/Deactivates interaction, popups and controls
   * @param enable True to activate print mode, false to deactive
   */
  setupPrintMode(enable: boolean) {
    this.isInPrintMode = enable
    if (enable) {
      this.map?.dragRotate.disable();
      this.map?.touchZoomRotate.disableRotation();
      this.map?.touchPitch.disable()
    } else {
      this.map?.dragRotate.enable();
      this.map?.touchZoomRotate.enableRotation();
      this.map?.touchPitch.enable()
    }
    let popup = document.querySelector(".maplibregl-popup") as HTMLElement
    if (popup) {
      popup.style.visibility = enable ? 'hidden' : 'visible';
    }
    (document.querySelector(".maplibregl-ctrl-top-left") as HTMLElement).style.visibility = enable ? 'hidden' : 'visible';
    (document.querySelector(".maplibregl-ctrl-top-right") as HTMLElement).style.visibility = enable ? 'hidden' : 'visible';
    (document.querySelector(".maplibregl-ctrl-bottom-left") as HTMLElement).style.visibility = enable ? 'hidden' : 'visible';
    (document.querySelector(".maplibregl-ctrl-bottom-right") as HTMLElement).style.visibility = enable ? 'hidden' : 'visible';
    (document.querySelector('.print-overlay') as HTMLElement).style.visibility = enable ? 'visible' : 'hidden';
  }

  /**
   * Gets the current center of the map
   * @returns Current center coordinates as {lng, lat} object
   */
  getCenter(): { lng: number; lat: number } {
    return { lng: this.lon, lat: this.lat };
  }

  /**
   * Adds a marker to the map
   * @param coordinates Coordinates where to place the marker
   * @param label Label for the marker
   * @param color Color of the marker
   */
  addMarker(coordinates: [number, number], label: string, color: string) {
    const markerElement = document.createElement('div');
    markerElement.className = 'marker';
    markerElement.style.backgroundColor = color;
    
    new maplibregl.Marker(markerElement)
      .setLngLat(coordinates)
      .setPopup(new maplibregl.Popup().setText(label))
      .addTo(this.map!);
  }

  /**
   * Adds a route to the map
   * @param coordinates Array of coordinates that make up the route
   * @param routeId Unique identifier for the route
   * @param color Color of the route
   */
  addRoute(coordinates: [number, number][], routeId: string, color: string) {
    const source = {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: coordinates
        }
      }
    };

    this.map?.addSource('route-' + routeId, source as any);
    this.map?.addLayer({
      id: 'route-' + routeId,
      type: 'line',
      source: 'route-' + routeId,
      layout: {
        'line-join': 'round',
        'line-cap': 'round'
      },
      paint: {
        'line-color': color,
        'line-width': 8
      }
    });
  }

  /**
   * Adds the background layer to the map
   */
  private addBackground() {
    if (!this.map?.getLayer('background')) {
      this.map?.addLayer({
        id: 'background',
        type: 'background',
        paint: {
          'background-color': '#ffffff'
        }
      }, 'water');
    }
  }

  // Fix für getHexColor Methode
  getHexColor(color: string): string {
    if (!color) return '#000000';
    
    let values: number[] = [];
    if (color.toString().startsWith('rgb')) {
      const matches = color.match(/\d+/g);
      if (matches) {
        values = matches.map(Number);
        const r = values[0].toString(16).padStart(2, '0');
        const g = values[1].toString(16).padStart(2, '0');
        const b = values[2].toString(16).padStart(2, '0');
        return `#${r}${g}${b}`;
      }
    }
    return color;
  }

  /**
   * Fügt ein hochgeladenes GeoJSON zur Karte hinzu
   * @param geojson GeoJSON-Daten
   * @param baseName Basis-Name für die Layer
   */
  addUserGeoJSON(geojson: any, baseName: string) {
    if (!this.map) return;

    // Quelle hinzufügen
    this.map.addSource(baseName, {
      type: 'geojson',
      data: geojson
    });

    // Merken, dass dies eine User-Upload-Quelle ist
    this.uploadedSourceIds.add(baseName);

    // Layer für verschiedene Geometrietypen hinzufügen
    if (this.hasGeometryType(geojson, 'Point')) {
      this.map.addLayer({
        id: `${baseName}-point`,
        type: 'circle',
        source: baseName,
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 6,
          'circle-color': '#ff0000',
          'circle-opacity': 0.7
        }
      });
    }

    if (this.hasGeometryType(geojson, 'LineString')) {
      this.map.addLayer({
        id: `${baseName}-line`,
        type: 'line',
        source: baseName,
        filter: ['==', '$type', 'LineString'],
        paint: {
          'line-color': '#0000ff',
          'line-width': 2,
          'line-opacity': 0.7
        }
      });
    }

    if (this.hasGeometryType(geojson, 'Polygon')) {
      this.map.addLayer({
        id: `${baseName}-polygon`,
        type: 'fill',
        source: baseName,
        filter: ['==', '$type', 'Polygon'],
        paint: {
          'fill-color': '#00ff00',
          'fill-opacity': 0.5
        }
      });
    }

    // Update layer groups so the "Inhalt" list shows the new layer immediately
    this.updateLayerGroups();
    // Zoom to the added GeoJSON for better UX
    this.fitBoundsToGeoJSON(geojson);
  }
  
  /**
   * Fügt ein GeoJSON zur Karte hinzu (für externe Quellen wie Overpass)
   * @param geojson GeoJSON-Daten
   * @param layerId Quell-ID
   */
  addGeoJSONLayer(geojson: any, layerId: string): void {
    console.log('addGeoJSONLayer aufgerufen mit ID:', layerId);
    console.log('GeoJSON data:', geojson);

    if (!this.map || !geojson) {
      console.error('Map oder GeoJSON fehlt');
      return;
    }

    // Entferne existierenden Layer falls vorhanden
    this.removeGeoJSONLayer(layerId);
    
    console.log('Füge Source hinzu:', layerId);

    try {
      // Füge die GeoJSON Source hinzu
      this.map.addSource(layerId, {
        type: 'geojson',
        data: geojson
      });

      // Erstelle Layer für verschiedene Geometrie-Typen
      // Points
      this.map.addLayer({
        id: layerId + '-point',
        type: 'circle',
        source: layerId,
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 8,
          'circle-color': '#3388ff',
          'circle-opacity': 1,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff'
        }
      });

      // Lines
      this.map.addLayer({
        id: layerId + '-line',
        type: 'line',
        source: layerId,
        filter: ['==', '$type', 'LineString'],
        paint: {
          'line-color': '#3388ff',
          'line-width': 3,
          'line-opacity': 1
        }
      });

      // Polygons
      this.map.addLayer({
        id: layerId + '-polygon',
        type: 'fill',
        source: layerId,
        filter: ['==', '$type', 'Polygon'],
        paint: {
          'fill-color': '#3388ff',
          'fill-opacity': 0.6,
          'fill-outline-color': '#ffffff'
        }
      });

      console.log('Layer erfolgreich hinzugefügt:', layerId);
      
      // Update layer groups
      this.updateLayerGroups();
      
    } catch (error) {
      console.error('Fehler beim Hinzufügen des Layers:', error);
      throw error;
    }
  }

  removeGeoJSONLayer(layerId: string): void {
    if (!this.map) return;

    const layerTypes = ['-point', '-line', '-polygon'];
    
    layerTypes.forEach(type => {
      const fullLayerId = layerId + type;
      if (this.map?.getLayer(fullLayerId)) {
        this.map.removeLayer(fullLayerId);
      }
    });
    
    if (this.map.getSource(layerId)) {
      this.map.removeSource(layerId);
    }
  }

  /**
   * Passt die Kartengrenzen an ein GeoJSON an
   * @param geojson GeoJSON-Daten
   */
  fitBoundsToGeoJSON(geojson: any) {
    if (!this.map) return;

    // Bounds aus GeoJSON berechnen
    const bounds = this.calculateBounds(geojson);
    if (!bounds) return;

    // Karte an Bounds anpassen
    this.map.fitBounds(bounds, {
      padding: 50,
      maxZoom: 16
    });
  }

  /**
   * Hilfsfunktion: Prüft ob ein GeoJSON einen bestimmten Geometrietyp enthält
   */
  private hasGeometryType(geojson: any, type: string): boolean {
    if (geojson.type === 'Feature') {
      return geojson.geometry.type === type;
    }
    if (geojson.type === 'FeatureCollection') {
      return geojson.features.some((f: any) => f.geometry.type === type);
    }
    return false;
  }

  /**
   * Hilfsfunktion: Berechnet Bounds eines GeoJSON
   */
  private calculateBounds(geojson: any): [number, number, number, number] | null {
    let bounds: [number, number, number, number] | null = null;

    const updateBounds = (coords: number[]) => {
      if (!bounds) {
        bounds = [coords[0], coords[1], coords[0], coords[1]];
      } else {
        bounds[0] = Math.min(bounds[0], coords[0]);
        bounds[1] = Math.min(bounds[1], coords[1]);
        bounds[2] = Math.max(bounds[2], coords[0]);
        bounds[3] = Math.max(bounds[3], coords[1]);
      }
    };

    const processCoordinates = (coords: any[], depth: number) => {
      if (depth === 1) {
        updateBounds(coords);
      } else {
        coords.forEach(c => processCoordinates(c, depth - 1));
      }
    };

    if (geojson.type === 'Feature') {
      const geom = geojson.geometry;
      switch (geom.type) {
        case 'Point':
          processCoordinates(geom.coordinates, 1);
          break;
        case 'LineString':
          processCoordinates(geom.coordinates, 2);
          break;
        case 'Polygon':
          processCoordinates(geom.coordinates, 3);
          break;
      }
    } else if (geojson.type === 'FeatureCollection') {
      geojson.features.forEach((f: any) => {
        const subBounds = this.calculateBounds(f);
        if (subBounds) {
          if (!bounds) {
            bounds = subBounds;
          } else {
            bounds[0] = Math.min(bounds[0], subBounds[0]);
            bounds[1] = Math.min(bounds[1], subBounds[1]);
            bounds[2] = Math.max(bounds[2], subBounds[2]);
            bounds[3] = Math.max(bounds[3], subBounds[3]);
          }
        }
      });
    }

    return bounds;
  }

  getSourceData(sourceId: string): any | null {
    try {
      // maplibre/mapbox stores the data under source._data in many builds
      const src = (this.map && (this.map.getSource as any)) ? (this.map.getSource(sourceId) as any) : null;
      if (src && src._data) return src._data;
      // fallback: if you keep an internal registry, return that
      // @ts-ignore
      if ((this as any).sourcesData && (this as any).sourcesData[sourceId]) return (this as any).sourcesData[sourceId];
      return null;
    } catch (e) {
      return null;
    }
  }

  /**
   * Request that a layer be sent to the chat. UI (Inhalt) calls this.
   */
  requestSendLayerToChat(sourceId: string) {
    const data = this.getSourceData(sourceId);
    if (!data) return;
    this.layerToChatSubject.next({ sourceId, geojson: data });
  }

  flyTo(coordinates: [number, number], zoom: number = 10): void {
    if (this.map) {
      this.map.flyTo({
        center: [coordinates[1], coordinates[0]], // Leaflet erwartet [lon, lat]
        zoom: zoom,
        essential: true
      });
    }
  }

  isChatLayer(baseId: string): boolean {
    return this.chatSourceIds.has(baseId);
  }

  updateChatLayerDisplayName(baseId: string, newName: string) {
    if (this.chatSourceIds.has(baseId)) {
      this.chatLayerNames.set(baseId, newName);
      this.updateLayerGroups();
    }
  }

  addChatGeoJSONLayer(geojson: any, baseId: string, displayName: string) {
    console.log('[MapService] Adding chat GeoJSON layer:', { baseId, displayName });
    
    // Füge GeoJSON-Layer normal hinzu (ohne Chat-Markierung)
    this.addGeoJSONLayer(geojson, baseId);
    
    // NICHT mehr updateLayerGroups() aufrufen für Chat-Layer
    console.log('[MapService] Chat layer added as regular GeoJSON layer');
  }

  // Optional: Utility falls du Namen brauchst (Debug)
  getChatLayerDisplayName(id: string): string | undefined {
    return this.chatLayerNames.get(id);
  }
}
