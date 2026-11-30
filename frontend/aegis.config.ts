import { defineConfig } from '@aegis/compiler/config';

export default defineConfig({
  lang: 'en',
  titleSuffix: ' · SIDEC',
  outDir: '.',
  server: { bindings: 'server/bindings.mjs', contract: 'server/contract.ts' },
  styles: ['src/styles.css'],
  views: {
    login: { public: true, whenAuthenticated: 'agencies' },
    agencies: { loginView: 'login' },
    'agency-detail': { loginView: 'login' },
    'collection-detail': { loginView: 'login' },
  },
  variants: { dom: { renderer: 'dom', projection: 'slots' } },
  home: '/dom/agencies',
  policies: {
    jsBudgetKiB: 9,
    maxCollectionItems: 30,
    maxPayloadBytes: 16 * 1024,
    allowedEvents: 'contract',
    allowedComponents: ['Text', 'Value', 'Field', 'Action', 'Status', 'Collection'],
    exposure: { internalHosts: ['backend', 'sidec-backend'], secretEnv: ['AEGIS_VIEW_KEYS'], serverOnly: ['accessToken'] },
    publicMaxDataClass: 'internal',
  },
});
