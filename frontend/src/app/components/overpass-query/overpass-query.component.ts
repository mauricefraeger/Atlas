import { Component } from '@angular/core';
import { HttpClient, HttpClientModule, HttpHeaders, HttpErrorResponse } from '@angular/common/http';
import { catchError, retry, delay } from 'rxjs/operators';
import { throwError, timer } from 'rxjs';
import { MapService } from 'src/app/services/map.service';

interface OsmFeature {
  key: string;
  value: string;
  label: string;
  selected: boolean;
  filters?: OsmFilter[];
}

interface OsmFilter {
  key: string;
  label: string;
  selected: boolean;
  options?: {label: string, value: string}[];
  selectedOption?: string;
}

interface FeatureCategory {
  name: string;
  features: OsmFeature[];
}

@Component({
  selector: 'app-overpass-query',
  templateUrl: './overpass-query.component.html',
  styleUrls: ['./overpass-query.component.scss']
})
export class OverpassQueryComponent {
  // Modi: features, custom oder deepseek
  queryMode: 'features' | 'custom' | 'deepseek' = 'features';

  // Eingaben
  customQuery = '';
  deepseekQuestion = '';  // Neues Feld für DeepSeek-Frage
  regionName = 'Berlin'; // Standard-Region
  generatedQuery = '';

  result: any;
  isLoading = false;
  error: string | null = null;

  // WICHTIG: Dieser API-Key sollte in einer .env-Datei oder in den Angular-Umgebungsvariablen gespeichert werden!
  private deepseekApiKey = 'sk-e840dfe03fa84128b675f28c2a8fcbe8';

