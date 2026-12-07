import { env } from 'node:process';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export function credentials() {
  const { SIDEC_E2E_USER: username, SIDEC_E2E_PASSWORD: password } = env;
  if (!username || !password) throw new Error('Set SIDEC_E2E_USER and SIDEC_E2E_PASSWORD.');
  return { username, password };
}

export async function login(page: Page): Promise<void> {
  const { username, password } = credentials();
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Centro de distribución' })).toBeVisible();
}
