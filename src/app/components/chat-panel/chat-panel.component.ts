import { Component, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked, ChangeDetectorRef, NgZone } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { GeodataAnalysisService } from '../../services/geodata-analysis.service';
import { MapService } from '../../services/map.service';
import { DataService, UserUpdate } from '../../services/data.service';
import { HttpClient, HttpHeaders, HttpErrorResponse } from '@angular/common/http';
import { catchError, retry, delay, switchMap } from 'rxjs/operators';
import { throwError, timer, lastValueFrom } from 'rxjs';

interface ChatMessage {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  data?: any;
  hasMapData?: boolean;
  layerName?: string;
  isError?: boolean;
  queryType?: string;
}

@Component({
  selector: 'app-chat-panel',
  templateUrl: './chat-panel.component.html',
  styleUrls: ['./chat-panel.component.scss']
})
export class ChatPanelComponent implements OnInit, OnDestroy, AfterViewChecked {
  @ViewChild('messagesContainer') messagesContainer!: ElementRef;
  
  isOpen = true; // Neuer Zustand für das Öffnen/Schließen
  userInput = '';
  isLoading = false;
  messages: ChatMessage[] = [];



  constructor(
    private geodataService: GeodataAnalysisService,
    private mapService: MapService,
    private dataService: DataService,
    private http: HttpClient,
    private sanitizer: DomSanitizer,
    private cdr: ChangeDetectorRef,
    private zone: NgZone
  ) {}

  ngOnInit() {
    // Willkommensnachricht mit Beispielen
    this.addMessage({
      id: this.generateId(),
      type: 'assistant',
      content: 'Hallo! Ich kann Ihnen bei der Suche nach geografischen Daten helfen.\n\nBeispiele:\n• "Hotels in Bonn"\n• "Restaurants in Köln"\n• "Schulen in Berlin"\n• "Zeige mir deutsche Bundesländer"\n• "Deutschland Grenze"\n\nFragen Sie einfach nach dem was Sie suchen!',
      timestamp: new Date()
    });

    // initial position: rechts am Bildschirmrand mit 20px Abstand
    const vw = window.innerWidth || document.documentElement.clientWidth;
    this.panelLeft = Math.max(10, vw - this.panelWidth - 20);

    // Versuche das Panel direkt unter dem sichtbaren Chat-Toggle zu platzieren
    let desiredTop = this.startTop;
    const toggleEl = document.querySelector('.chat-toggle') as HTMLElement | null;
    if (toggleEl) {
      const rect = toggleEl.getBoundingClientRect();
      desiredTop = Math.round(rect.top + rect.height + 10); // 8px Abstand unterhalb des Buttons
    }

    const vh = window.innerHeight || document.documentElement.clientHeight;
    const maxTop = Math.max(10, vh - this.panelHeight - 10);
    // Clamp in den Viewport-Bereich
    this.panelTop = Math.min(Math.max(10, desiredTop), maxTop);

    this.startLeft = this.panelLeft;
    this.startTop = this.panelTop;
    this.updatePanelStyle();
  }

  ngOnDestroy() {
    this.onDragEnd();
  }

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  toggleChat() {
    this.isOpen = !this.isOpen;

    // Fokus auf das Textarea setzen, wenn geöffnet
    if (this.isOpen) {
      setTimeout(() => {
        const ta = document.querySelector('.input-area-simple textarea') as HTMLTextAreaElement | null;
        if (ta) ta.focus();
      }, 0);
    }
  }

  openPanel() {
    this.isOpen = true;
  }

  closePanel() {
    this.isOpen = false;
  }

