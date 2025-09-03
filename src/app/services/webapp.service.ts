import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { DomSanitizer, SafeResourceUrl, SafeHtml } from '@angular/platform-browser';

export interface WebApp {
  id: string;
  name: string;
  url: string;
  description: string;
  embedRestricted?: boolean; // Markiert Seiten mit bekannten Einbettungsbeschränkungen
  embedCode?: string; // Spezieller Einbettungscode für bestimmte WebApps
}

@Injectable({
  providedIn: 'root'
})
export class WebAppService {
  private selectedWebAppSource = new BehaviorSubject<WebApp | null>(null);
  private safeUrlSource = new BehaviorSubject<SafeResourceUrl | null>(null);
  private safeEmbedCodeSource = new BehaviorSubject<SafeHtml | null>(null);
  private showWebAppSource = new BehaviorSubject<boolean>(false);
  private isCustomEmbedSource = new BehaviorSubject<boolean>(false);

  selectedWebApp$ = this.selectedWebAppSource.asObservable();
  safeUrl$ = this.safeUrlSource.asObservable();
  safeEmbedCode$ = this.safeEmbedCodeSource.asObservable();
  showWebApp$ = this.showWebAppSource.asObservable();
  isCustomEmbed$ = this.isCustomEmbedSource.asObservable();

  constructor(private sanitizer: DomSanitizer) {}

  selectWebApp(webApp: WebApp): void {
    this.selectedWebAppSource.next(webApp);
    
    if (webApp.embedCode) {
      // Verwende den speziellen Einbettungscode
      this.safeEmbedCodeSource.next(this.sanitizer.bypassSecurityTrustHtml(webApp.embedCode));
      this.isCustomEmbedSource.next(true);
    } else {
      // Verwende die normale URL
      this.safeUrlSource.next(this.sanitizer.bypassSecurityTrustResourceUrl(webApp.url));
      this.isCustomEmbedSource.next(false);
    }
    
    this.showWebAppSource.next(true);
  }

  backToMap(): void {
    this.showWebAppSource.next(false);
    this.selectedWebAppSource.next(null);
    this.safeUrlSource.next(null);
    this.safeEmbedCodeSource.next(null);
  }
}