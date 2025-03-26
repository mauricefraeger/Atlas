// First Part - Imports & Interfaces
import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { MapService } from 'src/app/services/map.service';
import { DrawingService } from 'src/app/services/drawing.service';
import { HttpClient } from '@angular/common/http';
import * as maplibregl from 'maplibre-gl';

export interface DetectionFeature extends GeoJSON.Feature {
  properties: {
    value: string;
    score: number;
    image_url?: string;
    image_id?: string;
  };
}

export interface DetectionResponse extends GeoJSON.FeatureCollection {
  type: "FeatureCollection";
  features: DetectionFeature[];
}

interface Feature {
  id: string;
  name: string;
  sprite?: string;
}

interface BoundingBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

@Component({
  selector: 'app-mining',
  templateUrl: './mining.component.html',
  styleUrls: ['./mining.component.scss']
})
export class MiningComponent implements OnInit {
  @ViewChild('featureListDiv') featureListDiv?: ElementRef;
  @ViewChild('bboxOutput') bboxOutput?: ElementRef;
  @ViewChild('geojsonOutput') geojsonOutput!: ElementRef;
  @ViewChild('downloadGeoJSONButton') downloadGeoJSONButton!: ElementRef;
  @ViewChild('visualizeGeoJSONButton') visualizeGeoJSONButton!: ElementRef;

  private apiUrl = 'http://localhost:5000';
  private selectedBBox: BoundingBox | null = null;
  private selectedFilters: string[] = [];
  public isLoading = false;
  hasResults: boolean = false;

