import { TestBed } from '@angular/core/testing';
import { AccessControl, NativeBiometricPlugin } from '@capgo/capacitor-native-biometric';
import { BiometricCancelled, BiometricInvalidated, BiometricService, NATIVE_BIOMETRIC } from './biometric.service';
import { SecureStore } from './secure-store';

describe('BiometricService', () => {
  let native: jasmine.SpyObj<NativeBiometricPlugin>;
  let service: BiometricService;

  beforeEach(() => {
    native = jasmine.createSpyObj<NativeBiometricPlugin>('NativeBiometric', [
      'isAvailable',
      'isCredentialsSaved',
      'setCredentials',
      'getSecureCredentials',
      'deleteCredentials',
    ]);
    const mem = new Map<string, unknown>();
    const store = {
      get: (k: string) => Promise.resolve((mem.get(k) ?? null) as never),
      set: (k: string, v: unknown) => Promise.resolve(void mem.set(k, v)),
      remove: (k: string) => Promise.resolve(void mem.delete(k)),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: NATIVE_BIOMETRIC, useValue: native },
        { provide: SecureStore, useValue: store },
      ],
    });
    service = TestBed.inject(BiometricService);
  });

  it('enable guarda el token del dispositivo exigiendo la huella vigente (no la contraseña)', async () => {
    native.setCredentials.and.resolveTo();
    await service.enable({ deviceId: 'abc', deviceToken: 'tok' });
    const options = native.setCredentials.calls.mostRecent().args[0];
    expect(options.username).toBe('abc');
    expect(options.password).toBe('tok');
    expect(options.server).toBe('control-financiero-device');
    expect(options.accessControl).toBe(AccessControl.BIOMETRY_CURRENT_SET);
  });

  it('unlock lee con getSecureCredentials (pide huella) y devuelve el token', async () => {
    native.getSecureCredentials.and.resolveTo({ username: 'abc', password: 'tok' });
    expect(await service.unlock()).toEqual({ deviceId: 'abc', deviceToken: 'tok' });
    expect(native.getSecureCredentials).toHaveBeenCalled();
  });

  it('unlock: huella cancelada o rechazada → BiometricCancelled', async () => {
    native.getSecureCredentials.and.rejectWith(new Error('cancelado'));
    await expectAsync(service.unlock()).toBeRejectedWithError(BiometricCancelled);
  });

  it('unlock: llave invalidada por una huella nueva → BiometricInvalidated (no se confunde con cancelar)', async () => {
    native.getSecureCredentials.and.rejectWith(Object.assign(new Error('KeyPermanentlyInvalidatedException'), { code: '1' }));
    await expectAsync(service.unlock()).toBeRejectedWithError(BiometricInvalidated);
  });

  it('guarda el deviceId aparte (sin huella) y lo olvida al desactivar', async () => {
    native.setCredentials.and.resolveTo();
    native.deleteCredentials.and.resolveTo();
    await service.enable({ deviceId: 'abc', deviceToken: 'tok' });
    expect(await service.deviceId()).toBe('abc');
    await service.disable();
    expect(await service.deviceId()).toBeNull();
  });

  it('isEnabled usa isCredentialsSaved (no pide huella) y es falso si el plugin falla', async () => {
    native.isCredentialsSaved.and.resolveTo({ isSaved: true });
    expect(await service.isEnabled()).toBeTrue();
    native.isCredentialsSaved.and.rejectWith(new Error('x'));
    expect(await service.isEnabled()).toBeFalse();
  });

  it('isAvailable es falso si el dispositivo no tiene huella o el plugin falla', async () => {
    native.isAvailable.and.resolveTo({ isAvailable: false } as never);
    expect(await service.isAvailable()).toBeFalse();
    native.isAvailable.and.rejectWith(new Error('x'));
    expect(await service.isAvailable()).toBeFalse();
  });

  it('purgeLegacyPassword borra la entrada donde versiones anteriores guardaban la contraseña', async () => {
    native.deleteCredentials.and.resolveTo();
    await service.purgeLegacyPassword();
    expect(native.deleteCredentials).toHaveBeenCalledWith({ server: 'control-financiero-app' });
  });

  it('disable y purgeLegacyPassword no fallan si no había nada', async () => {
    native.deleteCredentials.and.rejectWith(new Error('no existe'));
    await expectAsync(service.disable()).toBeResolved();
    await expectAsync(service.purgeLegacyPassword()).toBeResolved();
  });
});
