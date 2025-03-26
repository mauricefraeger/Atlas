import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class BoundingBoxService {
  private boundingBoxSubject = new Subject<any>();
  boundingBox$ = this.boundingBoxSubject.asObservable();

  setBoundingBox(bounds: any) {
    this.boundingBoxSubject.next(bounds);
  }
}