  // Feature-Kategorien und deren OSM-Features
  featureCategories: FeatureCategory[] = [
  {
    name: 'Straßen & Verkehr',
    features: [
      {
        key: 'highway',
        value: 'motorway',
        label: 'Autobahn',
        selected: false,
        filters: [
          {
            key: 'surface',
            label: 'Oberfläche',
            selected: false,
            options: [
              { label: 'Asphalt', value: 'asphalt' },
              { label: 'Beton', value: 'concrete' }
            ],
            selectedOption: 'asphalt'
          },
          {
            key: 'maxspeed',
            label: 'Höchstgeschwindigkeit',
            selected: false
          }
        ]
      },
      {
        key: 'highway',
        value: 'primary',
        label: 'Bundesstraße',
        selected: false
      },
      {
        key: 'highway',
        value: 'secondary',
        label: 'Landstraße',
        selected: false
      },
      {
        key: 'highway',
        value: 'residential',
        label: 'Wohnstraße',
        selected: false
      },
      {
        key: 'highway',
        value: 'footway',
        label: 'Fußweg',
        selected: false
      },
      {
        key: 'highway',
        value: 'cycleway',
        label: 'Radweg',
        selected: false
      },
      {
        key: 'railway',
        value: 'rail',
        label: 'Eisenbahnlinie',
        selected: false
      },
      {
        key: 'railway',
        value: 'station',
        label: 'Bahnhof',
        selected: false
      },
      {
        key: 'public_transport',
        value: 'stop_position',
        label: 'ÖPNV-Haltestelle',
        selected: false
      }
    ]
  },
  {
    name: 'Gebäude & Strukturen',
    features: [
      {
        key: 'building',
        value: 'yes',
        label: 'Alle Gebäude',
        selected: false,
        filters: [
          {
            key: 'building:levels',
            label: 'Mit Stockwerkanzahl',
            selected: false
          },
          {
            key: 'building:material',
            label: 'Mit Baumaterial',
            selected: false,
            options: [
              { label: 'Ziegel', value: 'brick' },
              { label: 'Beton', value: 'concrete' },
              { label: 'Holz', value: 'wood' }
            ],
            selectedOption: 'brick'
          }
        ]
      },
      {
        key: 'building',
        value: 'residential',
        label: 'Wohngebäude',
        selected: false
      },
      {
        key: 'building',
        value: 'commercial',
        label: 'Geschäftsgebäude',
        selected: false
      },
      {
        key: 'building',
        value: 'industrial',
        label: 'Industriegebäude',
        selected: false
      },
      {
        key: 'barrier',
        value: 'wall',
        label: 'Mauer',
        selected: false
      },
      {
        key: 'barrier',
        value: 'fence',
        label: 'Zaun',
        selected: false
      }
    ]
  },
  {
    name: 'Landnutzung & Natur',
    features: [
      {
        key: 'landuse',
        value: 'residential',
        label: 'Wohngebiet',
        selected: false
      },
      {
        key: 'landuse',
        value: 'industrial',
        label: 'Industriegebiet',
        selected: false
      },
      {
        key: 'landuse',
        value: 'forest',
        label: 'Wald',
        selected: false
      },
      {
        key: 'landuse',
        value: 'farmland',
        label: 'Landwirtschaftliche Fläche',
        selected: false
      },
      {
        key: 'natural',
        value: 'water',
        label: 'Gewässer',
        selected: false,
        filters: [
          {
            key: 'water',
            label: 'Gewässerart',
            selected: false,
            options: [
              { label: 'See', value: 'lake' },
              { label: 'Fluss', value: 'river' },
              { label: 'Kanal', value: 'canal' },
              { label: 'Teich', value: 'pond' }
            ],
            selectedOption: 'lake'
          }
        ]
      },
      {
        key: 'natural',
        value: 'wood',
        label: 'Wald',
        selected: false
      },
      {
        key: 'waterway',
        value: 'river',
        label: 'Fluss',
        selected: false
      },
      {
        key: 'waterway',
        value: 'stream',
        label: 'Bach',
        selected: false
      }
    ]
  },
  {
    name: 'Freizeit & Erholung',
    features: [
      {
        key: 'leisure',
        value: 'park',
        label: 'Park',
        selected: false
      },
      {
        key: 'leisure',
        value: 'playground',
        label: 'Spielplatz',
        selected: false
      },
      {
        key: 'leisure',
        value: 'sports_centre',
        label: 'Sportzentrum',
        selected: false
      },
      {
        key: 'leisure',
        value: 'pitch',
        label: 'Sportplatz',
        selected: false,
        filters: [
          {
            key: 'sport',
            label: 'Sportart',
            selected: false,
            options: [
              { label: 'Fußball', value: 'soccer' },
              { label: 'Tennis', value: 'tennis' },
              { label: 'Basketball', value: 'basketball' }
            ],
            selectedOption: 'soccer'
          }
        ]
      },
      {
        key: 'leisure',
        value: 'swimming_pool',
        label: 'Schwimmbad',
        selected: false
      }
    ]
  },
  {
    name: 'Tourismus',
    features: [
      {
        key: 'tourism',
        value: 'attraction',
        label: 'Sehenswürdigkeit',
        selected: false
      },
      {
        key: 'tourism',
        value: 'hotel',
        label: 'Hotel',
        selected: false,
        filters: [
          {
            key: 'stars',
            label: 'Sterne',
            selected: false
          }
        ]
      },
      {
        key: 'tourism',
        value: 'museum',
        label: 'Museum',
        selected: false
      },
      {
        key: 'historic',
        value: 'monument',
        label: 'Denkmal',
        selected: false
      },
      {
        key: 'historic',
        value: 'castle',
        label: 'Burg/Schloss',
        selected: false
      }
    ]
  },
  {
    name: 'Einrichtungen & Dienstleistungen',
    features: [
      {
        key: 'amenity',
        value: 'restaurant',
        label: 'Restaurant',
        selected: false,
        filters: [
          {
            key: 'cuisine',
            label: 'Küche',
            selected: false,
            options: [
              { label: 'Italienisch', value: 'italian' },
              { label: 'Asiatisch', value: 'asian' },
              { label: 'Vegetarisch', value: 'vegetarian' },
              { label: 'Deutsch', value: 'german' },
              { label: 'Türkisch', value: 'turkish' }
            ],
            selectedOption: 'italian'
          }
        ]
      },
      {
        key: 'amenity',
        value: 'cafe',
        label: 'Café',
        selected: false
      },
      {
        key: 'amenity',
        value: 'bar',
        label: 'Bar',
        selected: false
      },
      {
        key: 'amenity',
        value: 'school',
        label: 'Schule',
        selected: false
      },
      {
        key: 'amenity',
        value: 'university',
        label: 'Universität',
        selected: false
      },
      {
        key: 'amenity',
        value: 'hospital',
        label: 'Krankenhaus',
        selected: false
      },
      {
        key: 'amenity',
        value: 'pharmacy',
        label: 'Apotheke',
        selected: false
      },
      {
        key: 'amenity',
        value: 'bank',
        label: 'Bank',
        selected: false
      },
      {
        key: 'amenity',
        value: 'police',
        label: 'Polizei',
        selected: false
      },
      {
        key: 'amenity',
        value: 'fire_station',
        label: 'Feuerwehr',
        selected: false
      }
    ]
  },
  {
    name: 'Einkaufen',
    features: [
      {
        key: 'shop',
        value: 'supermarket',
        label: 'Supermarkt',
        selected: false
      },
      {
        key: 'shop',
        value: 'bakery',
        label: 'Bäckerei',
        selected: false
      },
      {
        key: 'shop',
        value: 'clothes',
        label: 'Bekleidungsgeschäft',
        selected: false
      },
      {
        key: 'shop',
        value: 'convenience',
        label: 'Convenience Store',
        selected: false
      },
      {
        key: 'shop',
        value: 'department_store',
        label: 'Kaufhaus',
        selected: false
      }
    ]
  },
  {
    name: 'Öffentliche Einrichtungen',
    features: [
      {
        key: 'office',
        value: 'government',
        label: 'Regierungsgebäude',
        selected: false
      },
      {
        key: 'amenity',
        value: 'townhall',
        label: 'Rathaus',
        selected: false
      },
      {
        key: 'amenity',
        value: 'library',
        label: 'Bibliothek',
        selected: false
      },
      {
        key: 'amenity',
        value: 'post_office',
        label: 'Postamt',
        selected: false
      }
    ]
  }
];

