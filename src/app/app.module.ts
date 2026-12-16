import { NgModule, inject, provideAppInitializer } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { RouteReuseStrategy } from '@angular/router';
import { HttpClientModule, HTTP_INTERCEPTORS } from '@angular/common/http';

import { IonicModule, IonicRouteStrategy } from '@ionic/angular';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { AuthFrameComponent } from './auth/auth-frame.component';
import { AuthInterceptor } from './core/interceptors/auth.interceptor';
import { BiometricService } from './core/services/biometric.service';
import { SessionService } from './core/services/session.service';
import { NATIVE_THEME_PROVIDER } from './core/theme-native';
import { LEGAL_LINKS_NEW_TAB } from './shared/legal/legal-links';

@NgModule({
  declarations: [AppComponent, AuthFrameComponent],
  imports: [BrowserModule, IonicModule.forRoot(), AppRoutingModule, HttpClientModule],
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
    NATIVE_THEME_PROVIDER,
    // En el WebView una pestaña nueva saldría al navegador externo: se navega dentro de la app.
    { provide: LEGAL_LINKS_NEW_TAB, useValue: false },
    // La sesión vive en el almacén seguro (asíncrono): se carga antes de decidir la primera ruta.
    provideAppInitializer(() => {
      // La contraseña que guardaban versiones anteriores para la huella no debe seguir en el teléfono.
      void inject(BiometricService).purgeLegacyPassword();
      return inject(SessionService).init();
    }),
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