  async sendMessage() {
    console.log('=== SEND MESSAGE START ===');
    console.log('userInput:', this.userInput);
    console.log('isLoading before check:', this.isLoading);
    
    if (!this.userInput.trim() || this.isLoading) {
      console.log('EARLY RETURN - Bedingung nicht erfüllt');
      return;
    }

    console.log('=== PROCESSING MESSAGE ===');
    
    const userMessage: ChatMessage = {
      id: this.generateId(),
      type: 'user',
      content: this.userInput,
      timestamp: new Date()
    };

    this.addMessage(userMessage);
    const query = this.userInput;
    
    // WICHTIG: Setze isLoading UND userInput gleichzeitig in der Zone
    this.zone.run(() => {
      this.isLoading = true;
      this.userInput = ''; // Eingabefeld leeren
      this.cdr.detectChanges();
    });
    
    console.log('isLoading nach dem Setzen:', this.isLoading);
    console.log('userInput nach dem Leeren:', this.userInput);

    try {
      console.log('=== CHAT PANEL INTELLIGENTE ABFRAGE START ===');
      console.log('User Query:', query);

      const response = await this.geodataService.processIntelligentQuery(query);
      console.log('Raw KI Response:', response);
      
      const content = response.choices[0].message.content;
      console.log('KI Content:', content);
      
      const parsedResponse = JSON.parse(content);
      console.log('Parsed Response:', parsedResponse);
      console.log('Query Type:', parsedResponse.queryType);

      let assistantMessage: ChatMessage;

      switch (parsedResponse.queryType) {
        case 'overpass-query':
          assistantMessage = await this.handleOverpassQuery(parsedResponse, query);
          break;
        case 'country-info':
          assistantMessage = this.handleCountryInfo(parsedResponse);
          break;
        case 'general-help':
          assistantMessage = this.handleGeneralHelp(parsedResponse);
          break;
        default:
          assistantMessage = {
            id: this.generateId(),
            type: 'assistant',
            content: parsedResponse.answer || 'Entschuldigung, ich konnte Ihre Anfrage nicht verarbeiten.',
            timestamp: new Date()
          };
      }

      this.addMessage(assistantMessage);

    } catch (error) {
      console.error('=== CHAT PANEL INTELLIGENTE ABFRAGE ERROR ===');
      console.error('Fehler bei intelligenter Abfrage:', error);
      
      // Fallback zur lokalen Suche
      try {
        const fallbackMessage = await this.handleFallbackQuery(query);
        this.addMessage(fallbackMessage);
      } catch (fallbackError) {
        console.error('Fallback-Fehler:', fallbackError);
        this.addMessage({
          id: this.generateId(),
          type: 'assistant',
          content: 'Entschuldigung, es gab einen Fehler bei der Verarbeitung Ihrer Anfrage.',
          timestamp: new Date(),
          isError: true
        });
      }
    } finally {
      // WICHTIG: Setze isLoading wieder auf false und triggere Change Detection
      this.zone.run(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
      });
      console.log('isLoading nach finally:', this.isLoading);
    }
  }

  private async handleOverpassQuery(parsedResponse: any, query: string): Promise<ChatMessage> {
    try {
      console.log('=== CHAT PANEL OVERPASS QUERY DEBUG START ===');
      console.log('handleOverpassQuery aufgerufen mit:', parsedResponse);
      console.log('UserQuery:', query);
      
      // Versuche zuerst KI-generierte Query
      let overpassContent: any;
      let suggestedName: string;
      
      try {
        console.log('Rufe generateOverpassQuery auf...');
        const overpassResponse = await this.geodataService.generateOverpassQuery(query);
        console.log('Overpass Response erhalten:', overpassResponse);
        
        const aiContent = JSON.parse(overpassResponse.choices[0].message.content);
        console.log('Parsed AI Content:', aiContent);
        
        // Neues Schema: Überprüfe ob es ein knowledge query ist
        if (aiContent.mode === 'knowledge') {
          return {
            id: this.generateId(),
            type: 'assistant',
            content: aiContent.knowledge_answer.text,
            timestamp: new Date(),
            queryType: 'knowledge'
          };
        }
        
        // Neues Schema: Verwende primary query
        if (aiContent.mode === 'overpass' && aiContent.primary && aiContent.primary.query) {
          // Extrahiere Namen aus AI-Response oder verwende Fallback
          suggestedName = aiContent.primary.name || 
                         aiContent.intent || 
                         this.extractNameFromIntent(aiContent.intent || '', query);
          
          overpassContent = {
            query: aiContent.primary.query,
            explanation: aiContent.intent || 'Overpass-Abfrage',
            suggestedName: suggestedName
          };
          console.log('Using AI-generated query with name:', suggestedName);
        } else {
          throw new Error('Keine gültige Query im neuen Format');
        }
        
      } catch (queryError) {
        console.warn('KI-Query-Generierung fehlgeschlagen, verwende Fallback:', queryError);
        // Fallback zur manuellen Query-Generierung
        overpassContent = this.generateFallbackQuery(query);
        suggestedName = overpassContent.suggestedName;
      }
      
      if (!overpassContent || !overpassContent.query) {
        console.error('Keine Query verfügbar');
        return {
          id: this.generateId(),
          type: 'assistant',
          content: 'Keine gültige Overpass-Query erstellt.',
          timestamp: new Date(),
          isError: true
        };
      }
      
      console.log('Führe Overpass-Query aus:', overpassContent.query);
      console.log('Mit Namen:', overpassContent.suggestedName);
      
      const data = await this.sendOverpassQuery(overpassContent.query);
      
      console.log('Result nach sendOverpassQuery:', data);
      
      if (!data?.elements || data.elements.length === 0) {
        return {
          id: this.generateId(),
          type: 'assistant',
          content: 'Keine Ergebnisse für diese Suchanfrage gefunden.',
          timestamp: new Date()
        };
      }

      return {
        id: this.generateId(),
        type: 'assistant',
        content: `Ich habe ${data.elements.length} Ergebnisse gefunden. Möchten Sie diese auf der Karte anzeigen?`,
        timestamp: new Date(),
        data: data,
        hasMapData: true,
        layerName: overpassContent.suggestedName || 'Unbenannte Suche', // Sicherstellen dass ein Name vorhanden ist
        queryType: 'overpass-query'
      };

    } catch (error) {
      console.error('=== CHAT PANEL OVERPASS QUERY ERROR ===');
      console.error('Fehler bei Overpass-Query:', error);
      return {
        id: this.generateId(),
        type: 'assistant',
        content: 'Fehler beim Erstellen der Suchanfrage: ' + (error as Error).message,
        timestamp: new Date(),
        isError: true
      };
    }
  }

  private handleCountryInfo(parsedResponse: any): ChatMessage {
    return {
      id: this.generateId(),
      type: 'assistant',
      content: parsedResponse.answer,
      timestamp: new Date(),
      data: parsedResponse.data,
      hasMapData: !!parsedResponse.data?.coordinates,
      layerName: parsedResponse.data?.name || 'Länder-Info',
      queryType: 'country-info'
    };
  }

  private handleGeneralHelp(parsedResponse: any): ChatMessage {
    return {
      id: this.generateId(),
      type: 'assistant',
      content: parsedResponse.answer,
      timestamp: new Date(),
      queryType: 'general-help'
    };
  }

  private async handleFallbackQuery(query: string): Promise<ChatMessage> {
    try {
      const fallbackContent = this.generateFallbackQuery(query);
      
      if (!fallbackContent?.query) {
        throw new Error('Keine Fallback-Query');
      }

      const data = await this.sendOverpassQuery(fallbackContent.query);
      
      if (!data?.elements || data.elements.length === 0) {
        return {
          id: this.generateId(),
          type: 'assistant',
          content: 'Keine Ergebnisse gefunden.',
          timestamp: new Date()
        };
      }

      return {
        id: this.generateId(),
        type: 'assistant',
        content: `Ich habe ${data.elements.length} Ergebnisse gefunden (Fallback-Suche). Möchten Sie diese auf der Karte anzeigen?`,
        timestamp: new Date(),
        data: data,
        hasMapData: true,
        layerName: fallbackContent.suggestedName,
        queryType: 'overpass-query'
      };
    } catch (error) {
      console.error('Fallback-Query-Fehler:', error);
      // Werfe den Fehler weiter, damit er in sendMessage() abgefangen wird
      throw error;
    }
  }

  displayOnMap(message: ChatMessage) {
    if (!message.data) {
      console.error('Keine Daten zum Anzeigen auf der Karte vorhanden.');
      return;
    }

    this.zone.run(() => {
      this.isLoading = true;
      this.cdr.detectChanges();
    });

    try {
      let geojson: any;
      let userUpdate: UserUpdate;

      const layerId = this.generateId();
      const layerName = message.layerName || 'Unbenannte Suche';

      if (message.queryType === 'country-info' && message.data.coordinates) {
        const [lon, lat] = message.data.coordinates;
        geojson = {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: message.data,
            geometry: { type: 'Point', coordinates: [lon, lat] }
          }]
        };
        userUpdate = {
          id: layerId,
          name: layerName,
          type: 'geo-info',
          data: geojson,
          timestamp: new Date(),
          query: `Länder-Info: ${message.data.name || 'Unbekannt'}`
        };
      } else if (message.queryType === 'overpass-query' && message.data.elements) {
        geojson = this.convertToGeoJSON(message.data);
        if (!geojson.features || geojson.features.length === 0) {
          this.addMessage({
            id: this.generateId(),
            type: 'assistant',
            content: 'Keine gültigen Features zum Anzeigen vorhanden.',
            timestamp: new Date(),
            isError: true
          });
          this.zone.run(() => {
            this.isLoading = false;
            this.cdr.detectChanges();
          });
          return;
        }
        userUpdate = {
          id: layerId,
          name: layerName,
          type: 'overpass-query',
          data: geojson,
          timestamp: new Date(),
          query: message.layerName || layerName
        };
      } else {
        this.addMessage({
          id: this.generateId(),
          type: 'assistant',
          content: 'Ungültige Daten für die Kartenanzeige.',
          timestamp: new Date(),
          isError: true
        });
        this.zone.run(() => { 
          this.isLoading = false; 
          this.cdr.detectChanges(); 
        });
        return;
      }

      // Füge zu DataService hinzu
      this.dataService.addUserUpdate(userUpdate);

      // Warte einen Tick bevor der Layer zur Karte hinzugefügt wird
      setTimeout(() => {
        try {
          this.mapService.addGeoJSONLayer(geojson, userUpdate.id);
          if (this.mapService.fitBoundsToGeoJSON) {
            this.mapService.fitBoundsToGeoJSON(geojson);
          }
        } catch (mapError) {
          console.error('Error adding layer to map:', mapError);
        }
      }, 100);

      // Message-Zustand aktualisieren
      message.hasMapData = false;

      this.addMessage({
        id: this.generateId(),
        type: 'assistant',
        content: `✅ "${userUpdate.name}" wurde als eigener Layer hinzugefügt.`,
        timestamp: new Date()
      });

    } catch (error) {
      console.error('Error in displayOnMap:', error);
      this.addMessage({
        id: this.generateId(),
        type: 'assistant',
        content: 'Fehler beim Anzeigen auf der Karte: ' + (error as Error).message,
        timestamp: new Date(),
        isError: true
      });
    } finally {
      this.zone.run(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
      });
    }
  }

  // Hilfsmethoden von OverpassQueryComponent übernommen
  // Verbesserte Namensextraktion
  private extractNameFromIntent(intent: string, userQuery: string): string {
    const query = userQuery.toLowerCase();
    
    // Extrahiere Stadt aus der Abfrage
    const cityMatch = query.match(/in\s+([a-zäöüß\s]+)/i);
    const city = cityMatch ? cityMatch[1].trim() : '';
    
    // Bestimme den Suchtyp
    let searchType = '';
    if (query.includes('hotel')) searchType = 'Hotels';
    else if (query.includes('restaurant')) searchType = 'Restaurants';
    else if (query.includes('schule')) searchType = 'Schulen';
    else if (query.includes('park')) searchType = 'Parks';
    else if (query.includes('apotheke')) searchType = 'Apotheken';
    else if (query.includes('krankenhaus')) searchType = 'Krankenhäuser';
    else if (query.includes('supermarkt') || query.includes('einkauf')) searchType = 'Geschäfte';
    else if (query.includes('bundesland')) searchType = 'Bundesländer';
    else if (query.includes('grenze')) searchType = 'Grenzen';
    else if (query.includes('gemeinde')) searchType = 'Gemeinden';
    else searchType = 'POI-Suche';
    
    // Kombiniere Suchtyp und Stadt
    if (city && searchType !== 'POI-Suche') {
      return `${searchType} in ${city.charAt(0).toUpperCase() + city.slice(1)}`;
    } else if (city) {
      return `Suche in ${city.charAt(0).toUpperCase() + city.slice(1)}`;
    } else if (searchType !== 'POI-Suche') {
      return searchType;
    } else {
      return 'POI-Suche';
    }
  }

  // Aktualisierte Fallback-Query-Generierung
  private generateFallbackQuery(userQuery: string): any {
    const query = userQuery.toLowerCase();
    console.log('=== CHAT PANEL FALLBACK QUERY GENERATION ===');
    console.log('Input Query:', query);
    
    // Extrahiere Stadt
    const cityMatch = query.match(/in\s+([a-zäöüß\s]+)/i);
    const city = cityMatch ? cityMatch[1].trim() : '';
    console.log('Extracted City:', city);
    
    let overpassQuery = '';
    let suggestedName = '';
    let explanation = '';
    
    // Definiere spezifische Bounding Boxes für häufige Städte
    const cityBounds: {[key: string]: [number, number, number, number]} = {
      'bonn': [50.65, 7.05, 50.75, 7.15],
      'köln': [50.88, 6.84, 50.98, 7.04],
      'berlin': [52.45, 13.32, 52.55, 13.42],
      'münchen': [48.10, 11.50, 48.20, 11.60],
      'hamburg': [53.50, 9.90, 53.60, 10.10],
      'frankfurt': [50.08, 8.62, 50.18, 8.72]
    };
    
    const normalizedCity = city.toLowerCase();
    const bounds = cityBounds[normalizedCity] || [50.65, 7.05, 50.75, 7.15]; // Default: Bonn
    const defaultRegion = cityBounds[normalizedCity] ? city.charAt(0).toUpperCase() + city.slice(1) : 'Bonn';
    
    if (query.includes('bundesland') || query.includes('bundesländer')) {
      console.log('Detected: Bundesländer query');
      overpassQuery = `[out:json][timeout:60];
(
  relation["boundary"="administrative"]["admin_level"="4"]["place"!="islet"](bbox:47.3,5.9,55.1,15.0);
);
out geom;`;
      suggestedName = 'Deutsche Bundesländer';
      explanation = 'Sucht nach den Grenzen aller deutschen Bundesländer';
      
    } else if (query.includes('deutschland') && query.includes('grenze')) {
      console.log('Detected: Deutschland Grenzen query');
      overpassQuery = `[out:json][timeout:60];
(
  relation["boundary"="administrative"]["admin_level"="2"]["name"~"Deutschland|Germany"];
);
out geom;`;
      suggestedName = 'Deutschland Grenze';
      explanation = 'Sucht nach der Grenze von Deutschland';
      
    } else if (query.includes('hotel')) {
      console.log('Detected: hotel query');
      if (city) {
        overpassQuery = `[out:json][timeout:30];
area["name"~"^${city}$"]["boundary"="administrative"]->.a;
(
  node["tourism"="hotel"](area.a);
  way["tourism"="hotel"](area.a);
);
out geom;`;
        suggestedName = `Hotels in ${city.charAt(0).toUpperCase() + city.slice(1)}`;
        explanation = `Sucht nach Hotels in ${city}`;
      } else {
        overpassQuery = `[out:json][timeout:25];
(
  node["tourism"="hotel"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
  way["tourism"="hotel"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
);
out geom;`;
        suggestedName = `Hotels in ${defaultRegion}`;
        explanation = `Sucht nach Hotels in der Region ${defaultRegion}`;
      }
      
    } else if (query.includes('restaurant')) {
      console.log('Detected: restaurant query');
      if (city) {
        overpassQuery = `[out:json][timeout:30];
area["name"~"^${city}$"]["boundary"="administrative"]->.a;
(
  node["amenity"="restaurant"](area.a);
  way["amenity"="restaurant"](area.a);
);
out geom;`;
        suggestedName = `Restaurants in ${city.charAt(0).toUpperCase() + city.slice(1)}`;
        explanation = `Sucht nach Restaurants in ${city}`;
      } else {
        overpassQuery = `[out:json][timeout:25];
(
  node["amenity"="restaurant"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
  way["amenity"="restaurant"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
);
out geom;`;
        suggestedName = `Restaurants in ${defaultRegion}`;
        explanation = `Sucht nach Restaurants in der Region ${defaultRegion}`;
      }
      
    } else if (query.includes('schule')) {
      console.log('Detected: school query');
      if (city) {
        overpassQuery = `[out:json][timeout:30];
area["name"~"^${city}$"]["boundary"="administrative"]->.a;
(
  node["amenity"="school"](area.a);
  way["amenity"="school"](area.a);
);
out geom;`;
        suggestedName = `Schulen in ${city.charAt(0).toUpperCase() + city.slice(1)}`;
        explanation = `Sucht nach Schulen in ${city}`;
      } else {
        overpassQuery = `[out:json][timeout:25];
(
  node["amenity"="school"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
  way["amenity"="school"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
);
out geom;`;
        suggestedName = `Schulen in ${defaultRegion}`;
        explanation = `Sucht nach Schulen in der Region ${defaultRegion}`;
      }
      
    } else {
      console.log('Detected: general POI query');
      overpassQuery = `[out:json][timeout:25];
(
  node["amenity"](${bounds[0]},${bounds[1]},${bounds[2]},${bounds[3]});
);
out geom;`;
      suggestedName = city ? `POI-Suche in ${city.charAt(0).toUpperCase() + city.slice(1)}` : `POI-Suche in ${defaultRegion}`;
      explanation = `Allgemeine POI-Suche${city ? ' in ' + city : ' in der Region ' + defaultRegion}`;
    }
    
    const result = {
      query: overpassQuery,
      explanation: explanation,
      suggestedName: suggestedName
    };
    
    console.log('Generated Fallback Query:', result);
    console.log('=== CHAT PANEL FALLBACK QUERY GENERATION END ===');
    
    return result;
  }

  private async sendOverpassQuery(query: string): Promise<any> {
    const overpassUrl = 'https://overpass-api.de/api/interpreter';
    
    try {
      console.log('Sending Overpass query:', query);
      
      const request$ = this.http.post(overpassUrl, query, {
        headers: { 'Content-Type': 'text/plain' },
        responseType: 'json'
      }).pipe(
        retry(2),
        catchError((error: HttpErrorResponse) => {
          if (error.status === 429) {
            // Warte 5 Sekunden und versuche es erneut
            return timer(5000).pipe(
              switchMap(() => this.http.post(overpassUrl, query, {
                headers: { 'Content-Type': 'text/plain' },
                responseType: 'json'
              }))
            );
          }
          return throwError(() => error);
        })
      );
      
      const response = await lastValueFrom(request$);
      
      console.log('Overpass response received:', response);
      return response;
      
    } catch (error) {
      console.error('Overpass API Fehler:', error);
      throw error;
    }
  }

  private convertToGeoJSON(overpassData: any): any {
    const geojson = {
      type: 'FeatureCollection',
      features: [] as any[]
    };

    if (!overpassData || !overpassData.elements) {
      return geojson;
    }

    console.log('Converting Overpass data to GeoJSON. Elements:', overpassData.elements.length);

    // Erstelle Maps für Nodes, Ways und Relations
    const nodes = new Map();
    const ways = new Map();
    const relations = new Map();

    // Sammle alle Elemente
    overpassData.elements.forEach((element: any) => {
      if (element.type === 'node') {
        nodes.set(element.id, element);
      } else if (element.type === 'way') {
        ways.set(element.id, element);
      } else if (element.type === 'relation') {
        relations.set(element.id, element);
      }
    });

    console.log(`Found: ${nodes.size} nodes, ${ways.size} ways, ${relations.size} relations`);

    // Konvertiere Nodes zu Points
    nodes.forEach((node: any) => {
      if (node.lat && node.lon && node.tags && Object.keys(node.tags).length > 0) {
        geojson.features.push({
          type: 'Feature',
          properties: {
            id: node.id,
            type: 'node',
            ...node.tags
          },
          geometry: {
            type: 'Point',
            coordinates: [node.lon, node.lat]
          }
        });
      }
    });

    // Konvertiere Ways zu LineStrings oder Polygons
    ways.forEach((way: any) => {
      try {
        let coordinates: number[][] = [];
        
        if (way.geometry) {
          coordinates = way.geometry.map((coord: any) => [coord.lon, coord.lat]);
        } else if (way.nodes) {
          way.nodes.forEach((nodeId: number) => {
            const node = nodes.get(nodeId);
            if (node && node.lat && node.lon) {
              coordinates.push([node.lon, node.lat]);
            }
          });
        }

        if (coordinates.length >= 2) {
          const isPolygon = coordinates.length >= 4 && 
                           coordinates[0][0] === coordinates[coordinates.length - 1][0] &&
                           coordinates[0][1] === coordinates[coordinates.length - 1][1];
          
          geojson.features.push({
            type: 'Feature',
            properties: {
              id: way.id,
              type: 'way',
              ...way.tags
            },
            geometry: {
              type: isPolygon ? 'Polygon' : 'LineString',
              coordinates: isPolygon ? [coordinates] : coordinates
            }
          });
        }
      } catch (err) {
        console.warn('Fehler beim Konvertieren von Way:', way.id, err);
      }
    });

    // Relations-Konvertierung
    relations.forEach((relation: any) => {
      try {
        if (relation.tags && relation.tags.boundary === 'administrative') {
          if (relation.members && relation.members.length > 0) {
            const polygonCoords = this.buildPolygonFromRelation(relation, ways, nodes);
            if (polygonCoords && polygonCoords.length > 0) {
              geojson.features.push({
                type: 'Feature',
                properties: {
                  id: relation.id,
                  type: 'relation',
                  ...relation.tags
                },
                geometry: {
                  type: 'MultiPolygon',
                  coordinates: polygonCoords
                }
              });
            }
          }
        } else if (relation.center) {
          geojson.features.push({
            type: 'Feature',
            properties: {
              id: relation.id,
              type: 'relation',
              ...relation.tags
            },
            geometry: {
              type: 'Point',
              coordinates: [relation.center.lon, relation.center.lat]
            }
          });
        }
      } catch (err) {
        console.warn('Fehler beim Konvertieren von Relation:', relation.id, err);
      }
    });

    console.log('GeoJSON conversion complete. Features:', geojson.features.length);
    return geojson;
  }

  private buildPolygonFromRelation(relation: any, ways: Map<any, any>, nodes: Map<any, any>): number[][][][] {
    const polygons: number[][][][] = [];
    
    try {
      const outerWays: any[] = [];
      const innerWays: any[] = [];
      
      relation.members.forEach((member: any) => {
        if (member.type === 'way') {
          const way = ways.get(member.ref);
          if (way) {
            if (member.role === 'outer' || !member.role) {
              outerWays.push(way);
            } else if (member.role === 'inner') {
              innerWays.push(way);
            }
          }
        }
      });
      
      for (const way of outerWays) {
        const coordinates = this.getWayCoordinates(way, nodes);
        if (coordinates && coordinates.length >= 4) {
          if (coordinates[0][0] !== coordinates[coordinates.length - 1][0] ||
              coordinates[0][1] !== coordinates[coordinates.length - 1][1]) {
            coordinates.push([...coordinates[0]]);
          }
          
          const polygon: number[][][] = [coordinates];
          
          for (const innerWay of innerWays) {
            const innerCoords = this.getWayCoordinates(innerWay, nodes);
            if (innerCoords && innerCoords.length >= 4) {
              if (innerCoords[0][0] !== innerCoords[innerCoords.length - 1][0] ||
                  innerCoords[0][1] !== innerCoords[innerCoords.length - 1][1]) {
                innerCoords.push([...innerCoords[0]]);
              }
              polygon.push(innerCoords);
            }
          }
          
          polygons.push(polygon);
        }
      }
    } catch (err) {
      console.warn('Fehler beim Aufbau des Polygons:', err);
    }
    
    return polygons;
  }

  private getWayCoordinates(way: any, nodes: Map<any, any>): number[][] | null {
    try {
      if (way.geometry) {
        return way.geometry.map((coord: any) => [coord.lon, coord.lat]);
      } else if (way.nodes) {
        const coordinates: number[][] = [];
        way.nodes.forEach((nodeId: number) => {
          const node = nodes.get(nodeId);
          if (node && node.lat && node.lon) {
            coordinates.push([node.lon, node.lat]);
          }
        });
        return coordinates.length > 0 ? coordinates : null;
      }
    } catch (err) {
      console.warn('Fehler beim Abrufen der Way-Koordinaten:', err);
    }
    return null;
  }

  private addMessage(message: ChatMessage) {
    this.messages.push(message);
  }

  private scrollToBottom() {
    if (this.messagesContainer) {
      const element = this.messagesContainer.nativeElement;
      element.scrollTop = element.scrollHeight;
    }
  }

  onKeyDown(event: KeyboardEvent) {
    console.log('=== KEY DOWN EVENT ===');
    console.log('Key pressed:', event.key);
    console.log('Shift key:', event.shiftKey);
    console.log('isLoading:', this.isLoading);
    console.log('userInput:', this.userInput);
    console.log('userInput.trim():', this.userInput.trim());
    
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      console.log('Enter pressed, checking conditions...');
      console.log('!this.isLoading:', !this.isLoading);
      console.log('this.userInput.trim():', this.userInput.trim());
      
      if (!this.isLoading && this.userInput.trim()) {
        console.log('Calling sendMessage()');
        this.sendMessage();
      } else {
        console.log('NOT calling sendMessage - conditions not met');
      }
    }
  }

  // Debug method to check current state
  debugState() {
    console.log('=== DEBUG STATE ===');
    console.log('isLoading:', this.isLoading);
    console.log('userInput:', this.userInput);
    console.log('messages count:', this.messages.length);
  }

  forceResetChatState() {
    console.log('Forcing chat state reset...');
    this.zone.run(() => {
      this.isLoading = false;
      this.userInput = '';
      this.cdr.detectChanges();
    });
    console.log('Chat state has been reset.');
  }

  private generateId(): string {
    // Noch eindeutigere ID-Generierung
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 15);
    const counter = Math.floor(Math.random() * 1000);
    return `chat_${timestamp}_${counter}_${random}`;
  }

  // Beispiel-Queries setzen
  setExampleQuery(query: string) {
    this.userInput = query;
  }

  getQueryTypeLabel(queryType: string): string {
    switch (queryType) {
      case 'overpass-query': return 'Geodaten-Suche';
      case 'country-info': return 'Länder-Info';
      case 'knowledge': return 'Wissen';
      case 'general-help': return 'Hilfe';
      default: return 'Antwort';
    }
  }

  // Pipe-Funktionalität als Methode
  formatMessageContent(content: string): SafeHtml {
    if (!content) return '';
    const html = content.replace(/\n/g, '<br>');
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  // Drag & Drop Methoden
  // Drag state
  panelStyle: { [key: string]: any } = {};
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private startLeft = 20;
  private startTop = 80;
  private panelLeft = 20;
  private panelTop = 80;
  private panelWidth = 360;
  private panelHeight = 400;

  // bind methods so we can add/remove listeners
  private onDragMove = (ev: MouseEvent | TouchEvent) => {
    const e = this.getPointerEvent(ev);
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // compute max allowed positions (keeps panel fully visible)
    const maxLeft = Math.max(0, vw - this.panelWidth);
    const maxTop = Math.max(0, vh - this.panelHeight);

    this.panelLeft = Math.min(Math.max(0, this.startLeft + dx), maxLeft);
    this.panelTop = Math.min(Math.max(0, this.startTop + dy), maxTop);
    this.updatePanelStyle();

    if (ev.cancelable) ev.preventDefault();
  };

  private onDragEnd = (_ev?: Event) => {
    this.isDragging = false;
    document.removeEventListener('mousemove', this.onDragMove);
    document.removeEventListener('mouseup', this.onDragEnd);
    document.removeEventListener('touchmove', this.onDragMove);
    document.removeEventListener('touchend', this.onDragEnd);
    document.body.classList.remove('chat-dragging');
  };

  startDrag(event: MouseEvent | TouchEvent) {
    // Ignore if clicking interactive elements (button etc.)
    const target = (event.target as HTMLElement);
    if (target.closest('.close-btn') || target.closest('button')) {
      return;
    }

    event.preventDefault();
    const e = this.getPointerEvent(event);

    // measure panel size if possible
    const panelEl = (target.closest('.chat-panel-simple') || document.querySelector('.chat-panel-simple')) as HTMLElement | null;
    if (panelEl) {
      const rect = panelEl.getBoundingClientRect();
      this.panelWidth = rect.width || this.panelWidth;
      this.panelHeight = rect.height || this.panelHeight;

      // remove conflicting CSS that can make top changes affect height
      panelEl.style.bottom = 'auto';
      panelEl.style.right = 'auto';
      // ensure width stays stable while dragging
      panelEl.style.width = `${this.panelWidth}px`;
    }

    this.isDragging = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.startLeft = this.panelLeft;
    this.startTop = this.panelTop;

    document.addEventListener('mousemove', this.onDragMove);
    document.addEventListener('mouseup', this.onDragEnd);
    document.addEventListener('touchmove', this.onDragMove, { passive: false });
    document.addEventListener('touchend', this.onDragEnd);
    document.body.classList.add('chat-dragging');
  }

  private getPointerEvent(ev: MouseEvent | TouchEvent): MouseEvent {
    if ((ev as TouchEvent).touches && (ev as TouchEvent).touches.length) {
      const t = (ev as TouchEvent).touches[0];
      return { clientX: t.clientX, clientY: t.clientY } as unknown as MouseEvent;
    }
    return ev as MouseEvent;
  }

  private updatePanelStyle() {
    this.panelStyle = {
      position: 'fixed',
      left: `${this.panelLeft}px`,
      top: `${this.panelTop}px`,
      right: 'auto',
      bottom: 'auto',
      zIndex: 1000,
      width: `${this.panelWidth}px`
    };
  }
}