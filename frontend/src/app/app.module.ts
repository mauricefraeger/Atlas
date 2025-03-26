import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AppComponent } from './app.component';
import { NavigationComponent } from './components/navigation/navigation.component';
import { MenuComponent } from './components/menu/menu.component';
import { MapComponent } from './components/map/map.component';
import { DesignComponent } from './components/design/design.component';
import { ControlsComponent } from './components/controls/controls.component';
import { PrintingComponent } from './components/printing/printing.component';
import { SharingComponent } from './components/sharing/sharing.component';
import { ColorsComponent } from './components/colors/colors.component';
import { DownloadComponent } from './components/download/download.component';
import { GroupEditorComponent } from './components/group-editor/group-editor.component';
import { LayerEditorComponent } from './components/layer-editor/layer-editor.component';
import { FooterComponent } from './components/footer/footer.component';
import { RoutingComponent } from './components/routing/routing.component';
import { MiningComponent } from './components/mining/mining.component'; // Import MiningComponent
import { AppRoutingModule } from './components/routing/app-routing.module';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { SmartRoutingComponent } from './components/smartrouting/smartrouting.component';
import { OverpassQueryComponent } from './components/overpass-query/overpass-query.component'; // Import OverpassQueryComponent

@NgModule({
  declarations: [
    AppComponent,
    NavigationComponent,
    MenuComponent,
    MapComponent,
    DesignComponent,
    ControlsComponent,
    PrintingComponent,
    SharingComponent,
    ColorsComponent,
    DownloadComponent,
    GroupEditorComponent,
    LayerEditorComponent,
    FooterComponent,
    RoutingComponent,
    MiningComponent,
    SmartRoutingComponent,
    OverpassQueryComponent  // Hier hinzufügen
  ],
  imports: [
    BrowserModule,
    FormsModule,
    ReactiveFormsModule,
    CommonModule,
    AppRoutingModule
  ],
  providers: [provideHttpClient(withInterceptorsFromDi())],
  bootstrap: [AppComponent]
})
export class AppModule {}