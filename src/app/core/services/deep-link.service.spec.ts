import { resolveDeepLink } from './deep-link.service';

describe('resolveDeepLink', () => {
  const web = 'https://app.example.com';
  const token = 'a'.repeat(43);

  it('abre el enlace de recuperación del dominio de la web', () => {
    expect(resolveDeepLink(`${web}/auth/reset-password?token=${token}`, web)).toBe(
      `/auth/reset-password?token=${token}`,
    );
  });

  it('ignora otro dominio, aunque la ruta sea válida', () => {
    expect(resolveDeepLink(`https://malo.example/auth/reset-password?token=${token}`, web)).toBeNull();
    expect(resolveDeepLink(`https://app.example.com.malo.example/auth/reset-password`, web)).toBeNull();
  });

  it('ignora otro esquema o puerto del mismo host', () => {
    expect(resolveDeepLink(`http://app.example.com/auth/reset-password`, web)).toBeNull();
    expect(resolveDeepLink(`https://app.example.com:8443/auth/reset-password`, web)).toBeNull();
  });

  it('solo abre rutas de la lista (no lleva a otras pantallas)', () => {
    expect(resolveDeepLink(`${web}/auth/login`, web)).toBeNull();
    expect(resolveDeepLink(`${web}/expenses`, web)).toBeNull();
    expect(resolveDeepLink(`${web}/auth/reset-password/../login`, web)).toBeNull();
  });

  it('entradas inválidas devuelven null sin lanzar', () => {
    expect(resolveDeepLink('no es una url', web)).toBeNull();
    expect(resolveDeepLink(`${web}/auth/reset-password`, 'tampoco')).toBeNull();
  });
});
