/** Zone kinds this runtime version implements, in every renderer (also in runtime-manifest.json). */
export const CORE_PROVIDES = ['text', 'money', 'input', 'action', 'status', 'collection'].map((kind) => ({ name: `zone.${kind}`, version: '1.0.0' }));
export function selectRenderer(manifest, requested, renderers) {
    const usable = (name) => renderers.find((r) => r.capability.name === name && r.available() && (r.supports?.(manifest) ?? true));
    const renderer = usable(requested);
    if (renderer)
        return { ok: true, selection: { renderer } };
    const fallback = manifest.fallbacks?.find((f) => f.capability === requested);
    const other = fallback ? usable(fallback.use) : undefined;
    return other ? { ok: true, selection: { renderer: other, fallbackFrom: requested } } : { ok: false, reason: `renderer ${requested} unavailable` };
}
//# sourceMappingURL=capabilities.js.map