import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('opens a liquidation and navigates to its guide and collection', async ({ page }) => {
  await login(page);
  await page.goto('/liquidaciones');
  await page.getByLabel('Buscar por código o nombre').fill('G000010');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'G000010' });
  await row.getByRole('link', { name: 'Abrir' }).click();

  await expect(page).toHaveURL(/\/liquidaciones\/\d+$/);
  await expect(page.getByText('Resumen financiero')).toBeVisible();
  await expect(page.getByText(/Importe S\/.*Pagado S\/.*Pendiente S\//)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Entradas del registro' })).toContainText('vendidos');
  const detail = page.url();

  await page.getByRole('link', { name: 'Abrir guía' }).click();
  await expect(page).toHaveURL(/\/guias\/\d+$/);
  await expect(page.getByText('G000010', { exact: true })).toBeVisible();

  await page.goto(detail);
  await page.getByRole('link', { name: 'Abrir cobranza' }).click();
  await expect(page).toHaveURL(/\/cobranzas\/\d+$/);
  await expect(page.getByText('Total de cobranza')).toBeVisible();
});