  public features: Feature[] = [
    { id: 'construction--barrier--temporary', name: 'Temporary Barrier', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/construction--barrier--temporary.svg' },
    { id: 'construction--flat--crosswalk-plain', name: 'Crosswalk - Plain', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/construction--flat--crosswalk-plain.svg' },
    { id: 'construction--flat--driveway', name: 'Driveway', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/construction--flat--driveway.svg' },
    { id: 'marking--discrete--arrow--left', name: 'Lane Marking - Arrow (Left)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--arrow--left.svg' },
    { id: 'marking--discrete--arrow--right', name: 'Lane Marking - Arrow (Right)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--arrow--right.svg' },
    { id: 'marking--discrete--arrow--split-left-or-straight', name: 'Lane Marking - Arrow (Split Left or Straight)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--arrow--split-left-or-straight.svg' },
    { id: 'marking--discrete--arrow--split-right-or-straight', name: 'Lane Marking - Arrow (Split Right or Straight)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--arrow--split-right-or-straight.svg' },
    { id: 'marking--discrete--arrow--straight', name: 'Lane Marking - Arrow (Straight)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--arrow--straight.svg' },
    { id: 'marking--discrete--crosswalk-zebra', name: 'Lane Marking - Crosswalk', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--crosswalk-zebra.svg' },
    { id: 'marking--discrete--give-way-row', name: 'Lane Marking - Give Way (Row)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--give-way-row.svg' },
    { id: 'marking--discrete--give-way-single', name: 'Lane Marking - Give Way (Single)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--give-way-single.svg' },
    { id: 'marking--discrete--other-marking', name: 'Lane Marking - Other', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--other-marking.svg' },
    { id: 'marking--discrete--stop-line', name: 'Lane Marking - Stop Line', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--stop-line.svg' },
    { id: 'marking--discrete--symbol--bicycle', name: 'Lane Marking - Symbol (Bicycle)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--symbol--bicycle.svg' },
    { id: 'marking--discrete--text', name: 'Lane Marking - Text', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/marking--discrete--text.svg' },
    { id: 'object--banner', name: 'Banner', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--banner.svg' },
    { id: 'object--bench', name: 'Bench', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--bench.svg' },
    { id: 'object--bike-rack', name: 'Bike Rack', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--bike-rack.svg' },
    { id: 'object--catch-basin', name: 'Catch Basin', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--catch-basin.svg' },
    { id: 'object--cctv-camera', name: 'CCTV Camera', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--cctv-camera.svg' },
    { id: 'object--fire-hydrant', name: 'Fire Hydrant', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--fire-hydrant.svg' },
    { id: 'object--junction-box', name: 'Junction Box', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--junction-box.svg' },
    { id: 'object--mailbox', name: 'Mailbox', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--mailbox.svg' },
    { id: 'object--manhole', name: 'Manhole', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--manhole.svg' },
    { id: 'object--parking-meter', name: 'Parking Meter', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--parking-meter.svg' },
    { id: 'object--phone-booth', name: 'Phone Booth', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--phone-booth.svg' },
    { id: 'object--sign--advertisement', name: 'Signage - Advertisement', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--sign--advertisement.svg' },
    { id: 'object--sign--information', name: 'Signage - Information', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--sign--information.svg' },
    { id: 'object--sign--store', name: 'Signage - Store', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--sign--store.svg' },
    { id: 'object--street-light', name: 'Street Light', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--street-light.svg' },
    { id: 'object--support--pole', name: 'Pole', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--support--pole.svg' },
    { id: 'object--support--traffic-sign-frame', name: 'Traffic Sign Frame', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--support--traffic-sign-frame.svg' },
    { id: 'object--support--utility-pole', name: 'Utility Pole', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--support--utility-pole.svg' },
    { id: 'object--traffic-cone', name: 'Traffic Cone', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-cone.svg' },
    { id: 'object--traffic-light--cyclists', name: 'Traffic Light - Cyclists', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-light--cyclists.svg' },
    { id: 'object--traffic-light--general-horizontal', name: 'Traffic Light - General (Horizontal)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-light--general-horizontal.svg' },
    { id: 'object--traffic-light--general-single', name: 'Traffic Light - General (Single)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-light--general-single.svg' },
    { id: 'object--traffic-light--general-upright', name: 'Traffic Light - General (Upright)', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-light--general-upright.svg' },
    { id: 'object--traffic-light--other', name: 'Traffic Light - Other', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-light--other.svg' },
    { id: 'object--traffic-light--pedestrians', name: 'Traffic Light - Pedestrians', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--traffic-light--pedestrians.svg' },
    { id: 'object--trash-can', name: 'Trash Can', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--trash-can.svg' },
    { id: 'object--water-valve', name: 'Water Valve', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_objects/object--water-valve.svg' },
    { id: 'information--tunnel--g2', name: 'Tunnel Entry', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_signs/information--tunnel--g2.svg' },
    { id: 'regulatory--height-limit--g1', name: 'Height Limit ', sprite: 'https://raw.githubusercontent.com/mapillary/mapillary_sprite_source/master/package_signs/regulatory--height-limit--g1.svg' },
    { id: 'construction--structure--tunnel', name: 'Tunnel' },
    { id: 'construction--structure--bridge', name: 'Bridge' }
];

  constructor(
    private drawingService: DrawingService,
    private http: HttpClient,
    public mapService: MapService
  ) {}

  ngOnInit(): void {
    if (this.mapService.map) {
      this.drawingService.setMap(this.mapService.map);
    }
    this.setupDrawingSubscription();
    this.setupCheckboxListeners();
  }

  private setupDrawingSubscription(): void {
    this.drawingService.polygonGeoJSON$.subscribe(geoJSON => {
      this.selectedBBox = this.extractBBoxFromGeoJSON(geoJSON);
      this.displayPolygonGeoJSON(geoJSON);
    });

    this.drawingService.drawingState$.subscribe(isDrawing => {
      if (!isDrawing && this.mapService.map) {
        this.mapService.map.dragPan.enable();
        this.mapService.map.boxZoom.enable();
      }
    });
  }

  private setupCheckboxListeners(): void {
    if (this.featureListDiv) {
      const checkboxes = this.featureListDiv.nativeElement.querySelectorAll('input[type="checkbox"]');
      checkboxes.forEach((checkbox: HTMLInputElement) => {
        checkbox.addEventListener('change', (e) => this.onFeatureSelect(e));
      });
    }
  }

  public onFeatureSelect(event: Event): void {
    const checkbox = event.target as HTMLInputElement;
    if (checkbox.checked) {
      this.selectedFilters.push(checkbox.value);
    } else {
      const index = this.selectedFilters.indexOf(checkbox.value);
      if (index > -1) {
        this.selectedFilters.splice(index, 1);
      }
    }
  }

  private extractBBoxFromGeoJSON(geoJSON: any): BoundingBox | null {
    if (!geoJSON?.features?.[0]) return null;
    
    const coords = geoJSON.features[0].geometry.coordinates[0];
    if (!coords?.length) return null;
  
    const lngs = coords.map((c: number[]) => Number(c[0]));
    const lats = coords.map((c: number[]) => Number(c[1]));
    
    return {
      west: Math.min(...lngs),
      south: Math.min(...lats),
      east: Math.max(...lngs),
      north: Math.max(...lats)
    };
  }

  private displayPolygonGeoJSON(geoJSON: GeoJSON.FeatureCollection): void {
    if (this.bboxOutput) {
      this.bboxOutput.nativeElement.textContent = JSON.stringify(this.selectedBBox, null, 2);
    }
  }

  public toggleBoundingBox(): void {
    if (this.drawingService.isDrawingBbox) {
      this.drawingService.stopBboxDrawing();
    } else {
      this.drawingService.startBboxDrawing();
    }
  }

  async detectByBoundingBox(): Promise<void> {
    if (!this.selectedBBox) {
      alert('Please select a bounding box first');
      return;
    }

    this.isLoading = true;
    try {
      const [response1, response2] = await Promise.all([
        this.http.post<DetectionResponse>(
          `${this.apiUrl}/detect-by-boundingbox`,
          {
            bbox: this.selectedBBox,
            filter_values: this.selectedFilters
          }
        ).toPromise(),
        this.http.post<DetectionResponse>(
          `${this.apiUrl}/detect-ts-by-boundingbox`,
          {
            bbox: this.selectedBBox,
            filter_values: this.selectedFilters
          }
        ).toPromise()
      ]);

      if (response1 && response2) {
        const combinedResponse: DetectionResponse = {
          type: "FeatureCollection",
          features: [...response1.features, ...response2.features]
        };
        this.displayResults(combinedResponse);
      }
    } catch (error) {
      console.error('Detection error:', error);
      alert('Error during detection. Please try again.');
    } finally {
      this.isLoading = false;
    }
  }

  private displayResults(response: DetectionResponse): void {
    if (this.geojsonOutput) {
      this.geojsonOutput.nativeElement.textContent = JSON.stringify(response, null, 2);
    }

    if (this.downloadGeoJSONButton) {
      this.downloadGeoJSONButton.nativeElement.classList.remove('hidden');
    }
    if (this.visualizeGeoJSONButton) {
      this.visualizeGeoJSONButton.nativeElement.classList.remove('hidden');
    }

    this.addFeaturesToMap(response);
  }

  private addFeaturesToMap(geojsonData: DetectionResponse): void {
    if (!this.mapService.map) return;

    const sourceId = 'detection-results';
    const layerId = 'detection-results-layer';

    if (this.mapService.map.getLayer(layerId)) {
      this.mapService.map.removeLayer(layerId);
    }
    if (this.mapService.map.getSource(sourceId)) {
      this.mapService.map.removeSource(sourceId);
    }

    this.mapService.map.addSource(sourceId, {
      type: 'geojson',
      data: geojsonData
    });

    this.mapService.map.addLayer({
      id: layerId,
      type: 'circle',
      source: sourceId,
      paint: {
        'circle-radius': 6,
        'circle-color': '#3baac8',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff'
      }
    });

    this.setupPopups(layerId);
    this.hasResults = true;
  }

  private setupPopups(layerId: string): void {
    if (!this.mapService.map) return;

    this.mapService.map.on('click', layerId, (e) => {
      if (!e.features?.[0]?.properties) return;

      const coordinates = (e.features[0].geometry as GeoJSON.Point).coordinates.slice();
      const properties = e.features[0].properties;
      const featureId = properties['value'];
      const feature = this.features.find(f => f.id === featureId);
      const featureName = feature ? feature.name : featureId;

      const popupContent = `
        <div class="popup-content">
          <h4>${featureName}</h4>
          ${feature?.sprite ? `<img src="${feature.sprite}" alt="${featureName}" style="width: 30px; height: 30px;">` : ''}
          <p>Confidence: ${(properties['score'] * 100).toFixed(2)}%</p>
          ${properties['image_url'] ? `
            <div class="detection-image">
              <img src="${properties['image_url']}" alt="Detection Image" 
                   onerror="this.style.display='none'"
                   style="max-width: 200px; margin-top: 10px;">
            </div>
          ` : ''}
          ${properties['image_id'] ? `<p class="image-id">Image ID: ${properties['image_id']}</p>` : ''}
        </div>
      `;

      if (this.mapService.map) {
        new maplibregl.Popup()
          .setLngLat(coordinates as [number, number])
          .setHTML(popupContent)
          .addTo(this.mapService.map);
      }
    });

    this.mapService.map.on('mouseenter', layerId, () => {
      if (this.mapService.map) {
        this.mapService.map.getCanvas().style.cursor = 'pointer';
      }
    });

    this.mapService.map.on('mouseleave', layerId, () => {
      if (this.mapService.map) {
        this.mapService.map.getCanvas().style.cursor = '';
      }
    });
  }

  downloadGeoJSON(): void {
    const geojsonStr = this.geojsonOutput?.nativeElement.textContent;
    if (geojsonStr) {
      const blob = new Blob([geojsonStr], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'detection_results.geojson';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    }
  }

  visualizeGeoJSON(): void {
    const geojsonStr = this.geojsonOutput?.nativeElement.textContent;
    if (!geojsonStr) return;
    
    try {
      const geojsonData = JSON.parse(geojsonStr);
      this.addFeaturesToMap(geojsonData);
    } catch (error) {
      console.error('Error parsing GeoJSON data:', error);
      alert('Error visualizing GeoJSON data. Please check the format.');
    }
  }

  public clearMiningData(): void {
    if (!this.mapService.map) return;

    const sourceId = 'detection-results';
    const layerId = 'detection-results-layer';

    // Remove the layer and source from the map
    if (this.mapService.map.getLayer(layerId)) {
      this.mapService.map.removeLayer(layerId);
    }
    if (this.mapService.map.getSource(sourceId)) {
      this.mapService.map.removeSource(sourceId);
    }

    // Clear the GeoJSON output display
    if (this.geojsonOutput) {
      this.geojsonOutput.nativeElement.textContent = '';
    }

    // Hide the download and visualize buttons
    if (this.downloadGeoJSONButton) {
      this.downloadGeoJSONButton.nativeElement.classList.add('hidden');
    }
    if (this.visualizeGeoJSONButton) {
      this.visualizeGeoJSONButton.nativeElement.classList.add('hidden');
    }

    this.hasResults = false;
    this.selectedFilters = [];
    
    // Reset checkboxes
    if (this.featureListDiv) {
      const checkboxes = this.featureListDiv.nativeElement.querySelectorAll('input[type="checkbox"]');
      checkboxes.forEach((checkbox: HTMLInputElement) => {
        checkbox.checked = false;
      });
    }
  }
}