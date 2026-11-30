#!/usr/bin/env node
// aegis-host <config.json> [--check]
//   --check  validate the config, manifests, assets and runtime, then exit (no server).
// Env: PORT (default 8080), AEGIS_VIEW_KEYS (required to serve), AEGIS_VIEW_TOKEN_TTL_MS,
//      AEGIS_GATEWAY_LOG=0 to silence request logs, AEGIS_CSS=inline|link|auto (per-view CSS of
//      filled pages, informative measurements); plus whatever the bindings need
//      (DATABASE_URL, AEGIS_PG_SCHEMA…).
// Sprint 9: AEGIS_ENV=production refuses to start without AEGIS_VIEW_KEYS, with AEGIS_NODES > 1 and
//      a session store or rate limiter that is not shared, or with an invalid configuration
//      (docs/production.md). SIGTERM / SIGINT: graceful stop (AEGIS_SHUTDOWN_GRACE_MS, default 10 s).
import { buildApp, HostStartError, readHostConfig, renderBootPage, startHost } from './host.js';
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
    try {
        const host = await startHost(configPath, port);
        console.log(`aegis-host: serving ${configPath} on :${port}`);
        let stopping = false;
        const stop = (signal) => {
            if (stopping)
                return;
            stopping = true;
            console.log(`aegis-host: ${signal}, finishing requests in flight`);
            void host.shutdown().then(() => process.exit(0));
        };
        process.on('SIGTERM', () => stop('SIGTERM'));
        process.on('SIGINT', () => stop('SIGINT'));
    }
    catch (error) {
        // A clear reason and no value: HostStartError messages never carry a secret. Anything else
        // (a bindings module failing) is reported by its kind only.
        const reason = error instanceof HostStartError ? error.message : `the bindings failed to load (${error instanceof Error ? error.name : 'error'})`;
        console.error(`aegis-host: not starting: ${reason}`);
        process.exit(1);
    }
}
//# sourceMappingURL=cli.js.map