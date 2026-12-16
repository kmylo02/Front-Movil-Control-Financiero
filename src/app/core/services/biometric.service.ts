import { Injectable, InjectionToken, inject } from '@angular/core';
import { SecureStore } from './secure-store';
import { AccessControl, NativeBiometric, NativeBiometricPlugin } from '@capgo/capacitor-native-biometric';

/** El plugin nativo, inyectable para poder reemplazarlo en las pruebas. */
export const NATIVE_BIOMETRIC = new InjectionToken<NativeBiometricPlugin>('NATIVE_BIOMETRIC', {
  providedIn: 'root',
  // Se envuelve: el proxy de Capacitor lanza "not implemented on web" si Angular busca
  // ngOnDestroy al destruir el inyector.
  factory: () => ({
    isAvailable: o => NativeBiometric.isAvailable(o),
    isCredentialsSaved: o => NativeBiometric.isCredentialsSaved(o),
    setCredentials: o => NativeBiometric.setCredentials(o),
    getSecureCredentials: o => NativeBiometric.getSecureCredentials(o),
    deleteCredentials: o => NativeBiometric.deleteCredentials(o),
  } as NativeBiometricPlugin),
});

/** Entrada del almacén protegido por huella. Distinta de la de versiones anteriores. */
const SERVER = 'control-financiero-device';
const PROMPT = { title: 'Control Financiero', negativeButtonText: 'Cancelar' };

export interface DeviceCredential {
  deviceId: string;
  deviceToken: string;
}

/** El usuario canceló la huella o el sistema la rechazó: no es un error que mostrar. */
export class BiometricCancelled extends Error {}

/** La llave del teléfono ya no sirve (p. ej. se registró una huella nueva): hay que entrar con contraseña. */
export class BiometricInvalidated extends Error {}

const DEVICE_ID_KEY = 'biometric_device_id';

/**
 * Acceso con huella (§7). Ya no se guarda la contraseña (B1): el teléfono guarda un token de
 * dispositivo que emite el backend (`POST /auth/devices`), en un almacén que el sistema
 * solo abre tras una huella válida (BIOMETRY_CURRENT_SET: si se registra una huella nueva,
 * el secreto se invalida y hay que volver a entrar con contraseña).
 */
@Injectable({ providedIn: 'root' })
export class BiometricService {
  private readonly native = inject(NATIVE_BIOMETRIC);
  private readonly store = inject(SecureStore);

  async isAvailable(): Promise<boolean> {
    try {
      return (await this.native.isAvailable()).isAvailable;
    } catch {
      return false;
    }
  }

  /** ¿Hay un dispositivo activado? No pide la huella ni lee el secreto. */
  async isEnabled(): Promise<boolean> {
    try {
      return (await this.native.isCredentialsSaved({ server: SERVER })).isSaved;
    } catch {
      return false;
    }
  }

  /** Guarda el token del dispositivo protegido por huella (el sistema pide confirmarla). */
  async enable(credential: DeviceCredential): Promise<void> {
    // El id no es secreto: se guarda aparte para poder dar de baja el dispositivo sin pedir huella.
    await this.store.set(DEVICE_ID_KEY, credential.deviceId);
    await this.native.setCredentials({
      username: credential.deviceId,
      password: credential.deviceToken,
      server: SERVER,
      accessControl: AccessControl.BIOMETRY_CURRENT_SET,
      ...PROMPT,
    });
  }

  /** Pide la huella y devuelve el token del dispositivo. Lanza BiometricCancelled si no se pasa. */
  async unlock(): Promise<DeviceCredential> {
    try {
      const creds = await this.native.getSecureCredentials({
        server: SERVER,
        reason: 'Verifica tu identidad para entrar',
        subtitle: 'Acceso con huella',
        description: '',
        ...PROMPT,
      });
      return { deviceId: creds.username, deviceToken: creds.password };
    } catch (err) {
      const text = `${(err as { code?: unknown })?.code ?? ''} ${(err as Error)?.message ?? ''}`;
      if (/invalidat|permanently|key.*(not found|invalid)/i.test(text)) throw new BiometricInvalidated();
      throw new BiometricCancelled();
    }
  }

  /** Id del dispositivo activado en este teléfono, para darlo de baja en el servidor. */
  deviceId(): Promise<string | null> {
    return this.store.get<string>(DEVICE_ID_KEY);
  }

  /** Borra el token de este teléfono (la baja en el servidor la hace AuthService). */
  async disable(): Promise<void> {
    await this.store.remove(DEVICE_ID_KEY);
    try {
      await this.native.deleteCredentials({ server: SERVER });
    } catch {
      // Ya no existía.
    }
  }

  /**
   * Quita lo que dejó la versión anterior (correo y contraseña guardados), si existe. Se
   * llama al arrancar: esa contraseña no debe seguir en el teléfono.
   */
  async purgeLegacyPassword(): Promise<void> {
    try {
      await this.native.deleteCredentials({ server: 'control-financiero-app' });
    } catch {
      // No había nada.
    }
  }
}
