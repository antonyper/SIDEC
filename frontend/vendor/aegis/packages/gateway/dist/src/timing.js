// Server-time breakdown per page view (Sprint 6, Step 6; ADR-021). OFF unless
// AEGIS_SERVER_TIMING=1. The same tiny collector as the lab's servers
// (examples/shared/server/timing.mjs), shared through the same well-known symbol, so the host's
// spans (token, projection, compress, send) and the lab's (session, query) land in one record per
// request without the framework importing lab code. GET /__aegis_timing dumps and resets.
import { AsyncLocalStorage } from 'node:async_hooks';
const KEY = Symbol.for('aegis.server-timing');
function create() {
    const enabled = process.env['AEGIS_SERVER_TIMING'] === '1';
    const als = new AsyncLocalStorage();
    let samples = [];
    const p50 = (xs) => {
        const s = [...xs].sort((a, b) => a - b);
        return s.length ? s[Math.ceil(s.length / 2) - 1] : null;
    };
    const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    return {
        enabled,
        request(res, fn) {
            if (!enabled)
                return fn();
            const store = { started: performance.now(), spans: {}, endCalled: null };
            const end = res.end.bind(res);
            res.end = (...args) => {
                store.endCalled ??= performance.now();
                return end(...args);
            };
            res.once('finish', () => {
                const finished = performance.now();
                if (store.endCalled !== null)
                    store.spans['send'] = (store.spans['send'] ?? 0) + (finished - store.endCalled);
                samples.push({ total: finished - store.started, spans: store.spans });
            });
            return als.run(store, fn);
        },
        span(name, fn) {
            const store = enabled ? als.getStore() : undefined;
            if (!store)
                return fn();
            const t0 = performance.now();
            const add = () => {
                store.spans[name] = (store.spans[name] ?? 0) + (performance.now() - t0);
            };
            let result;
            try {
                result = fn();
            }
            catch (error) {
                add();
                throw error;
            }
            if (result && typeof result.then === 'function')
                return result.finally(add);
            add();
            return result;
        },
        dump() {
            const taken = samples;
            samples = [];
            const names = [...new Set(taken.flatMap((s) => Object.keys(s.spans)))];
            const spans = Object.fromEntries(names.map((n) => [n, { p50: p50(taken.map((s) => s.spans[n] ?? 0)), mean: mean(taken.map((s) => s.spans[n] ?? 0)) }]));
            const remainder = taken.map((s) => s.total - Object.values(s.spans).reduce((a, b) => a + b, 0));
            return { count: taken.length, total: { p50: p50(taken.map((s) => s.total)), mean: mean(taken.map((s) => s.total)) }, spans, remainder: { p50: p50(remainder), mean: mean(remainder) } };
        },
    };
}
export function timing() {
    const g = globalThis;
    g[KEY] ??= create();
    return g[KEY];
}
export function handleTimingRequest(req, res) {
    const t = timing();
    if (!t.enabled || (req.url ?? '').split('?')[0] !== '/__aegis_timing')
        return false;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(t.dump()));
    return true;
}
//# sourceMappingURL=timing.js.map