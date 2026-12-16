import { TestBed } from '@angular/core/testing';
import { SecureStore } from './secure-store';
import { SessionService } from './session.service';

class MemoryStore {
  data = new Map<string, unknown>();
  get = jasmine.createSpy('get').and.callFake((k: string) => Promise.resolve((this.data.get(k) ?? null) as never));
  set = jasmine.createSpy('set').and.callFake((k: string, v: unknown) => {
    this.data.set(k, v);
    return Promise.resolve();
  });
  remove = jasmine.createSpy('remove').and.callFake((k: string) => {
    this.data.delete(k);
    return Promise.resolve();
  });
}

const user = { id: '1', name: 'Ana', email: 'a@b.co', currency: 'COP' };

describe('SessionService', () => {
  let store: MemoryStore;
  let session: SessionService;

  beforeEach(() => {
    localStorage.clear();
    store = new MemoryStore();
    TestBed.configureTestingModule({ providers: [{ provide: SecureStore, useValue: store }] });
    session = TestBed.inject(SessionService);
  });
  afterEach(() => localStorage.clear());

  it('save deja el token disponible al instante y lo guarda en el almacén seguro, no en localStorage', async () => {
    const pending = session.save('jwt', user);
    expect(session.token).toBe('jwt'); // síncrono: el interceptor ya lo ve
    await pending;
    expect(store.data.get('access_token')).toBe('jwt');
    expect(store.data.get('user')).toEqual(user);
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('init carga la sesión guardada', async () => {
    store.data.set('access_token', 'jwt-guardado');
    store.data.set('user', user);
    await session.init();
    expect(session.token).toBe('jwt-guardado');
    expect(session.user).toEqual(user);
  });

  it('init sin nada guardado deja la sesión vacía', async () => {
    await session.init();
    expect(session.token).toBeNull();
  });

  it('migra la sesión que versiones anteriores dejaron en localStorage y la borra de allí', async () => {
    localStorage.setItem('access_token', 'jwt-viejo');
    localStorage.setItem('user', JSON.stringify(user));
    await session.init();
    expect(session.token).toBe('jwt-viejo');
    expect(store.data.get('access_token')).toBe('jwt-viejo');
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('si ya hay sesión segura, borra lo que quedó en localStorage sin pisarla', async () => {
    store.data.set('access_token', 'jwt-seguro');
    localStorage.setItem('access_token', 'jwt-viejo');
    await session.init();
    expect(session.token).toBe('jwt-seguro');
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('clear borra memoria y almacén', async () => {
    await session.save('jwt', user);
    await session.clear();
    expect(session.token).toBeNull();
    expect(store.data.size).toBe(0);
  });
});
