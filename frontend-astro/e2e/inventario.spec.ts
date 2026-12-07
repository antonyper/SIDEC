import { env } from 'node:process';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { credentials, login } from './helpers';

async function adminHeaders(api: APIRequestContext) {
  const result = await api.post('/auth/login', { data: credentials() });
  await expect(result).toBeOK();
  const { access_token } = await result.json();
  return { Authorization: `Bearer ${access_token}` };
}

test('searches a product by code and opens its history', async ({ page }) => {
  await login(page);
  await page.goto('/inventario');
  await page.getByLabel('Buscar por código o nombre').fill('P001');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'P001' }).getByRole('link', { name: 'Abrir' }).click();
  await expect(page.getByRole('heading', { name: 'El Comercio' })).toBeVisible();
  // The seed's opening stock can move past page 1 as runs add movements: check that the history lists entries.
  await expect(page.getByRole('list', { name: 'Entradas del registro' }).getByRole('listitem').first())
    .toContainText(/unidades/);
});

test.describe('movements without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('S4 registers an incoming movement of 50 and edits it to 40', async ({ page }) => {
    const api = await request.newContext({ baseURL: env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000' });
    const suffix = crypto.randomUUID();
    const productName = `Publicación ${suffix}`;
    let productId: number;
    try {
      const headers = await adminHeaders(api);
      const product = await api.post('/productos', { headers, data: { nombre: productName, categoria: 'Diarios', precio: 1 } });
      await expect(product).toBeOK();
      productId = (await product.json()).id;
    } finally {
      await api.dispose();
    }

    await login(page);
    await page.goto('/inventario');
    await page.getByLabel('Buscar por código o nombre').fill(productName);
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.getByRole('row').filter({ hasText: productName }).getByRole('link', { name: 'Abrir' }).click();
    const detail = page.url();
    const checkStock = async (stock: string) => {
      await page.goto(`/inventario?q=${encodeURIComponent(productName)}`);
      await expect(page.getByRole('row').filter({ hasText: productName }).locator('td').nth(4)).toHaveText(stock);
      await page.goto(`/inventario/${productId}`);
    };
    await page.getByRole('link', { name: 'Registrar movimiento manual' }).click();
    await page.getByLabel('Tipo de movimiento').selectOption('INGRESO');
    await page.getByLabel('Cantidad').fill('50');
    await page.getByLabel('Notas').fill(`Alta ${suffix}`);
    await page.getByRole('button', { name: 'Guardar movimiento' }).click();
    await expect(page).toHaveURL(detail);
    await expect(page.getByRole('list', { name: 'Entradas del registro' })).toContainText(`50.00 unidades · Alta ${suffix}`);

    await checkStock('50');
    const editable = page.getByRole('list', { name: 'Movimientos de inventario editables' });
    await editable.getByRole('link', { name: 'Editar' }).click();
    await expect(page.getByLabel('Cantidad')).toHaveValue(/^50(?:\.0+)?$/);
    await page.getByLabel('Cantidad').fill('40');
    await page.getByLabel('Notas').fill(`Editado ${suffix}`);
    await page.getByRole('button', { name: 'Guardar movimiento' }).click();
    await expect(page).toHaveURL(detail);
    await expect(page.getByRole('list', { name: 'Entradas del registro' })).toContainText(`40.00 unidades · Editado ${suffix}`);
    await checkStock('40');
  });

  test('S4 refuses an operator on the manual movement form and action', async ({ page }) => {
    test.skip(!env.SIDEC_E2E_API_URL, 'Set SIDEC_E2E_API_URL to provision a test operator through REST.');
    const api = await request.newContext({ baseURL: env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000' });
    const username = `op_${crypto.randomUUID()}`;
    const password = crypto.randomUUID();
    let productId: number;
    try {
      const headers = await adminHeaders(api);
      const productsResult = await api.get('/productos', { headers });
      await expect(productsResult).toBeOK();
      const products: { id: number; codigo: string }[] = await productsResult.json();
      const product = products.find((item) => item.codigo === 'P001');
      expect(product, 'Producto P001 del seed').toBeDefined();
      productId = product!.id;
      const operator = await api.post('/usuarios', {
        headers, data: { nombre: 'Operador de prueba', username, password, rol: 'OPERADOR' },
      });
      await expect(operator).toBeOK();
    } finally {
      await api.dispose();
    }

    await page.goto('/login');
    await page.getByLabel('Usuario', { exact: true }).fill(username);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/$/);

    const detail = `/inventario/${productId}`;
    await page.goto(detail);
    await expect(page.getByRole('link', { name: 'Registrar movimiento manual' })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Movimientos de inventario editables' }).getByRole('link')).toHaveCount(0);
    const denied = await page.goto(`${detail}/movimientos/nuevo`);
    expect(denied?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
    const deniedPost = await page.request.post(`${detail}/movimientos/nuevo?_action=guardarMovimiento`, {
      headers: { Origin: new URL(page.url()).origin, 'Sec-Fetch-Site': 'same-origin' },
      form: { tipo: 'INGRESO', cantidad: '50', fecha: new Date().toISOString().slice(0, 10) },
    });
    expect(deniedPost.status()).toBe(403);
    expect(await deniedPost.text()).toContain('Acceso restringido');
  });
});
