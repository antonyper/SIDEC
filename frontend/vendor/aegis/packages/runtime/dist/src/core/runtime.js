import { CORE_PROVIDES } from './capabilities.js';
import { Context } from './context.js';
const ROUTE = /^\/[A-Za-z0-9/_-]*\{view\}[A-Za-z0-9/_-]*$/;
function defaultRandomId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function createRuntime(options) {
    const contexts = new Map();
    let disposed = false;
    const navigate = options.navigate ?? ((url) => window.location.assign(url));
    const randomId = options.randomId ?? defaultRandomId;
    return {
        provides() {
            const renderers = options.renderers.filter((r) => r.available());
            return [...CORE_PROVIDES, ...renderers.flatMap((r) => [r.capability, ...(r.provides ?? [])])];
        },
        async mount(spec) {
            if (disposed)
                throw new Error('runtime disposed');
            if (contexts.has(spec.id))
                throw new Error(`context ${spec.id} already mounted`);
            if (spec.route !== undefined && !ROUTE.test(spec.route))
                throw new Error(`invalid route template ${spec.route}`);
            const renderers = options.renderersFor ? await options.renderersFor(spec) : options.renderers;
            const context = new Context(spec, {
                // The gateway binding is this context's configuration, never a global.
                transport: options.transport(spec.gateway, spec.timeoutMs !== undefined ? { timeoutMs: spec.timeoutMs } : {}),
                renderers,
                navigate,
                randomId,
                ...(options.load ? { load: options.load } : {}),
            });
            contexts.set(spec.id, context);
            await context.mount();
            return context;
        },
        unmount(contextId) {
            contexts.get(contextId)?.unmount();
            contexts.delete(contextId);
        },
        context: (contextId) => contexts.get(contextId),
        dispose() {
            for (const context of contexts.values())
                context.unmount();
            contexts.clear();
            disposed = true;
        },
    };
}
//# sourceMappingURL=runtime.js.map