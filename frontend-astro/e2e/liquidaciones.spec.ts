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
  const collection = page.getByRole('region', { name: 'Cobranza' });
  await expect(collection).toContainText('Monto total');
  await expect(collection).toContainText('Pagado');
  await expect(collection).toContainText('Pendiente');
  await expect(page.getByRole('table', { name: 'Detalle de liquidación' }).getByRole('columnheader', { name: 'Vendido' })).toBeVisible();
  const detail = page.url();

  await page.getByRole('link', { name: 'Ver guía G000010' }).click();
  await expect(page).toHaveURL(/\/guias\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Guía G000010', exact: true })).toBeVisible();

  await page.goto(detail);
  await page.getByRole('link', { name: 'Gestionar en Cobranzas' }).click();
  await expect(page).toHaveURL(/\/cobranzas\/\d+$/);
  await expect(page.getByText('Total de cobranza')).toBeVisible();
});
