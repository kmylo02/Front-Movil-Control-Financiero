import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { MovimientosPageRoutingModule } from './movimientos-routing.module';
import { MovimientosPage } from './movimientos.page';
import { IconComponent } from '../../shared/ui/icon.component';

/** Gastos e ingresos comparten pantalla; la ruta indica cuál con `data: { kind }`. */
@NgModule({
  imports: [CommonModule, IonicModule, MovimientosPageRoutingModule, IconComponent],
  declarations: [MovimientosPage],
})
export class MovimientosPageModule {}
