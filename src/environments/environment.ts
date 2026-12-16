// Entorno de desarrollo (`ng serve` / `ionic serve`, `ng test`): apunta al backend local.
// El build de producción reemplaza este archivo por environment.prod.ts (ver angular.json).
// No apuntar aquí a la API de producción: las pruebas locales escribirían datos reales.
// Para probar en un dispositivo o emulador con el backend local, cambia temporalmente el host
// por la IP de tu PC en la red local (emulador Android: 10.0.2.2), sin hacer commit de ese cambio.
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api',
  // Web (ng serve): dominio de los enlaces de los correos. Solo se abren estos enlaces en la app.
  webUrl: 'http://localhost:4200',
};