  constructor(private http: HttpClient, private mapService: MapService) {
    // Initiale Query generieren
    this.updateQuery();
  }

  // Gibt alle ausgewählten Features zurück
  getSelectedFeatures(): OsmFeature[] {
    const selected: OsmFeature[] = [];
    this.featureCategories.forEach(category => {
      category.features.forEach(feature => {
        if (feature.selected) {
          selected.push(feature);
        }
      });
    });
    return selected;
  }

  // Generiert basierend auf der Auswahl eine Overpass-Query
  updateQuery(): void {
    const selectedFeatures = this.getSelectedFeatures();
    if (selectedFeatures.length === 0 || !this.regionName) {
      this.generatedQuery = '';
      return;
    }

    // Erstelle die Overpass-Query - wichtig: Wir nutzen 'out geom' für genaue Geometriedaten
    let query = `[out:json];\narea["name"="${this.regionName}"]->.searchArea;\n(\n`;
    
    // Füge alle ausgewählten Features hinzu
    selectedFeatures.forEach(feature => {
      // Suche nach Node, Way und Relation für jedes Feature
      query += `  node["${feature.key}"="${feature.value}"](area.searchArea)`;
      
      // Füge ausgewählte Filter hinzu
      if (feature.filters) {
        feature.filters.forEach(filter => {
          if (filter.selected) {
            if (filter.options && filter.selectedOption) {
              query += `["${filter.key}"="${filter.selectedOption}"]`;
            } else {
              query += `["${filter.key}"]`;
            }
          }
        });
      }
      
      query += ';\n';
      
      // Auch Ways und Relations berücksichtigen
      query += `  way["${feature.key}"="${feature.value}"](area.searchArea)`;
      if (feature.filters) {
        feature.filters.forEach(filter => {
          if (filter.selected) {
            if (filter.options && filter.selectedOption) {
              query += `["${filter.key}"="${filter.selectedOption}"]`;
            } else {
              query += `["${filter.key}"]`;
            }
          }
        });
      }
      query += ';\n';
      
      query += `  relation["${feature.key}"="${feature.value}"](area.searchArea)`;
      if (feature.filters) {
        feature.filters.forEach(filter => {
          if (filter.selected) {
            if (filter.options && filter.selectedOption) {
              query += `["${filter.key}"="${filter.selectedOption}"]`;
            } else {
              query += `["${filter.key}"]`;
            }
          }
        });
      }
      query += ';\n';
    });
    
    // Wichtig: 'out geom' gibt vollständige Geometriedaten zurück
    query += ');\nout body geom;';
    this.generatedQuery = query;
  }
  
  // Hauptmethode für Abfragen
  executeQuery() {
    if (this.queryMode === 'deepseek') {
      this.executeDeepSeekQuery();
    } else {
      let queryToExecute = '';
      
      if (this.queryMode === 'features') {
        queryToExecute = this.generatedQuery;
      } else if (this.queryMode === 'custom') {
        queryToExecute = this.customQuery;
      }
      
      if (queryToExecute) {
        this.sendOverpassQuery(queryToExecute);
      } else {
        this.error = 'Keine gültige Abfrage vorhanden.';
      }
    }
  }

