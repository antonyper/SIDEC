// luxel check on a built project (ADR-020): reads the build outputs (the host config with its
// policies, the manifests and every public asset, the server-only contract) and the runtime's
// shipment, and verifies each policy that can be verified statically. Policies that depend on data
// or load are reported as NOT VERIFIABLE STATICALLY, with a static bound where one exists.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { validateStaticManifest } from '@luxel/protocol';
import { diagnostic, sortDiagnostics } from './diagnostics.js';
import { findExposures, lineColumn } from './exposure.js';
import { modulesFor } from './layout.js';
import { COMPONENT_OF_KIND, DATA_CLASS_RANK, DEFAULT_POLICIES, POLICY_KINDS } from './policies.js';
import { checkReadHandlers, checkSignInLimits, checkStaticLoads, eventRefs, viewRefs } from './read-check.js';
/** Worst case bytes of one input value as JSON: a UTF-16 unit is at most 3 bytes of UTF-8, or 2 when escaped. */
const INPUT_BYTES_PER_UNIT = 3;
/** ["0.6.0","<view>",<index>,"<eventId ≤ 64>",<version ≤ 16 digits>,"<token ≤ 1024>",[…],"<key ≤ 32>"] */
const envelope = (viewId) => 2 + 9 + viewId.length + 3 + 3 + 66 + 17 + 1027 + 2 + 35;
export function checkProject(options) {
    const dir = resolve(options.dir);
    const diagnostics = [];
    const at = (file, line = 1, column = 1) => ({ file, line, column });
    const report = (code, file, message, suggestion, line = 1, column = 1) => diagnostics.push(diagnostic(code, at(file, line, column), message, suggestion));
    const config = JSON.parse(readFileSync(join(dir, 'luxel.config.json'), 'utf8'));
    const policies = { ...DEFAULT_POLICIES, ...config.policies };
    // The runtime the host serves: its modules, their hashes and sizes, its layout.
    const require = createRequire(join(dir, 'package.json'));
    const runtimeDir = options.runtime ? '' : dirname(require.resolve(`${config.runtime}/package.json`));
    const runtime = options.runtime ?? JSON.parse(readFileSync(join(runtimeDir, 'dist', 'runtime-manifest.json'), 'utf8'));
    /* ── manifests and the server-only contract ── */
    const manifests = new Map();
    for (const [viewId, view] of Object.entries(config.views)) {
        if (!view.manifest)
            continue;
        const raw = JSON.parse(readFileSync(join(dir, view.manifest), 'utf8'));
        const resolved = JSON.parse(JSON.stringify(raw).replace(/"asset:([^"]+?)(\.[a-z]+)"/g, '"/_luxel/a/$1.000000000000$2"'));
        const checked = validateStaticManifest(resolved);
        if (!checked.ok) {
            report('LUXEL-E022', view.manifest, `The manifest is not valid VSA: ${checked.errors[0]?.path} ${checked.errors[0]?.message}.`, 'Rebuild with luxel build.');
            continue;
        }
        manifests.set(viewId, { file: view.manifest, manifest: checked.value });
    }
    const contractFile = join(dir, '.luxel', 'events.json');
    const contract = existsSync(contractFile) ? JSON.parse(readFileSync(contractFile, 'utf8')).views : {};
    // Sprint 11 (SEC-READ, ADR-050): the read events' handlers in the built bundle must not write
    // (the same rule as luxel build, LUXEL-E055, on what will run).
    const bundle = join(dir, '.luxel', 'events.mjs');
    const types = join(dir, '.luxel', 'server.ts');
    if (existsSync(bundle) && existsSync(types)) {
        const policies = JSON.parse(readFileSync(contractFile, 'utf8')).views;
        const isRead = (view, event) => policies[view]?.events?.[event]?.policy?.effect === 'read';
        const code = readFileSync(bundle, 'utf8');
        const generated = readFileSync(types, 'utf8');
        diagnostics.push(...checkReadHandlers('.luxel/events.mjs', code, eventRefs(generated), isRead));
        diagnostics.push(...checkStaticLoads('.luxel/events.mjs', code, viewRefs(generated), (view) => config.views[view]?.static === true));
        diagnostics.push(...checkSignInLimits('.luxel/events.mjs', code, eventRefs(generated), (view) => config.views[view]));
    }
    const serverPaths = [...new Set(Object.values(contract).flatMap((v) => [...Object.values(v.zones).flatMap((z) => (z.bind?.includes('.') ? [z.bind] : [])), ...Object.keys(v.paths ?? {}).filter((p) => p.includes('.'))]))];
    /* ── JS budget per page (static) and ASEF (static) ── */
    const pages = [];
    for (const [pageId, view] of Object.entries(config.views)) {
        const mounted = view.contexts ?? [pageId];
        for (const [variantId, variant] of Object.entries(config.variants)) {
            const load = new Set();
            for (const id of mounted) {
                const m = manifests.get(id);
                if (m)
                    for (const name of modulesFor(m.manifest, variant, runtime).load)
                        load.add(name);
            }
            const brotli = [...load].reduce((n, name) => n + (runtime.modules[name]?.brotli ?? 0), 0);
            pages.push({ page: pageId, variant: variantId, modules: [...load], executableBrotli: brotli });
            if (policies.jsBudgetKiB !== undefined && variant.projection === 'slots' && brotli > policies.jsBudgetKiB * 1024) {
                report('LUXEL-E030', view.page, `Page "${pageId}" (${variantId}) downloads ${(brotli / 1024).toFixed(2)} KiB of executable JavaScript (Brotli): over the budget of ${policies.jsBudgetKiB} KiB.`, `Modules: ${[...load].join(', ')}. Remove a capability the view does not need, or raise jsBudgetKiB.`);
            }
        }
    }
    // ASEF = 0: every executable the host can serve is a universal module, byte for byte the shipped
    // one, with no app string in it; nothing the app publishes is JavaScript.
    const appStrings = new Set();
    for (const { manifest } of manifests.values()) {
        appStrings.add(manifest.viewId);
        appStrings.add(manifest.title);
        for (const e of manifest.events)
            appStrings.add(e.event);
        for (const t of manifest.texts ?? [])
            appStrings.add(t);
        for (const z of manifest.zones)
            if (z.label && z.label.length >= 6)
                appStrings.add(z.label);
    }
    if (runtimeDir) {
        for (const [name, info] of Object.entries(runtime.modules)) {
            const file = join(runtimeDir, 'dist', info.file);
            if (!existsSync(file)) {
                report('LUXEL-E031', `runtime/${info.file}`, `Runtime module "${name}" is missing.`, 'Rebuild @luxel/runtime.');
                continue;
            }
            const body = readFileSync(file);
            const shipped = createHash('sha256').update(body).digest('hex') === info.sha256;
            if (!shipped)
                report('LUXEL-E031', `runtime/${info.file}`, `Runtime module "${name}" is not the shipped universal file (hash differs).`, 'Rebuild @luxel/runtime; never edit a module.');
            const text = body.toString('utf8');
            // Sprint 10 (found by H-DX-AGENT): a heading "Values" failed this check because the shipped
            // core happens to contain that word. When the module is byte for byte the shipped one, a short
            // plain word (letters only, under 12 characters) is a coincidence, not app input; ids, event
            // names, sentences and long texts are still looked for.
            const distinctive = (value) => !shipped || value.length >= 12 || /[^A-Za-z]/.test(value);
            for (const s of appStrings)
                if (s.length >= 6 && distinctive(s) && text.includes(s))
                    report('LUXEL-E031', `runtime/${info.file}`, `Runtime module "${name}" contains the app string "${s}": it is not universal.`, 'The runtime takes no input from any app (decision 7): rebuild @luxel/runtime from its own sources. If the module is the shipped file and the string is a common word, rename the text and report it.');
        }
    }
    for (const [name, file] of Object.entries(config.assets)) {
        if (/\.(m?js|cjs|wasm)$/.test(name) || /\.(m?js|cjs|wasm)$/.test(file))
            report('LUXEL-E031', file, `The asset "${name}" is executable: an app publishes no JavaScript (ASEF = 0).`, 'Remove it; the only executables are the universal runtime modules.');
        if (file.startsWith('.luxel'))
            report('LUXEL-E031', file, 'A server-only output (.luxel/) is published as an asset.', 'Never publish .luxel/: it holds the server contract and the handlers.');
    }
    /* ── collections, payload, events, components, data class (static) ── */
    for (const [viewId, { file, manifest }] of manifests) {
        for (const zone of manifest.zones) {
            if (zone.kind === 'collection' && policies.maxCollectionItems !== undefined && (zone.collection?.maxItems ?? Number.POSITIVE_INFINITY) > policies.maxCollectionItems) {
                report('LUXEL-E032', file, `Collection "${zone.zoneId}" of "${viewId}" allows ${zone.collection?.maxItems} items: over the policy (${policies.maxCollectionItems}).`, `Write maxItems={${policies.maxCollectionItems}} or less, and paginate.`);
            }
            // Sprint 7: rows of a form, options of a select, page size of a table.
            const row = zone.collection?.row;
            if (row?.inputs.length && policies.maxRows !== undefined && (zone.collection?.maxItems ?? 0) > policies.maxRows)
                report('LUXEL-E046', file, `Row collection "${zone.zoneId}" of "${viewId}" allows ${zone.collection?.maxItems} rows: over the policy (${policies.maxRows}).`, `Write maxItems={${policies.maxRows}} or less.`);
            if (row && !row.inputs.length && policies.pageSize !== undefined && (zone.collection?.maxItems ?? 0) > policies.pageSize)
                report('LUXEL-E048', file, `Table "${zone.zoneId}" of "${viewId}" shows up to ${zone.collection?.maxItems} rows per page: over the policy (${policies.pageSize}).`, `Write maxItems={${policies.pageSize}} or less and paginate on the server.`);
            for (const input of [...(zone.input ? [zone.input] : []), ...(row?.inputs ?? [])]) {
                if (input.inputType === 'select' && policies.maxOptions !== undefined && (input.maxOptions ?? 0) > policies.maxOptions)
                    report('LUXEL-E047', file, `A select of "${zone.zoneId}" in "${viewId}" may list ${input.maxOptions} options: over the policy (${policies.maxOptions}).`, `Lower options({ max }) to ${policies.maxOptions}, and search on the server.`);
            }
            const component = zone.input?.inputType === 'select' ? 'Select' : (COMPONENT_OF_KIND[zone.kind] ?? zone.kind);
            if (policies.allowedComponents && !policies.allowedComponents.includes(component))
                report('LUXEL-E035', file, `View "${viewId}" uses ${component} (zone "${zone.zoneId}"), which the policy does not allow.`, `Allowed: ${policies.allowedComponents.join(', ')}.`);
        }
        for (const event of manifest.events) {
            if (Array.isArray(policies.allowedEvents) && !policies.allowedEvents.includes(event.event))
                report('LUXEL-E034', file, `View "${viewId}" sends "${event.event}", which the policy does not allow.`, `Allowed events: ${policies.allowedEvents.join(', ')}.`);
            // A rows field (Sprint 7): at most maxItems rows of [key, ...one value per input].
            const fieldBytes = (f) => {
                const zone = manifest.zones.find((z) => z.zoneId === f.name);
                if (f.type !== 'rows')
                    return 3 + INPUT_BYTES_PER_UNIT * (zone?.input?.maxLength ?? 512);
                const row = zone?.collection?.row;
                return 2 + (zone?.collection?.maxItems ?? 0) * (2 + 35 + (row?.inputs ?? []).reduce((m, i) => m + 3 + INPUT_BYTES_PER_UNIT * i.maxLength, 0));
            };
            const inputs = event.fields.reduce((n, f) => n + fieldBytes(f), 0);
            const bound = envelope(viewId) + inputs;
            if (policies.maxPayloadBytes !== undefined && bound > policies.maxPayloadBytes)
                report('LUXEL-E033', file, `Event "${event.event}" of "${viewId}" can produce a request of up to ${bound} bytes: over the policy (${policies.maxPayloadBytes}).`, 'Lower the maxLength of its fields, or raise maxPayloadBytes.');
        }
        const route = config.views[viewId];
        if (route?.public && DATA_CLASS_RANK[manifest.dataClass] > DATA_CLASS_RANK[policies.publicMaxDataClass ?? 'internal']) {
            report('LUXEL-E039', file, `View "${viewId}" is public (anonymous sessions) and shows "${manifest.dataClass}" data: above the policy (${policies.publicMaxDataClass}).`, 'Make the view private (loginView), or lower what it shows.');
        }
    }
    /* ── exposure in every public output (static) ── */
    const publicFiles = new Set([...Object.values(config.assets), ...[...manifests.values()].map((m) => m.file), ...Object.values(config.views).map((v) => v.page)]);
    for (const file of [...publicFiles].sort()) {
        if (file.startsWith('.luxel') || !existsSync(join(dir, file)))
            continue;
        const text = readFileSync(join(dir, file), 'utf8');
        for (const finding of findExposures(text, { serverPaths, policies, ...(options.env ? { env: options.env } : {}) })) {
            const { line, column } = lineColumn(text, finding.index);
            report(finding.code, file, `The public output ${file} contains ${finding.what} (${finding.match}).`, 'Public outputs never carry server names, secrets, internal hosts or secret values: remove it from the view, the stylesheet or the asset.', line, column);
        }
    }
    /* ── policies that are not verifiable statically ── */
    if (policies.initialTransferKiB !== undefined) {
        const lower = Math.min(...pages.filter((p) => config.variants[p.variant]?.projection === 'slots').map((p) => p.executableBrotli));
        report('LUXEL-W002', 'luxel.config.json', `initialTransferKiB (${policies.initialTransferKiB} KiB): NOT VERIFIABLE STATICALLY — a first load carries user data. Static lower bound: ${(lower / 1024).toFixed(2)} KiB of runtime modules alone.`, 'Measure it (examples/bench) under the target network.');
    }
    if (policies.scalability)
        report('LUXEL-W002', 'luxel.config.json', `scalability (${JSON.stringify(policies.scalability)}): NOT VERIFIABLE STATICALLY — throughput and latency need a load test.`, 'Run a load test against the deployed host.');
    const sorted = sortDiagnostics(diagnostics);
    const codesOf = (...codes) => sorted.filter((d) => codes.includes(d.code));
    const verdict = (failed) => (failed.length ? 'fail' : 'pass');
    const results = [];
    const push = (policy, failed, detail) => results.push({ policy, verifiability: POLICY_KINDS[policy], verdict: POLICY_KINDS[policy] === 'measurement' ? 'NOT VERIFIABLE STATICALLY' : verdict(failed), detail });
    const slotPages = pages.filter((p) => config.variants[p.variant]?.projection === 'slots');
    if (policies.jsBudgetKiB !== undefined)
        push('jsBudgetKiB', codesOf('LUXEL-E030'), slotPages.map((p) => `${p.page}: ${(p.executableBrotli / 1024).toFixed(2)} KiB`).join('; '));
    push('asef', codesOf('LUXEL-E031'), 'every served executable is a universal module (hash and content checked)');
    if (policies.maxCollectionItems !== undefined)
        push('maxCollectionItems', codesOf('LUXEL-E032'), `≤ ${policies.maxCollectionItems}`);
    if (policies.maxRows !== undefined)
        push('maxRows', codesOf('LUXEL-E046'), `≤ ${policies.maxRows} rows per form`);
    if (policies.maxOptions !== undefined)
        push('maxOptions', codesOf('LUXEL-E047'), `≤ ${policies.maxOptions} options per select`);
    if (policies.pageSize !== undefined)
        push('pageSize', codesOf('LUXEL-E048'), `≤ ${policies.pageSize} rows per page`);
    if (policies.maxPayloadBytes !== undefined)
        push('maxPayloadBytes', codesOf('LUXEL-E033'), `≤ ${policies.maxPayloadBytes} B per request (worst case)`);
    push('allowedEvents', codesOf('LUXEL-E034'), Array.isArray(policies.allowedEvents) ? policies.allowedEvents.join(', ') : 'any event of the contract');
    if (policies.allowedComponents)
        push('allowedComponents', codesOf('LUXEL-E035'), policies.allowedComponents.join(', '));
    push('exposure', codesOf('LUXEL-E027', 'LUXEL-E036', 'LUXEL-E037', 'LUXEL-E038'), `${publicFiles.size} public outputs scanned`);
    push('publicMaxDataClass', codesOf('LUXEL-E039'), policies.publicMaxDataClass ?? 'internal');
    if (policies.initialTransferKiB !== undefined)
        push('initialTransferKiB', [], 'depends on user data: measure it');
    if (policies.scalability)
        push('scalability', [], 'needs a load test');
    return { ok: !sorted.some((d) => d.severity === 'error'), diagnostics: sorted, policies: results, pages };
}
//# sourceMappingURL=project.js.map