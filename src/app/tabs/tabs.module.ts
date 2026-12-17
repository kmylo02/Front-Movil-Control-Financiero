import { IonicModule } from '@ionic/angular';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';

import { TabsPageRoutingModule } from './tabs-routing.module';
import { CalculatorComponent } from '../shared/ui/calculator.component';
import { IconComponent } from '../shared/ui/icon.component';

import { TabsPage } from './tabs.page';

@NgModule({
  imports: [IonicModule, CommonModule, TabsPageRoutingModule, IconComponent, CalculatorComponent],
  declarations: [TabsPage],
})
export class TabsPageModule {}
