import { Injectable, inject } from '@angular/core';
import { User } from '../models';
import { SecureStore } from './secure-store';

const TOKEN_KEY = 'access_token';
const USER_KEY = 'user';

/**
 * Sesión en curso. El token y el usuario viven en memoria (lectura síncrona para el
 * interceptor y los guards) y se guardan en el Keystore/Keychain del dispositivo, no en
 * localStorage: así no entran a los respaldos de Android ni los lee un XSS (B5).
 *
 * `init()` se ejecuta al arrancar (APP_INITIALIZER), antes de que se decida la primera ruta.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly store = inject(SecureStore);
  private tokenValue: string | null = null;
  private userValue: User | null = null;

  get token(): string | null {
    return this.tokenValue;
  }

  get user(): User | null {
    return this.userValue;
  }

  async init(): Promise<void> {
    this.tokenValue = await this.store.get<string>(TOKEN_KEY);
    this.userValue = await this.store.get<User>(USER_KEY);
    await this.migrateLegacy();
  }

  /** Memoria primero (efecto inmediato) y luego el almacén seguro. */
  async save(token: string, user: User): Promise<void> {
    this.tokenValue = token;
    this.userValue = user;
    await Promise.all([this.store.set(TOKEN_KEY, token), this.store.set(USER_KEY, user)]);
  }

  async saveUser(user: User): Promise<void> {
    this.userValue = user;
    await this.store.set(USER_KEY, user);
  }

  async clear(): Promise<void> {
    this.tokenValue = null;
    this.userValue = null;
    await Promise.all([this.store.remove(TOKEN_KEY), this.store.remove(USER_KEY)]);
  }

  /**
   * Versiones anteriores guardaban la sesión en localStorage. Se pasa una vez al almacén
   * seguro y se borra de allí, para que no sobreviva en los respaldos de Android.
   */
  private async migrateLegacy(): Promise<void> {
    try {
      const legacyToken = localStorage.getItem(TOKEN_KEY);
      const legacyUser = localStorage.getItem(USER_KEY);
      if (legacyToken && !this.tokenValue) {
        this.tokenValue = legacyToken;
        this.userValue = legacyUser ? (JSON.parse(legacyUser) as User) : null;
        await this.store.set(TOKEN_KEY, legacyToken);
        if (this.userValue) await this.store.set(USER_KEY, this.userValue);
      }
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // localStorage no disponible o usuario corrupto: no hay nada que migrar.
    }
  }
}
