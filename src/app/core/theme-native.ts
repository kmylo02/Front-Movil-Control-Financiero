import { Provider } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { THEME_APPLIED } from './services/theme.service';

/** Fondo de la barra de estado en Android: el mismo del encabezado (surface-raised). */
const STATUS_BAR_COLOR = { light: '#10201B', dark: '#1A2E28' } as const;

/** Ajusta la barra de estado nativa cada vez que ThemeService aplica un tema. */
export function applyNativeTheme(theme: 'light' | 'dark'): void {
  if (!Capacitor.isNativePlatform()) return;
  // Encabezados oscuros en ambos temas: íconos claros en la barra de estado.
  StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  if (Capacitor.getPlatform() === 'android') {
    StatusBar.setBackgroundColor({ color: STATUS_BAR_COLOR[theme] }).catch(() => undefined);
  }
}

export const NATIVE_THEME_PROVIDER: Provider = { provide: THEME_APPLIED, useValue: applyNativeTheme };
