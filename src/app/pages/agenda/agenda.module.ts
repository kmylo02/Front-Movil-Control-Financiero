import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { AgendaPageRoutingModule } from './agenda-routing.module';
import { AgendaPage } from './agenda.page';
import { IconComponent } from '../../shared/ui/icon.component';

@NgModule({
  imports: [CommonModule, IonicModule, AgendaPageRoutingModule, IconComponent],
  declarations: [AgendaPage],
})
export class AgendaPageModule {}