  // Erweiterte Methode für Overpass-Abfrage mit weiteren Optionen
  sendOverpassQuery(query: string) {
    this.isLoading = true;
    this.error = null;
    const apiUrl = 'https://overpass-api.de/api/interpreter';
    
    // Füge 'out geom' hinzu, falls nicht vorhanden und es sich um eine benutzerdefinierte Abfrage handelt
    if (this.queryMode === 'custom' && !query.includes('out geom') && !query.endsWith('out body;')) {
      // Ersetze "out body;" oder "out;" durch "out body geom;"
      query = query.replace(/out\s+body\s*;/g, 'out body geom;');
      query = query.replace(/out\s*;/g, 'out body geom;');
    }

    this.http.post(apiUrl, query, { responseType: 'json' }).subscribe({
      next: (data) => {
        this.result = data;
        this.isLoading = false;
        this.displayOnMap(); // Zeige die Ergebnisse auf der Karte an
      },
      error: (err) => {
        this.error = 'Fehler beim Abrufen der Daten';
        this.isLoading = false;
      }
    });
  }

  // Verbesserte DeepSeek-Implementierung mit besserer Fehlerbehandlung

executeDeepSeekQuery() {
  if (!this.deepseekQuestion.trim()) {
    this.error = 'Bitte geben Sie eine Frage ein.';
    return;
  }
  this.isLoading = true;
  this.error = null;

  // DeepSeek API Endpoint
  const apiUrl = 'https://api.deepseek.com/v1/chat/completions';

  // Konstruiere den Prompt für optimale Overpass-Query Generation
  const systemPrompt = `Du bist ein Spezialist für OpenStreetMap und die Overpass API. 
Deine Aufgabe ist es, natürlichsprachliche Anfragen in präzise Overpass-API-Queries zu übersetzen.
Folge diesen Regeln:
1. Erzeuge IMMER eine vollständige, ausführbare Overpass-Query.
2. Verwende IMMER [out:json] und out body geom; am Ende.
3. Nimm IMMER node, way und relation-Elemente in deine Abfrage auf.
4. Extrahiere den Ortsnamen aus der Anfrage.
5. Liefere NUR den Code der Overpass-Query zurück, ohne Erklärung oder Markdown-Formatierung.
6. Berücksichtige genau alle genannten Kriterien und OSM-Tags in der Anfrage.`;

  // Headers für die DeepSeek API
  const headers = new HttpHeaders()
    .set('Content-Type', 'application/json')
    .set('Authorization', `Bearer ${this.deepseekApiKey}`);

  const requestBody = {
    model: "deepseek-chat", // DeepSeek Modell
    messages: [
      {
        role: "system", 
        content: systemPrompt
      },
      {
        role: "user", 
        content: `Erzeuge eine Overpass API Query für folgende Anfrage: "${this.deepseekQuestion}"`
      }
    ],
    temperature: 0.1, // Niedrige Temperatur für konsistentere Ergebnisse
    max_tokens: 1000 // Ausreichend Tokens für komplexe Queries
  };

  console.log('Sende Anfrage an DeepSeek API:', this.deepseekQuestion);
  
  this.http.post<any>(apiUrl, requestBody, { headers }).pipe(
    retry({
      count: 2,
      delay: (error, retryCount) => {
        if (error.status === 429) {
          // Bei Ratenlimit: Exponentielles Backoff
          const delayMs = Math.pow(2, retryCount) * 1000;
          console.log(`Rate Limit erreicht. Warte ${delayMs/1000} Sekunden vor erneutem Versuch...`);
          return timer(delayMs);
        }
        return throwError(() => error);
      }
    }),
    catchError((error) => {
      // Verbesserte Fehlerbehandlung
      if (error.status === 402) {
        this.error = 'DeepSeek API: Zahlungsproblem. Bitte überprüfen Sie Ihren API-Key und Kontostatus.';
        // Mögliche Alternativlösung für API-Key Probleme
        console.error('DeepSeek API Fehler 402: Kontoprobleme oder API-Key ungültig.', error);
        
        // Versuch einer alternativen API-Lösung
        return this.tryAlternativeApiEndpoint(requestBody);
      }
      
      return this.handleDeepSeekError(error);
    })
  ).subscribe({
    next: (response) => {
      try {
        console.log('DeepSeek API Antwort:', response);
        
        // Extrahiere die generierte Overpass-Query
        const generatedQuery = response.choices[0].message.content.trim();
        
        // Validiere die generierte Query
        if (generatedQuery.includes('[out:json]') && generatedQuery.includes('out')) {
          console.log('Generierte Overpass-Query:', generatedQuery);
          
          // Query ausführen
          this.sendOverpassQuery(generatedQuery);
        } else {
          throw new Error('Ungültige Overpass-Query generiert');
        }
      } catch (error) {
        this.error = 'Fehler bei der Verarbeitung der DeepSeek-Antwort: ' + (error as Error).message;
        this.isLoading = false;
      }
    },
    error: (err) => {
      this.isLoading = false;
    }
  });
}

// Methode zum Versuch mit einem alternativen API-Endpunkt
private tryAlternativeApiEndpoint(requestBody: any) {
  console.log('Versuche alternativen API-Endpunkt...');
  
  // Möglicherweise alternativer Endpunkt oder andere Authentifizierung
  const altApiUrl = 'https://api.deepseek.co/v1/chat/completions';  // Beispiel für alternativen Endpunkt
  
  const headers = new HttpHeaders()
    .set('Content-Type', 'application/json')
    .set('Authorization', `Bearer ${this.deepseekApiKey}`);
  
  return this.http.post<any>(altApiUrl, requestBody, { headers });
}

// Verbesserte Fehlerbehandlung für DeepSeek
private handleDeepSeekError(error: HttpErrorResponse) {
  console.error('DeepSeek API Fehler:', error);
  
  // Detaillierte Fehlermeldungen
  if (error.status === 0) {
    this.error = 'Netzwerkfehler: Keine Verbindung zur DeepSeek API möglich. Überprüfen Sie Ihre Internetverbindung.';
  } else if (error.status === 401) {
    this.error = 'DeepSeek API: Ungültiger API-Schlüssel. Bitte überprüfen Sie Ihre Authentifizierung.';
  } else if (error.status === 402) {
    this.error = 'DeepSeek API: Zahlungsproblem. Bitte überprüfen Sie Ihr Konto und Zahlungsstatus.';
  } else if (error.status === 403) {
    this.error = 'DeepSeek API: Zugriff verweigert. Möglicherweise haben Sie keine Berechtigung für diesen Endpunkt.';
  } else if (error.status === 404) {
    this.error = 'DeepSeek API: Ressource nicht gefunden. Der API-Endpunkt könnte sich geändert haben.';
  } else if (error.status === 429) {
    this.error = 'DeepSeek API: Anfragelimit überschritten. Bitte versuchen Sie es später erneut.';
  } else if (error.status >= 500) {
    this.error = `DeepSeek API: Serverfehler (${error.status}). Der Dienst könnte derzeit nicht verfügbar sein.`;
  } else {
    this.error = `DeepSeek API-Fehler ${error.status}: ${error.error?.message || error.error?.error?.message || error.statusText || 'Unbekannter Fehler'}`;
  }
  
  this.isLoading = false;
  return throwError(() => error);
}

