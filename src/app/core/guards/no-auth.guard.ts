import { Injectable, inject } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { SessionService } from '../services/session.service';

@Injectable({ providedIn: 'root' })
export class NoAuthGuard implements CanActivate {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  canActivate(): boolean {
    if (!this.session.token) return true;
    this.router.navigate(['/tabs/dashboard']);
    return false;
  }
}
