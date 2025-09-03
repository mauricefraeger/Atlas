import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { WebAppService } from '../../services/webapp.service';

@Component({
  selector: 'app-webapp-overlay',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div *ngIf="webAppService.showWebApp$ | async" class="webapp-overlay">
      <div class="webapp-header">
        <button (click)="backToMap()" class="back-button">
          <i class="bi bi-arrow-left"></i> Zurück zur Karte
        </button>
        <h3 *ngIf="webAppService.selectedWebApp$ | async as app">{{ app.name }}</h3>
        <button *ngIf="webAppService.selectedWebApp$ | async as app" 
                (click)="openInNewTab(app.url)" 
                class="new-tab-button">
          <i class="bi bi-box-arrow-up-right"></i> In neuem Tab öffnen
        </button>
      </div>
      
      <!-- Customized Embed Code -->
      <div *ngIf="webAppService.isCustomEmbed$ | async" 
           class="custom-embed-container"
           [innerHTML]="webAppService.safeEmbedCode$ | async">
      </div>
      
      <!-- Standard iFrame -->
      <ng-container *ngIf="!(webAppService.isCustomEmbed$ | async)">
        <div *ngIf="iframeError" class="iframe-error">
          <div class="error-message">
            <i class="bi bi-exclamation-triangle"></i>
            <p>Diese Website kann nicht eingebettet werden aufgrund von Sicherheitseinstellungen.</p>
            <button (click)="openInNewTab(currentUrl)" class="open-btn">
              In neuem Tab öffnen
            </button>
          </div>
        </div>
        
        <iframe *ngIf="webAppService.safeUrl$ | async" 
                [src]="webAppService.safeUrl$ | async" 
                class="webapp-frame" 
                allow="fullscreen" 
                sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                (error)="handleIframeError()"
                (load)="resetIframeError()">
        </iframe>
      </ng-container>
    </div>
  `,
  styles: [`
    .webapp-overlay {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background-color: white;
      z-index: 9999;
      display: flex;
      flex-direction: column;
    }
    
    .webapp-header {
      background-color: #f5f5f5;
      padding: 15px;
      display: flex;
      align-items: center;
      border-bottom: 1px solid #ddd;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    }
    
    .back-button, .new-tab-button {
      padding: 8px 15px;
      background-color: #007bff;
      color: white;
      border: none;
      border-radius: 3px;
      cursor: pointer;
      display: flex;
      align-items: center;
      font-weight: 500;
      transition: background-color 0.2s;
    }
    
    .back-button {
      margin-right: 15px;
    }
    
    .new-tab-button {
      margin-left: auto;
      background-color: #28a745;
    }
    
    .back-button i, .new-tab-button i {
      margin-right: 5px;
    }
    
    .back-button:hover {
      background-color: #0056b3;
    }
    
    .new-tab-button:hover {
      background-color: #218838;
    }
    
    .iframe-error {
      flex-grow: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      background-color: #f8f9fa;
    }
    
    .error-message {
      text-align: center;
      padding: 30px;
      background-color: white;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      max-width: 500px;
    }
    
    .error-message i {
      font-size: 48px;
      color: #ffc107;
      margin-bottom: 15px;
    }
    
    .error-message p {
      margin-bottom: 20px;
      color: #343a40;
      font-size: 16px;
    }
    
    .open-btn {
      padding: 8px 20px;
      background-color: #007bff;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 500;
    }
    
    .open-btn:hover {
      background-color: #0056b3;
    }
    
    .webapp-frame {
      flex-grow: 1;
      border: none;
      width: 100%;
      height: 100%;
    }
    
    .custom-embed-container {
      flex-grow: 1;
      width: 100%;
      height: 100%;
    }
  `]
})
export class WebAppOverlayComponent {
  iframeError = false;
  currentUrl = '';

  constructor(public webAppService: WebAppService) {
    this.webAppService.selectedWebApp$.subscribe(app => {
      if (app) {
        this.currentUrl = app.url;
        this.iframeError = false;
      }
    });
  }

  backToMap(): void {
    this.webAppService.backToMap();
    this.iframeError = false;
  }

  openInNewTab(url: string): void {
    window.open(url, '_blank');
  }

  handleIframeError(): void {
    this.iframeError = true;
  }

  resetIframeError(): void {
    this.iframeError = false;
  }
}