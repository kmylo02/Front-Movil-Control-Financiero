import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { environment } from '../../../environments/environment';
import { BiometricCancelled, BiometricService } from '../../core/services/biometric.service';
import { SessionService } from '../../core/services/session.service';
import { LoginPage } from './login.page';

const base = `${environment.apiUrl}/auth`;
const user = { id: '1', name: 'Ana', email: 'a@b.co', currency: 'COP', themePreference: 'light' as const };

describe('LoginPage (móvil)', () => {
  let fixture: ComponentFixture<LoginPage>;
  let el: HTMLElement;
  let ctrl: HttpTestingController;
  let router: Router;
  let biometric: jasmine.SpyObj<BiometricService>;
  let alerts: jasmine.SpyObj<AlertController>;

  async function create(opts: { available?: boolean; enabled?: boolean } = {}) {
    biometric = jasmine.createSpyObj<BiometricService>('BiometricService', ['isAvailable', 'isEnabled', 'unlock', 'disable', 'enable']);
    biometric.isAvailable.and.resolveTo(opts.available ?? false);
    biometric.isEnabled.and.resolveTo(opts.enabled ?? false);
    biometric.disable.and.resolveTo();
    alerts = jasmine.createSpyObj<AlertController>('AlertController', ['create']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BiometricService, useValue: biometric },
        { provide: AlertController, useValue: alerts },
        {
          provide: SessionService,
          useValue: { token: null, user: null, save: () => Promise.resolve(), saveUser: () => Promise.resolve(), clear: () => Promise.resolve() },
        },
      ],
    });
    fixture = TestBed.createComponent(LoginPage);
    el = fixture.nativeElement;
    ctrl = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  const submit = () => el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  const flush = () => new Promise(r => setTimeout(r));

  afterEach(() => ctrl.verify());

  it('entra con contraseña y va al resumen', async () => {
    await create();
    type('#login-email', 'a@b.co');
    type('#login-password', 'clave-segura-1');
    submit();
    ctrl.expectOne(`${base}/login`).flush({ access_token: 'jwt', user });
    await flush();
    await flush();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/dashboard', { replaceUrl: true });
  });

  it('si faltan términos por aceptar, va a /aceptar-terminos', async () => {
    await create();
    type('#login-email', 'a@b.co');
    type('#login-password', 'x');
    submit();
    ctrl.expectOne(`${base}/login`).flush({ access_token: 'jwt', user: { ...user, mustAcceptTerms: true } });
    await flush();
    await flush();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/aceptar-terminos', { replaceUrl: true });
  });

  it('no muestra "Entrar con huella" si no hay dispositivo activado', async () => {
    await create({ available: true, enabled: false });
    expect(el.textContent).not.toContain('Entrar con huella');
  });

  it('con huella activada: la pide y entra con el token del dispositivo, sin tocar la contraseña', async () => {
    await create({ available: true, enabled: true });
    expect(el.textContent).toContain('Entrar con huella');
    biometric.unlock.and.resolveTo({ deviceId: 'abc', deviceToken: 'tok' });
    Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('huella'))!.click();
    await flush();
    const req = ctrl.expectOne(`${base}/device-login`);
    expect(req.request.body).toEqual({ deviceId: 'abc', deviceToken: 'tok' });
    req.flush({ access_token: 'jwt', user });
    await flush();
    await flush();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/dashboard', { replaceUrl: true });
  });

  it('si el usuario cancela la huella no pasa nada (ni error ni petición)', async () => {
    await create({ available: true, enabled: true });
    biometric.unlock.and.rejectWith(new BiometricCancelled());
    Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('huella'))!.click();
    await flush();
    fixture.detectChanges();
    ctrl.expectNone(`${base}/device-login`);
    expect(el.querySelector('.cf-form-alert')).toBeNull();
  });

  it('si el servidor rechaza el dispositivo (401): quita la huella local y explica por qué', async () => {
    await create({ available: true, enabled: true });
    biometric.unlock.and.resolveTo({ deviceId: 'abc', deviceToken: 'tok' });
    Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('huella'))!.click();
    await flush();
    ctrl.expectOne(`${base}/device-login`).flush({ message: 'Credenciales inválidas' }, { status: 401, statusText: 'Unauthorized' });
    await flush();
    fixture.detectChanges();
    expect(biometric.disable).toHaveBeenCalled();
    expect(el.querySelector('.cf-form-alert')!.textContent).toContain('La huella ya no está activa');
    expect(el.textContent).not.toContain('Entrar con huella');
  });

  it('tras entrar con contraseña ofrece activar la huella si el teléfono la tiene', async () => {
    await create({ available: true, enabled: false });
    alerts.create.and.resolveTo({ present: () => Promise.resolve(), onDidDismiss: () => Promise.resolve({ role: 'confirm' }) } as never);
    type('#login-email', 'a@b.co');
    type('#login-password', 'clave-segura-1');
    submit();
    ctrl.expectOne(`${base}/login`).flush({ access_token: 'jwt', user });
    await flush();
    await flush();
    expect(alerts.create).toHaveBeenCalled();
    // Al confirmar, se pide el alta del dispositivo con la contraseña recién escrita.
    const req = ctrl.expectOne(`${base}/devices`);
    expect(req.request.body.password).toBe('clave-segura-1');
    biometric.enable.and.resolveTo();
    req.flush({ deviceId: 'abc', deviceToken: 'tok' });
    await flush();
    await flush();
    expect(biometric.enable).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalled();
  });
});
