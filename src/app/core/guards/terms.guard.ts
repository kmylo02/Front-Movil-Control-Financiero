// ARCHIVO GENERADO: no editar a mano.
// Origen: frontend-web/src/app/core/guards/terms.guard.ts. Para cambiarlo, edita el original y ejecuta
// `npm run sync:web` en frontend-mobile.

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Si hay una versión nueva de términos y privacidad sin aceptar, se pide antes de entrar (§5.2). */
export const termsGuard: CanActivateFn = () => {
  const router = inject(Router);
  const user = inject(AuthService).currentUser;
  return user?.mustAcceptTerms ? router.createUrlTree(['/aceptar-terminos']) : true;
};
