import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MapComponent } from 'src/app/components/map/map.component'; // Importiere die MapComponent
import { SmartRoutingComponent } from '../smartrouting/smartrouting.component';

const routes: Routes = [
  { path: '', redirectTo: '/map', pathMatch: 'full' }, // Standardroute
  { path: 'map', component: MapComponent }, // Route für die MapComponent
  { path: 'smartrouting', component: SmartRoutingComponent }

];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}