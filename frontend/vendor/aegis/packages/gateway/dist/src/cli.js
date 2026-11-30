#!/usr/bin/env node
// aegis-host <config.json> [--check]
//   --check  validate the config, manifests, assets and runtime, then exit (no server).
// Env: PORT (default 8080), AEGIS_VIEW_KEYS (required to serve), AEGIS_VIEW_TOKEN_TTL_MS,
//      AEGIS_GATEWAY_LOG=0 to silence request logs, AEGIS_CSS=inline|link|auto (per-view CSS of
//      filled pages, informative measurements); plus whatever the bindings need
//      (DATABASE_URL, AEGIS_PG_SCHEMA…).
import { buildApp, readHostConfig, renderBootPage, startHost } from './host.js';
const [configPath, flag] = process.argv.slice(2);
if (!configPath) {
    console.error('usage: aegis-host <config.json> [--check]');
    process.exit(2);
}
if (flag === '--check') {
    const { config, dir } = readHostConfig(configPath);
    const app = buildApp(config, dir);
    for (const viewId of Object.keys(config.views))
        for (const variant of Object.keys(config.variants))
            renderBootPage(app, config, viewId, variant);
    console.log(`aegis-host: ok — ${app.manifests.size} manifests, ${app.assetUrls.size} assets, ${Object.keys(config.variants).length} variants, runtime modules ${[...app.modules.keys()].join(', ')}`);
}
else {
    const port = Number(process.env['PORT'] ?? 8080);
    await startHost(configPath, port);
    console.log(`aegis-host: serving ${configPath} on :${port}`);
}
//# sourceMappingURL=cli.js.map