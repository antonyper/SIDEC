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
  await expect(page.getByRole('list', { name: 'Entradas del registro' })).toContainText('Stock inicial');
});

test.describe('movements without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('an admin registers and edits their own incoming movement', async ({ page }) => {
    const api = await request.newContext({ baseURL: env.SIDEC_E2E_API_URL ?? 'http://127.0.0.1:8000' });
    const suffix = crypto.randomUUID();
    const productName = `Publicación ${suffix}`;
    try {
      const headers = await adminHeaders(api);
      const product = await api.post('/productos', { headers, data: { nombre: productName, categoria: 'Diarios', precio: 1 } });
      await expect(product).toBeOK();
    } finally {
      await api.dispose();
    }

    await login(page);
    await page.goto('/inventario');
    await page.getByLabel('Buscar por código o nombre').fill(productName);
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.getByRole('row').filter({ hasText: productName }).getByRole('link', { name: 'Abrir' }).click();
    const detail = page.url();
    await page.getByRole('link', { name: 'Registrar movimiento manual' }).click();
    await page.getByLabel('Tipo de movimiento').selectOption('INGRESO');
    await page.getByLabel('Cantidad').fill('7.25');
    await page.getByLabel('Notas').fill(`Alta ${suffix}`);
    await page.getByRole('button', { name: 'Guardar movimiento' }).click();
    await expect(page).toHaveURL(detail);
    await expect(page.getByRole('list', { name: 'Entradas del registro' })).toContainText(`7.25 unidades · Alta ${suffix}`);

    const editable = page.getByRole('list', { name: 'Movimientos de inventario editables' });
    await editable.getByRole('link', { name: 'Editar' }).click();
    await expect(page.getByLabel('Cantidad')).toHaveValue('7.25');
    await page.getByLabel('Cantidad').fill('8.50');
    await page.getByLabel('Notas').fill(`Editado ${suffix}`);
    await page.getByRole('button', { name: 'Guardar movimiento' }).click();
    await expect(page).toHaveURL(detail);
    await expect(page.getByRole('list', { name: 'Entradas del registro' })).toContainText(`8.50 unidades · Editado ${suffix}`);
  });

  test('an operator gets 403 on the movement form', async ({ page }) => {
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
    const denied = await page.goto(`${detail}/movimientos/nuevo`);
    expect(denied?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
  });
});
