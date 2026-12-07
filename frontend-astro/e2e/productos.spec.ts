import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.use({ javaScriptEnabled: false });

test('searches, creates, edits, deactivates, reactivates and deletes a product', async ({ page }) => {
  const suffix = crypto.randomUUID().slice(0, 12);
  const nombre = `Producto de prueba ${suffix}`;
  const nuevoNombre = `Producto editado ${suffix}`;
  const categoria = `Revistas ${suffix}`;
  const rows = page.locator('.agency-table tbody tr');

  await login(page);
  await page.getByRole('link', { name: 'Productos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible();
  await page.getByLabel('Buscar productos').fill('P001');
  await page.getByLabel('Estado', { exact: true }).selectOption('ACTIVO');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  expect(new URL(page.url()).searchParams.get('estado')).toBe('ACTIVO');
  await expect(rows.filter({ hasText: 'P001' })).toContainText('El Comercio');
  await expect(rows.filter({ hasText: 'Trome' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Nuevo producto' }).click();
  await page.getByLabel('Nombre del producto').fill(nombre);
  await page.getByLabel('Categoría').fill(categoria);
  await page.getByLabel('Precio', { exact: true }).fill('3.755');
  await page.getByRole('button', { name: 'Guardar producto' }).click();
  await expect(page.getByText('Introduce un precio válido con dos decimales.')).toBeVisible();
  await expect(page.getByLabel('Nombre del producto')).toHaveValue(nombre);
  await expect(page.getByLabel('Precio', { exact: true })).toHaveValue('3.755');

  await page.getByLabel('Precio', { exact: true }).fill('3.50');
  await page.getByRole('button', { name: 'Guardar producto' }).click();
  await expect(page).toHaveURL(/\/productos\/\d+$/);
  await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
  await expect(page.getByText(/^S\/\s3\.50$/)).toBeVisible();

  await page.getByRole('link', { name: 'Editar producto' }).click();
  await expect(page.getByLabel('Precio', { exact: true })).toHaveValue('3.50');
  await page.getByLabel('Nombre del producto').fill(nuevoNombre);
  await page.getByLabel('Precio', { exact: true }).fill('4.25');
  await page.getByRole('button', { name: 'Guardar producto' }).click();
  await expect(page.getByRole('heading', { name: nuevoNombre })).toBeVisible();
  await expect(page.getByText(/^S\/\s4\.25$/)).toBeVisible();

  await page.getByRole('link', { name: 'Cambiar estado' }).click();
  await expect(page.getByRole('heading', { name: 'Desactivar producto' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page.getByText('Inactivo', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Productos', exact: true }).click();
  await page.getByLabel('Buscar productos').fill(categoria);
  await page.getByLabel('Estado', { exact: true }).selectOption('INACTIVO');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  const creado = rows.filter({ hasText: nuevoNombre });
  await expect(creado).toContainText('Inactivo');
  await creado.getByRole('link', { name: 'Abrir' }).click();

  await page.getByRole('link', { name: 'Cambiar estado' }).click();
  await expect(page.getByRole('heading', { name: 'Reactivar producto' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page.getByText('Activo', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Eliminar producto' }).click();
  await expect(page.getByRole('heading', { name: 'Eliminar producto' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page).toHaveURL(/\/productos$/);

  await page.getByLabel('Buscar productos').fill(suffix);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(rows).toHaveCount(0);
});
