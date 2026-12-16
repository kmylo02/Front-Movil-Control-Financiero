import { Component } from '@angular/core';

/**
 * Página de Ionic que aloja las pantallas sin sesión (login, registro, recuperación, legales).
 * Ionic exige que cada ruta de su outlet sea un `ion-page` con `ion-content`; las pantallas
 * (compartidas con la web) son componentes sin Ionic y se muestran dentro de un router-outlet
 * normal anidado.
 */
@Component({
  selector: 'app-auth-frame',
  host: { class: 'ion-page' },
  template: `
    <ion-content [fullscreen]="true">
      <router-outlet />
    </ion-content>
  `,
  standalone: false,
})
export class AuthFrameComponent {}
