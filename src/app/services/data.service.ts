import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

export interface UserUpdate {
  id: string;
  name: string;
  type: 'geo-info' | 'overpass-query' | 'manual-upload'; // Entferne 'spatial-analysis'
  data: any;
  timestamp: Date;
  query?: string;
}

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private userUpdates: UserUpdate[] = [];
  private userUpdatesSubject = new BehaviorSubject<UserUpdate[]>([]);
  private visibleLayerIds = new BehaviorSubject<Set<string>>(new Set());

  constructor(private zone: NgZone) { }

  getUserUpdates(): Observable<UserUpdate[]> {
    return this.userUpdatesSubject.asObservable();
  }

  getVisibleLayerIds(): Observable<Set<string>> {
    return this.visibleLayerIds.asObservable();
  }

  addUserUpdate(update: UserUpdate): void {
    this.zone.run(() => {
      // Prüfe auf ID-Kollisionen und verhindere sie
      let finalUpdate = { ...update };
      let counter = 1;
      
      while (this.userUpdates.find(u => u.id === finalUpdate.id)) {
        finalUpdate.id = `${update.id}_${counter}`;
        counter++;
      }
      
      // Validiere dass Name gesetzt ist
      if (!finalUpdate.name || finalUpdate.name.trim() === '') {
        finalUpdate.name = 'Unbenannter Layer';
      }
      
      // Füge Update hinzu
      this.userUpdates = [...this.userUpdates, finalUpdate];
      
      // Layer standardmäßig sichtbar machen
      const newVisibleSet = new Set(this.visibleLayerIds.value);
      newVisibleSet.add(finalUpdate.id);
      this.visibleLayerIds.next(newVisibleSet);
      
      // Updates propagieren
      this.userUpdatesSubject.next([...this.userUpdates]);
    });
  }

  removeUserUpdate(id: string): void {
    this.zone.run(() => {
      this.userUpdates = this.userUpdates.filter(u => u.id !== id);
      const newSet = new Set(this.visibleLayerIds.value);
      newSet.delete(id);
      this.visibleLayerIds.next(newSet);
      this.userUpdatesSubject.next(this.userUpdates);
    });
  }

  toggleLayerVisibility(layerId: string): void {
    this.zone.run(() => {
      const newSet = new Set(this.visibleLayerIds.value);
      if (newSet.has(layerId)) newSet.delete(layerId); else newSet.add(layerId);
      this.visibleLayerIds.next(newSet);
    });
  }

  updateLayerName(id: string, newName: string): void {
    this.zone.run(() => {
      this.userUpdates = this.userUpdates.map(u => u.id === id ? { ...u, name: newName } : u);
      this.userUpdatesSubject.next(this.userUpdates);
    });
  }

  downloadUserUpdate(update: UserUpdate): void {
    try {
      const blob = new Blob([JSON.stringify(update.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (update.name || 'datensatz') + '.geojson';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Download fehlgeschlagen', e);
    }
  }
}
