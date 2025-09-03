import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpErrorResponse } from '@angular/common/http';
import { catchError } from 'rxjs/operators';
import { throwError, lastValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class GeodataAnalysisService {
  
  private readonly API_URL = 'https://api.deepseek.com/v1/chat/completions';
  private readonly API_KEY = 'sk-3ab0725f934149ceb16c48f8ab127c0c'; // Setzen Sie hier Ihren DeepSeek API-Key ein
  
  constructor(private http: HttpClient) { }

  async processIntelligentQuery(query: string): Promise<any> {
    console.log('=== PROCESS INTELLIGENT QUERY ===');
    console.log('Query:', query);
    
    try {
      // Versuche KI-basierte Analyse
      return await this.analyzeQueryWithAI(query);
    } catch (error) {
      console.warn('KI-Analyse fehlgeschlagen, verwende lokale Fallback-Logik:', error);
      return this.processQueryLocally(query);
    }
  }

  private async analyzeQueryWithAI(query: string): Promise<any> {
    const prompt = this.createAnalysisPrompt(query);
    
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.API_KEY}`
    });

    const body = {
      model: 'deepseek-chat', // DeepSeek Modell
      messages: [
        {
          role: 'system',
          content: `Du bist ein Experte für OpenStreetMap (OSM) und Overpass-Queries. 
          Analysiere Benutzeranfragen und bestimme:
          1. Den Query-Typ (overpass-query, country-info, general-help)
          2. Die gesuchten OSM-Features mit korrekten Tags
          3. Eine passende Antwort`
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3,
      max_tokens: 1000, // DeepSeek kann größere Antworten verarbeiten
      stream: false
    };

    const response = await lastValueFrom(this.http.post(this.API_URL, body, { headers }));
    return response;
  }

  private createAnalysisPrompt(userQuery: string): string {
    return `
Analysiere die folgende Benutzeranfrage und bestimme, was der Nutzer sucht:

Benutzeranfrage: "${userQuery}"

Bitte antworte mit einem JSON-Objekt in folgendem Format:

{
  "queryType": "overpass-query" | "country-info" | "general-help",
  "answer": "Eine kurze Antwort an den Benutzer",
  "osmFeatures": [
    {
      "description": "Beschreibung des Features",
      "tags": [
        { "key": "tag-name", "value": "tag-wert" }
      ]
    }
  ],
  "city": "Stadt aus der Anfrage (falls vorhanden)",
  "explanation": "Erklärung der Suche"
}

Wichtige OSM-Tags für verschiedene Features:
- Cafés: amenity=cafe
- Restaurants: amenity=restaurant
- Hotels: tourism=hotel
- Stromkästen: power=transformer oder man_made=utility_pole
- Ampeln: highway=traffic_signals
- Brunnen: amenity=fountain
- Bäume: natural=tree
- Windräder: generator:source=wind
- Mülleimer: amenity=waste_basket
- Parkbänke: amenity=bench
- Apotheken: amenity=pharmacy
- Schulen: amenity=school
- Krankenhäuser: amenity=hospital
- Parks: leisure=park
- Spielplätze: leisure=playground
- Bushaltestellen: highway=bus_stop
- Bahnhöfe: railway=station
- Denkmäler: historic=monument
- Kirchen: amenity=place_of_worship
- Tankstellen: amenity=fuel
- Supermärkte: shop=supermarket
- Bäckereien: shop=bakery
- Banken: amenity=bank
- Parkplätze: amenity=parking
- Toiletten: amenity=toilets
- Kinos: amenity=cinema
- Museen: tourism=museum
- Bibliotheken: amenity=library
- Polizei: amenity=police
- Feuerwehr: amenity=fire_station
- Post: amenity=post_office

Falls die Anfrage nach administrativen Grenzen (Bundesländer, Grenzen) oder allgemeinen Informationen (Einwohner, etc.) ist, setze queryType entsprechend.

Antworte nur mit dem JSON-Objekt, ohne zusätzlichen Text.
`;
  }

  async generateOverpassQuery(searchRequest: string): Promise<any> {
    console.log('=== GENERATE OVERPASS QUERY ===');
    console.log('Search Request:', searchRequest);
    
    try {
      return await this.generateQueryWithAI(searchRequest);
    } catch (error) {
      console.warn('KI-Query-Generierung fehlgeschlagen, verwende Fallback:', error);
      return this.generateFallbackQuery(searchRequest);
    }
  }

  private async generateQueryWithAI(searchRequest: string): Promise<any> {
    const prompt = this.createQueryGenerationPrompt(searchRequest);
    
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.API_KEY}`
    });

    const body = {
      model: 'deepseek-chat', // DeepSeek Modell
      messages: [
        {
          role: 'system',
          content: `Du bist ein Experte für Overpass-Query-Generierung für OpenStreetMap. 
          Erstelle basierend auf der Benutzeranfrage eine korrekte und effiziente Overpass-Query.
          Achte darauf, dass die Query syntaktisch korrekt ist und die richtigen OSM-Tags verwendet.`
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.1, // Niedrigere Temperatur für präzisere Queries
      max_tokens: 1500,
      stream: false
    };

    const response = await lastValueFrom(this.http.post(this.API_URL, body, { headers }));
    return response;
  }

  private createQueryGenerationPrompt(userQuery: string): string {
    return `
Erstelle eine Overpass-Query für die folgende Benutzeranfrage:

Benutzeranfrage: "${userQuery}"

Beachte folgende Regeln:
1. Verwende das Format [out:json][timeout:30]
2. Suche zuerst nach der relevanten Stadt/Region mit area-Query
3. Verwende die korrekten OSM-Tags für die gesuchten Features
4. Verwende sowohl node- als auch way-Queries für bessere Abdeckung
5. Beende mit "out geom;" für Geometriedaten
6. Escape alle Anführungszeichen in der Query korrekt

Antworte mit einem JSON-Objekt:

{
  "mode": "overpass",
  "intent": "Beschreibung der Suche",
  "primary": {
    "query": "Die vollständige Overpass-Query",
    "explanation": "Kurze Erklärung"
  }
}

Beispiele:

Für Cafés in Berlin:
{
  "mode": "overpass",
  "intent": "Café-Suche",
  "primary": {
    "query": "[out:json][timeout:30];\\narea[\\"name\\"~\\"^Berlin$\\"][\\"boundary\\"=\\"administrative\\"]->.a;\\n(\\n  node[\\"amenity\\"=\\"cafe\\"](area.a);\\n  way[\\"amenity\\"=\\"cafe\\"](area.a);\\n);\\nout geom;",
    "explanation": "Suche nach Cafés in Berlin"
  }
}

Für Stromkästen in München:
{
  "mode": "overpass",
  "intent": "Stromkästen-Suche",
  "primary": {
    "query": "[out:json][timeout:30];\\narea[\\"name\\"~\\"^München$\\"][\\"boundary\\"=\\"administrative\\"]->.a;\\n(\\n  node[\\"power\\"=\\"transformer\\"](area.a);\\n  way[\\"power\\"=\\"transformer\\"](area.a);\\n  node[\\"man_made\\"=\\"utility_pole\\"](area.a);\\n  way[\\"man_made\\"=\\"utility_pole\\"](area.a);\\n);\\nout geom;",
    "explanation": "Suche nach Stromkästen und Versorgungsmasten in München"
  }
}

Antworte nur mit dem JSON-Objekt.
`;
  }

  private processQueryLocally(query: string): any {
    const lowerQuery = query.toLowerCase();
    
    // Erweiterte Fallback-Logik für häufige Anfragen
    if (lowerQuery.includes('hotel') || lowerQuery.includes('restaurant') || 
        lowerQuery.includes('cafe') || lowerQuery.includes('schule') ||
        lowerQuery.includes('stromkasten') || lowerQuery.includes('ampel') ||
        lowerQuery.includes('brunnen') || lowerQuery.includes('windrad') ||
        lowerQuery.includes('apotheke') || lowerQuery.includes('supermarkt') ||
        lowerQuery.includes('tankstelle') || lowerQuery.includes('bank')) {
      return {
        choices: [{
          message: {
            content: JSON.stringify({
              queryType: "overpass-query",
              answer: `Ich suche nach den gewünschten Features für Sie...`,
              osmFeatures: this.extractLocalFeatures(lowerQuery),
              city: this.extractCity(query),
              explanation: "Lokale Feature-Erkennung"
            })
          }
        }]
      };
    }
    
    if (lowerQuery.includes('einwohner') || lowerQuery.includes('bevölkerung')) {
      return {
        choices: [{
          message: {
            content: JSON.stringify({
              queryType: "country-info",
              answer: "Deutschland hat etwa 83 Millionen Einwohner.",
              data: {
                name: "Deutschland",
                population: 83000000,
                area: 357386,
                capital: "Berlin",
                coordinates: [10.4515, 51.1657]
              }
            })
          }
        }]
      };
    }
    
    return {
      choices: [{
        message: {
          content: JSON.stringify({
            queryType: "general-help",
            answer: "Sie können nach verschiedenen POIs und geografischen Features suchen. Beispiele: 'Cafés in Berlin', 'Stromkästen in München', 'Ampeln in Hamburg', 'Apotheken in Frankfurt'"
          })
        }
      }]
    };
  }

  private extractLocalFeatures(query: string): any[] {
    const features = [];
    
    if (query.includes('hotel')) features.push({ description: 'Hotels', tags: [{ key: 'tourism', value: 'hotel' }] });
    if (query.includes('restaurant')) features.push({ description: 'Restaurants', tags: [{ key: 'amenity', value: 'restaurant' }] });
    if (query.includes('cafe')) features.push({ description: 'Cafés', tags: [{ key: 'amenity', value: 'cafe' }] });
    if (query.includes('stromkasten')) features.push({ description: 'Stromkästen', tags: [{ key: 'power', value: 'transformer' }] });
    if (query.includes('ampel')) features.push({ description: 'Ampeln', tags: [{ key: 'highway', value: 'traffic_signals' }] });
    if (query.includes('brunnen')) features.push({ description: 'Brunnen', tags: [{ key: 'amenity', value: 'fountain' }] });
    if (query.includes('windrad')) features.push({ description: 'Windräder', tags: [{ key: 'generator:source', value: 'wind' }] });
    if (query.includes('apotheke')) features.push({ description: 'Apotheken', tags: [{ key: 'amenity', value: 'pharmacy' }] });
    if (query.includes('supermarkt')) features.push({ description: 'Supermärkte', tags: [{ key: 'shop', value: 'supermarket' }] });
    if (query.includes('tankstelle')) features.push({ description: 'Tankstellen', tags: [{ key: 'amenity', value: 'fuel' }] });
    if (query.includes('bank')) features.push({ description: 'Banken', tags: [{ key: 'amenity', value: 'bank' }] });
    
    return features;
  }

  private extractCity(searchRequest: string): string {
    const cityMatch = searchRequest.match(/in\s+([a-zäöüß\s-]+)/i);
    return cityMatch ? cityMatch[1].trim() : 'Bonn';
  }

  private generateFallbackQuery(searchRequest: string): any {
    const lowerQuery = searchRequest.toLowerCase();
    const city = this.extractCity(searchRequest);
    
    let query = `[out:json][timeout:30];
area["name"~"^${city}$"]["boundary"="administrative"]->.a;
(`;

    if (lowerQuery.includes('hotel')) {
      query += `
  node["tourism"="hotel"](area.a);
  way["tourism"="hotel"](area.a);`;
    } else if (lowerQuery.includes('restaurant')) {
      query += `
  node["amenity"="restaurant"](area.a);
  way["amenity"="restaurant"](area.a);`;
    } else if (lowerQuery.includes('cafe')) {
      query += `
  node["amenity"="cafe"](area.a);
  way["amenity"="cafe"](area.a);`;
    } else if (lowerQuery.includes('stromkasten')) {
      query += `
  node["power"="transformer"](area.a);
  way["power"="transformer"](area.a);
  node["man_made"="utility_pole"](area.a);
  way["man_made"="utility_pole"](area.a);`;
    } else {
      query += `
  node["amenity"](area.a);
  way["amenity"](area.a);`;
    }

    query += `
);
out geom;`;

    return {
      choices: [{
        message: {
          content: JSON.stringify({
            mode: "overpass",
            intent: "Fallback-Suche",
            primary: {
              query: query,
              explanation: "Fallback Query-Generierung"
            }
          })
        }
      }]
    };
  }
}
