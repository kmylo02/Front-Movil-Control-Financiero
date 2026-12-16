import { Injectable, inject } from '@angular/core';
import { HttpRequest, HttpHandler, HttpEvent, HttpInterceptor, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { SessionService } from '../services/session.service';

/** Rutas públicas de /auth: un 401 ahí es "credenciales inválidas", no "sesión vencida". */
const PUBLIC_AUTH = /\/auth\/(login|register|forgot-password|reset-password|device-login)/;

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const toApi = request.url.startsWith(environment.apiUrl);
    const token = this.session.token;
    // El token solo viaja a nuestra API: una llamada a un tercero no debe recibirlo (B7).
    if (token && toApi) {
      request = request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
    }
    return next.handle(request).pipe(
      catchError((err: HttpErrorResponse) => {
        if (err.status === 401 && toApi && !PUBLIC_AUTH.test(request.url)) {
          void this.session.clear();
          this.router.navigate(['/auth/login']);
        }
        return throwError(() => err);
      }),
    );
  }
}
