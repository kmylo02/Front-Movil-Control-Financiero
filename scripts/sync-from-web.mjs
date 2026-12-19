#!/usr/bin/env node
// Copia desde frontend-web (fuente de verdad) los archivos que la app móvil comparte.
//
//   node scripts/sync-from-web.mjs           copia y deja el encabezado "generado"
//   node scripts/sync-from-web.mjs --check   no escribe; sale con 1 si algo está desactualizado
//
// La web se busca en ../frontend-web; otra ruta con la variable CF_WEB_DIR.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = resolve(process.env.CF_WEB_DIR ?? join(root, '..', 'frontend-web'));
const check = process.argv.includes('--check');

/** [origen en la web, destino en el móvil] */
const FILES = [
  ['src/styles/_tokens.scss', 'src/theme/_tokens.scss'],
  // Componentes puros (sin servicios de la web): mismos íconos en ambas apps.
  ['src/app/shared/ui/icon.component.ts', 'src/app/shared/ui/icon.component.ts'],
  ['src/app/shared/ui/calculator.component.ts', 'src/app/shared/ui/calculator.component.ts'],
  ['src/app/core/utils/calculator.ts', 'src/app/core/utils/calculator.ts'],
  ['src/app/core/utils/calculator.spec.ts', 'src/app/core/utils/calculator.spec.ts'],
  // Usa ../core/models y ../core/services/theme.service, que existen en ambas apps.
  ['src/app/layout/theme-picker.component.ts', 'src/app/layout/theme-picker.component.ts'],
  // Mismo ThemeService en ambas apps; lo nativo (barra de estado) entra por el token
  // THEME_APPLIED, que el móvil provee en core/theme-native.ts.
  ['src/app/core/services/theme.service.ts', 'src/app/core/services/theme.service.ts'],
  ['src/app/core/services/theme.service.spec.ts', 'src/app/core/services/theme.service.spec.ts'],
  // Estilos de controles (botones, campos, chips) para que las pantallas compartidas se vean igual.
  ['src/styles/_controls.scss', 'src/theme/_controls.scss'],
  // Pantallas de acceso compartidas. Usan AuthService, ThemeService y las rutas /auth/*,
  // /legal/* y /aceptar-terminos, que existen con el mismo contrato en ambas apps. Tras un
  // éxito navegan a '/', que cada app resuelve a su resumen.
  ['src/app/shared/auth/auth-shell.component.ts', 'src/app/shared/auth/auth-shell.component.ts'],
  ['src/app/shared/auth/auth-shell.component.scss', 'src/app/shared/auth/auth-shell.component.scss'],
  ['src/app/shared/auth/auth-steps.component.ts', 'src/app/shared/auth/auth-steps.component.ts'],
  ['src/app/shared/auth/password-field.component.ts', 'src/app/shared/auth/password-field.component.ts'],
  ['src/app/shared/auth/password-strength.ts', 'src/app/shared/auth/password-strength.ts'],
  ['src/app/shared/auth/password-strength.spec.ts', 'src/app/shared/auth/password-strength.spec.ts'],
  ['src/app/shared/legal/legal-content.ts', 'src/app/shared/legal/legal-content.ts'],
  ['src/app/shared/legal/legal-links.ts', 'src/app/shared/legal/legal-links.ts'],
  ['src/app/core/utils/api-error.ts', 'src/app/core/utils/api-error.ts'],
  ['src/app/core/guards/terms.guard.ts', 'src/app/core/guards/terms.guard.ts'],
  ['src/app/features/legal/legal.component.ts', 'src/app/features/legal/legal.component.ts'],
  ['src/app/features/auth/register/register.component.ts', 'src/app/features/auth/register/register.component.ts'],
  ['src/app/features/auth/forgot-password/forgot-password.component.ts', 'src/app/features/auth/forgot-password/forgot-password.component.ts'],
  ['src/app/features/auth/reset-password/reset-password.component.ts', 'src/app/features/auth/reset-password/reset-password.component.ts'],
  ['src/app/features/auth/accept-terms/accept-terms.component.ts', 'src/app/features/auth/accept-terms/accept-terms.component.ts'],
  ['src/app/features/auth/auth-recovery.spec.ts', 'src/app/features/auth/auth-recovery.spec.ts'],
  // Categorías: mismo servicio (activas / inactivar, sin borrar) y mismas reglas puras en ambas apps.
  ['src/app/core/services/categories.service.ts', 'src/app/core/services/categories.service.ts'],
  ['src/app/core/utils/categories.ts', 'src/app/core/utils/categories.ts'],
  ['src/app/core/utils/movements.ts', 'src/app/core/utils/movements.ts'],
  ['src/app/core/utils/movements.spec.ts', 'src/app/core/utils/movements.spec.ts'],
  ['src/app/core/utils/agenda.ts', 'src/app/core/utils/agenda.ts'],
  ['src/app/core/utils/agenda.spec.ts', 'src/app/core/utils/agenda.spec.ts'],
  ['src/app/core/utils/periods.ts', 'src/app/core/utils/periods.ts'],
  ['src/app/core/utils/periods.spec.ts', 'src/app/core/utils/periods.spec.ts'],
  // Fase 11: cobro por periodos (utilidades de pantalla y servicios, mismo contrato en ambas apps).
  ['src/app/core/utils/pay-periods-ui.ts', 'src/app/core/utils/pay-periods-ui.ts'],
  ['src/app/core/utils/pay-periods-ui.spec.ts', 'src/app/core/utils/pay-periods-ui.spec.ts'],
  ['src/app/core/services/pay-config.service.ts', 'src/app/core/services/pay-config.service.ts'],
  ['src/app/core/services/period-salaries.service.ts', 'src/app/core/services/period-salaries.service.ts'],
  ['src/app/core/utils/recurring.ts', 'src/app/core/utils/recurring.ts'],
  ['src/app/core/utils/recurring.spec.ts', 'src/app/core/utils/recurring.spec.ts'],
  ['src/app/core/utils/budget.ts', 'src/app/core/utils/budget.ts'],
  ['src/app/core/utils/budget.spec.ts', 'src/app/core/utils/budget.spec.ts'],
  ['src/app/core/utils/reports.ts', 'src/app/core/utils/reports.ts'],
  ['src/app/core/utils/reports.spec.ts', 'src/app/core/utils/reports.spec.ts'],
  ['src/app/core/utils/notifications.ts', 'src/app/core/utils/notifications.ts'],
  ['src/app/core/utils/notifications.spec.ts', 'src/app/core/utils/notifications.spec.ts'],
  ['src/app/core/utils/categories.spec.ts', 'src/app/core/utils/categories.spec.ts'],
];

const header = (from) =>
  `// ARCHIVO GENERADO: no editar a mano.\n` +
  `// Origen: frontend-web/${from}. Para cambiarlo, edita el original y ejecuta\n` +
  `// \`npm run sync:web\` en frontend-mobile.\n\n`;

if (!existsSync(webDir)) {
  console.error(`No se encontró frontend-web en ${webDir} (usa CF_WEB_DIR para indicar la ruta).`);
  process.exit(2);
}

let stale = 0;
for (const [from, to] of FILES) {
  const expected = header(from) + readFileSync(join(webDir, from), 'utf8');
  const target = join(root, to);
  const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (current === expected) {
    console.log(`al día      ${to}`);
    continue;
  }
  stale++;
  if (check) {
    console.log(`DESACTUAL.  ${to}  (origen: frontend-web/${from})`);
  } else {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, expected);
    console.log(`copiado     ${to}`);
  }
}

if (check && stale > 0) {
  console.error(`\n${stale} archivo(s) desactualizado(s). Ejecuta: npm run sync:web`);
  process.exit(1);
}
