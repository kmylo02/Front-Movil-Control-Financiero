import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { AuthService } from '../../core/services/auth.service';
import { BiometricCancelled, BiometricInvalidated, BiometricService } from '../../core/services/biometric.service';
import { apiErrorMessage } from '../../core/utils/api-error';
import { AuthShellComponent } from '../../shared/auth/auth-shell.component';
import { PasswordFieldComponent } from '../../shared/auth/password-field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { AuthResponse } from '../../core/models';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent, PasswordFieldComponent, IconComponent],
  template: `
    <cf-auth-shell aside="brand">
      <div class="cf-auth-head">
        <h1 class="cf-auth-title">Bienvenido de nuevo</h1>
        <p class="cf-auth-lead">Ingresa para revisar tus cuentas, gastos y presupuestos.</p>
      </div>

      <form class="cf-auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (error(); as message) {
          <p class="cf-form-alert" role="alert">{{ message }}</p>
        }

        <div class="cf-field">
          <label class="cf-label" for="login-email">Correo electrónico</label>
          <input
            class="cf-input"
            id="login-email"
            type="email"
            inputmode="email"
            autocomplete="email"
            autocapitalize="none"
            spellcheck="false"
            placeholder="tu@correo.com"
            formControlName="email"
            [attr.aria-invalid]="showEmailError() ? 'true' : null"
            [attr.aria-describedby]="showEmailError() ? 'login-email-error' : null"
          />
          @if (showEmailError()) {
            <span class="cf-field-error" id="login-email-error" role="alert">Escribe un correo válido.</span>
          }
        </div>

        <div class="cf-field">
          <div class="label-row">
            <label class="cf-label" for="login-password">Contraseña</label>
            <a class="cf-link" routerLink="/auth/forgot-password">¿La olvidaste?</a>
          </div>
          <cf-password-field
            inputId="login-password"
            [control]="form.controls.password"
            autocomplete="current-password"
            placeholder="Tu contraseña"
            [invalid]="showPasswordError()"
            [describedBy]="showPasswordError() ? 'login-password-error' : null"
          />
          @if (showPasswordError()) {
            <span class="cf-field-error" id="login-password-error" role="alert">Escribe tu contraseña.</span>
          }
        </div>

        <button type="submit" class="cf-btn cf-btn--primary cf-btn--lg cf-btn--block" [disabled]="loading()">
          {{ loading() ? 'Ingresando…' : 'Iniciar sesión' }}
          @if (!loading()) {
            <cf-icon name="arrow-right" [size]="18" [strokeWidth]="2" />
          }
        </button>

        @if (biometricReady()) {
          <button type="button" class="cf-btn cf-btn--secondary cf-btn--lg cf-btn--block" [disabled]="loading()" (click)="loginWithBiometric()">
            <cf-icon name="fingerprint" [size]="20" />
            Entrar con huella
          </button>
        }
      </form>

      <p class="cf-auth-alt">¿No tienes cuenta? <a class="cf-link" routerLink="/auth/register">Regístrate gratis</a></p>
    </cf-auth-shell>
  `,
  styles: `
    .label-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
    }
    .label-row .cf-link {
      font-size: 14px;
      min-height: 24px;
    }
  `,
})
export class LoginPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly biometric = inject(BiometricService);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertController);

  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    // Sin mínimo aquí: las cuentas anteriores al rediseño pueden tener contraseñas de 6.
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly biometricReady = signal(false);
  private readonly submitted = signal(false);

  constructor() {
    inject(Title).setTitle('Iniciar sesión · Control Financiero');
  }

  async ngOnInit(): Promise<void> {
    this.biometricReady.set((await this.biometric.isAvailable()) && (await this.biometric.isEnabled()));
  }

  protected showEmailError(): boolean {
    const c = this.form.controls.email;
    return c.invalid && (c.touched || this.submitted());
  }

  protected showPasswordError(): boolean {
    const c = this.form.controls.password;
    return c.invalid && (c.touched || this.submitted());
  }

  protected submit(): void {
    this.submitted.set(true);
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email.trim(), password).subscribe({
      next: async res => {
        await this.offerBiometric(password);
        this.goHome(res);
      },
      error: err => {
        this.error.set(apiErrorMessage(err, 'No pudimos iniciar sesión. Intenta de nuevo.'));
        this.loading.set(false);
      },
    });
  }

  /** Pide la huella y entra con el token del dispositivo guardado (nunca con la contraseña). */
  protected async loginWithBiometric(): Promise<void> {
    this.error.set('');
    let credential;
    try {
      credential = await this.biometric.unlock();
    } catch (err) {
      // Cancelar la huella no es un error que mostrar.
      if (err instanceof BiometricCancelled) return;
      if (err instanceof BiometricInvalidated) {
        await this.biometric.disable();
        this.biometricReady.set(false);
        this.error.set('Cambió la huella registrada en el teléfono. Entra con tu contraseña y vuelve a activarla.');
        return;
      }
      throw err;
    }
    this.loading.set(true);
    this.auth.deviceLogin(credential).subscribe({
      next: res => this.goHome(res),
      error: async err => {
        this.loading.set(false);
        if (err?.status === 401) {
          // Cambiaste la contraseña, pasó mucho tiempo o se dio de baja el dispositivo.
          await this.biometric.disable();
          this.biometricReady.set(false);
          this.error.set(
            'La huella ya no está activa en este teléfono. Entra con tu contraseña para activarla de nuevo.',
          );
        } else {
          this.error.set(apiErrorMessage(err, 'No pudimos iniciar sesión. Intenta de nuevo.'));
        }
      },
    });
  }

  /** Tras entrar con contraseña, ofrece activar la huella si el teléfono la tiene y aún no está activa. */
  private async offerBiometric(password: string): Promise<void> {
    try {
      if (!(await this.biometric.isAvailable()) || (await this.biometric.isEnabled())) return;
      const alert = await this.alerts.create({
        header: '¿Entrar con huella?',
        message: 'Podrás ingresar con tu huella sin escribir la contraseña. Puedes quitarla cuando quieras.',
        buttons: [
          { text: 'Ahora no', role: 'cancel' },
          { text: 'Activar', role: 'confirm' },
        ],
      });
      await alert.present();
      const { role } = await alert.onDidDismiss();
      if (role === 'confirm') await this.auth.enableBiometric(password);
    } catch {
      // Cancelar la confirmación de la huella no impide entrar.
    }
  }

  private goHome(res: AuthResponse): void {
    this.router.navigateByUrl(res.user.mustAcceptTerms ? '/aceptar-terminos' : '/tabs/dashboard', { replaceUrl: true });
  }
}
