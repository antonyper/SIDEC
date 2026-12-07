import { expect, test } from '@playwright/test';
import { credentials, login } from './helpers';

test('shows the login error and keeps the username', async ({ page }) => {
  const { username } = credentials();
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  await expect(page.getByRole('alert')).toHaveText('No se pudo iniciar sesión. Revisa tus credenciales.');
  await expect(page.getByLabel('Usuario', { exact: true })).toHaveValue(username);
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue('');
});

test('opens Resumen with the user’s name and redirects an authenticated login visit', async ({ page, request }) => {
  const response = await request.post('/api/auth/login', { data: credentials() });
  expect(response.ok()).toBe(true);
  const { usuario } = (await response.json()) as { usuario: { nombre: string } };

  await login(page);
  await expect(page.locator('.workspace-account strong')).toHaveText(usuario.nombre);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
});

test('logs out through the sidebar form', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();

  await page.goto('/');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('redirects unauthenticated agency requests to login', async ({ page }) => {
  await page.goto('/agencias');

  const url = new URL(page.url());
  expect(url.pathname).toBe('/login');
  expect(url.searchParams.get('next')).toBe('/agencias');
  await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();
});

test('uses an HttpOnly session cookie', async ({ page, context }) => {
  await login(page);
  const session = (await context.cookies()).find(({ name }) => /^(?:__Host-)?sidec_session$/.test(name));
  expect(session).toBeDefined();
  if (!session) return;

  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe('Lax');
  expect(session.path).toBe('/');
  const visibleCookies = await page.evaluate(() => document.cookie);
  expect(visibleCookies.includes(session.name + '=') || visibleCookies.includes(session.value)).toBe(false);
});

test.describe('native forms', () => {
  test.use({ javaScriptEnabled: false });

  test('logs in with JavaScript disabled', async ({ page }) => {
    await login(page);
  });
});
