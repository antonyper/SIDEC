// One view: load its module, run its default export, expand and analyze it. The view is
// evaluated twice; if the two results differ (Date.now(), Math.random()…), the build would not
// be deterministic and the view is rejected (LUXEL-E026).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyzeView } from './analyze.js';
import { diagnostic } from './diagnostics.js';
import { expand } from './ir.js';
import { loadModule } from './load.js';
import { guardBuildTime, misuseDiagnostic, ViewMisuse } from './guard.js';
function exportAt(root, file) {
    try {
        const lines = readFileSync(join(root, file), 'utf8').split('\n');
        const index = lines.findIndex((l) => /^\s*export\s+default\b/.test(l));
        if (index >= 0)
            return { file, line: index + 1, column: lines[index].search(/\S/) + 1 };
    }
    catch {
        // fall through
    }
    return { file, line: 1, column: 1 };
}
export async function compileView(input) {
    const { root, file, viewId, contract } = input;
    const loaded = await loadModule(root, join(root, file), { jsx: true });
    if (!loaded.ok)
        return { ok: false, diagnostics: loaded.diagnostics, inputs: [file] };
    const at = exportAt(root, file);
    const entry = loaded.module['default'];
    if (entry === undefined) {
        return { ok: false, diagnostics: [diagnostic('LUXEL-E018', { file, line: 1, column: 1 }, `${file} has no default export.`, 'export default function View() { return <View title="..." dataClass="internal">…</View>; }')], inputs: loaded.inputs };
    }
    const run = () => {
        const diagnostics = [];
        let value;
        let nodes;
        // Sprint 10: network, browser APIs and process.env throw while the view and its helpers run.
        const restore = guardBuildTime();
        try {
            if (typeof entry === 'function') {
                try {
                    value = entry({});
                }
                catch (error) {
                    if (error instanceof ViewMisuse)
                        diagnostics.push(misuseDiagnostic(error, root, file, loaded.inputs, at));
                    else
                        diagnostics.push(diagnostic('LUXEL-E019', at, `The view threw at build time: ${error instanceof Error ? error.message : String(error)}`, 'Views run once, at build time, with static data only. Fix the error in the view function.'));
                    return { diagnostics, parts: null };
                }
            }
            else {
                value = entry;
            }
            if (value instanceof Promise) {
                value.catch(() => { });
                diagnostics.push(diagnostic('LUXEL-E025', at, 'The view is async (its default export returned a Promise).', 'Views are synchronous: the server reads the data in defineLoad (server/events.ts), and the view shows it with bind="…".'));
                return { diagnostics, parts: null };
            }
            try {
                nodes = expand(value, at, { diagnostics, fallback: at });
            }
            catch (error) {
                if (!(error instanceof ViewMisuse))
                    throw error;
                diagnostics.push(misuseDiagnostic(error, root, file, loaded.inputs, at));
                return { diagnostics, parts: null };
            }
        }
        finally {
            restore();
        }
        const parts = analyzeView(viewId, nodes, contract, at, diagnostics, { ...(input.messages ? { messages: input.messages } : {}), ...(input.translate ? { translate: input.translate } : {}), ...(input.pollMs !== undefined ? { pollMs: input.pollMs } : {}) });
        if (parts && input.as)
            parts.viewId = input.as;
        return { diagnostics, parts };
    };
    const first = run();
    if (first.diagnostics.some((d) => d.severity === 'error') || !first.parts)
        return { ok: false, diagnostics: first.diagnostics, inputs: loaded.inputs };
    const second = run();
    const fingerprint = (p) => JSON.stringify(p ? { ...p, zoneAt: undefined } : null);
    if (fingerprint(first.parts) !== fingerprint(second.parts)) {
        return {
            ok: false,
            diagnostics: [
                diagnostic('LUXEL-E026', at, 'The view gives a different result each time it runs (time, randomness or mutable state at build time).', 'Remove Date.now(), Math.random(), new Date() and similar from the view: the same input must give the same bytes. A date or time the page shows is the server\'s: send it as a date() field from defineLoad.'),
            ],
            inputs: loaded.inputs,
        };
    }
    return { ok: true, parts: first.parts, diagnostics: first.diagnostics, inputs: loaded.inputs };
}
//# sourceMappingURL=compile-view.js.map