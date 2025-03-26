import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { RouteData, RouteResponse } from '../interfaces/route.interface';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';


@Injectable({
  providedIn: 'root'
})
export class SmartRoutingService {
  // Backend-URL konfigurieren
  private apiUrl = environment.apiUrl || 'http://localhost:8050';

  constructor(private http: HttpClient) { }

  updateRoute(routeData: any): Observable<any> {
    const headers = new HttpHeaders({ 'Content-Type': 'application/json' });
    console.log('Sending route request to backend:', routeData);
    
    // API-Endpunkt des Backends ansprechen
    return this.http.post(`${this.apiUrl}/update_route`, routeData, { headers });
  }
}