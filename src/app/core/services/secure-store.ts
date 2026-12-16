import { Injectable } from '@angular/core';
import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage';

/**
 * Almacén de secretos del dispositivo: Android Keystore (AES-GCM) / Keychain de iOS.
 * En el navegador (`ionic serve`) el plugin usa localStorage sin cifrar: solo sirve para
 * desarrollar.
 *
 * Es una clase aparte para poder reemplazarla en las pruebas por una en memoria.
 */
@Injectable({ providedIn: 'root' })
export class SecureStore {
  private ready: Promise<void> | undefined;

  private prepare(): Promise<void> {
    this.ready ??= (async () => {
      try {
        // Sin iCloud Keychain ni migración a otros equipos: la sesión es de este teléfono.
        await SecureStorage.setSynchronize(false);
        await SecureStorage.setDefaultKeychainAccess(KeychainAccess.whenUnlockedThisDeviceOnly);
        await SecureStorage.setKeyPrefix('cf_secure_');
      } catch {
        // Si el plugin no está disponible, get/set fallarán y la sesión no se guardará.
      }
    })();
    return this.ready;
  }

  async get<T>(key: string): Promise<T | null> {
    await this.prepare();
    try {
      return (await SecureStorage.get(key)) as T | null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.prepare();
    try {
      await SecureStorage.set(key, value as never);
    } catch {
      // No se pudo guardar: la sesión vale hasta cerrar la app.
    }
  }

  async remove(key: string): Promise<void> {
    await this.prepare();
    try {
      await SecureStorage.remove(key);
    } catch {
      // Ya no existía.
    }
  }
}
