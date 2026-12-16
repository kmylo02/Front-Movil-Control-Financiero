import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { BiometricService } from './biometric.service';
import { SessionService } from './session.service';

const base = `${environment.apiUrl}/auth`;
const user = { id: '1', name: 'Ana', email: 'a@b.co', currency: 'COP', themePreference: 'light' as const };

describe('AuthService (móvil)', () => {
  let service: AuthService;
  let ctrl: HttpTestingController;
  let session: jasmine.SpyObj<SessionService>;
  let biometric: jasmine.SpyObj<BiometricService>;
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    session = jasmine.createSpyObj<SessionService>('SessionService', ['save', 'saveUser', 'clear'], { token: null, user: null });
    session.save.and.resolveTo();
    session.saveUser.and.resolveTo();
    session.clear.and.resolveTo();
    biometric = jasmine.createSpyObj<BiometricService>('BiometricService', ['enable', 'disable', 'deviceId']);
    biometric.disable.and.resolveTo();
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SessionService, useValue: session },
        { provide: BiometricService, useValue: biometric },
        { provide: Router, useValue: router },
      ],
    });
    service = TestBed.inject(AuthService);
    ctrl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => ctrl.verify());

  it('login guarda la sesión en el almacén seguro antes de entregar la respuesta', done => {
    service.login('a@b.co', 'clave-segura-1').subscribe(res => {
      expect(session.save).toHaveBeenCalledWith('jwt', user);
      expect(res.user.id).toBe('1');
      done();
    });
    ctrl.expectOne(`${base}/login`).flush({ access_token: 'jwt', user });
  });

  it('register envía la aceptación de términos', () => {
    service.register('Ana', 'a@b.co', 'clave-segura-1', true).subscribe();
    const req = ctrl.expectOne(`${base}/register`);
    expect(req.request.body).toEqual({ name: 'Ana', email: 'a@b.co', password: 'clave-segura-1', acceptTerms: true });
    req.flush({ access_token: 'jwt', user });
  });

  it('deviceLogin manda el id y el token del dispositivo', () => {
    service.deviceLogin({ deviceId: 'abc', deviceToken: 'tok' }).subscribe();
    const req = ctrl.expectOne(`${base}/device-login`);
    expect(req.request.body).toEqual({ deviceId: 'abc', deviceToken: 'tok' });
    req.flush({ access_token: 'jwt', user });
  });

  it('enableBiometric pide un token de dispositivo al backend y lo guarda protegido por la huella', async () => {
    biometric.enable.and.resolveTo();
    const done = service.enableBiometric('clave-segura-1');
    const req = ctrl.expectOne(`${base}/devices`);
    expect(req.request.body.platform).toMatch(/android|ios|web/);
    expect(req.request.body.password).toBe('clave-segura-1');
    req.flush({ deviceId: 'abc', deviceToken: 'tok' });
    await done;
    expect(biometric.enable).toHaveBeenCalledWith({ deviceId: 'abc', deviceToken: 'tok' });
  });

  it('si la huella no se confirma, da de baja el token recién emitido', async () => {
    biometric.enable.and.rejectWith(new Error('cancelado'));
    const done = service.enableBiometric('clave-segura-1');
    ctrl.expectOne(`${base}/devices`).flush({ deviceId: 'abc', deviceToken: 'tok' });
    await expectAsync(done).toBeRejected();
    expect(ctrl.expectOne(`${base}/devices/abc`).request.method).toBe('DELETE');
  });

  it('disableBiometric da de baja el dispositivo en el servidor y borra el token local', async () => {
    biometric.deviceId.and.resolveTo('abc');
    const done = service.disableBiometric();
    await Promise.resolve();
    await Promise.resolve();
    ctrl.expectOne(`${base}/devices/abc`).flush(null, { status: 204, statusText: 'No Content' });
    await done;
    expect(biometric.disable).toHaveBeenCalled();
  });

  it('logout borra la sesión pero conserva la huella', () => {
    service.logout();
    expect(session.clear).toHaveBeenCalled();
    expect(biometric.disable).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('forgetSession borra la sesión sin navegar', () => {
    service.forgetSession();
    expect(session.clear).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('acceptTerms actualiza el usuario guardado', () => {
    service.acceptTerms().subscribe();
    ctrl.expectOne(`${base}/accept-terms`).flush({ ...user, mustAcceptTerms: false });
    expect(session.saveUser).toHaveBeenCalled();
    expect(service.currentUser?.mustAcceptTerms).toBeFalse();
  });
});
