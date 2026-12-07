import { env } from 'node:process';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { credentials, login } from './helpers';
import type { Agency, Guide, Product } from '../src/lib/resources/guias';
import type { InventoryRow } from '../src/lib/resources/inventario';

const api = env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000';
const newNumber = () => `G${100_000_000 + Math.floor(Math.random() * 800_000_000)}`;
const line = (page: Page, index: number) => page.locator('.guide-line-card').nth(index);

async function fixture(request: APIRequestContext) {
  const auth = await request.post(`${api}/auth/login`, { data: credentials() });
  await expect(auth).toBeOK();
  const headers = { Authorization: `Bearer ${(await auth.json()).access_token}` };
  const suffix = crypto.randomUUID().slice(0, 8);
  const products: Product[] = [];
  for (const [index, precio] of [3.5, 4, 6].entries()) {
    const response = await request.post(`${api}/productos`, {
      headers, data: { nombre: `S1 ${index + 1} ${suffix}`, categoria: 'Diarios', precio },
    });
    await expect(response).toBeOK();
    products.push(await response.json());
  }
  const agenciesResponse = await request.get(`${api}/agencias`, { headers });
  await expect(agenciesResponse).toBeOK();
  const agencies: Agency[] = await agenciesResponse.json();
  const agency = agencies.find(({ nombre }) => nombre === 'Agencia Miraflores')!;
  return { headers, products, agency };
}

async function fillLine(page: Page, index: number, product: Product, quantity: string, rate: string, editing = false) {
  const card = line(page, index);
  await card.getByLabel('Producto', { exact: true }).selectOption(String(product.id));
  await card.getByLabel('Cantidad').fill(quantity);
  await card.getByLabel(editing ? '% Cobro agencia' : 'Porcentaje de cobranza de la agencia', { exact: true }).fill(rate);
}

// The guide form lists the first 120 active products, as Luxel does: search for the fixture products by their suffix.
async function searchProducts(page: Page, product: Product) {
  await page.getByLabel('Buscar productos por nombre o código').fill(product.nombre.split(' ').at(-1)!);
  await page.getByRole('button', { name: 'Buscar productos', exact: true }).click();
  await expect(page.getByLabel('Buscar productos por nombre o código')).toHaveValue(product.nombre.split(' ').at(-1)!);
}

