import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { environment } from '../../../environments/environment';

/** Rutas de la web que la app puede abrir por enlace (lista cerrada). */
const OPENABLE_PATHS = ['/auth/reset-password'];

/**
 * Convierte un enlace https de la web en una ruta interna, o null si no hay que abrirlo.
 * Solo se aceptan enlaces del dominio de la web (`webUrl`) y de rutas de la lista: un enlace
 * ajeno que llegue a la app no puede llevarla a ninguna otra pantalla.
 */
export function resolveDeepLink(url: string, webUrl: string): string | null {
  try {
    const link = new URL(url);
    const web = new URL(webUrl);
    if (link.origin !== web.origin) return null;
    if (!OPENABLE_PATHS.includes(link.pathname)) return null;
    return `${link.pathname}${link.search}`;
  } catch {
    return null;
  }
}

/**
 * Abre la app desde el enlace del correo de recuperación (§7): si la app está instalada y el
 * dominio verificado (App Links), el enlace llega aquí; si no, abre la web normal.
 */
@Injectable({ providedIn: 'root' })
export class DeepLinkService {
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);

  init(): void {
    if (!Capacitor.isNativePlatform()) return;
    void App.addListener('appUrlOpen', event => {
      const path = resolveDeepLink(event.url, environment.webUrl);
      if (path) this.zone.run(() => void this.router.navigateByUrl(path));
    });
  }
}
