import { Component, ElementRef, OnInit, ViewChild, Input, Output, EventEmitter, OnChanges, SimpleChanges } from '@angular/core';
import { MapService } from 'src/app/services/map.service';

@Component({
  selector: 'app-routing',
  templateUrl: './routing.component.html',
  styleUrls: ['./routing.component.scss']
})
export class RoutingComponent implements OnInit, OnChanges {
  @Input() selectedMode: 'driving' | 'cycling' | 'walking' = 'driving';

  // Inputs, damit <app-routing [startAddress]="..." [endAddress]="..."> korrekt gebunden werden kann
  @Input() startAddress: string = '';
  @Input() endAddress: string = '';

  @Output() startAddressChange = new EventEmitter<string>();
  @Output() endAddressChange = new EventEmitter<string>();
  @Output() routeRequested = new EventEmitter<{ start: [number, number], end: [number, number], mode: 'driving' | 'cycling' | 'walking' }>();
  @Output() closeRequested = new EventEmitter<void>();

  startSuggestions: any[] = [];
  endSuggestions: any[] = [];
  startPoint: [number, number] | null = null;
  endPoint: [number, number] | null = null;
  routes: any[] = [];
  private debounceTimeout: any;
  private externalDebounce: any;

  constructor(private mapService: MapService) {}

  ngOnInit(): void {}

