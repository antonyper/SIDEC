import { env } from 'node:process';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { credentials, login } from './helpers';
import type { Agency, Guide, Product } from '../src/lib/resources/guias';
import type { Collection } from '../src/lib/resources/cobranzas';
import type { Liquidation } from '../src/lib/resources/liquidaciones';
import type { Movement } from '../src/lib/resources/inventario';

const api = env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000';

async function fixture(request: APIRequestContext) {
  const auth = await request.post(`${api}/auth/login`, { data: credentials() });
  await expect(auth).toBeOK();
  const headers = { Authorization: `Bearer ${(await auth.json()).access_token}` };
  const get = async <T>(path: string): Promise<T> => {
    const response = await request.get(api + path, { headers });
    await expect(response).toBeOK();
    return response.json();
  };
  const agencies = await get<Agency[]>('/agencias');
  const agency = agencies.find(({ nombre }) => nombre === 'Agencia Miraflores')!;
  const suffix = crypto.randomUUID().slice(0, 8);
  const products: Product[] = [];
  for (const [index, precio] of [3.5, 4].entries()) {
    const response = await request.post(`${api}/productos`, {
      headers, data: { nombre: `S2 ${index + 1} ${suffix}`, categoria: 'Diarios', precio },
    });
    await expect(response).toBeOK();
    products.push(await response.json());
  }
  const response = await request.post(`${api}/guias`, { headers, data: {
    numero_guia: `G${100_000_000 + Math.floor(Math.random() * 800_000_000)}`,
    agencia_id: agency.id, fecha: new Date().toISOString().slice(0, 10),
    detalles: [
      { producto_id: products[0].id, cantidad: 10, precio: 3.5, porcentaje_cobro: 20 },
      { producto_id: products[1].id, cantidad: 5, precio: 4, porcentaje_cobro: 30 },
    ],
  } });
  await expect(response).toBeOK();
  const guide: Guide = await response.json();
  return { guide, products, get };
}

const productCard = (page: Page, product: Product) => page.getByRole('group', { name: product.nombre, exact: true });
const saleTotal = (page: Page) => page.locator('[data-total]');
const payment = (page: Page) => page.getByLabel('Pago a cuenta (opcional)');

async function guideDetail(page: Page, guide: Guide, state: string) {
  await page.goto(`/guias/${guide.id}`);
  await expect(page.getByText(state, { exact: true })).toBeVisible();
}

