import { Component, ElementRef, OnInit, ViewChild, OnDestroy, HostListener } from '@angular/core';
import { MapService } from 'src/app/services/map.service';
import { DataService } from 'src/app/services/data.service'; // Hinzufügen
import { environment } from 'src/environments/environment';
import { FilterSpecification } from 'maplibre-gl';

@Component({
  selector: 'app-menu',
  templateUrl: './menu.component.html',
  styleUrls: ['./menu.component.scss']
})
export class MenuComponent implements OnInit, OnDestroy {
  @ViewChild('menuWrapper') menuWrapper?: ElementRef<HTMLDivElement>;
  @ViewChild('featureContainer') featureContainer?: ElementRef;
  @ViewChild('toggleFeaturesButton') toggleFeaturesButton?: ElementRef;
 
  isOpen = false;
  isHidden = true;
  isSmallScreen = false;
  topLeft?: HTMLElement;
  topRight?: HTMLElement;
  bottomLeft?: HTMLElement;
  logo_1 = environment.footerLogo1;
  logo_2 = environment.footerLogo2;

  layerVisibility = {
    height: true,
    weight: true,
    width: true
  };

  // Selected tab for the "Daten" section: 'content' | 'add' | 'share'
  // Include 'find' so the template can compare/use that tab without type errors
  dataTab: 'content' | 'add' | 'share' | 'find' = 'content';

  constructor(
    public mapService: MapService,
    public dataService: DataService // Hinzufügen für direkten Zugriff wenn nötig
  ) {}

  ngOnInit(): void {
    this.initializeMapControls();
    this.setupResponsiveLayout();
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', () => this.updateControlPositions());
  }

  toggleMenu(): void {
    this.isOpen = !this.isOpen;
    this.isHidden = !this.isOpen;
    if (this.menuWrapper) {
      const wrapper = this.menuWrapper.nativeElement;
      if (this.isOpen) {
        wrapper.style.display = 'block';
        wrapper.style.visibility = 'visible';
        wrapper.style.transform = 'translateX(0)';
      } else {
        wrapper.style.transform = 'translateX(-600px)';
      }
    }
    this.updateControlPositions();
  }

  toggle(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.toggleMenu();
  }

  // New helper to switch tabs in the "Daten" section
  setDataTab(tab: 'content' | 'add' | 'share' | 'find') {
    this.dataTab = tab;
  }

  // Fix: Alias für Template-Aufrufe
  selectDataTab(tab: 'content' | 'add' | 'share' | 'find') {
    this.setDataTab(tab);
  }
  

  private initializeMapControls(): void {
    this.topLeft = document.querySelector(".maplibregl-ctrl-top-left") as HTMLElement;
    this.topRight = document.querySelector(".maplibregl-ctrl-top-right") as HTMLElement;
    this.bottomLeft = document.querySelector(".maplibregl-ctrl-bottom-left") as HTMLElement;
    this.updateControlPositions();
  }

  private setupResponsiveLayout(): void {
    if (window.innerWidth <= 768) {
      this.isSmallScreen = true;
      this.updateControlPositions();
    }
    
    window.matchMedia('(max-width: 768px)').addEventListener('change', (e) => {
      this.isSmallScreen = e.matches;
      this.updateControlPositions();
    });
    
    window.addEventListener('resize', () => this.updateControlPositions());
  }

  private updateControlPositions(): void {
    if (this.topLeft && this.topRight && this.bottomLeft) {
      const menuWidth = this.menuWrapper?.nativeElement.offsetWidth || 0;
      const offset = this.isOpen ? menuWidth : 0;
      
      this.topLeft.style.left = `${offset}px`;
      this.topRight.style.right = '0px';
      this.bottomLeft.style.left = `${offset}px`;
    }
  }

  // Add new method
  toggleLayerVisibility(type: string): void {
    if (!this.mapService.map) return;
    
    // Create filter based on visible layers
    const filter = [
      'match',
      ['get', 'type'],
      ...(this.layerVisibility.height ? ['Höhe', true] : []),
      ...(this.layerVisibility.weight ? ['Gewicht', true] : []),
      ...(this.layerVisibility.width ? ['Breite', true] : []),
      false
    ];
    
    this.mapService.map.setFilter('detected-points-layer', filter as FilterSpecification);
  }
}