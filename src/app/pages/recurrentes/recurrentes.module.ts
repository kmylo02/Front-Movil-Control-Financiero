import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { RecurrentesPageRoutingModule } from './recurrentes-routing.module';
import { RecurrentesPage } from './recurrentes.page';
import { IconComponent } from '../../shared/ui/icon.component';

@NgModule({
  imports: [CommonModule, IonicModule, RecurrentesPageRoutingModule, IconComponent],
  declarations: [RecurrentesPage],
})
export class RecurrentesPageModule {}
