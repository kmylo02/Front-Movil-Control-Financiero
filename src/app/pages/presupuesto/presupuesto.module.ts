import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { PresupuestoPageRoutingModule } from './presupuesto-routing.module';
import { PresupuestoPage } from './presupuesto.page';
import { IconComponent } from '../../shared/ui/icon.component';

@NgModule({
  imports: [CommonModule, IonicModule, PresupuestoPageRoutingModule, IconComponent],
  declarations: [PresupuestoPage],
})
export class PresupuestoPageModule {}
