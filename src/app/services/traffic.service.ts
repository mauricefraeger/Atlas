import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class TrafficService {
  private readonly HERE_API_KEY = 'UvB3Efc9GyB3ujjIIIgjzXm_jbJJLHfUr0GyuuJq9pM';
  private readonly BASE_URL = 'https://traffic.ls.hereapi.com/traffic/6.2';

  constructor(private http: HttpClient) {}

  getTrafficInfo(bbox: string): Observable<any> {
    return this.http.get(`${this.BASE_URL}/flow.json`, {
      params: {
        apiKey: this.HERE_API_KEY,
        bbox: bbox,
        responseattributes: 'sh,fc',
      }
    });
  }
}