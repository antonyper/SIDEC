import { env } from 'node:process';
import { expect, test } from '@playwright/test';
import { credentials, login } from './helpers';
import type { Agency, Guide, Product } from '../src/lib/resources/guias';
import type { Liquidation } from '../src/lib/resources/liquidaciones';

const api = env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000';

test('S6 downloads the backend guide and liquidation PDFs and guards both routes', async ({ page, request }) => {
  const auth = await request.post(`${api}/auth/login`, { data: credentials() });
  await expect(auth).toBeOK();
  const headers = { Authorization: `Bearer ${(await auth.json()).access_token}` };
  const [agenciesResponse, productsResponse] = await Promise.all([
    request.get(`${api}/agencias`, { headers }),
    request.get(`${api}/productos`, { headers }),
  ]);
  await expect(agenciesResponse).toBeOK();
  await expect(productsResponse).toBeOK();
  const agencies: Agency[] = await agenciesResponse.json();
  const products: Product[] = await productsResponse.json();
  const agency = agencies.find(({ nombre }) => nombre === 'Agencia Miraflores')!;
  const product = products.find(({ codigo }) => codigo === 'P001')!;
  const fecha = new Date().toISOString().slice(0, 10);
  const number = `G${100_000_000 + Math.floor(Math.random() * 800_000_000)}`;
  const guideResponse = await request.post(`${api}/guias`, { headers, data: {
    numero_guia: number, fecha, agencia_id: agency.id,
    detalles: [{ producto_id: product.id, cantidad: 10, precio: 3.5, porcentaje_cobro: 20 }],
  } });
  await expect(guideResponse).toBeOK();
  const guide: Guide = await guideResponse.json();
  const liquidationResponse = await request.post(`${api}/liquidaciones`, { headers, data: {
    fecha, guia_id: guide.id, pago_a_cuenta: 1,
    detalles: [{ detalle_guia_id: guide.detalles[0].id, cantidad_devuelta: 3 }],
  } });
  await expect(liquidationResponse).toBeOK();
  const liquidation: Liquidation = await liquidationResponse.json();
  const records = [
    { path: `/guias/${guide.id}`, filename: `guia-${number}.pdf` },
    { path: `/liquidaciones/${liquidation.id}`, filename: `liquidacion-${liquidation.id}.pdf` },
  ];

  for (const { path } of records) {
    const refused = await page.request.get(`${path}/pdf`, { maxRedirects: 0 });
    expect(refused.status()).toBe(302);
    const loginLocation = new URL(refused.headers().location, refused.url());
    expect(loginLocation.pathname).toBe('/login');
    expect(loginLocation.searchParams.get('next')).toBe(`${path}/pdf`);
  }

  await login(page);
  for (const { path, filename } of records) {
    await page.goto(path);
    const link = page.locator('main > .detail-actions').getByRole('link', { name: 'Descargar PDF', exact: true });
    await expect(link).toHaveAttribute('href', `${path}/pdf`);
    const downloadEvent = page.waitForEvent('download');
    await link.click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe(filename);
    expect(await download.failure()).toBeNull();

    const [served, backend] = await Promise.all([
      page.request.get(download.url()),
      request.get(`${api}${path}/pdf`, { headers }),
    ]);
    for (const response of [served, backend]) {
      await expect(response).toBeOK();
      expect(response.headers()['content-type']).toBe('application/pdf');
      expect(response.headers()['content-disposition']).toBe(`attachment; filename="${filename}"`);
      const pdf = (await response.body()).toString('latin1');
      expect(pdf).toMatch(/^%PDF-\d\.\d/);
      expect(pdf).toMatch(/startxref\s+\d+\s+%%EOF\s*$/);
    }
  }

  for (const path of ['/guias/2147483647/pdf', '/liquidaciones/2147483647/pdf']) {
    const [served, backend] = await Promise.all([
      page.request.get(path),
      request.get(api + path, { headers }),
    ]);
    expect(served.status()).toBe(404);
    expect(await served.json()).toEqual(await backend.json());
  }
});
