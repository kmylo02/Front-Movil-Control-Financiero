import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular';
import { AuthService } from '../core/services/auth.service';
import { NotificationsService } from '../core/services/notifications.service';
import { ThemeService } from '../core/services/theme.service';
import { LOGOUT_ROLE, MoreLink, MoreSheetComponent } from './more-sheet.component';

/** Secciones de la hoja "Más" (§2.2). */
const MORE_LINKS: readonly MoreLink[] = [
  { path: '/tabs/ingresos', label: 'Ingresos', icon: 'arrow-down-left' },
  { path: '/tabs/recurrentes', label: 'Recurrentes', icon: 'repeat' },
  // TODO(Fase 7): Presupuesto { path: '/tabs/presupuesto', icon: 'target' } cuando exista la página.
  { path: '/tabs/reportes', label: 'Reportes', icon: 'bar-chart' },
  { path: '/tabs/categorias', label: 'Categorías', icon: 'tag' },
  // TODO(Fase 8): Notificaciones { path: '/tabs/notificaciones', icon: 'bell' } con su contador.
];

/** Pantallas que viven dentro de "Más": con ellas abiertas, "Más" se marca activo. */
const MORE_PATHS = MORE_LINKS.map((l) => l.path);

/** MobileNav (§2.2): Resumen, Gastos, "+" (registrar gasto), Agenda y "Más". */
@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  standalone: false,
})
export class TabsPage implements OnInit {
  private readonly modals = inject(ModalController);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationsService);
  private readonly theme = inject(ThemeService);

  protected readonly unread$ = this.notifications.unreadCount$;
  protected moreOpen = false;

  ngOnInit(): void {
    this.notifications.getUnreadCount().subscribe({ error: () => undefined });
    // Por si el tema se cambió en la web desde el último inicio de sesión.
    this.theme.syncFromServer();
  }

  protected get inMore(): boolean {
    const path = this.router.url.split(/[?#]/)[0];
    return MORE_PATHS.some((p) => path === p || path.startsWith(p + '/'));
  }

  // TODO(Fase 4): la página de Gastos debe abrir el formulario al recibir ?nuevo=1.
  protected addExpense(): void {
    void this.router.navigate(['/tabs/gastos'], { queryParams: { nuevo: 1 } });
  }

  protected async openMore(): Promise<void> {
    if (this.moreOpen) return;
    this.moreOpen = true;
    let result: { data?: string; role?: string };
    try {
      const sheet = await this.modals.create({
        component: MoreSheetComponent,
        componentProps: {
          user: this.auth.currentUser,
          unread: this.notifications.unreadCount$.value,
          currentPath: this.router.url.split(/[?#]/)[0],
          links: MORE_LINKS,
          notificationsPath: '',
        },
        cssClass: 'cf-sheet',
        breakpoints: [0, 1],
        initialBreakpoint: 1,
        handle: false,
      });
      await sheet.present();
      result = await sheet.onWillDismiss<string>();
    } finally {
      // Si create() o present() fallan, el botón "Más" no debe quedar inutilizado.
      this.moreOpen = false;
    }
    const { data, role } = result;
    if (role === LOGOUT_ROLE) {
      this.auth.logout();
    } else if (role === 'navigate' && data) {
      await this.router.navigateByUrl(data);
    }
  }
}