test('S1 creates, edits, annuls and reactivates a guide with reconciled stock', async ({ page, request }) => {
  const { headers, products: [p1, p2, p3], agency } = await fixture(request);
  const readGuide = async (path: string): Promise<Guide> => {
    const response = await request.get(api + path, { headers });
    await expect(response).toBeOK();
    return response.json();
  };
  const stock = async (values: number[]) => {
    const response = await request.get(`${api}/inventario`, { headers });
    await expect(response).toBeOK();
    const rows: InventoryRow[] = await response.json();
    expect([p1, p2, p3].map(({ id }) => Number(rows.find((row) => row.producto_id === id)?.stock))).toEqual(values);
  };
  await login(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/guias');
  await page.getByRole('link', { name: /Nueva guía/ }).click();
  const number = newNumber();
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', dateStyle: 'short' }).format(new Date());
  await expect(page.getByLabel('Número de guía')).toHaveValue(/^G\d{6,9}$/);
  await expect(page.getByLabel('Fecha de entrega')).toHaveValue(date);
  await expect(page.locator('.workspace-topbar span')).toHaveText('SIDEC / Guías');
  await expect(page.locator('.luxel-calc-total')).toHaveText('0.00');
  await expect(page.locator('.luxel-calc-total')).toHaveCSS('font-size', '18px');
  const publicPriceLabel = page.locator('.guide-line-card label').filter({ hasText: 'Precio al público (PEN)' });
  expect(await publicPriceLabel.evaluate((label) => label.getClientRects().length)).toBe(1);
  await page.getByLabel('Número de guía').fill(number);
  await page.getByLabel('Agencia', { exact: true }).selectOption(String(agency.id));
  await searchProducts(page, p1);
  await page.getByRole('button', { name: '+ Añadir producto' }).click();
  await fillLine(page, 0, p1, '10', '20');
  await fillLine(page, 1, p2, '5', '30');
  await expect(line(page, 0).getByLabel('Precio al público en PEN')).toHaveValue('3.50');
  await expect(line(page, 1).getByLabel('Precio al público en PEN')).toHaveValue('4.00');
  // Luxel's new-guide line has no agency unit price; the subtotal and total carry the calculation.
  await expect(line(page, 0).locator('.luxel-calc-subtotal')).toContainText('35.00');
  await expect(page.locator('.luxel-calc-total')).toHaveText('13.00');

  await page.getByRole('button', { name: 'Crear guía' }).click();
  await expect(page).toHaveURL(/\/guias\/\d+$/);
  const path = new URL(page.url()).pathname;
  const created = await readGuide(path);
  const entries = page.getByRole('list', { name: 'Entradas del registro' }).getByRole('listitem');
  await expect(entries).toHaveCount(2);
  await expect(page.getByText('En venta', { exact: true })).toBeVisible();
  expect(created.estado).toBe('EN_VENTA');
  await stock([-10, -5, 0]);
  for (const [product, qty] of [[p1, 10], [p2, 5]] as const) {
    await page.goto(`/inventario/${product.id}`);
    await expect(page.getByRole('list', { name: 'Entradas del registro' }).getByRole('listitem')
      .filter({ hasText: 'Salida guía' })).toContainText(`${qty}.00 unidades`);
    await expect(page.getByRole('list', { name: 'Movimientos de inventario editables' }).getByRole('listitem')).toHaveCount(0);
  }

  await page.goto(path);
  await page.getByRole('link', { name: 'Editar', exact: true }).click();
  await searchProducts(page, p3);
  await line(page, 0).getByLabel('Cantidad').fill('8');
  await page.getByRole('button', { name: '+ Añadir producto' }).click();
  await fillLine(page, 2, p3, '2', '25', true);
  await expect(page.locator('.luxel-calc-total')).toHaveText('14.60');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(entries).toHaveCount(3);
  await expect(entries.filter({ hasText: p1.nombre }).locator('span'))
    .toHaveText('8.00 entregados · S/ 3.50 · 20.00% cobro · S/ 0.70 precio agencia · S/ 28.00 valor');
  const edited = await readGuide(path);
  for (const original of created.detalles) {
    expect(edited.detalles.find(({ producto_id }) => producto_id === original.producto_id)?.id).toBe(original.id);
  }
  await stock([-8, -5, -2]);

  await page.getByRole('link', { name: 'Anular', exact: true }).click();
  await expect(page.getByRole('heading', { name: `¿Anular la guía ${number}?` })).toBeVisible();
  await page.getByRole('button', { name: 'Anular guía' }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByText('Anulada', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Editar', exact: true })).toHaveCount(0);
  await stock([0, 0, 0]);

  await page.getByRole('link', { name: 'Reactivar', exact: true }).click();
  await expect(page.getByRole('heading', { name: `¿Reactivar la guía ${number}?` })).toBeVisible();
  await page.getByRole('button', { name: 'Reactivar guía' }).click();
  await expect(page.getByText('En venta', { exact: true })).toBeVisible();
  await stock([-8, -5, -2]);
  await page.goto(`/inventario/${p1.id}`);
  await expect(page.getByRole('listitem').filter({ hasText: 'Guía anulada' })).toContainText('8.00 unidades');
  await expect(page.getByRole('listitem').filter({ hasText: 'Guía reactivada' })).toContainText('8.00 unidades');

  await page.goto(path);
  await page.getByRole('link', { name: 'Editar', exact: true }).click();
  await page.getByLabel('N° de guía').fill('G000011');
  await page.getByLabel('Observación').fill('Borrador de edición');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('alert')).toContainText("Ya existe otra guía con el número 'G000011'.");
  await expect(page.getByLabel('Observación')).toHaveValue('Borrador de edición');
  await expect(line(page, 0).getByLabel('Cantidad')).toHaveValue('8');
  expect((await readGuide(path)).numero_guia).toBe(number);
});

test.describe('S1 without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('edits a prefilled guide and preserves line IDs across add and remove submits', async ({ page, request }) => {
    const { headers, products: [p1, p2], agency } = await fixture(request);
    const response = await request.post(`${api}/guias`, { headers, data: {
      numero_guia: newNumber(), fecha: new Date().toISOString().slice(0, 10), agencia_id: agency.id,
      detalles: [{ producto_id: p1.id, cantidad: 10, precio: 3.5, porcentaje_cobro: 20 }],
    } });
    await expect(response).toBeOK();
    const original: Guide = await response.json();

    await login(page);
    const path = `/guias/${original.id}`;
    await page.goto(path);
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page.getByLabel('Agencia', { exact: true })).toHaveValue(String(agency.id));
    await expect(page.getByLabel('Estado', { exact: true }).locator('option[value="ANULADA"]')).toHaveCount(0);
    await line(page, 0).getByLabel('Cantidad').fill('8');
    await page.getByLabel('Buscar productos por nombre o código').fill(p2.nombre);
    await page.getByRole('button', { name: 'Buscar productos', exact: true }).click();
    await expect(line(page, 0).getByLabel('Producto', { exact: true })).toHaveValue(String(p1.id));
    await page.getByRole('button', { name: '+ Añadir producto' }).click();
    await fillLine(page, 1, p2, '5', '30', true);
    await page.getByRole('button', { name: '+ Añadir producto' }).click();
    await line(page, 2).getByRole('button', { name: 'Quitar', exact: true }).click();
    await expect(page.locator('.luxel-calc-total')).toHaveText('11.60');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    const read = await request.get(api + path, { headers });
    await expect(read).toBeOK();
    const edited: Guide = await read.json();
    expect(edited.detalles).toHaveLength(2);
    expect(edited.detalles.find(({ id }) => id === original.detalles[0].id)?.cantidad).toBe(8);
  });
});
