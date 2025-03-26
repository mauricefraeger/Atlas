import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OverpassQueryComponent } from './overpass-query.component';

describe('OverpassQueryComponent', () => {
  let component: OverpassQueryComponent;
  let fixture: ComponentFixture<OverpassQueryComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OverpassQueryComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(OverpassQueryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