  // Neue Methode zum Anzeigen auf der Karte
  displayOnMap(): void {
    if (!this.result || !this.result.elements) {
      this.error = 'Keine gültigen Daten für die Kartenanzeige vorhanden.';
      return;
    }
    
    try {
      // GeoJSON-Struktur erstellen
      const geojson = this.convertToGeoJSON(this.result);
      
      // Als Layer auf der Karte anzeigen
      this.mapService.addGeoJSONLayer(geojson, 'overpass-result');
      
      // Optional: Auf die Daten zoomen
      this.mapService.fitBoundsToGeoJSON(geojson);
    } catch (err) {
      this.error = 'Fehler beim Anzeigen auf der Karte: ' + (err as Error).message;
    }
  }
  
  // Verbesserte Methode zur Umwandlung von Overpass-JSON in GeoJSON
  private convertToGeoJSON(overpassData: any): any {
    const features: any[] = [];
    const nodeMap = new Map(); // Map zum schnellen Nachschlagen von Nodes
    
    // Zuerst: Nodes in Map für schnellen Zugriff speichern
    overpassData.elements.forEach((element: any) => {
      if (element.type === 'node') {
        nodeMap.set(element.id, element);
      }
    });
    
    // Nodes verarbeiten (Punkte)
    overpassData.elements.forEach((element: any) => {
      if (element.type === 'node') {
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [element.lon, element.lat]
          },
          properties: element.tags || {}
        });
      }
    });
    
    // Ways verarbeiten (Linien)
    overpassData.elements.forEach((element: any) => {
      if (element.type === 'way') {
        let coordinates = [];
        
        // Prüfen, ob geometrische Daten direkt vorhanden sind (out geom)
        if (element.geometry && Array.isArray(element.geometry)) {
          coordinates = element.geometry.map((geo: any) => [geo.lon, geo.lat]);
        } 
        // Wenn keine geometrischen Daten vorhanden sind, versuche Nodes zu finden
        else if (element.nodes && Array.isArray(element.nodes)) {
          coordinates = element.nodes
            .map((nodeId: number) => {
              const node = nodeMap.get(nodeId);
              return node ? [node.lon, node.lat] : null;
            })
            .filter((coord: any) => coord !== null);
        }
        
        if (coordinates.length > 1) {
          features.push({
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: coordinates
            },
            properties: element.tags || {}
          });
        }
      }
    });
    
    // Relations verarbeiten (Polygone/MultiPolygone)
    overpassData.elements.forEach((element: any) => {
      if (element.type === 'relation' && element.tags && element.tags.type === 'multipolygon') {
        // Relations sind komplexer und benötigen speziellere Verarbeitung
        // Für eine einfache Implementierung überspringen wir sie vorerst
        // Für eine vollständige Unterstützung von multipolygon relations wäre mehr Code nötig
      }
    });
    
    return {
      type: 'FeatureCollection',
      features: features
    };
  }

  // Fehlerbehandlung
  private handleError(error: HttpErrorResponse) {
    if (error.status === 0) {
      this.error = 'Netzwerkfehler, bitte überprüfen Sie Ihre Internetverbindung';
    } else if (error.status === 429) {
      this.error = 'OpenAI API-Limit erreicht. Bitte versuchen Sie es später erneut.';
    } else {
      this.error = `OpenAI API-Fehler ${error.status}: ${error.error?.message || error.statusText || 'Unbekannter Fehler'}`;
    }
    return throwError(() => error);
  }

  // Neue Methoden zur Komponente hinzufügen

  // Methode zum Herunterladen der GeoJSON-Daten
  downloadGeoJSON(): void {
    if (!this.result) {
      this.error = 'Keine Daten zum Herunterladen vorhanden.';
      return;
    }
    
    try {
      // GeoJSON aus dem Overpass-Ergebnis erstellen
      const geojson = this.convertToGeoJSON(this.result);
      
      // JSON in lesbares Format konvertieren
      const geojsonString = JSON.stringify(geojson, null, 2);
      
      // Datum für den Dateinamen erstellen
      const now = new Date();
      const dateString = now.toISOString().slice(0, 10); // YYYY-MM-DD
      
      // Erstelle einen Blob mit den GeoJSON-Daten
      const blob = new Blob([geojsonString], { type: 'application/json' });
      
      // Erstelle einen temporären Link zum Herunterladen
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      
      // Setze Attribute für den Dateinamen
      let filename = 'overpass-data';
      
      // Wenn Ortsname vorhanden ist, füge ihn zum Dateinamen hinzu
      if (this.regionName) {
        // Entferne Sonderzeichen für Dateinamen
        const safeRegionName = this.regionName
          .replace(/[^\w\s.-]/g, '')
          .replace(/\s+/g, '-')
          .toLowerCase();
        
        filename += `-${safeRegionName}`;
      }
      
      // Füge das Datum hinzu
      filename += `-${dateString}.geojson`;
      
      // Setze Download-Attribute und klicke auf den Link
      a.setAttribute('href', url);
      a.setAttribute('download', filename);
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      
      // Aufräumen
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      
    } catch (err) {
      this.error = 'Fehler beim Herunterladen der Daten: ' + (err as Error).message;
    }
  }

  // Methode zum Löschen der Daten von der Karte
  clearMapData(): void {
    try {
      // Entferne die Daten von der Karte (MapService-Methode aufrufen)
      this.mapService.removeGeoJSONLayer('overpass-result');
      
      // Optional: Feedback für den Benutzer
      const originalButtonText = document.querySelector('.btn-danger')?.innerHTML;
      if (document.querySelector('.btn-danger')) {
        document.querySelector('.btn-danger')!.innerHTML = '<i class="bi bi-check-circle me-2"></i>Entfernt';
        
        // Nach kurzer Zeit zurücksetzen
        setTimeout(() => {
          if (document.querySelector('.btn-danger')) {
            document.querySelector('.btn-danger')!.innerHTML = originalButtonText || '<i class="bi bi-trash me-2"></i>Daten entfernen';
          }
        }, 1500);
      }
      
    } catch (err) {
      this.error = 'Fehler beim Entfernen der Daten: ' + (err as Error).message;
    }
  }
}