  // Reagiere auf externe Input-Änderungen (z.B. wenn MapComponent startAddress setzt)
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['startAddress'] && typeof changes['startAddress'].currentValue === 'string') {
      const q = (changes['startAddress'].currentValue as string).trim();
      if (q) this.debounceFetchSuggestions(q, 'start');
    }
    if (changes['endAddress'] && typeof changes['endAddress'].currentValue === 'string') {
      const q = (changes['endAddress'].currentValue as string).trim();
      if (q) this.debounceFetchSuggestions(q, 'end');
    }
  }

  onStartPointInput(event: Event): void {
    clearTimeout(this.debounceTimeout);
    const input = (event.target as HTMLInputElement).value;
    this.startAddress = input;
    this.startAddressChange.emit(this.startAddress);
    if (input.length > 2) {
      this.debounceTimeout = setTimeout(() => {
        this.fetchSuggestions(input).then((suggestions: any[]) => {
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
    this.endAddressChange.emit(this.endAddress);
    if (input.length > 2) {
      this.debounceTimeout = setTimeout(() => {
        this.fetchSuggestions(input).then((suggestions: any[]) => {
          this.endSuggestions = suggestions;
        });
      }, 300);
    } else {
      this.endSuggestions = [];
    }
  }

  // Neu: Nominatim-Suche (Promise<array>)
  private fetchSuggestions(query: string): Promise<any[]> {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`;
    return fetch(url)
      .then(res => res.json())
      .then((data: any[]) =>
        (Array.isArray(data) ? data : []).map(item => ({
          display_name: item.display_name,
          lon: item.lon,
          lat: item.lat
        }))
      )
      .catch(() => []);
  }

  selectStartSuggestion(suggestion: any): void {
    this.startAddress = suggestion.display_name;
    this.startPoint = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.startSuggestions = [];
    this.startAddressChange.emit(this.startAddress);
  }

  selectEndSuggestion(suggestion: any): void {
    this.endAddress = suggestion.display_name;
    this.endPoint = [parseFloat(suggestion.lon), parseFloat(suggestion.lat)];
    this.endSuggestions = [];
    this.endAddressChange.emit(this.endAddress);
  }

  // Debounced helper, ruft Nominatim und setzt Vorschläge / evtl. automatische Auswahl
  private debounceFetchSuggestions(query: string, target: 'start' | 'end'): void {
    clearTimeout(this.externalDebounce);
    this.externalDebounce = setTimeout(async () => {
      try {
        const results = await this.fetchSuggestions(query);
        if (target === 'start') {
          this.startSuggestions = results;
          // wenn genau ein Ergebnis und kein startPoint vorhanden -> automatisch auswählen
          if (results.length === 1 && !this.startPoint) {
            this.selectStartSuggestion(results[0]);
          }
        } else {
          this.endSuggestions = results;
          if (results.length === 1 && !this.endPoint) {
            this.selectEndSuggestion(results[0]);
          }
        }
      } catch (e) {
        // ignore
      }
    }, 250);
  }

  // Falls keine Vorschläge, versuche Geocoding auf die Adresse — nützlich für freie Texte
  private async resolveAddressToPoint(address: string): Promise<[number, number] | null> {
    if (!address) return null;
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return [parseFloat(data[0].lon), parseFloat(data[0].lat)];
      }
    } catch (e) {
      console.error('Geocode error', e);
    }
    return null;
  }

  // kleine Hilfsfunktion: map selectedMode auf OSRM profile (wenn dein OSRM build cycling/walking unterstützt)
  private profileForMode(mode: 'driving'|'cycling'|'walking'): string {
    if (mode === 'cycling') return 'cycling';
    if (mode === 'walking') return 'foot'; // evtl. 'walking' je nach OSRM build; passe an
    return 'driving';
  }

  // Before calculating, ensure start/end points exist — falls nicht, versuche Geocoding
  calculateRoute(): void {
    (async () => {
      if (!this.startPoint && this.startAddress) {
        this.startPoint = await this.resolveAddressToPoint(this.startAddress);
      }
      if (!this.endPoint && this.endAddress) {
        this.endPoint = await this.resolveAddressToPoint(this.endAddress);
      }
      if (!this.startPoint || !this.endPoint) {
        alert('Bitte Start- und Endpunkt setzen!');
        return;
      }

      const [startLng, startLat] = this.startPoint; // [lon, lat]
      const [endLng, endLat] = this.endPoint;

      const profile = this.profileForMode(this.selectedMode);
      const url = `https://router.project-osrm.org/route/v1/${profile}/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&alternatives=true&steps=true`;

      console.debug('Routing request', { url, start: this.startPoint, end: this.endPoint, mode: this.selectedMode });

      fetch(url)
        .then((res) => res.json())
        .then((data) => {
          if (!data || !data.routes || data.routes.length === 0) {
            alert('Keine Routen gefunden.');
            return;
          }

          // Entferne vorherige Routen sauber
          try { this.mapService.removeExistingRoutes(); } catch (e) { console.warn('removeExistingRoutes failed', e); }

          data.routes.forEach((route: any, index: number) => {
            const routeId = `route-${index}`;
            try {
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
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: {
                  'line-color': index === 0 ? '#0074D9' : '#FF5733',
                  'line-width': index === 0 ? 5 : 3,
                  'line-opacity': index === 0 ? 1 : 0.6,
                },
              });
            } catch (e) {
              console.error('Error adding route layer', e);
            }
          });

          this.routes = data.routes;
          if (this.startPoint && this.endPoint) {
            this.routeRequested.emit({ start: this.startPoint, end: this.endPoint, mode: this.selectedMode });
          }
          this.displayTurnByTurnInstructions(0);
        })
        .catch((error) => {
          console.error('Error fetching route:', error);
          alert('Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.');
        });
    })();
  }

  /**
   * Compatibility wrapper for the template.
   * Template calls calculateRouteAndEmit(); reuse existing calculateRoute() implementation.
   */
  calculateRouteAndEmit(): void {
    this.calculateRoute();
  }

  requestClose(): void {
    this.closeRequested.emit();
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

  /**
   * Template helper — aktiviert/deaktiviert den "Route berechnen" Button.
   * Liefert true, wenn Start und Ziel entweder als Koordinaten oder als nicht-leere Adressen vorliegen.
   */
  canCalculateRoute(): boolean {
    const hasStart = !!(this.startPoint || (this.startAddress && this.startAddress.trim().length > 0));
    const hasEnd = !!(this.endPoint || (this.endAddress && this.endAddress.trim().length > 0));
    return hasStart && hasEnd;
  }
}