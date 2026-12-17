import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ReportesPageRoutingModule } from './reportes-routing.module';
import { ReportesPage } from './reportes.page';
import { IconComponent } from '../../shared/ui/icon.component';

@NgModule({
  imports: [CommonModule, IonicModule, ReportesPageRoutingModule, IconComponent],
  declarations: [ReportesPage],
})
export class ReportesPageModule {}
