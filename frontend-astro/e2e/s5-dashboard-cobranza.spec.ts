import { env } from 'node:process';
import { expect, test } from '@playwright/test';
import { credentials, login } from './helpers';
import type { AgencyEstimates, PendingDebt } from '../src/lib/resources/reportes';

const api = env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000';
const pen = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const money = (amount: string | number) => pen.format(Number(amount));
const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

test('S5 shows the REST-derived KPIs, month and state bars, agencies and top debtors', async ({ page, request }) => {
  await login(page);
  const loginResponse = await request.post(`${api}/auth/login`, { data: credentials() });
  await expect(loginResponse).toBeOK();
  const headers = { Authorization: `Bearer ${(await loginResponse.json()).access_token}` };
  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  await expect(page).toHaveURL(/\/reportes\/dashboard-cobranza$/);
  await expect(page.getByRole('heading', { name: 'Dashboard de cobranza' })).toBeVisible();

  // Other scenarios can be writing to the same database while this report loads.
  await expect(async () => {
    const [debtResponse, agencyResponse] = await Promise.all([
      request.get(`${api}/reportes/deuda-pendiente`, { headers }),
      request.get(`${api}/reportes/detalle-por-agencia`, { headers }),
      page.reload(),
    ]);
    await expect(debtResponse).toBeOK();
    await expect(agencyResponse).toBeOK();
    const debt: PendingDebt = await debtResponse.json();
    const estimates: AgencyEstimates = await agencyResponse.json();
    const lines = estimates.grupos.flatMap(({ detalles }) => detalles);
    const now = Date.now();
    const overdue = lines.filter(({ fecha }) => Math.floor((now - Date.parse(`${fecha}T05:00:00Z`)) / 86_400_000) > 30);
    for (const [label, value] of [
      ['Estimado 50% total', money(estimates.total_general)],
      ['Deuda por cobrar', money(debt.total_pendiente)],
      ['Guías vencidas (30 días)', String(new Set(overdue.map(({ guia_id }) => guia_id)).size)],
      ['Estimado 50% guías vencidas', money(overdue.reduce((sum, row) => sum + Number(row.x_estimado), 0))],
    ]) {
      const fact = page.locator('.detail-fact').filter({ has: page.getByText(label, { exact: true }) });
      await expect(fact.locator('strong')).toHaveText(value, { timeout: 800 });
    }

    const monthBars = [...new Set(lines.map(({ fecha }) => fecha.slice(0, 7)))].sort().map((key) => {
      const [year, month] = key.split('-');
      const value = lines.filter(({ fecha }) => fecha.startsWith(key)).reduce((sum, row) => sum + Number(row.x_estimado), 0);
      return [`${months[Number(month) - 1]} ${year}`, money(value)];
    });
    const stateBars = [
      ['EN_VENTA', 'En venta'],
      ['PENDIENTE_LIQUIDACION', 'Pendiente de liquidación'],
      ['PARCIALMENTE_LIQUIDADA', 'Parcialmente liquidada'],
    ].flatMap(([state, label]) => {
      const value = lines.filter(({ estado_guia }) => estado_guia === state).reduce((sum, row) => sum + Number(row.x_estimado), 0);
      const total = Number(estimates.total_general);
      return value > 0 ? [[label, `${money(value)} (${total > 0 ? ((value / total) * 100).toFixed(0) : '0'}%)`]] : [];
    });
    const agencyRows = [...estimates.grupos].sort((a, b) => Number(b.total_entregado) - Number(a.total_entregado))
      .map(({ agencia, detalles, total_entregado }) => [
        agencia, String(new Set(detalles.map(({ guia_id }) => guia_id)).size),
        String(new Set(detalles.map(({ producto_id }) => producto_id)).size), money(total_entregado),
      ]);
    const debtBars = [...new Set(debt.items.map(({ agencia }) => agencia))].map((agency) => ({
      agency, total: debt.items.filter(({ agencia }) => agencia === agency).reduce((sum, item) => sum + Number(item.monto_pendiente), 0),
    })).sort((a, b) => b.total - a.total).slice(0, 10)
      .map(({ agency, total }) => [agency, money(total)]);

    for (const [label, expected] of [
      ['Estimado 50% por mes', monthBars],
      ['Estimado por estado de guía', stateBars],
      ['Top 10 agencias con más deuda', debtBars],
    ] as const) {
      const region = page.getByRole('region', { name: label, exact: true });
      const values = await region.locator('.report-column, .report-bar').evaluateAll((items) => items.map((item) =>
        [...item.querySelectorAll(':scope > span, :scope > div > *')].map((cell) => cell.textContent?.trim())));
      expect(values).toEqual(expected);
      await expect(region.locator('svg')).toHaveCount(expected.length);
    }
    const agencyTable = page.getByRole('region', { name: 'Estimado por agencia', exact: true }).getByRole('table');
    if (agencyRows.length) {
      const values = await agencyTable.locator('tbody tr').evaluateAll((rows) => rows.map((row) =>
        [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim())));
      expect(values).toEqual(agencyRows);
    } else {
      await expect(agencyTable).toHaveCount(0);
    }
    await expect(page.locator('script')).toHaveCount(0);
  }).toPass({ timeout: 15_000 });
});

test('S5 refuses an operator on the report entry point and dashboard', async ({ page, request }) => {
  test.skip(!env.SIDEC_E2E_API_URL, 'Set SIDEC_E2E_API_URL to provision a test operator through REST.');
  const response = await request.post(`${api}/auth/login`, { data: credentials() });
  await expect(response).toBeOK();
  const headers = { Authorization: `Bearer ${(await response.json()).access_token}` };
  const username = `op_${crypto.randomUUID()}`;
  const password = crypto.randomUUID();
  const operator = await request.post(`${api}/usuarios`, {
    headers, data: { username, password, nombre: 'Operador de prueba', rol: 'OPERADOR' },
  });
  await expect(operator).toBeOK();
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Reportes', exact: true })).toHaveCount(0);
  for (const path of ['/reportes', '/reportes/dashboard-cobranza']) {
    const denied = await page.goto(path);
    expect(denied?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
  }
});
