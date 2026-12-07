import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.use({ javaScriptEnabled: false });

test('searches, creates, edits, deactivates, reactivates and deletes an agency', async ({ page }) => {
  const suffix = crypto.randomUUID().slice(0, 12);
  const nombre = `Agencia de prueba ${suffix}`;
  const nuevoNombre = `Agencia editada ${suffix}`;
  const direccion = 'Av. de prueba 123';
  const rows = page.locator('.agency-table tbody tr');

  await login(page);
  await page.getByRole('link', { name: 'Agencias', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Agencias', exact: true })).toBeVisible();
  await page.getByLabel('Buscar agencias').fill('Miraflores');
  await page.getByLabel('Estado', { exact: true }).selectOption('ACTIVO');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  expect(new URL(page.url()).searchParams.get('q')).toBe('Miraflores');
  await expect(rows.filter({ hasText: 'A001' })).toContainText('Agencia Miraflores');
  await expect(rows.filter({ hasText: 'Agencia Surco' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Nueva agencia' }).click();
  await page.getByLabel('Dirección').fill(direccion);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('El nombre de la agencia es obligatorio.')).toBeVisible();
  await expect(page.getByLabel('Dirección')).toHaveValue(direccion);

  await page.getByLabel('Nombre de la agencia').fill(nombre);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(/\/agencias\/\d+$/);
  const detalle = new URL(page.url()).pathname;
  await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
  await expect(page.getByText(direccion, { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Editar agencia' }).click();
  await expect(page.getByLabel('Dirección')).toHaveValue(direccion);
  await page.getByLabel('Nombre de la agencia').fill(nuevoNombre);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('heading', { name: nuevoNombre })).toBeVisible();
  await expect(page.getByText(direccion, { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Cambiar estado' }).click();
  await expect(page.getByRole('heading', { name: 'Dar de baja agencia' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page.getByText('Inactivo', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Agencias', exact: true }).click();
  await page.getByLabel('Buscar agencias').fill(suffix);
  await page.getByLabel('Estado', { exact: true }).selectOption('INACTIVO');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  const creada = rows.filter({ hasText: nuevoNombre });
  await expect(creada).toContainText('Inactivo');
  await creada.getByRole('link', { name: 'Abrir' }).click();

  await page.getByRole('link', { name: 'Cambiar estado' }).click();
  await expect(page.getByRole('heading', { name: 'Reactivar agencia' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page.getByText('Activo', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Eliminar agencia' }).click();
  await expect(page.getByRole('heading', { name: 'Eliminar agencia' })).toBeVisible();
  await page.getByRole('link', { name: 'Cancelar' }).click();
  expect(new URL(page.url()).pathname).toBe(detalle);
  await page.getByRole('link', { name: 'Eliminar agencia' }).click();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page).toHaveURL(/\/agencias$/);

  await page.getByLabel('Buscar agencias').fill(suffix);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(rows).toHaveCount(0);
});
