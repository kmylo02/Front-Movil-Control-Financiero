import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, from, map, switchMap, tap } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthResponse, User } from '../models';
import { BiometricService, DeviceCredential } from './biometric.service';
import { SessionService } from './session.service';
import { ThemeService } from './theme.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly base = `${environment.apiUrl}/auth`;
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly biometric = inject(BiometricService);
  private readonly theme = inject(ThemeService);

  private readonly userSubject = new BehaviorSubject<User | null>(this.session.user);
  currentUser$ = this.userSubject.asObservable();

  get currentUser(): User | null { return this.userSubject.value; }
  get isLoggedIn(): boolean { return !!this.session.token; }

  register(name: string, email: string, password: string, acceptTerms: boolean): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/register`, { name, email, password, acceptTerms }).pipe(
      switchMap(res => this.persist(res)),
    );
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/login`, { email, password }).pipe(
      switchMap(res => this.persist(res)),
    );
  }

  /** Entra con el token del dispositivo que se leyó tras pasar la huella. */
  deviceLogin(credential: DeviceCredential): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/device-login`, credential).pipe(
      switchMap(res => this.persist(res)),
    );
  }

  /**
   * Activa la huella: el backend emite un token para este teléfono y se guarda protegido por
   * la huella. Requiere sesión iniciada. Lanza si se cancela la confirmación de la huella.
   */
  async enableBiometric(password: string): Promise<void> {
    const credential = await new Promise<DeviceCredential>((resolve, reject) =>
      this.http
        .post<DeviceCredential>(`${this.base}/devices`, { platform: this.platform(), password })
        .subscribe({ next: resolve, error: reject }),
    );
    try {
      await this.biometric.enable(credential);
    } catch (err) {
      // Si la huella no se confirmó, el token emitido no sirve de nada: se da de baja.
      this.revokeDevice(credential.deviceId);
      throw err;
    }
  }

  /** Desactiva la huella: da de baja el dispositivo en el servidor y borra el token local. */
  async disableBiometric(): Promise<void> {
    const deviceId = await this.biometric.deviceId();
    if (deviceId) {
      // Con la sesión activa. Si no hay red, el token local se borra igual y el del servidor
      // vence solo (90 días sin uso) o al cambiar la contraseña.
      await new Promise<void>(resolve =>
        this.http.delete(`${this.base}/devices/${deviceId}`).subscribe({ next: () => resolve(), error: () => resolve() }),
      );
    }
    await this.biometric.disable();
  }

  /** Siempre responde 200 con el mismo mensaje, exista o no el correo. */
  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/forgot-password`, { email });
  }

  validateResetToken(token: string): Observable<{ valid: boolean }> {
    return this.http.get<{ valid: boolean }>(`${this.base}/reset-password/validate`, { params: { token } });
  }

  resetPassword(token: string, password: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/reset-password`, { token, password });
  }

  /** Acepta la versión vigente de términos y privacidad y actualiza el usuario guardado. */
  acceptTerms(): Observable<User> {
    return this.http.post<User>(`${this.base}/accept-terms`, {}).pipe(
      tap(user => {
        void this.session.saveUser(user);
        this.userSubject.next(user);
      }),
    );
  }

  /** Cierra la sesión pero conserva la huella: se puede volver a entrar con ella. */
  logout(): void {
    this.forgetSession();
    this.router.navigate(['/auth/login']);
  }

  /** Olvida la sesión sin navegar (p. ej. tras cambiar la contraseña con el enlace del correo). */
  forgetSession(): void {
    void this.session.clear();
    this.userSubject.next(null);
  }

  private revokeDevice(deviceId: string): void {
    this.http.delete(`${this.base}/devices/${deviceId}`).subscribe({ error: () => undefined });
  }

  private platform(): 'android' | 'ios' | 'web' {
    const ua = navigator.userAgent;
    return /android/i.test(ua) ? 'android' : /iphone|ipad/i.test(ua) ? 'ios' : 'web';
  }

  /** Guarda la sesión y recién entonces entrega la respuesta (el interceptor ya tiene el token). */
  private persist(res: AuthResponse): Observable<AuthResponse> {
    return from(this.storeSession(res)).pipe(map(() => res));
  }

  private async storeSession(res: AuthResponse): Promise<void> {
    await this.session.save(res.access_token, res.user);
    this.userSubject.next(res.user);
    this.theme.adopt(res.user.themePreference);
  }
}
