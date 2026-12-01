/**
 * `load`: the modules in the page (core first); `onDemand`: only through the import map, for the
 * manifest's declared fallback on a page the server did not fill for it.
 */
export function modulesFor(manifest, variant, layout) {
    const renderer = layout.renderers[variant.renderer];
    if (!renderer)
        throw new Error(`variant renderer "${variant.renderer}" is not one the runtime provides`);
    const kinds = [...new Set(manifest.zones.map((z) => z.kind))];
    // Sprint 7: an input type may need its own module too (the options of a select: "forms").
    const inputTypes = [...new Set(manifest.zones.flatMap((z) => (z.input ? [z.input.inputType] : [])))];
    // Sprint 8: a required capability may have its own module too (refresh.poll: "poll").
    const required = (manifest.requires ?? []).map((c) => c.name);
    const needs = (r, filled) => [
        r.module,
        ...kinds.flatMap((k) => (r.zones[k] ? [r.zones[k]] : [])),
        ...inputTypes.flatMap((t) => (r.inputs?.[t] ? [r.inputs[t]] : [])),
        ...required.flatMap((c) => (r.capabilities?.[c] ? [r.capabilities[c]] : [])),
        ...(!filled && r.unfilled ? [r.unfilled] : []),
    ];
    const profile = variant.profile ? layout.profiles[variant.profile] : undefined;
    const load = [...new Set(['core', ...needs(renderer, variant.projection === 'slots'), ...(profile ? [profile.module] : [])])];
    const onDemand = new Set();
    for (const fallback of manifest.fallbacks ?? []) {
        if (fallback.capability !== renderer.capability)
            continue;
        const other = Object.values(layout.renderers).find((r) => r.capability === fallback.use);
        for (const m of other ? needs(other, false) : [])
            if (!load.includes(m))
                onDemand.add(m);
    }
    return { load, onDemand: [...onDemand] };
}
//# sourceMappingURL=layout.js.map