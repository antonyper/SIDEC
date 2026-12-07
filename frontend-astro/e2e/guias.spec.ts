import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

const guideNumber = () => `G${100_000_000 + crypto.getRandomValues(new Uint32Array(1))[0] % 800_000_000}`;
const lines = (page: Page) => page.getByRole('group', { name: 'Líneas de productos' }).locator('.guide-line-card');

async function startGuide(page: Page, number: string) {
  await login(page);
  await page.goto('/guias');
  await page.getByRole('link', { name: '+ Nueva guía' }).click();
  await expect(page.getByLabel('Número de guía')).toHaveValue(/^G\d{6,9}$/);
  await page.getByLabel('Número de guía').fill(number);
  await page.getByLabel('Agencia', { exact: true }).selectOption({ label: 'Agencia Miraflores' });
}

async function expectTwoLines(page: Page, number: string) {
  await expect(page).toHaveURL(/\/guias\/\d+$/);
  await expect(page.getByText(number, { exact: true })).toBeVisible();
  const entries = page.getByRole('table', { name: 'Productos entregados' }).locator('tbody');
  await expect(entries.getByRole('row')).toHaveCount(2);
  await expect(entries.getByRole('row').filter({ hasText: 'El Comercio' }).getByRole('cell', { name: '2', exact: true })).toBeVisible();
  await expect(entries.getByRole('row').filter({ hasText: 'Gestión' }).getByRole('cell', { name: '3', exact: true })).toBeVisible();
}

test('searches a guide, filters by status and opens its detail', async ({ page }) => {
  await login(page);
  await page.goto('/guias');
  await page.getByLabel('Buscar por código o nombre').fill('G000011');
  await page.getByLabel('Estado', { exact: true }).selectOption('ANULADA');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page).toHaveURL(/q=G000011&estado=ANULADA$/);
  const row = page.getByRole('row').filter({ hasText: 'G000011' });
  await expect(row).toContainText('Anulada');
  await expect(page.getByRole('table', { name: 'Guías' }).getByRole('row')).toHaveCount(2);
  await row.getByRole('link', { name: 'Abrir' }).click();
  await expect(page.getByRole('heading', { name: 'Productos entregados' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Productos entregados' })).toContainText('Ojo');
});

test('creates a two-line guide and updates the total while editing', async ({ page }) => {
  const number = guideNumber();
  await startGuide(page, number);
  await page.getByRole('button', { name: '+ Añadir producto' }).click();
  await expect(lines(page)).toHaveCount(2);
  await lines(page).nth(0).getByLabel('Producto', { exact: true }).selectOption({ label: 'El Comercio' });
  await expect(lines(page).nth(0).getByLabel('Precio al público en PEN')).toHaveValue('3.50');
  await lines(page).nth(0).getByLabel('Cantidad').fill('2');
  await lines(page).nth(1).getByLabel('Producto', { exact: true }).selectOption({ label: 'Gestión' });
  await lines(page).nth(1).getByLabel('Cantidad').fill('3');
  await expect(page.locator('.luxel-calc-total')).toHaveText(/3\.80/);
  await page.getByRole('button', { name: 'Crear guía' }).click();
  await expectTwoLines(page, number);
});

test.describe('guides without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('refreshes rates, filters, adds a line and keeps the draft', async ({ page }) => {
    const number = guideNumber();
    await startGuide(page, number);
    await page.getByRole('button', { name: 'Actualizar tasas de la agencia' }).click();
    await expect(page.getByLabel('Tasa de cobranza sugerida').locator('option[value="80"]')).toHaveCount(1);
    await lines(page).nth(0).getByLabel('Producto', { exact: true }).selectOption({ label: 'El Comercio' });
    await lines(page).nth(0).getByLabel('Cantidad').fill('2');
    await page.getByLabel('Buscar productos por nombre o código').fill('Gestión');
    await page.getByRole('button', { name: 'Buscar productos', exact: true }).click();
    await expect(lines(page).nth(0).getByLabel('Precio al público en PEN')).toHaveValue('3.50');
    await page.getByRole('button', { name: '+ Añadir producto' }).click();
    await expect(lines(page)).toHaveCount(2);
    await lines(page).nth(1).getByLabel('Producto', { exact: true }).selectOption({ label: 'Gestión' });
    await lines(page).nth(1).getByLabel('Cantidad').fill('3');
    await page.getByRole('button', { name: 'Crear guía' }).click();
    await expectTwoLines(page, number);
  });

  test('shows the backend error for a duplicate number and keeps the fields', async ({ page }) => {
    const notes = `Guía duplicada ${guideNumber()}`;
    await startGuide(page, 'G000011');
    await lines(page).first().getByLabel('Producto', { exact: true }).selectOption({ label: 'El Comercio' });
    await lines(page).first().getByLabel('Cantidad').fill('17');
    await page.getByLabel('Notas (opcional)', { exact: true }).fill(notes);
    await page.getByRole('button', { name: 'Crear guía' }).click();
    await expect(page.getByRole('alert')).toContainText("Ya existe una guía con el número 'G000011'.");
    await expect(page.getByLabel('Número de guía')).toHaveValue('G000011');
    await expect(page.getByLabel('Notas (opcional)', { exact: true })).toHaveValue(notes);
    await expect(lines(page).first().getByLabel('Cantidad')).toHaveValue('17');
    await expect(lines(page).first().getByLabel('Producto', { exact: true }).locator('option:checked')).toHaveText('El Comercio');
  });
});
