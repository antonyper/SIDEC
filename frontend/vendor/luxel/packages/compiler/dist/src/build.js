// luxel build: project → public, hashed outputs (deterministic) + server-only contract.
//
//   <outDir>/luxel.config.json        host config (luxel-host)
//   <outDir>/manifests/<view>.json    VSA manifests (with asset: references the host resolves)
//   <outDir>/pages/<page>.html        boot page shells
//   <outDir>/assets/<name>.<hash>.<ext>  templates, slot maps, Canvas SVGs, stylesheets
//   <outDir>/.luxel/events.json       server-only: bind paths and event contract
//   <outDir>/.luxel/build.json        sha256 of every output
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, posix, relative, resolve } from 'node:path';
import { checkReadHandlers, checkSignInLimits, checkStaticLoads, eventRefs, viewRefs } from '@luxel/check';
import { PROTOCOL_VERSION, validateExtensions, validateStaticManifest } from '@luxel/protocol';
import { KNOWN_EXTENSIONS, validateSlotMap } from '@luxel/protocol/ext';
import { MAX_DOM_DEPTH } from '@luxel/protocol/ext/render-dom';
import { compileView } from './compile-view.js';
import { addHtml, emptyVocabulary, viewCss } from './css.js';
import { diagnostic, sortDiagnostics } from './diagnostics.js';
import { loadModule, toPosix } from './load.js';
import { bundleEvents, serverTypes } from './server-types.js';
/** Every leaf of a contract state tree: path → { type, key?, fields? }. */
function statePaths(tree, prefix = '') {
    return Object.entries(tree).flatMap(([key, value]) => {
        const path = prefix ? `${prefix}.${key}` : key;
        const leaf = value;
        if (typeof leaf.type !== 'string')
            return statePaths(value, path);
        return [[path, leaf.type === 'collection' ? { type: 'collection', key: leaf.key, fields: Object.keys(leaf.fields) } : { type: leaf.type }]];
    });
}
/** A sample of an item as the page and the runtime may show it, for the per-view CSS (ADR-015). */
function sampleItems(parts) {
    const enums = parts.flatMap((p) => (typeof p !== 'string' && p.h === 'enum' ? [p.values] : []));
    const variants = Math.max(1, ...enums.map((v) => v.length));
    return Array.from({ length: variants }, (_, n) => parts
        .map((p) => {
        if (typeof p === 'string')
            return p;
        switch (p.h) {
            case 'key':
                return 'k';
            case 'disabled':
                return ' disabled';
            case 'options':
                return '<option value="k" selected></option>';
            case 'enum':
                return p.values[Math.min(n, p.values.length - 1)] ?? '';
            case 'number':
                return '1';
            default:
                return '';
        }
    })
        .join(''));
}
/**
 * Everything a filled page of this view can show (ADR-015): the template, the dynamic parts the
 * runtime may create (busy indicator, status messages, collection items) and the page shell.
 */
/**
 * What a view can show. `firstPaint` (Sprint 8, critical CSS): only what the filled template shows
 * before any event (the template, every item state, options, chart columns): no busy indicator, no
 * status message; those come with the runtime, after the rest of the CSS.
 */
