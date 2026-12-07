import { expect, test } from '@playwright/test';
import { credentials, login } from './helpers';

test.use({ javaScriptEnabled: false });

test('creates, edits and toggles an operator, who gets 403 on Usuarios', async ({ page }) => {
  const suffix = crypto.randomUUID().slice(0, 12);
  const username = `operador-${suffix}`;
  const password = crypto.randomUUID();
  const nombre = `Operador de prueba ${suffix}`;
  const nuevoNombre = `Operador editado ${suffix}`;

  await login(page);
  await page.getByRole('link', { name: 'Gestionar usuarios', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Usuarios', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Nuevo usuario' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(nombre);
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Rol', { exact: true }).selectOption('OPERADOR');
  await page.getByRole('button', { name: 'Guardar usuario' }).click();
  await expect(page.getByText('Introduce una contraseña para el nuevo usuario.')).toBeVisible();
  await expect(page.getByLabel('Usuario', { exact: true })).toHaveValue(username);
  await expect(page.getByLabel('Rol', { exact: true })).toHaveValue('OPERADOR');

  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Guardar usuario' }).click();
  await expect(page).toHaveURL(/\/usuarios\/\d+$/);
  const detalle = new URL(page.url()).pathname;
  await expect(page.getByRole('heading', { name: nombre })).toBeVisible();

  await page.getByRole('link', { name: 'Editar usuario' }).click();
  const usuario = page.getByLabel('Usuario', { exact: true });
  await expect(usuario).toHaveValue(username);
  await expect(usuario).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue('');
  await page.getByLabel('Nombre', { exact: true }).fill(nuevoNombre);
  await page.getByRole('button', { name: 'Guardar usuario' }).click();
  await expect(page.getByRole('heading', { name: nuevoNombre })).toBeVisible();

  await page.getByRole('button', { name: 'Cambiar estado activo' }).click();
  await expect(page.getByText('Inactivo', { exact: true })).toBeVisible();
  await expect(page.getByText('Estado del usuario actualizado.')).toBeVisible();

  await page.getByRole('link', { name: 'Volver a usuarios' }).click();
  await page.getByLabel('Buscar usuarios').fill(username);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const rows = page.locator('.agency-table tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(nuevoNombre);
  await expect(rows).toContainText('Operador');
  await rows.getByRole('link', { name: 'Abrir' }).click();
  await page.getByRole('button', { name: 'Cambiar estado activo' }).click();
  await expect(page.getByText('Activo', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Gestionar usuarios' })).toHaveCount(0);

  for (const path of ['/usuarios', '/usuarios/nuevo', detalle, `${detalle}/editar`]) {
    expect((await page.goto(path))?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
  }
});

test('shows the refusal when deactivating your own account', async ({ page }) => {
  const { username } = credentials();
  await login(page);
  await page.goto('/usuarios');
  await page.getByLabel('Buscar usuarios').fill(username);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const ownRow = page.locator('.agency-table tbody tr').filter({
    has: page.getByText(username, { exact: true }),
  });
  await ownRow.getByRole('link', { name: 'Abrir' }).click();

  await page.getByRole('button', { name: 'Cambiar estado activo' }).click();
  await expect(page.getByRole('alert')).toHaveText('No puedes desactivar tu propia cuenta.');
  await expect(page.getByText('Activo', { exact: true })).toBeVisible();
});
