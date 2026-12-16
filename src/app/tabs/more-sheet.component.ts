import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  Input,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ModalController } from '@ionic/angular';
import { User } from '../core/models';
import { ThemePickerComponent } from '../layout/theme-picker.component';
import { IconComponent, IconName } from '../shared/ui/icon.component';

export interface MoreLink {
  path: string;
  label: string;
  icon: IconName;
}

/** Rol con que se cierra la hoja cuando el usuario confirma el cierre de sesión. */
export const LOGOUT_ROLE = 'logout';

/**
 * Hoja "Más" del MobileNav (§2.2). La confirmación de cierre de sesión aparece dentro
 * de la misma hoja, como en el diseño, con el foco inicial en "Cancelar" (§4).
 */
@Component({
  selector: 'app-more-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Sin IonicModule: traería su propio ModalController en lugar del de la app.
  imports: [IconComponent, ThemePickerComponent],
  styleUrls: ['./more-sheet.component.scss'],
  template: `
    <div class="cf-sheet__scroll sheet" role="document">
      <span class="handle" aria-hidden="true"></span>
      @if (!confirming()) {
        <h2 class="cf-sr-only">Más opciones</h2>
        <div class="who">
          <span class="avatar" aria-hidden="true">{{ initials }}</span>
          <span class="names">
            <span class="name">{{ user?.name }}</span>
            <span class="email">{{ user?.email }}</span>
          </span>
        </div>
        <ul class="links">
          @for (link of links; track link.path) {
            <li>
              <button
                type="button"
                class="link"
                [class.is-active]="isCurrent(link.path)"
                [attr.aria-current]="isCurrent(link.path) ? 'page' : null"
                (click)="go(link.path)"
              >
                <cf-icon [name]="link.icon" />
                <span class="label">{{ link.label }}</span>
                @if (link.path === notificationsPath && unread > 0) {
                  <span class="badge">{{ unread }} {{ unread === 1 ? 'nueva' : 'nuevas' }}</span>
                }
              </button>
            </li>
          }
        </ul>
        <cf-theme-picker class="theme" />
        <button #logoutButton type="button" class="logout" (click)="setConfirming(true)">
          <cf-icon name="logout" />
          Cerrar sesión
        </button>
      } @else {
        <div class="confirm" role="alertdialog" aria-labelledby="cf-logout-h" aria-describedby="cf-logout-d">
          <h2 id="cf-logout-h">¿Cerrar sesión?</h2>
          <p id="cf-logout-d">
            <!-- TODO(Fase 2 / B1): al cerrar sesión se conservan las credenciales biométricas; si eso cambia, volver al texto del diseño. -->
            Tus datos quedan guardados. Podrás volver a entrar con tu huella o con tu correo y contraseña.
          </p>
          <button type="button" class="confirm__btn" (click)="logout()">Cerrar sesión</button>
          <button #cancel type="button" class="confirm__cancel" (click)="setConfirming(false)">
            Cancelar
          </button>
        </div>
      }
    </div>
  `,
})
export class MoreSheetComponent {
  private readonly modal = inject(ModalController);
  private readonly injector = inject(Injector);
  private readonly cancel = viewChild<ElementRef<HTMLButtonElement>>('cancel');
  private readonly logoutButton = viewChild<ElementRef<HTMLButtonElement>>('logoutButton');

  // Entradas vía componentProps de ModalController.
  @Input() user: User | null = null;
  @Input() unread = 0;
  @Input() currentPath = '';
  @Input() links: readonly MoreLink[] = [];
  @Input() notificationsPath = '';

  protected readonly confirming = signal(false);

  protected get initials(): string {
    const parts = (this.user?.name ?? '').trim().split(/\s+/).filter(Boolean);
    const letters =
      parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '').slice(0, 2);
    return letters.toUpperCase() || '·';
  }

  /** §4: en la confirmación el foco va a "Cancelar"; al cancelar vuelve a "Cerrar sesión". */
  protected setConfirming(value: boolean): void {
    this.confirming.set(value);
    afterNextRender(
      () => (value ? this.cancel() : this.logoutButton())?.nativeElement.focus(),
      { injector: this.injector },
    );
  }

  protected isCurrent(path: string): boolean {
    return this.currentPath === path || this.currentPath.startsWith(path + '/');
  }

  protected async go(path: string): Promise<void> {
    await this.modal.dismiss(path, 'navigate');
  }

  protected async logout(): Promise<void> {
    await this.modal.dismiss(null, LOGOUT_ROLE);
  }
}
