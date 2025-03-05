import { Component, OnInit, OnDestroy } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { SmartRoutingService } from '../../services/smartrouting.service';
import { MapService } from 'src/app/services/map.service';
import maplibregl from 'maplibre-gl';


@Component({
  selector: 'app-smartrouting',
  templateUrl: './smartrouting.component.html',
  styleUrls: ['./smartrouting.component.scss']
})
export class SmartRoutingComponent implements OnInit, OnDestroy {
  routeForm: FormGroup;
  isLoading = false;
  isSettingStart = false;
  isSettingEnd = false;

  constructor(
    private fb: FormBuilder,
    private routingService: SmartRoutingService,
    private mapService: MapService
  ) {
    this.routeForm = this.fb.group({
      start_point: ['Frauenberger Straße 250, Euskirchen'],
      way_point: [''],
      end_point: ['Kirchheimer Straße, Kirchheim'],
      max_weight: [40000],
      max_height: [350],
      max_width: [280]
    });
  }

  async ngOnInit() {
    if (this.mapService.map) {
      this.mapService.map.on('load', async () => {
        const map = this.mapService.map;
        if (!map) return;
        
        // Load all restriction images
        const heightImage = await map.loadImage('assets/regulatory--height-limit--g1.png');
        const weightImage = await map.loadImage('assets/regulatory--weight-limit--g1.png');
        const widthImage = await map.loadImage('assets/regulatory--length-limit--g1.png');
        
        // Add images to map
        if (heightImage) map.addImage('height-icon', heightImage.data);
        if (weightImage) map.addImage('weight-icon', weightImage.data);
        if (widthImage) map.addImage('width-icon', widthImage.data);
      });

      // Map click listener hinzufügen
      this.mapService.map.on('click', this.handleMapClick);
      // Neuen mousemove Event Listener hinzufügen
      this.mapService.map.on('mousemove', this.handleMapMove);
    }
  }

  ngOnDestroy() {
    // Cleanup
    if (this.mapService.map) {
      this.mapService.map.off('click', this.handleMapClick);
      this.mapService.map.off('mousemove', this.handleMapMove);
    }
  }

  async onSubmit() {
    if (this.routeForm.valid) {
      this.isLoading = true;
      try {
        const response = await this.routingService.updateRoute(this.routeForm.value).toPromise();
        this.updateMapDisplay(response);
      } catch (error) {
        console.error('Error:', error);
        alert('Failed to update route');
      } finally {
        this.isLoading = false;
      }
    }
  }

  private updateMapDisplay(response: any) {
    if (!response || !this.mapService.map) return;

    // Clear existing layers and sources
    if (this.mapService.map.getLayer('detected-points-layer')) {
        this.mapService.map.removeLayer('detected-points-layer');
    }
    if (this.mapService.map.getLayer('detected-points-labels')) {
        this.mapService.map.removeLayer('detected-points-labels');
    }
    if (this.mapService.map.getSource('detected-points')) {
        this.mapService.map.removeSource('detected-points');
    }

    this.mapService.removeExistingRoutes();

    // Keep existing marker code...
    if (response.location_start) {
        this.mapService.addMarker(response.location_start, "Start", "#2ECC40");
    }
    if (response.location_end) {
        this.mapService.addMarker(response.location_end, "Ziel", "#0074D9");
    }
    if (response.way_point) {
        this.mapService.addMarker(response.way_point, "Zwischenstopp", "#FF69B4");
    }

    // Debug log show_objects
    console.log('Show objects:', response.show_object);

    // Convert show_objects to GeoJSON with correct coordinate order
 // Inside updateMapDisplay function
if (response.show_object && response.show_object.length > 0) {
  console.log('Raw backend objects:', response.show_object);
  
  const pointFeatures: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: response.show_object.map((coords: any) => {
          // Extract clean type without colon
          const cleanType = coords[2].replace(': ', '');
          
          return {
              type: 'Feature',
              geometry: {
                  type: 'Point',
                  coordinates: [coords[1], coords[0]]
              },
              properties: {
                  type: cleanType,
                  value: coords[3] || '',
                  title: `${cleanType}: ${coords[3] || ''}`
              }
          };
      })
  };

  console.log('Processed GeoJSON:', pointFeatures);

  this.mapService.map.addSource('detected-points', {
      type: 'geojson',
      data: pointFeatures
  });

  this.mapService.map.addLayer({
    id: 'detected-points-layer',
    type: 'symbol',
    source: 'detected-points',
    layout: {
        'icon-image': [
            'match',
            ['get', 'type'],
            'Gewicht', 'weight-icon',
            'Höhe', 'height-icon',
            'Breite', 'width-icon',
            'height-icon' // default
        ],
        'icon-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          10, 0.5,    // zoom level 10 -> size 0.5
          13, 1,      // zoom level 13 -> size 1
          16, 1.5,    // zoom level 16 -> size 1.5
          19, 2       // zoom level 19 -> size 2
      ],
      'icon-allow-overlap': true
  }
});

// Add hover effect
let popup: maplibregl.Popup | null = null;

// Hover functionality
this.mapService.map.on('mouseenter', 'detected-points-layer', (e) => {
    this.mapService.map!.getCanvas().style.cursor = 'pointer';
    
    const geometry = e.features![0].geometry;
    const coordinates: [number, number] = (geometry as GeoJSON.Point).coordinates.slice() as [number, number];
    const properties = e.features![0].properties;
    
    // Create hover popup
    popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: 'hover-popup'
    })
    .setLngLat(coordinates)
    .setHTML(`${properties['type']}: ${properties['value']}`)
    .addTo(this.mapService.map!);
});