test('S2 calculates sales, validates payment, creates the collection and annuls the liquidation', async ({ page, request }) => {
  const { guide, products: [p1, p2], get } = await fixture(request);
  await login(page);
  await guideDetail(page, guide, 'En venta');
  await page.getByRole('link', { name: 'Liquidar', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/liquidaciones/nueva\\?guia_id=${guide.id}$`));
  await expect(page.locator('form .detail-kicker strong')).toHaveText(`Guía ${guide.numero_guia}`);
  const first = productCard(page, p1);
  const second = productCard(page, p2);
  await expect(first.getByText('Entregado', { exact: true })).toBeVisible();
  await expect(first.getByText(/3\.50/)).toBeVisible();
  await expect(first.getByLabel('% Cobro agencia')).toHaveValue('20.00');
  await first.getByLabel('Devoluciones').fill('11');
  await page.getByRole('button', { name: 'Crear liquidación' }).click();
  await expect(page.getByRole('alert')).toContainText('La cantidad devuelta no puede ser mayor a la cantidad entregada.');
  expect(await get<Liquidation[]>(`/liquidaciones/por-guia/${guide.id}`)).toEqual([]);
  await first.getByLabel('Devoluciones').fill('3');
  await second.getByLabel('Devoluciones').fill('0');
  await second.getByLabel('% Cobro agencia').fill('35');
  await expect(second.getByLabel('Precio a liquidar', { exact: true })).toHaveValue('1.40');
  await expect(first.locator('[data-sold]')).toHaveText('7');
  await expect(first.locator('[data-sold-percent]')).toHaveText('70%');
  await expect(first.locator('[data-subtotal]')).toContainText('4.90');
  await expect(second.locator('[data-subtotal]')).toContainText('7.00');
  await expect(saleTotal(page)).toContainText('11.90');
  await page.getByLabel('Observación').fill('Liquidación de la comparación');

  await payment(page).fill('12');
  await page.getByRole('button', { name: 'Crear liquidación' }).click();
  await expect(page.getByRole('alert')).toContainText('El pago a cuenta no puede ser mayor al monto de la liquidación.');
  await expect(payment(page)).toHaveValue('12');
  await expect(first.getByLabel('Devoluciones')).toHaveValue('3');
  await expect(second.getByLabel('Precio a liquidar', { exact: true })).toHaveValue('1.40');
  expect(await get<Liquidation[]>(`/liquidaciones/por-guia/${guide.id}`)).toEqual([]);
  expect((await get<Movement[]>(`/inventario/${p1.id}/movimientos`)).map(({ tipo }) => tipo)).toEqual(['SALIDA_GUIA']);

  await payment(page).fill('2');
  await page.getByRole('button', { name: 'Crear liquidación' }).click();
  await expect(page).toHaveURL(/\/liquidaciones\/\d+$/);
  const path = new URL(page.url()).pathname;
  const liquidation = await get<Liquidation>(path);
  const collection = await get<Collection>(`/cobranzas/liquidacion/${liquidation.id}`);
  const collectionPanel = page.getByRole('region', { name: 'Cobranza' });
  await expect(page.getByText('Liquidado', { exact: true })).toBeVisible();
  await expect(collectionPanel).toContainText('Pendiente');
  await expect(collectionPanel).toContainText('11.90');
  await expect(collectionPanel).toContainText('2.00');
  await expect(collectionPanel).toContainText('9.90');
  await expect(page.getByRole('table', { name: 'Detalle de liquidación' }).locator('tbody tr')).toHaveCount(2);
  expect(liquidation.estado).toBe('LIQUIDADO');
  expect([collection.estado, Number(collection.monto), Number(collection.monto_pagado), Number(collection.monto_pendiente)])
    .toEqual(['PENDIENTE', 11.9, 2, 9.9]);
  await guideDetail(page, guide, 'Liquidada');
  await expect(page.getByRole('link', { name: 'Anular', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Liquidar', exact: true })).toHaveCount(0);
  const liquidatedGuide = await get<Guide>(`/guias/${guide.id}`);
  expect(liquidatedGuide.detalles.map(({ liquidaciones_activas }) => liquidaciones_activas.map(({ liquidacion_id }) => liquidacion_id)))
    .toEqual([[liquidation.id], [liquidation.id]]);
  await page.goto(`/inventario/${p1.id}`);
  const kardex = page.getByRole('list', { name: 'Entradas del registro' });
  await expect(kardex.getByRole('listitem').filter({ hasText: 'Devolución' })).toContainText('3.00 unidades');
  await expect(kardex.getByRole('listitem').filter({ hasText: 'Salida guía' })).toContainText('10.00 unidades');

  await page.goto(path);
  await page.getByRole('link', { name: 'Anular', exact: true }).click();
  await expect(page.getByRole('heading', { name: `¿Anular la liquidación #${liquidation.id}?` })).toBeVisible();
  await page.getByRole('button', { name: 'Anular liquidación' }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  const reversed = await get<Liquidation>(path);
  expect(reversed.estado).toBe('ANULADA');
  expect((await get<Collection>(`/cobranzas/liquidacion/${liquidation.id}`)).estado).toBe('ANULADA');
  await expect(page.getByRole('link', { name: 'Anular', exact: true })).toHaveCount(0);
  await page.goto(`/inventario/${p1.id}`);
  await expect(kardex.getByRole('listitem').filter({ hasText: 'Liquidación anulada' })).toContainText('7.00 unidades');
  await guideDetail(page, guide, 'Pendiente de liquidación');
  await page.getByRole('link', { name: 'Liquidar', exact: true }).click();
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
});

test.describe('S2 without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('loads a guide from the list, recalculates, removes a line and locks the liquidated detail', async ({ page, request }) => {
    const { guide, products: [p1, p2], get } = await fixture(request);
    await login(page);
    await page.goto('/liquidaciones');
    await page.getByRole('link', { name: 'Nueva liquidación' }).click();
    await page.getByLabel('Buscar guías').fill(guide.numero_guia);
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.getByRole('listitem').filter({ hasText: guide.numero_guia })
      .getByRole('link', { name: 'Selecciona una guía' }).click();
    const first = productCard(page, p1);
    const second = productCard(page, p2);
    await first.getByLabel('Devoluciones').fill('3');
    await first.getByLabel('% Cobro agencia').fill('25');
    await page.getByLabel('Observación').fill('Borrador sin JavaScript');
    await page.getByRole('button', { name: 'Recalcular' }).click();
    await expect(first.getByLabel('Precio a liquidar', { exact: true })).toHaveValue('0.88');
    await expect(first.locator('[data-sold]')).toHaveText('7');
    await expect(page.getByLabel('Observación')).toHaveValue('Borrador sin JavaScript');
    await first.getByLabel('Precio a liquidar', { exact: true }).fill('1.10');
    await second.getByRole('button', { name: 'Quitar' }).click();
    await expect(second).toHaveCount(0);
    await expect(saleTotal(page)).toContainText('7.70');
    await payment(page).fill('1');
    await page.getByRole('button', { name: 'Crear liquidación' }).click();
    await expect(page).toHaveURL(/\/liquidaciones\/\d+$/);
    const liquidation = await get<Liquidation>(new URL(page.url()).pathname);
    expect(liquidation.detalles).toHaveLength(1);
    expect(Number(liquidation.detalles[0].total)).toBe(7.7);
    await guideDetail(page, guide, 'Parcialmente liquidada');
    await expect(page.getByRole('link', { name: 'Anular', exact: true })).toHaveCount(0);
    const refused = await page.goto(`/guias/${guide.id}/anular`);
    expect(refused?.status()).toBe(400);
    await guideDetail(page, guide, 'Parcialmente liquidada');
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    const locked = page.locator('.guide-line-card').filter({ hasText: 'Línea liquidada' });
    await expect(locked.getByText(p1.nombre, { exact: true })).toBeVisible();
    await expect(locked.locator('input:not([type="hidden"]), select')).toHaveCount(0);
    await expect(locked.getByRole('button', { name: 'Quitar', exact: true })).toHaveCount(0);
    await page.getByLabel('Observación').fill('La edición conserva el detalle liquidado');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page).toHaveURL(new RegExp(`/guias/${guide.id}$`));
    const edited = await get<Guide>(`/guias/${guide.id}`);
    expect(edited.detalles.find(({ producto_id }) => producto_id === p1.id)?.liquidaciones_activas[0].liquidacion_id)
      .toBe(liquidation.id);
    await page.getByRole('link', { name: 'Liquidar', exact: true }).click();
    await expect(first).toHaveCount(0);
    await expect(second).toBeVisible();
  });
});
