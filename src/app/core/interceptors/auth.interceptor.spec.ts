import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { SessionService } from '../services/session.service';
import { AuthInterceptor } from './auth.interceptor';

describe('AuthInterceptor (móvil)', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let router: jasmine.SpyObj<Router>;
  let session: { token: string | null; clear: jasmine.Spy };

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    session = { token: 'jwt-de-prueba', clear: jasmine.createSpy('clear').and.resolveTo() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
        { provide: Router, useValue: router },
        { provide: SessionService, useValue: session },
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => ctrl.verify());

  it('manda el token a nuestra API', () => {
    http.get(`${environment.apiUrl}/expenses`).subscribe();
    const req = ctrl.expectOne(`${environment.apiUrl}/expenses`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer jwt-de-prueba');
    req.flush([]);
  });

  it('NO manda el token a un tercero (B7)', () => {
    http.get('https://api.tercero.example/tasas').subscribe();
    const req = ctrl.expectOne('https://api.tercero.example/tasas');
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });

  it('un 401 de la API borra la sesión y lleva al login', () => {
    http.get(`${environment.apiUrl}/expenses`).subscribe({ error: () => undefined });
    ctrl.expectOne(`${environment.apiUrl}/expenses`).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(session.clear).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('un 401 en login o device-login no cierra la sesión ni redirige', () => {
    for (const path of ['login', 'device-login']) {
      http.post(`${environment.apiUrl}/auth/${path}`, {}).subscribe({ error: () => undefined });
      ctrl.expectOne(`${environment.apiUrl}/auth/${path}`).flush({}, { status: 401, statusText: 'Unauthorized' });
    }
    expect(session.clear).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