function vocabularyOf(parts, into = emptyVocabulary(), firstPaint = false) {
    addHtml(into, parts.template);
    const walk = (child) => {
        if (firstPaint)
            return;
        if (!('zone' in child))
            return void child.children.forEach(walk);
        if (child.busyClass)
            addHtml(into, `<span class="${child.busyClass}" aria-hidden="true"></span>`);
        if (child.errorClass)
            addHtml(into, `<p class="${child.errorClass}" role="alert"></p>`);
        if (child.successClass)
            addHtml(into, `<p class="${child.successClass}"></p>`);
    };
    walk(parts.domRoot);
    for (const slot of parts.slots) {
        // Sprint 7: items from their compiled template (each enumerated state), select options, the
        // columns of a chart.
        if (slot.kind === 'collection')
            for (const html of sampleItems(slot.item.parts))
                addHtml(into, `<template>${html}</template>${html}`);
        if (slot.kind === 'select')
            addHtml(into, '<option value="k" selected></option>');
        if (slot.kind === 'numbers')
            for (const [open, close] of slot.children)
                addHtml(into, `${open}1${close}`);
    }
    addHtml(into, '<div data-luxel-context data-luxel-view data-luxel-manifest data-luxel-manifest-integrity data-luxel-renderer="dom" data-luxel-gateway data-luxel-route data-luxel-timeout-ms data-luxel-phase></div>');
    for (const open of ['aria-busy', 'data-luxel-phase', 'data-luxel-view'])
        into.openAttrs.add(open);
    return into;
}
export const COMPILER_VERSION = '0.1.0';
export function createBuildCache() {
    return { views: new Map() };
}
/** sha256 over the contents of these project files (a missing file counts as missing). */
function contentKey(root, files, extra) {
    const hash = createHash('sha256').update(extra);
    for (const file of [...files].sort()) {
        const path = resolve(root, file);
        hash.update(`\0${file}\0`);
        hash.update(existsSync(path) ? readFileSync(path) : 'missing');
    }
    return hash.digest('hex');
}
/** Every file under a directory (the handlers' own modules), project-relative. */
function filesUnder(root, dir) {
    const out = [];
    const walk = (d) => {
        if (!existsSync(d))
            return;
        for (const entry of readdirSync(d, { withFileTypes: true })) {
            if (entry.name === 'node_modules' || entry.name.startsWith('.'))
                continue;
            const path = join(d, entry.name);
            if (entry.isDirectory())
                walk(path);
            else
                out.push(toPosix(relative(root, path)));
        }
    };
    walk(resolve(root, dir));
    return out;
}
const sha = (data, encoding) => createHash('sha256').update(data).digest(encoding);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const escapeHtml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const CONFIG_AT = { file: 'luxel.config.ts', line: 1, column: 1 };
/** The host's default inline limit for a page's CSS (ADR-015; Astro's rule: at most 4 096 B). */
const INLINE_LIMIT = 4096;
function pageShell(lang, title) {
    return `<!doctype html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    {{luxel:styles}}
  </head>
  <body>
    {{luxel:context}}
    {{luxel:runtime}}
  </body>
</html>
`;
}
function checkConfig(config, diagnostics) {
    const report = (message, suggestion) => diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, message, suggestion));
    if (typeof config !== 'object' || config === null) {
        report('luxel.config.ts must export a config object by default.', 'export default defineConfig({ … }) with defineConfig from "@luxel/compiler/config".');
        return false;
    }
    const c = config;
    if (!c.server || typeof c.server.bindings !== 'string')
        report('config.server.bindings is required.', 'Point it at the server module that exports resolveSession and views.');
    if (!c.variants || typeof c.variants !== 'object' || Object.keys(c.variants).length === 0)
        report('config.variants is required.', 'Declare at least one variant, e.g. variants: { dom: { renderer: "dom", projection: "slots" } }.');
    if (typeof c.home !== 'string')
        report('config.home is required.', 'Write home: "/dom/login".');
    return diagnostics.length === 0;
}
/** Locates `"needle"` in a JSON file, for diagnostics on hand-written Canvas layouts. */
function locateInFile(root, file, needle) {
    try {
        const lines = readFileSync(join(root, file), 'utf8').split('\n');
        const index = lines.findIndex((l) => l.includes(needle));
        if (index >= 0)
            return { file, line: index + 1, column: lines[index].indexOf(needle) + 1 };
    }
    catch {
        // fall through
    }
    return { file, line: 1, column: 1 };
}
export async function buildProject(options) {
    const root = resolve(options.root);
    const diagnostics = [];
    /** LUXEL-E045: the ids each event carries, against its policy's refs. */
    const checkRefs = (viewId, events, policies, at) => {
        for (const [event, spec] of Object.entries(events)) {
            const refs = policies[event]?.refs ?? {};
            const needed = [
                ...(spec.param ? ['param'] : []),
                ...spec.fields.filter((f) => f.input === 'select').map((f) => f.name),
                ...spec.fields.flatMap((f) => (f.columns ?? []).filter((c) => c.input === 'select').map((c) => `${f.name}.${c.name}`)),
            ];
            for (const id of needed) {
                const kind = refs[id];
                if (typeof kind !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(kind)) {
                    diagnostics.push(diagnostic('LUXEL-E045', at, `Event "${event}" of view "${viewId}" carries an id (${id}) without a scope.`, `Add refs: { "${id}": "<resource kind>" } to its policy (the app's scope function re-checks every id), or "local" for an id that names no resource.`));
                }
            }
            for (const id of Object.keys(refs)) {
                if (!needed.includes(id))
                    diagnostics.push(diagnostic('LUXEL-E045', at, `Event "${event}" of view "${viewId}" declares refs.${id}, but sends no such id.`, `Ids it sends: ${needed.join(', ') || '(none)'}.`));
            }
        }
    };
    const inputs = new Set();
    const fail = (outDir = root) => ({ ok: false, diagnostics: sortDiagnostics(diagnostics), files: new Map(), outDir, inputs: [...inputs].sort() });
    /* ── config and contract ───────────────────────────────────────── */
    const configFile = join(root, 'luxel.config.ts');
    if (!existsSync(configFile)) {
        diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `No luxel.config.ts in ${root}.`, 'Create luxel.config.ts with export default defineConfig({ … }).'));
        return fail();
    }
    const loadedConfig = await loadModule(root, configFile, { jsx: false });
    if (!loadedConfig.ok) {
        diagnostics.push(...loadedConfig.diagnostics);
        return fail();
    }
    for (const i of loadedConfig.inputs)
        inputs.add(i);
    const config = loadedConfig.module['default'];
    if (!checkConfig(config, diagnostics))
        return fail();
    const outDir = resolve(root, options.outDir ?? config.outDir ?? 'dist');
    const contractPath = config.server.contract ?? 'server/contract.ts';
    const contractFile = resolve(root, contractPath);
    let contract = {};
    if (!existsSync(contractFile)) {
        diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `The server contract ${contractPath} does not exist.`, 'Create it with export default defineContract({ "<view>": { state: {…}, events: [...] } }).'));
        return fail(outDir);
    }
    const loadedContract = await loadModule(root, contractFile, { jsx: false });
    if (!loadedContract.ok) {
        diagnostics.push(...loadedContract.diagnostics);
        return fail(outDir);
    }
    for (const i of loadedContract.inputs)
        inputs.add(i);
    contract = (loadedContract.module['default'] ?? {});
    // Sprint 7 (Step 5): every event has an authorization policy; deny by default.
    const contractAt = { file: toPosix(contractPath), line: 1, column: 1 };
    for (const [viewId, view] of Object.entries(contract)) {
        const events = view.events;
        if (Array.isArray(events) || typeof events !== 'object' || events === null) {
            diagnostics.push(diagnostic('LUXEL-E044', contractAt, `The events of view "${viewId}" are a list: an event without a policy is denied.`, 'Write events: { "<event>": allow(["role"]) | publicEvent() } (from "@luxel/compiler/config").'));
            continue;
        }
        for (const [event, policy] of Object.entries(events)) {
            const roles = policy?.roles;
            const valid = policy && typeof policy === 'object' && (policy.public === true ? roles === undefined : Array.isArray(roles) && roles.length > 0 && roles.every((r) => typeof r === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(r)));
            if (!valid)
                diagnostics.push(diagnostic('LUXEL-E044', contractAt, `Event "${event}" of view "${viewId}" has no valid authorization policy.`, 'Write allow(["operator"]) (one or more roles) or publicEvent(); there is no default.'));
            if (policy?.effect !== undefined && policy.effect !== 'write' && policy.effect !== 'read')
                diagnostics.push(diagnostic('LUXEL-E044', contractAt, `Event "${event}" of view "${viewId}": effect must be "write" or "read".`, 'Omit it for a write.'));
        }
    }
    if (diagnostics.some((d) => d.severity === 'error'))
        return fail(outDir);
    /* ── views ─────────────────────────────────────────────────────── */
    const viewsDir = join(root, 'src', 'views');
    const viewFiles = existsSync(viewsDir)
        ? readdirSync(viewsDir)
            .filter((f) => f.endsWith('.view.tsx'))
            .sort()
        : [];
    const viewIds = viewFiles.map((f) => f.slice(0, -'.view.tsx'.length)).filter((id) => !options.only || options.only.includes(id));
    if (viewIds.length === 0)
        diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, 'No views found in src/views/*.view.tsx.', 'Create src/views/<view-id>.view.tsx with a default export returning <View>.'));
    for (const id of Object.keys(config.views ?? {})) {
        if (!options.only && !viewIds.includes(id))
            diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `config.views.${id} has no src/views/${id}.view.tsx.`, `Create the view or remove "${id}" from config.views.`));
    }
    const compiled = [];
    // Sprint 10: what every view depends on (the config and the contract, as loaded).
    const globalKey = options.cache ? createHash('sha256').update(JSON.stringify(config)).update(JSON.stringify(contract)).digest('hex') : '';
    if (options.cache)
        options.cache.last = { compiled: 0, reused: 0, events: 'none' };
    /* Sprint 7 (i18n): fixed texts recorded while compiling the source views; translations. */
    const i18n = config.i18n;
    const catalogDir = i18n?.catalogs ?? 'i18n';
    const sourceTexts = new Map();
    const record = (text, at) => {
        if (!sourceTexts.has(text))
            sourceTexts.set(text, at);
        return text;
    };
    /** Translated view id → { base view, language code }. */
    const translations = new Map();
    const catalogs = new Map();
    const catalogOf = (lang) => {
        if (catalogs.has(lang))
            return catalogs.get(lang);
        const file = join(root, catalogDir, `${lang}.json`);
        if (!existsSync(file))
            return null;
        inputs.add(toPosix(relative(root, file)));
        const parsed = JSON.parse(readFileSync(file, 'utf8'));
        catalogs.set(lang, parsed);
        return parsed;
    };
    const missing = (lang, text, at) => diagnostics.push(diagnostic('LUXEL-E049', at, `No ${lang} translation for a fixed text (catalog ${catalogDir}/${lang}.json).`, 'Add the text as a key of the catalog, with its translation as the value.', [text]));
    const translatorFor = (lang) => (text, at) => {
        const catalog = catalogOf(lang);
        const value = catalog && Object.hasOwn(catalog, text) ? catalog[text] : undefined;
        if (typeof value !== 'string' || value === '') {
            missing(lang, text, at);
            return text;
        }
        return value;
    };
    for (const viewId of viewIds) {
        const file = toPosix(join('src', 'views', `${viewId}.view.tsx`));
        inputs.add(file);
        const languages = i18n?.views[viewId] ?? [];
        const pollMs = config.views?.[viewId]?.pollMs;
        if (pollMs !== undefined && (!Number.isInteger(pollMs) || pollMs < 1000 || pollMs > 600_000)) {
            diagnostics.push(diagnostic('LUXEL-E011', CONFIG_AT, `views.${viewId}.pollMs must be an integer from 1000 to 600000 (got ${String(pollMs)}).`, 'Write pollMs: 5000.'));
            continue;
        }
        // Sprint 10 (ADR-046): a static view is public, the same page for everyone, and names an
        // identity input only among its own events' fields.
        const route = config.views?.[viewId];
        if (route?.static !== undefined && typeof route.static !== 'boolean')
            diagnostics.push(diagnostic('LUXEL-E011', CONFIG_AT, `views.${viewId}.static must be true or false.`, 'Write static: true.'));
        if (route?.static === true && route.public !== true)
            diagnostics.push(diagnostic('LUXEL-E051', CONFIG_AT, `views.${viewId}.static needs public: true. A static page is the same for everyone, so it cannot hold anyone's data.`, `Write views.${viewId}: { public: true, static: true }, or drop static for a page that shows user data.`));
        if (route?.static === true && route.whenAuthenticated !== undefined)
            diagnostics.push(diagnostic('LUXEL-E051', CONFIG_AT, `views.${viewId}: a static view cannot redirect signed-in users (whenAuthenticated). It is served without looking at the session.`, 'Drop whenAuthenticated (logging in again replaces the session), or drop static.'));
        if (route?.accountLimit !== undefined && (route.public !== true || !route.identity || !['refuse', 'delay', 'handler'].includes(route.accountLimit)))
            diagnostics.push(diagnostic('LUXEL-E051', CONFIG_AT, `views.${viewId}.accountLimit must be "refuse", "delay" or "handler", on a public view with an identity.`, 'Write accountLimit: "delay" next to public: true and identity.'));
        // Sprint 11 (red team RT-1): any public sign-in view may name its identity (static or not).
        if (route?.identity !== undefined && route.public !== true)
            diagnostics.push(diagnostic('LUXEL-E051', CONFIG_AT, `views.${viewId}.identity is only for public views (the sign-in limit per account).`, 'Add public: true, or remove identity.'));
        // Sprint 10: a view whose inputs, config and contract are unchanged is reused (views with
        // translations always compile: their fixed texts feed the catalog checks).
        const cached = options.cache && !languages.length ? options.cache.views.get(viewId) : undefined;
        const cacheKey = options.cache && !languages.length ? contentKey(root, cached?.result.inputs ?? [file], `${globalKey}|${viewId}`) : undefined;
        const reused = cached && cached.key === cacheKey && cached.result.ok ? cached.result : undefined;
        const result = reused ?? (await compileView({ root, file, viewId, contract, ...(config.messages ? { messages: config.messages } : {}), ...(i18n && languages.length ? { translate: record } : {}), ...(pollMs !== undefined ? { pollMs } : {}) }));
        if (options.cache?.last)
            options.cache.last[reused ? 'reused' : 'compiled'] += 1;
        if (options.cache && cacheKey && !reused && result.ok)
            options.cache.views.set(viewId, { key: contentKey(root, result.inputs, `${globalKey}|${viewId}`), result });
        diagnostics.push(...result.diagnostics);
        for (const i of result.inputs)
            inputs.add(i);
        if (!result.ok)
            continue;
        if (route?.identity !== undefined && !result.parts.events.some((e) => e.fields.some((f) => f.name === route.identity))) {
            diagnostics.push(diagnostic('LUXEL-E051', CONFIG_AT, `views.${viewId}.identity must name an input that one of the view's events sends (got ${JSON.stringify(route.identity)}).`, 'Write identity: "username" (the <Field name> of the login form).'));
        }
        compiled.push(result);
        for (const lang of languages) {
            if (!i18n?.languages[lang] || lang === i18n.source) {
                diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `i18n.views.${viewId} names "${lang}", which is not a target language of i18n.languages.`, `Declare it: languages: { ${lang}: "<BCP 47 tag>" }.`));
                continue;
            }
            if (!catalogOf(lang)) {
                diagnostics.push(diagnostic('LUXEL-E049', CONFIG_AT, `The catalog ${catalogDir}/${lang}.json does not exist.`, `Create it with every key of ${catalogDir}/${i18n.source}.json translated.`));
                continue;
            }
            const id = `${viewId}-${lang}`;
            const translated = await compileView({ root, file, viewId, as: id, contract, ...(config.messages ? { messages: config.messages } : {}), translate: translatorFor(lang), ...(pollMs !== undefined ? { pollMs } : {}) });
            diagnostics.push(...translated.diagnostics);
            if (translated.ok) {
                compiled.push(translated);
                translations.set(id, { base: viewId, lang });
            }
        }
    }
    if (diagnostics.some((d) => d.severity === 'error'))
        return fail(outDir);
    const baseOf = (id) => translations.get(id)?.base ?? id;
    /* ── assets, manifests, slot maps ──────────────────────────────── */
    const files = new Map();
    const assets = new Map(); // logical name → outDir-relative file
    const addAsset = (name, body) => {
        const ext = extname(name);
        const file = posix.join('assets', `${name.slice(0, -ext.length)}.${sha(body, 'hex').slice(0, 12)}${ext}`);
        const known = assets.get(name);
        if (known && known !== file)
            diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `Two different files publish the asset name "${name}".`, 'Rename one of them: asset names are file base names.'));
        assets.set(name, file);
        files.set(file, body);
    };
    const styleName = (path) => {
        const full = resolve(root, path);
        if (!existsSync(full)) {
            diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `Stylesheet ${path} does not exist.`, 'Check the path (relative to the project).'));
            return null;
        }
        inputs.add(toPosix(relative(root, full)));
        addAsset(basename(full), readFileSync(full));
        return basename(full);
    };
    const globalStyles = (config.styles ?? []).map(styleName).filter((s) => s !== null);
    const manifests = new Map();
    const exposures = new Map(); // bind path → where it was declared
    const vocabularies = new Map();
    const firstPaintVocabularies = new Map();
    const serverViews = {};
    for (const view of compiled) {
        const { parts } = view;
        const id = parts.viewId;
        // Canvas: hand-written layouts (ADR-012), validated against the generated zones.
        const canvasFile = toPosix(join('src', 'canvas', `${id}.canvas.json`));
        const svgFile = toPosix(join('src', 'canvas', `${id}.svg`));
        let canvas = null;
        if (existsSync(join(root, canvasFile))) {
            inputs.add(canvasFile);
            try {
                canvas = JSON.parse(readFileSync(join(root, canvasFile), 'utf8'));
            }
            catch (error) {
                diagnostics.push(diagnostic('LUXEL-E023', { file: canvasFile, line: 1, column: 1 }, `The Canvas layout is not valid JSON: ${error.message}`, 'Fix the JSON syntax.'));
            }
            if (!existsSync(join(root, svgFile))) {
                diagnostics.push(diagnostic('LUXEL-E023', { file: canvasFile, line: 1, column: 1 }, `The Canvas layout has no template ${svgFile}.`, `Add ${svgFile} (the SVG base layer) next to the layout.`));
                canvas = null;
            }
            else {
                inputs.add(svgFile);
                addAsset(`${id}.svg`, readFileSync(join(root, svgFile)));
            }
        }
        const projection = { template: `asset:${id}.html`, map: `asset:${id}.slots.json` };
        const optional = [
            { name: 'render.dom', version: '^1.0.0' },
            ...(canvas ? [{ name: 'render.canvas', version: '^1.0.0' }, { name: 'a11y.semantic-bridge', version: '^1.0.0' }] : []),
            { name: 'projection.slots', version: '^1.0.0' },
        ];
        const messages = parts.messages
            ? {
                ...(parts.messages.network !== undefined ? { network: parts.messages.network } : {}),
                ...(parts.messages.unexpected !== undefined ? { unexpected: parts.messages.unexpected } : {}),
            }
            : undefined;
        // 0.6: the wire addresses this compiled view's zones by slot index, and sends the contract's
        // messages as templates by index (declaration order).
        const addresses = parts.slots.map((s) => s.zone);
        const base = baseOf(id);
        const contractMessages = Object.hasOwn(contract, base) ? (contract[base]?.messages ?? {}) : {};
        // Sprint 7: a translated view carries its language's templates (same keys, same placeholders).
        const translation = translations.get(id);
        const texts = Object.values(contractMessages).map((form) => {
            if (!translation)
                return i18n?.views[id]?.length ? record(form, parts.viewAt) : form;
            const value = translatorFor(translation.lang)(form, parts.viewAt);
            const holes = (f) => [...f.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join();
            if (holes(value) !== holes(form))
                diagnostics.push(diagnostic('LUXEL-E049', parts.viewAt, `The ${translation.lang} translation of a message has other placeholders than the source.`, 'Keep exactly the placeholders {0}…{n} of the source text.', [form, value]));
            return value;
        });
        // Sprint 7: every id an event carries is scoped (refs), or explicitly local.
        if (!translation)
            checkRefs(id, parts.server.events, (contract[id]?.events ?? {}), parts.viewAt);
        const selects = parts.zones.some((z) => z.input?.inputType === 'select');
        const manifest = {
            vsa: PROTOCOL_VERSION,
            type: 'StaticManifest',
            manifestVersion: parts.version,
            viewId: id,
            title: parts.title,
            requires: [
                ...parts.kinds.map((k) => ({ name: `zone.${k}`, version: '^1.0.0' })),
                ...(selects ? [{ name: 'input.select', version: '^1.0.0' }] : []),
                // Sprint 8: an <Action poll> needs the poll module (the host loads it from this).
                ...(parts.polls ? [{ name: 'refresh.poll', version: '^1.0.0' }] : []),
            ],
            optional,
            trustDomain: parts.trustDomain,
            dataClass: parts.dataClass,
            zones: parts.zones,
            // 0.9 (Sprint 11, ADR-050): a read event says so; its requests carry no event id.
            events: parts.events.map((e) => (contract[baseOf(id)]?.events?.[e.event]?.effect === 'read' ? { ...e, read: true } : e)),
            ...(canvas ? { fallbacks: [{ capability: 'render.canvas', use: 'render.dom' }] } : {}),
            ...(messages ? { messages } : {}),
            ...(addresses.length ? { addresses } : {}),
            ...(texts.length ? { texts } : {}),
            extensions: {
                'render.dom@1': { root: parts.domRoot },
                ...(canvas ? { 'render.canvas@1': { template: `asset:${id}.svg`, ...canvas } } : {}),
                'projection.slots@1': projection,
            },
        };
        // Validate exactly as a host will, with asset references resolved to placeholder paths.
        const placeholder = JSON.parse(JSON.stringify(manifest).replace(/"asset:([^"]+?)(\.[a-z]+)"/g, '"/_luxel/a/$1.000000000000$2"'));
        const core = validateStaticManifest(placeholder);
        const checked = core.ok ? validateExtensions(core.value, KNOWN_EXTENSIONS) : core;
        if (!checked.ok) {
            for (const error of checked.errors.slice(0, 8)) {
                const zoneIndex = /\$\.zones\[(\d+)\]/.exec(error.path)?.[1];
                const zone = zoneIndex !== undefined ? parts.zones[Number(zoneIndex)] : undefined;
                const canvasSlot = /render\.canvas@1\.slots\.([a-z][a-z0-9-]*)/.exec(error.path)?.[1];
                if (error.path.includes('render.canvas@1')) {
                    diagnostics.push(diagnostic('LUXEL-E023', canvasSlot ? locateInFile(root, canvasFile, `"${canvasSlot}"`) : { file: canvasFile, line: 1, column: 1 }, `Canvas layout: ${error.path.replace(/^\$\.extensions\.render\.canvas@1\.?/, '') || 'layout'} ${error.message}.`, 'Every slot names a zone of the view and fits the canvas; collection slots need a grid that fits maxItems.'));
                }
                else if (/layout deeper than/.test(error.message)) {
                    // Sprint 9 (ADR-044): a layout nested too deep gets its own message, not a grammar path.
                    diagnostics.push(diagnostic('LUXEL-E050', parts.viewAt, `The layout nests more than ${MAX_DOM_DEPTH} elements (at ${error.path.replace(/^\$\.extensions\.render\.dom@1\./, '')}).`, `Flatten wrappers that only carry a class (a <Stack> inside a <Stack>), or move a part into a helper with fewer levels. The limit is ${MAX_DOM_DEPTH} nested elements (render.dom@1).`));
                }
                else {
                    const at = (zone && parts.zoneAt.get(zone.zoneId)) ?? parts.viewAt;
                    const markup = /markup/.test(error.message);
                    diagnostics.push(diagnostic('LUXEL-E022', at, `The generated manifest is not valid VSA: ${error.path} ${error.message}.`, markup ? 'VSA text is plain text: HTML never travels. Remove the markup from the text.' : 'Fix the prop at this position so the manifest passes the VSA grammar.'));
                }
            }
            continue;
        }
        if (canvas) {
            const slots = (canvas['slots'] ?? {});
            for (const zone of parts.zones) {
                if (!Object.hasOwn(slots, zone.zoneId)) {
                    diagnostics.push(diagnostic('LUXEL-W001', locateInFile(root, canvasFile, '"slots"'), `Zone "${zone.zoneId}" has no Canvas slot: Luxel Visual will not paint it.`, `Add "${zone.zoneId}": { "box": { … } } to the Canvas layout.`));
                }
            }
        }
        const slotMap = { type: 'SlotMap', viewId: id, slots: parts.slots };
        const mapCheck = validateSlotMap(slotMap, checked.value);
        if (!mapCheck.ok) {
            diagnostics.push(diagnostic('LUXEL-E022', parts.viewAt, `Internal: the slot map fails its grammar: ${mapCheck.errors[0]?.path} ${mapCheck.errors[0]?.message}.`, 'Report this as a compiler bug.'));
            continue;
        }
        addAsset(`${id}.html`, Buffer.from(parts.template));
        addAsset(`${id}.slots.json`, Buffer.from(json(slotMap)));
        manifests.set(id, manifest);
        files.set(posix.join('manifests', `${id}.json`), Buffer.from(json(manifest)));
        for (const [zoneId, zone] of Object.entries(parts.server.zones)) {
            if (zone.bind?.includes('.'))
                exposures.set(zone.bind, `${id}.${zoneId}`);
        }
        vocabularies.set(id, vocabularyOf(view.parts));
        firstPaintVocabularies.set(id, vocabularyOf(view.parts, emptyVocabulary(), true));
        // A translated view runs its source view's handlers: no server contract of its own.
        if (translation)
            continue;
        serverViews[id] = {
            zones: parts.server.zones,
            // Sprint 7: each event with its policy (roles or public, effect, refs) from the contract.
            events: Object.fromEntries(Object.entries(parts.server.events).map(([name, spec]) => [name, { ...spec, policy: contract[id]?.events?.[name] ?? null }])),
            messages: Object.fromEntries(Object.keys(contractMessages).map((key, index) => [key, index])),
            // Every state path of the view (dynamic surfaces may bind any of them; luxel check scans them).
            paths: Object.fromEntries(statePaths(contract[id]?.state ?? {})),
        };
    }
    // Sprint 7: the extracted source catalog (every fixed text of the translated views, sorted).
    if (i18n && sourceTexts.size) {
        const sorted = Object.fromEntries([...sourceTexts.keys()].sort().map((t) => [t, t]));
        files.set(posix.join(catalogDir, `${i18n.source}.json`), Buffer.from(json(sorted)));
    }
    /* ── pages and host config ─────────────────────────────────────── */
    const lang = config.lang ?? 'en';
    const suffix = config.titleSuffix ?? '';
    const hostViews = {};
    // Per-page CSS (ADR-015): only the rules of the page's stylesheets its views can use.
    const sheetText = (path) => readFileSync(resolve(root, path), 'utf8');
    const merged = (views, from) => {
        const vocabulary = emptyVocabulary();
        for (const v of views) {
            const known = from.get(v);
            if (!known)
                return undefined;
            for (const t of known.tags)
                vocabulary.tags.add(t);
            for (const c of known.classes)
                vocabulary.classes.add(c);
            for (const a of known.attrs)
                vocabulary.attrs.add(a);
            for (const x of known.values)
                vocabulary.values.add(x);
            for (const o of known.openAttrs)
                vocabulary.openAttrs.add(o);
        }
        return vocabulary;
    };
    /**
     * The page's CSS; and (Sprint 8, Step 3, ADR-034) when it is above the inline limit, its critical
     * part: the rules that can match what the filled template shows at first paint, without
     * interactive pseudo-classes. The host inlines the critical part (hash in style-src) and loads the
     * whole page CSS without blocking the paint, so after it loads the cascade is exactly the original.
     */
    const pageCss = async (pageId, views, extraStyles) => {
        const vocabulary = merged(views, vocabularies);
        if (!vocabulary)
            return undefined;
        const sheets = [...new Set([...(config.styles ?? []), ...views.flatMap((v) => config.views?.[baseOf(v)]?.styles ?? []), ...extraStyles].filter((p) => existsSync(resolve(root, p))))].map(sheetText);
        const css = await viewCss(sheets, vocabulary);
        const name = `${pageId}.page.css`;
        addAsset(name, Buffer.from(css));
        if (Buffer.byteLength(css) <= INLINE_LIMIT)
            return { css: name };
        const first = merged(views, firstPaintVocabularies);
        const critical = await viewCss(sheets, first, { interactive: false });
        if (Buffer.byteLength(critical) > INLINE_LIMIT) {
            diagnostics.push(diagnostic('LUXEL-W003', CONFIG_AT, `Page "${pageId}": its first-paint CSS is ${Buffer.byteLength(critical)} B, above ${INLINE_LIMIT} B; it is linked whole (render-blocking).`, 'Trim the rules its template uses, or split the view.'));
            return { css: name };
        }
        const criticalName = `${pageId}.critical.css`;
        addAsset(criticalName, Buffer.from(critical));
        return { css: name, critical: criticalName };
    };
    for (const [id, manifest] of manifests) {
        const route = config.views?.[baseOf(id)] ?? {};
        // Sprint 7: each page has its language (its lang attribute, and the host formats in it).
        const translation = translations.get(id);
        const pageLang = translation ? i18n?.languages[translation.lang] : i18n?.views[id]?.length ? (i18n.languages[i18n.source] ?? lang) : lang;
        files.set(posix.join('pages', `${id}.html`), Buffer.from(pageShell(pageLang, `${manifest.title}${suffix}`)));
        const styles = (route.styles ?? []).map(styleName).filter((s) => s !== null);
        const pageStyles = await pageCss(id, [id], []);
        const css = pageStyles?.css;
        hostViews[id] = {
            manifest: `manifests/${id}.json`,
            page: `pages/${id}.html`,
            ...(route.public ? { public: true } : {}),
            ...(route.whenAuthenticated ? { whenAuthenticated: route.whenAuthenticated } : {}),
            ...(route.loginView ? { loginView: route.loginView } : {}),
            ...(route.stream !== undefined ? { stream: route.stream === true } : {}),
            ...(route.static === true ? { static: true } : {}),
            ...(route.public === true && route.identity ? { identity: route.identity } : {}),
            ...(route.public === true && route.identity && route.accountLimit ? { accountLimit: route.accountLimit } : {}),
            ...(styles.length ? { styles } : {}),
            ...(css ? { css } : {}),
            ...(pageStyles?.critical ? { criticalCss: pageStyles.critical } : {}),
            ...(route.variants ? { variants: route.variants } : {}),
            ...(pageLang !== lang ? { lang: pageLang } : {}),
            ...(translation ? { contract: translation.base } : {}),
        };
    }
    for (const [id, page] of Object.entries(config.pages ?? {})) {
        if (options.only)
            break;
        for (const context of page.contexts) {
            if (!manifests.has(context))
                diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `Page "${id}" mounts "${context}", which is not a view.`, `Use one of: ${[...manifests.keys()].join(', ')}.`));
        }
        files.set(posix.join('pages', `${id}.html`), Buffer.from(pageShell(lang, `${page.title}${suffix}`)));
        const styles = (page.styles ?? []).map(styleName).filter((s) => s !== null);
        const pageStyles = await pageCss(id, page.contexts, page.styles ?? []);
        const css = pageStyles?.css;
        hostViews[id] = {
            contexts: page.contexts,
            page: `pages/${id}.html`,
            ...(page.loginView ? { loginView: page.loginView } : {}),
            ...(styles.length ? { styles } : {}),
            ...(css ? { css } : {}),
            ...(pageStyles?.critical ? { criticalCss: pageStyles.critical } : {}),
        };
    }
    const hostSurfaces = {};
    for (const [id, surface] of Object.entries(config.surfaces ?? {})) {
        if (options.only)
            break;
        if (!manifests.has(surface.contract))
            diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `Surface "${id}" binds "${surface.contract}", which is not a compiled view.`, `Use one of: ${[...manifests.keys()].join(', ')}.`));
        if (hostViews[id])
            diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `Surface "${id}" has the id of a view or page.`, 'Give the surface its own id.'));
        files.set(posix.join('pages', `${id}.html`), Buffer.from(pageShell(lang, `${surface.title}${suffix}`)));
        hostSurfaces[id] = { contract: surface.contract, page: `pages/${id}.html`, ...(surface.loginView ? { loginView: surface.loginView } : {}), ...(surface.style ? { style: surface.style } : {}) };
    }
    const rel = (path) => {
        const r = toPosix(relative(outDir, resolve(root, path)));
        return r.startsWith('.') ? r : `./${r}`;
    };
    const hostConfig = {
        bindings: rel(config.server.bindings),
        runtime: config.runtime ?? '@luxel/runtime',
        // Asset files are relative to outDir (the host config's directory).
        assets: Object.fromEntries([...assets.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
        ...(globalStyles.length ? { styles: globalStyles } : {}),
        views: hostViews,
        variants: config.variants,
        home: config.home,
        ...(config.transportTimeoutMs !== undefined ? { transportTimeoutMs: config.transportTimeoutMs } : {}),
        ...(config.preload !== undefined ? { preload: config.preload } : {}),
        ...(config.css !== undefined ? { css: config.css } : {}),
        ...(config.policies !== undefined ? { policies: config.policies } : {}),
        ...(Object.keys(hostSurfaces).length ? { surfaces: hostSurfaces } : {}),
        ...(config.locale ? { locale: config.locale } : {}),
    };
    // Server side (ADR-018): the handlers' types, and the handlers bundled for the host.
    const statics = new Set(Object.entries(config.views ?? {}).flatMap(([id, v]) => (v?.static === true ? [id] : [])));
    const types = serverTypes(contract, new Map(compiled.filter((v) => !translations.has(v.parts.viewId)).map((v) => [v.parts.viewId, v.parts.server.events])), statics);
    files.set(posix.join('.luxel', 'server.ts'), Buffer.from(types));
    if (config.server.events && !options.only) {
        const entry = config.server.events;
        if (!existsSync(resolve(root, entry))) {
            diagnostics.push(diagnostic('LUXEL-E024', CONFIG_AT, `The handlers ${entry} do not exist.`, 'Create it with defineEvent/defineLoad from "../.luxel/server.js", or remove server.events.'));
        }
        else {
            inputs.add(toPosix(entry));
            // Sprint 11 (SEC-READ, ADR-050): a read event's handler must not write (LUXEL-E055).
            const isRead = (view, event) => contract[view]?.events?.[event]?.effect === 'read';
            const source = readFileSync(resolve(root, entry), 'utf8');
            diagnostics.push(...checkReadHandlers(toPosix(entry), source, eventRefs(types), isRead));
            // Sprint 11 (SEC-STATIC-REVIEW, ADR-049): a static view's load reads no session (LUXEL-E056).
            diagnostics.push(...checkStaticLoads(toPosix(entry), source, viewRefs(types), (view) => statics.has(view)));
            // Sprint 11 (red team RT-1, RT-4): sign-in handlers and their limits (LUXEL-E057, LUXEL-W004).
            diagnostics.push(...checkSignInLimits(toPosix(entry), source, eventRefs(types), (view) => config.views?.[view]));
            try {
                // Sprint 10: bundled again only when a file of the handlers' directory or the types changed.
                const eventsKey = options.cache ? contentKey(root, filesUnder(root, dirname(entry)), types) : undefined;
                const reusedEvents = options.cache?.events && options.cache.events.key === eventsKey ? options.cache.events.code : undefined;
                const code = reusedEvents ?? (await bundleEvents(root, entry, outDir, types));
                if (options.cache && eventsKey) {
                    options.cache.events = { key: eventsKey, code };
                    if (options.cache.last)
                        options.cache.last.events = reusedEvents ? 'reused' : 'bundled';
                }
                files.set(posix.join('.luxel', 'events.mjs'), Buffer.from(code));
                hostConfig['events'] = './.luxel/events.mjs';
            }
            catch (failure) {
                const first = failure.errors?.[0];
                diagnostics.push(diagnostic('LUXEL-E000', first?.location ? { file: toPosix(first.location.file), line: first.location.line, column: first.location.column + 1 } : { file: entry, line: 1, column: 1 }, first?.text ?? String(failure), 'Fix the handlers module (TypeScript/ESM syntax, imports).'));
            }
        }
    }
    files.set('luxel.config.json', Buffer.from(json(hostConfig)));
    files.set(posix.join('.luxel', 'events.json'), Buffer.from(json({ vsa: PROTOCOL_VERSION, note: 'Server-only: never served.', views: serverViews })));
    /* ── nothing of the server contract in public outputs (minimal check; H-EXPOSURE is Sprint 6) ── */
    for (const [file, body] of files) {
        if (file.startsWith('.luxel/') || file === 'luxel.config.json')
            continue;
        const text = body.toString('utf8');
        for (const [path, where] of exposures) {
            if (text.includes(path))
                diagnostics.push(diagnostic('LUXEL-E027', CONFIG_AT, `The public output ${file} contains the server state path "${path}" (bound by ${where}).`, 'Bind paths are server-side names: rename the text that repeats it, or report a compiler bug.'));
        }
    }
    if (diagnostics.some((d) => d.severity === 'error'))
        return fail(outDir);
    const sorted = new Map([...files.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    const report = { compiler: COMPILER_VERSION, vsa: PROTOCOL_VERSION, files: Object.fromEntries([...sorted].map(([f, b]) => [f, `sha256-${sha(b, 'base64')}`])) };
    sorted.set(posix.join('.luxel', 'build.json'), Buffer.from(json(report)));
    return { ok: true, diagnostics: sortDiagnostics(diagnostics), files: new Map([...sorted.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), outDir, inputs: [...inputs].sort() };
}
/** Outputs this compiler owns inside outDir; only these are removed before writing. */
const OWNED = ['luxel.config.json', 'manifests', 'pages', 'assets', '.luxel'];
export function writeBuild(result) {
    if (!result.ok)
        throw new Error('refusing to write a failed build');
    mkdirSync(result.outDir, { recursive: true });
    for (const owned of OWNED)
        rmSync(join(result.outDir, owned), { recursive: true, force: true });
    for (const [file, body] of result.files) {
        const target = join(result.outDir, file);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, body);
    }
}
//# sourceMappingURL=build.js.map