// Remove hover popup
this.mapService.map.on('mouseleave', 'detected-points-layer', () => {
    this.mapService.map!.getCanvas().style.cursor = '';
    if (popup) {
        popup.remove();
        popup = null;
    }
});

// Click functionality for persistent popup
this.mapService.map.on('click', 'detected-points-layer', (e) => {
    const coordinates = (e.features![0].geometry as GeoJSON.Point).coordinates.slice() as [number, number];
    const properties = e.features![0].properties;
    
    new maplibregl.Popup({
        closeButton: true,
        className: 'click-popup'
    })
    .setLngLat(coordinates)
    .setHTML(`
        <h4>${properties['type']}</h4>
        <p>Wert: ${properties['value']}</p>
    `)
    .addTo(this.mapService.map!);
});

// Keep existing route display code...
if (response.main) {
  this.mapService.addRoute(response.main, "main-route", "#0074D9");
}

if (response.alt) {
  this.mapService.addRoute(response.alt, "alt-route", "#2ECC40");
}

    // Fix bounds calculation with swapped coordinates
    const bounds = new maplibregl.LngLatBounds()
      .extend([response.location_start[1], response.location_start[0]])
      .extend([response.location_end[1], response.location_end[0]]);
    
    if (response.way_point) {
      bounds.extend([response.way_point[1], response.way_point[0]]);
    }

    this.mapService.map.fitBounds(bounds, { 
      padding: 50,
      maxZoom: 15 
    });
  }

  // Bestehenden Code beibehalten...

  // Separate GeoJSON Collections für blockierte und angezeigte Objekte
  if (response.blocked_objects?.length > 0 || response.show_objects?.length > 0) {
    const features = [];
    
    // Verarbeite blockierte Objekte
    if (response.blocked_objects) {
      features.push(...response.blocked_objects.map((obj: any) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [obj[1], obj[0]] // Koordinaten tauschen
        },
        properties: {
          type: obj[2].replace(': ', ''),
          value: obj[3] || '',
          isBlocked: true
        }
      })));
    }

    // Verarbeite angezeigte Objekte
    if (response.show_objects) {
      features.push(...response.show_objects.map((obj: any) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [obj[1], obj[0]] // Koordinaten tauschen
        },
        properties: {
          type: obj[2].replace(': ', ''),
          value: obj[3] || '',
          isBlocked: false
        }
      })));
    }

    // Füge GeoJSON Source hinzu
    this.mapService.map.addSource('restriction-points', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: features
      }
    });

    // Füge Layer für Symbole hinzu
    this.mapService.map.addLayer({
      id: 'restriction-points-layer',
      type: 'symbol',
      source: 'restriction-points',
      layout: {
        'icon-image': [
          'match',
          ['get', 'type'],
          'Gewicht', 'weight-icon',
          'Höhe', 'height-icon',
          'Breite', 'width-icon',
          'height-icon' // default
        ],
        'icon-size': 1,
        'icon-allow-overlap': true
      },
      paint: {
        // Blockierte Objekte rot einfärben
        'icon-color': [
          'case',
          ['get', 'isBlocked'], '#ff0000',
          '#000000'
        ],
        'icon-opacity': [
          'case',
          ['get', 'isBlocked'], 1,
          0.7
        ]
      }
    });
  }

  // Popup-Logik für Objektinformationen
  this.setupPopups('restriction-points-layer');
}

private setupPopups(layerId: string) {
  let popup: maplibregl.Popup | null = null;

  this.mapService.map?.on('mouseenter', layerId, (e) => {
    const coordinates = (e.features![0].geometry as any).coordinates.slice();
    const properties = e.features![0].properties;
    
    popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      className: properties['isBlocked'] ? 'blocked-popup' : 'info-popup'
    })
    .setLngLat(coordinates)
    .setHTML(`
      <h4>${properties['type']}</h4>
      <p>Wert: ${properties['value']}</p>
      ${properties['isBlocked'] ? '<p class="blocked-warning">Blockiert Route</p>' : ''}
    `)
    .addTo(this.mapService.map!);
  });

  this.mapService.map?.on('mouseleave', layerId, () => {
    popup?.remove();
  });
}

setStartPoint() {
  this.isSettingStart = true;
  this.isSettingEnd = false;
  this.mapService.map!.getCanvas().style.cursor = 'crosshair';
}

setEndPoint() {
  this.isSettingEnd = true;
  this.isSettingStart = false;
  this.mapService.map!.getCanvas().style.cursor = 'crosshair';
}

// Map Click Handler
handleMapClick = (e: maplibregl.MapMouseEvent) => {
  if (!this.isSettingStart && !this.isSettingEnd) return;

  const [lng, lat] = e.lngLat.toArray();
  
  if (this.isSettingStart) {
    this.routeForm.patchValue({ start_point: `${lat},${lng}` });
    this.isSettingStart = false;
    // Marker für Startpunkt hinzufügen
    this.mapService.addMarker([lat, lng], "Start", "#2ECC40");
  } else if (this.isSettingEnd) {
    this.routeForm.patchValue({ end_point: `${lat},${lng}` });
    this.isSettingEnd = false;
    // Marker für Endpunkt hinzufügen
    this.mapService.addMarker([lat, lng], "Ziel", "#0074D9");
  }

  this.mapService.map!.getCanvas().style.cursor = '';
}

// Map Move Handler
handleMapMove = (e: maplibregl.MapMouseEvent) => {
  if (this.isSettingStart || this.isSettingEnd) {
    this.mapService.map!.getCanvas().style.cursor = 'crosshair';
  } else {
    this.mapService.map!.getCanvas().style.cursor = '';
  }
}
}