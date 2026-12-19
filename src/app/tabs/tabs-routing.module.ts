import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TabsPage } from './tabs.page';

const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      {
        path: 'dashboard',
        loadChildren: () => import('../pages/dashboard/dashboard.module').then(m => m.DashboardPageModule),
      },
      // Gastos, Ingresos y Presupuesto están ocultos (Fase 11): sus pantallas siguen en el código,
      // para retomarlas basta volver a apuntar estas rutas a ellas.
      { path: 'gastos', redirectTo: '/tabs/agenda', pathMatch: 'full' },
      { path: 'ingresos', redirectTo: '/tabs/agenda', pathMatch: 'full' },
      { path: 'presupuesto', redirectTo: '/tabs/agenda', pathMatch: 'full' },
      {
        path: 'recurrentes',
        loadChildren: () => import('../pages/recurrentes/recurrentes.module').then(m => m.RecurrentesPageModule),
      },
      {
        path: 'reportes',
        loadChildren: () => import('../pages/reportes/reportes.module').then(m => m.ReportesPageModule),
      },
      {
        path: 'categorias',
        loadChildren: () => import('../pages/categorias/categorias.module').then(m => m.CategoriasPageModule),
      },
      {
        path: 'notificaciones',
        loadChildren: () => import('../pages/notificaciones/notificaciones.module').then(m => m.NotificacionesPageModule),
      },
      {
        path: 'agenda',
        loadChildren: () => import('../pages/agenda/agenda.module').then(m => m.AgendaPageModule),
      },
      { path: '', redirectTo: '/tabs/dashboard', pathMatch: 'full' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
})
export class TabsPageRoutingModule {}
