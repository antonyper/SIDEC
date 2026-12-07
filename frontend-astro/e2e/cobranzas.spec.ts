import { env } from 'node:process';
import { expect, request, test } from '@playwright/test';
import { credentials, login } from './helpers';

test.use({ javaScriptEnabled: false });

async function pendingCollection() {
  const api = await request.newContext({ baseURL: env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000' });
  try {
    const auth = await api.post('/auth/login', { data: credentials() });
    await expect(auth).toBeOK();
    const { access_token } = await auth.json();
    const headers = { Authorization: `Bearer ${access_token}` };
    const [agencyResult, productResult] = await Promise.all([
      api.get('/agencias', { headers }),
      api.get('/productos', { headers }),
    ]);
    await expect(agencyResult).toBeOK();
    await expect(productResult).toBeOK();
    const agencies: { id: number; codigo: string }[] = await agencyResult.json();
    const products: { id: number; codigo: string }[] = await productResult.json();
    const agency = agencies.find((item) => item.codigo === 'A006');
    const product = products.find((item) => item.codigo === 'P004');
    expect(agency, 'Agencia A006 del seed').toBeDefined();
    expect(product, 'Producto P004 del seed').toBeDefined();

    const numero_guia = `G${100_000_000 + crypto.getRandomValues(new Uint32Array(1))[0] % 800_000_000}`;
    const fecha = new Date().toISOString().slice(0, 10);
    const guideResult = await api.post('/guias', {
      headers, data: {
        numero_guia, fecha, agencia_id: agency!.id,
        detalles: [{ producto_id: product!.id, cantidad: 50, precio: 0.8, porcentaje_cobro: 75 }],
      },
    });
    await expect(guideResult).toBeOK();
    const guide = await guideResult.json();
    const liquidationResult = await api.post('/liquidaciones', {
      headers, data: {
        fecha, guia_id: guide.id, pago_a_cuenta: 1,
        detalles: [{ detalle_guia_id: guide.detalles[0].id, cantidad_devuelta: 1 }],
      },
    });
    await expect(liquidationResult).toBeOK();
    const liquidation = await liquidationResult.json();
    const result = await api.get(`/cobranzas/liquidacion/${liquidation.id}`, { headers });
    await expect(result).toBeOK();
    const collection = await result.json();
    return { number: numero_guia, id: Number(collection.id), amount: Number(collection.monto), paid: Number(collection.monto_pagado) };
  } finally {
    await api.dispose();
  }
}

test('S3 rejects invalid payments, records a partial payment and collects the balance without JavaScript', async ({ page }) => {
  const item = await pendingCollection();
  const nextPaid = (item.paid + 10).toFixed(2);
  expect(Number(nextPaid)).toBeLessThan(item.amount);

  await login(page);
  await page.goto('/cobranzas');
  await page.getByLabel('Agencia o guía').fill(item.number);
  await page.getByLabel('Estado', { exact: true }).selectOption('PENDIENTE');
  await page.getByLabel('Ordenar por').selectOption('pending-high');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page.getByRole('table', { name: 'Cobranzas' }).getByRole('row')).toHaveCount(2);
  await expect(page.locator('.collections-due')).toContainText((item.amount - item.paid).toFixed(2));
  await page.getByRole('row').filter({ hasText: item.number }).getByRole('link', { name: 'Abrir' }).click();
  await expect(page).toHaveURL(new RegExp(`/cobranzas/${item.id}$`));
  await page.getByRole('link', { name: 'Registrar pago' }).click();
  const input = page.getByLabel('Total pagado después de este pago');
  const submit = page.getByRole('button', { name: 'Guardar pago' });
  const aboveTotal = (item.amount + 0.01).toFixed(2);
  await input.fill(aboveTotal);
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('El importe pagado debe estar entre cero y el total de la cobranza.');
  await expect(input).toHaveValue(aboveTotal);

  // Luxel's messages, in the form status.
  for (const [invalid, message] of [['-1.00', 'El importe pagado debe estar entre cero y el total de la cobranza.'], ['1.001', 'Usa como máximo dos decimales.']]) {
    await input.fill(invalid);
    await submit.click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(input).toHaveValue(invalid);
  }

  await input.fill(nextPaid);
  await submit.click();
  await expect(page).toHaveURL(new RegExp(`/cobranzas/${item.id}$`));
  const paid = page.locator('.detail-fact').filter({ has: page.getByText('Pagado', { exact: true }) });
  await expect(paid).toContainText(nextPaid);
  const state = page.locator('.detail-fact').filter({ has: page.getByText('Estado', { exact: true }) });
  await expect(state).toContainText('Pendiente');

  await page.getByRole('link', { name: 'Registrar pago' }).click();
  await input.fill(item.amount.toFixed(2));
  await submit.click();
  await expect(page).toHaveURL(new RegExp(`/cobranzas/${item.id}$`));
  await expect(state).toContainText('Cobrado');
  await expect(paid).toContainText(item.amount.toFixed(2));
});
