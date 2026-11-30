// Browser boot shared by every runtime build: it mounts the contexts a page
// declares with data attributes and keeps no global (the runtime lives in this
// closure; nothing is put on window). The build entry decides which renderers
// exist; the boot contains nothing about any app.
//
//   <div data-aegis-context data-aegis-view="transfer" data-aegis-manifest="/_aegis/m/…json"
//        data-aegis-manifest-integrity="sha256-…"
//        data-aegis-renderer="dom|visual" data-aegis-profile="accessible|pure"
//        data-aegis-gateway="/_aegis" data-aegis-route="/dom/{view}" data-aegis-timeout-ms="15000"></div>
import { createRuntime } from './core/runtime.js';
import { createHttpTransport } from './transport/http.js';
const RENDERER_CAPABILITY = { dom: 'render.dom', visual: 'render.canvas' };
export function startBoot(dom, load) {
    const boot = () => {
        const runtime = createRuntime({
            transport: (gateway, options) => createHttpTransport(gateway, options),
            renderers: [dom],
            load,
            // Decision 15: the Canvas module (which loads the bridge) only for a context that asks for
            // it. DOM stays available as the declared fallback.
            renderersFor: async (spec) => (spec.renderer === 'render.canvas' ? [dom, await (await load('canvas')).create(spec.profile, load)] : [dom]),
        });
        // Context ids from each element's position (unique on the page; nothing is counted).
        for (const [index, host] of [...document.querySelectorAll('[data-aegis-context]')].entries()) {
            const d = host.dataset;
            const renderer = RENDERER_CAPABILITY[d['aegisRenderer'] ?? 'dom'];
            if (!d['aegisView'] || !d['aegisManifest'] || !d['aegisManifestIntegrity'] || !renderer)
                continue;
            void runtime
                .mount({
                id: `ctx${index}`,
                host,
                viewId: d['aegisView'],
                manifestUrl: d['aegisManifest'],
                manifestIntegrity: d['aegisManifestIntegrity'],
                gateway: d['aegisGateway'] ?? '/_aegis',
                renderer,
                ...(d['aegisProfile'] ? { profile: d['aegisProfile'] } : {}),
                ...(d['aegisRoute'] ? { route: d['aegisRoute'] } : {}),
                ...(/^[1-9]\d{0,6}$/.test(d['aegisTimeoutMs'] ?? '') ? { timeoutMs: Number(d['aegisTimeoutMs']) } : {}),
            })
                .then((context) => {
                // A user-timing mark (no global): lets a benchmark read when the view became usable.
                performance.mark(`aegis:${context.spec.id}:${context.phase}`);
                host.dataset['aegisPhase'] = context.phase;
            });
        }
    };
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    else
        boot();
}
//# sourceMappingURL=boot-start.js.map