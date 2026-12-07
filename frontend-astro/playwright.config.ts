import { env } from 'node:process';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: env.SIDEC_ASTRO_URL ?? 'http://127.0.0.1:4321' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
