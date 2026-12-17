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
      {
        path: 'gastos',
        data: { kind: 'expense' },
        loadChildren: () => import('../pages/movimientos/movimientos.module').then(m => m.MovimientosPageModule),
      },
      {
        path: 'ingresos',
        data: { kind: 'income' },
        loadChildren: () => import('../pages/movimientos/movimientos.module').then(m => m.MovimientosPageModule),
      },
      {
        path: 'recurrentes',
        loadChildren: () => import('../pages/recurrentes/recurrentes.module').then(m => m.RecurrentesPageModule),
      },
      {
        path: 'presupuesto',
        loadChildren: () => import('../pages/presupuesto/presupuesto.module').then(m => m.PresupuestoPageModule),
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
