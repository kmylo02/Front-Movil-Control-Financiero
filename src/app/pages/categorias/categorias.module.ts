import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { CategoriasPageRoutingModule } from './categorias-routing.module';
import { CategoriasPage } from './categorias.page';
import { IconComponent } from '../../shared/ui/icon.component';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, CategoriasPageRoutingModule, IconComponent],
  declarations: [CategoriasPage],
})
export class CategoriasPageModule {}
