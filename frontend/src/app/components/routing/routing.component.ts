import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { MapService } from 'src/app/services/map.service';
import * as maplibregl from 'maplibre-gl';

@Component({
  selector: 'app-routing',
  templateUrl: './routing.component.html',
  styleUrls: ['./routing.component.scss']
})
export class RoutingComponent implements OnInit {
  startAddress: string = '';
  endAddress: string = '';
  startSuggestions: any[] = [];
  endSuggestions: any[] = [];
  startPoint: [number, number] | null = null;
  endPoint: [number, number] | null = null;
  routes: any[] = [];
  private debounceTimeout: any;

  constructor(private mapService: MapService) {}

  ngOnInit(): void {}

  onStartPointInput(event: Event): void {
    clearTimeout(this.debounceTimeout);
    const input = (event.target as HTMLInputElement).value;
    this.startAddress = input;
    if (input.length > 2) {
      this.debounceTimeout = setTimeout(() => {
        this.fetchSuggestions(input).then((suggestions) => {
          this.startSuggestions = suggestions;
        });
      }, 300);
    } else {
      this.startSuggestions = [];
    }
  }

  onEndPointInput(event: Event): void {
    clearTimeout(this.debounceTimeout);
    const input = (event.target as HTMLInputElement).value;
    this.endAddress = input;
    if (input.length > 2) {
      this.debounceTimeout = setTimeout(() => {
        this.fetchSuggestions(input).then((suggestions) => {
          this.endSuggestions = suggestions;
        });
      }, 300);
    } else {
      this.endSuggestions = [];
    }
  }

  selectStartSuggestion(suggestion: any): void {
    this.startAddress = suggestion.display_name;
    this.startPoint = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.startSuggestions = [];
  }

  selectEndSuggestion(suggestion: any): void {
    this.endAddress = suggestion.display_name;
    this.endPoint = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.endSuggestions = [];
  }

  fetchSuggestions(input: string): Promise<any[]> {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(input)}`;
    return fetch(url)
      .then(response => response.json())
      .then(data => data.map((item: any) => ({
        display_name: item.display_name,
        lon: item.lon,
        lat: item.lat
      })));
  }

  calculateRoute(): void {
    if (!this.startPoint || !this.endPoint) {
      alert('Bitte Start- und Endpunkt setzen!');
      return;
    }

    const [startLng, startLat] = this.startPoint;
    const [endLng, endLat] = this.endPoint;

    fetch(`http://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&alternatives=true&steps=true`)
      .then((res) => res.json())
      .then((data) => {
        if (!data.routes || data.routes.length === 0) {
          alert('Keine Routen gefunden.');
          return;
        }

        this.mapService.removeExistingRoutes();

        data.routes.forEach((route: any, index: number) => {
          const routeId = `route-${index}`;
          this.mapService.map?.addSource(routeId, {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: route.geometry,
              properties: {},
            },
          });

          this.mapService.map?.addLayer({
            id: routeId,
            type: 'line',
            source: routeId,
            layout: {
              'line-join': 'round',
              'line-cap': 'round',
            },
            paint: {
              'line-color': index === 0 ? '#0074D9' : '#FF5733',
              'line-width': index === 0 ? 5 : 3,
              'line-opacity': index === 0 ? 1 : 0.6,
            },
          });

          this.mapService.map?.on('click', routeId, () => {
            this.highlightRoute(index);
            this.displayTurnByTurnInstructions(index);
          });

          this.mapService.map?.on('mouseenter', routeId, () => {
            if (this.mapService.map) {
              this.mapService.map.getCanvas().style.cursor = 'pointer';
            }
            this.mapService.map?.setPaintProperty(routeId, 'line-width', 7);
          });

          this.mapService.map?.on('mouseleave', routeId, () => {
            if (this.mapService.map) {
              this.mapService.map.getCanvas().style.cursor = '';
            }
            this.mapService.map?.setPaintProperty(routeId, 'line-width', index === 0 ? 5 : 3);
          });
        });

        this.routes = data.routes;
        this.displayTurnByTurnInstructions(0); // Display instructions for the first route by default
      })
      .catch((error) => {
        console.error('Error fetching route:', error);
        alert('Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.');
      });
  }

  highlightRoute(index: number): void {
    this.routes.forEach((route: any, i: number) => {
      const routeId = `route-${i}`;
      this.mapService.map?.setPaintProperty(routeId, 'line-color', i === index ? '#0074D9' : '#FF5733');
      this.mapService.map?.setPaintProperty(routeId, 'line-width', i === index ? 5 : 3);
      this.mapService.map?.setPaintProperty(routeId, 'line-opacity', i === index ? 1 : 0.6);
    });
    this.displayTurnByTurnInstructions(index); // Update instructions when a route is highlighted
  }

  displayTurnByTurnInstructions(index: number): void {
    const route = this.routes[index];
    // Implement the logic to display turn-by-turn instructions
  }
}