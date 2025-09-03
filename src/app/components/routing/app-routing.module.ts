import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MapComponent } from 'src/app/components/map/map.component'; // Importiere die MapComponent

const routes: Routes = [
  { path: '', redirectTo: '/map', pathMatch: 'full' }, // Standardroute
  { path: 'map', component: MapComponent }, // Route für die MapComponent

];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}