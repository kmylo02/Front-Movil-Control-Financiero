import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { AuthFrameComponent } from './auth/auth-frame.component';
import { AuthGuard } from './core/guards/auth.guard';
import { NoAuthGuard } from './core/guards/no-auth.guard';
import { termsGuard } from './core/guards/terms.guard';

const routes: Routes = [
  { path: '', redirectTo: '/tabs/dashboard', pathMatch: 'full' },
  {
    // Pantallas sin sesión (y la de aceptar términos). Comparten la mayoría con la web.
    path: '',
    component: AuthFrameComponent,
    children: [
      {
        path: 'auth/login',
        canActivate: [NoAuthGuard],
        loadComponent: () => import('./auth/login/login.page').then(m => m.LoginPage),
      },
      {
        path: 'auth/register',
        canActivate: [NoAuthGuard],
        loadComponent: () =>
          import('./features/auth/register/register.component').then(m => m.RegisterComponent),
      },
      // Sin NoAuthGuard: el enlace del correo debe abrirse aunque haya una sesión iniciada.
      {
        path: 'auth/forgot-password',
        loadComponent: () =>
          import('./features/auth/forgot-password/forgot-password.component').then(m => m.ForgotPasswordComponent),
      },
      {
        path: 'auth/reset-password',
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password.component').then(m => m.ResetPasswordComponent),
      },
      { path: 'auth', redirectTo: 'auth/login', pathMatch: 'full' },
      {
        path: 'legal/:doc',
        loadComponent: () => import('./features/legal/legal.component').then(m => m.LegalComponent),
      },
      {
        path: 'aceptar-terminos',
        canActivate: [AuthGuard],
        loadComponent: () =>
          import('./features/auth/accept-terms/accept-terms.component').then(m => m.AcceptTermsComponent),
      },
    ],
  },
  {
    path: 'tabs',
    canActivate: [AuthGuard, termsGuard],
    loadChildren: () => import('./tabs/tabs.module').then(m => m.TabsPageModule),
  },
  { path: '**', redirectTo: '/tabs/dashboard' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
