import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('shows the balance, network totals and overview links', async ({ page }) => {
  await login(page);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Centro de distribución');
  await expect(page.getByRole('heading', { name: 'Saldo por cobrar' })).toBeVisible();
  await expect(page.locator('.dashboard-balance-value')).toHaveText(/^S\/\s[\d,]+\.\d{2}$/);
  const pendientes = page.locator('.dashboard-pending');
  await expect(pendientes).toContainText('Cobranzas pendientes de pago');
  await expect(pendientes.locator('strong')).toHaveText(/^\d+$/);
  await expect(page.getByRole('heading', { name: 'En toda tu red' })).toBeVisible();
  for (const label of ['Agencias', 'Guías', 'Cobranzas']) {
    const row = page.locator('.dashboard-snapshot-row').filter({ hasText: label });
    await expect(row).toBeVisible();
    await expect(row.locator('strong')).toHaveText(/^\d+$/);
  }

  const main = page.getByRole('main');
  for (const [label, href] of [
    ['Revisar cobranzas', '/cobranzas'],
    ['Ver guías', '/guias'],
    ['Ver liquidaciones', '/liquidaciones'],
    ['Gestionar cobranzas', '/cobranzas'],
    ['Gestionar agencias', '/agencias'],
    ['Gestionar productos', '/productos'],
    ['Consultar inventario', '/inventario'],
    ['Gestionar usuarios', '/usuarios'],
  ]) {
    await expect(main.getByRole('link', { name: label })).toHaveAttribute('href', href);
  }
});
