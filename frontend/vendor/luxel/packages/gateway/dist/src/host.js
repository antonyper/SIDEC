// luxel-host: serves an Luxel app described by a JSON config, so the app itself
// ships no executable code (examples/03-luxel: manifests, SVG templates, boot
// pages and this config only).
//
//   /_luxel/r/<module file>         the universal runtime modules (decision 15; hash in the name,
//                                   immutable, each loaded with its integrity)
//   /_luxel/m/<viewId>.<hash>.json  manifests, validated at start-up, immutable
//   /_luxel/a/<name>.<hash>.<ext>   public assets (SVG templates, CSS), immutable
//   /_luxel/view/*, /_luxel/event   the gateway
//   /<variant>/<view>               boot pages (no-cache; nothing private in them), or, for a
//                                   variant with `projection: "slots"`, the page with the
//                                   compiled template's slots filled (private: no-store,
//                                   Vary: Cookie; decision 14, ADR-011)
//
// Public resources never contain user data. The per-user state and the CSRF token arrive
// through GET /_luxel/view/<viewId> (no-store) or inside a filled page (no-store).
//
// Sprint 6 (ADR-015, ADR-016): a filled page carries what the first paint needs and nothing that
// competes with it. Its per-view CSS is inlined (Astro's rule: when it is at most 4 KiB) or
// linked; the runtime modules, the import map and a low-priority preload of the manifest come
// after the content. Every page has its own CSP: the hashes of the modules it may run (loaded or
// on demand), of its import map and of its inline CSS. At start-up the host negotiates each
// manifest against the modules of each variant (requires/optional against provides) and refuses
// to start when a required capability is missing.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, createBrotliCompress, createGzip, constants as zlib } from 'node:zlib';
import { negotiate, PROTOCOL_VERSION, readExtension, validateDynamicState, validateExtensions, validateStaticManifest } from '@luxel/protocol';
import { KNOWN_EXTENSIONS, projectionSlots, validateSlotMap } from '@luxel/protocol/ext';
import { checkSurface, modulesFor, projectSurface } from '@luxel/check';
import { createAdapterFactory, intlFormatters } from '@luxel/server';
import { createGateway, STATIC_SESSION } from './gateway.js';
import { compileProjection, fillProjection } from './projector.js';
import { hashSessionId, storeSessions } from './session-store.js';
import { buildDigest, checkBuildFiles, checkServed, parseProvenanceKeys, sha256 } from './provenance.js';
import { BUILD_DIGEST, clientAddress, createMemoryRevocationList, jsonLogger, securityHeaders, sendDynamic } from './support.js';
import { handleTimingRequest, timing } from './timing.js';
import { parseViewKeys } from './view-token.js';
const TYPES = {
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.html': 'text/html; charset=utf-8',
};
const ID = /^[a-z][a-z0-9-]{0,62}$/;
const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Sprint 10 (ADR-046): a static view's page may be stored by any cache and is revalidated by ETag. */
const STATIC_CACHE = 'public, no-cache';
/** Written in a static page's resume block: well formed, never accepted by a gateway. */
const STATIC_PLACEHOLDER_TOKEN = 'luxel-static-page';
const sha = (data, encoding) => createHash('sha256').update(data).digest(encoding);
function served(body, type) {
    const etag = `"${sha(body, 'base64').slice(0, 27)}"`;
    // Sprint 10 (luxel dev, H-DEV-RELOAD): in development each file is compressed on its first request,
    // so a reload does not spend ~200 ms compressing every module and asset at Brotli 11. Production
    // compresses everything at start-up, as before (the same bytes either way).
    if (process.env['LUXEL_ENV'] === 'development') {
        let br;
        return {
            body,
            get br() {
                br ??= brotliCompressSync(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } });
                return br;
            },
            type,
            etag,
        };
    }
    return { body, br: brotliCompressSync(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }), type, etag };
}
/** Throws on anything unexpected: a host that cannot validate its app must not start. */
export function readHostConfig(path) {
    const config = JSON.parse(readFileSync(path, 'utf8'));
    const allowed = new Set(['bindings', 'events', 'runtime', 'assets', 'views', 'variants', 'home', 'styles', 'transportTimeoutMs', 'preload', 'css', 'policies', 'surfaces', 'locale', 'stream']);
    const viewFields = new Set(['manifest', 'contexts', 'page', 'public', 'whenAuthenticated', 'loginView', 'styles', 'css', 'criticalCss', 'lang', 'contract', 'variants', 'stream', 'static', 'identity', 'accountLimit']);
    for (const key of Object.keys(config))
        if (!allowed.has(key))
            throw new Error(`config: unknown field "${key}"`);
    for (const key of ['bindings', 'runtime', 'assets', 'views', 'variants', 'home']) {
        if (config[key] === undefined)
            throw new Error(`config: "${key}" is required`);
    }
    if (config.stream !== undefined && typeof config.stream !== 'boolean')
        throw new Error('config: "stream" must be true or false');
    for (const [id, view] of Object.entries(config.views)) {
        for (const key of Object.keys(view))
            if (!viewFields.has(key))
                throw new Error(`config: view "${id}" has an unknown field "${key}"`);
        if (view.stream !== undefined && typeof view.stream !== 'boolean')
            throw new Error(`config: view "${id}": "stream" must be true or false`);
        if ((view.manifest === undefined) === (view.contexts === undefined))
            throw new Error(`config: view "${id}" needs exactly one of "manifest" or "contexts"`);
        for (const other of view.contexts ?? []) {
            if (config.views[other]?.manifest === undefined)
                throw new Error(`config: "${id}" mounts "${other}", which is not a view with a manifest`);
        }
    }
    for (const id of [...Object.keys(config.views), ...Object.keys(config.variants)]) {
        if (!ID.test(id))
            throw new Error(`config: "${id}" is not a valid view or variant id`);
    }
    for (const [id, variant] of Object.entries(config.variants)) {
        if (variant.projection !== undefined && variant.projection !== 'slots')
            throw new Error(`config: variant "${id}" has an unknown projection "${variant.projection}"`);
    }
    const timeout = config.transportTimeoutMs;
    if (timeout !== undefined && (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 9_999_999)) {
        throw new Error('config: "transportTimeoutMs" must be an integer in [1, 9999999]');
    }
    return { config, dir: dirname(resolve(path)) };
}
/** Everything public, hashed and validated. Pure: reads files, starts nothing. */
export function buildApp(config, dir) {
    const require = createRequire(join(dir, 'package.json'));
    const runtimeDir = dirname(require.resolve(`${config.runtime}/package.json`));
    const shipped = JSON.parse(readFileSync(join(runtimeDir, 'dist', 'runtime-manifest.json'), 'utf8'));
    if (!shipped.modules?.['core'] || !shipped.renderers || !shipped.profiles)
        throw new Error('runtime has no module "core" or no layout (rebuild @luxel/runtime: Sprint 6 modules)');
    const layout = { renderers: shipped.renderers, profiles: shipped.profiles };
    const modules = new Map();
    const moduleFiles = new Map();
    for (const [name, info] of Object.entries(shipped.modules)) {
        const body = readFileSync(join(runtimeDir, 'dist', info.file));
        const integrity = `sha256-${sha(body, 'base64')}`;
        if (integrity !== info.integrity)
            throw new Error(`runtime module ${name} does not match its manifest (rebuild @luxel/runtime)`);
        const url = `/_luxel/r/${info.file}`;
        modules.set(name, { name, url, integrity, provides: info.provides });
        moduleFiles.set(url, served(body, TYPES['.js']));
    }
    const assets = new Map();
    const assetUrls = new Map();
    for (const [name, file] of Object.entries(config.assets)) {
        const body = readFileSync(resolve(dir, file));
        const ext = extname(name);
        const type = TYPES[ext];
        // .html: compiled slot templates (no script, no user data; served with the document headers).
        if (!type || ext === '.js')
            throw new Error(`asset "${name}": only .css, .svg, .json and .html (templates) assets are public`);
        const url = `/_luxel/a/${name.slice(0, -ext.length)}.${sha(body, 'hex').slice(0, 12)}${ext}`;
        assets.set(url, served(body, type));
        assetUrls.set(name, url);
    }
    const resolveAssets = (value) => {
        if (typeof value === 'string' && value.startsWith('asset:')) {
            const url = assetUrls.get(value.slice('asset:'.length));
            if (!url)
                throw new Error(`unknown asset reference ${value}`);
            return url;
        }
        if (Array.isArray(value))
            return value.map(resolveAssets);
        if (value && typeof value === 'object')
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveAssets(v)]));
        return value;
    };
    const manifests = new Map();
    for (const [viewId, view] of Object.entries(config.views)) {
        if (view.manifest === undefined)
            continue;
        const manifest = resolveAssets(JSON.parse(readFileSync(resolve(dir, view.manifest), 'utf8')));
        const core = validateStaticManifest(manifest);
        // Closed at authoring time: every extension must have a known grammar and pass it.
        const checked = core.ok ? validateExtensions(core.value, KNOWN_EXTENSIONS) : core;
        if (!checked.ok)
            throw new Error(`manifest ${viewId}: ${JSON.stringify(checked.errors.slice(0, 5))}`);
        if (checked.value.viewId !== viewId)
            throw new Error(`manifest ${view.manifest} declares viewId "${checked.value.viewId}", config says "${viewId}"`);
        const body = Buffer.from(JSON.stringify(checked.value));
        const url = `/_luxel/m/${viewId}.${sha(body, 'hex').slice(0, 12)}.json`;
        assets.set(url, served(body, TYPES['.json']));
        manifests.set(viewId, { url, integrity: `sha256-${sha(body, 'base64')}`, manifest: checked.value });
    }
    const pages = new Map();
    for (const [viewId, view] of Object.entries(config.views))
        pages.set(viewId, readFileSync(resolve(dir, view.page), 'utf8'));
    for (const [id, surface] of Object.entries(config.surfaces ?? {}))
        pages.set(id, readFileSync(resolve(dir, surface.page), 'utf8'));
    const projections = new Map();
    for (const [viewId, { manifest }] of manifests) {
        const extension = readExtension(manifest, projectionSlots);
        if (!extension)
            continue;
        if (!extension.ok)
            throw new Error(`manifest ${viewId}: projection.slots@1 ${JSON.stringify(extension.errors)}`);
        const template = assets.get(extension.value.template);
        const mapFile = assets.get(extension.value.map);
        if (!template || !mapFile)
            throw new Error(`manifest ${viewId}: the slot template or map is not a declared asset`);
        const map = validateSlotMap(JSON.parse(mapFile.body.toString('utf8')), manifest);
        if (!map.ok)
            throw new Error(`slot map ${viewId}: ${JSON.stringify(map.errors.slice(0, 5))}`);
        projections.set(viewId, { projection: compileProjection(template.body.toString('utf8'), map.value), mapUrl: extension.value.map });
    }
    // Decision 4 at the host (ADR-016): every view, in every variant, must find each capability it
    // requires among the modules that variant loads. A host that cannot serve a view must not start.
    for (const [viewId, { manifest }] of manifests) {
        for (const [variantId, variant] of Object.entries(config.variants)) {
            if (config.views[viewId]?.variants && !config.views[viewId]?.variants?.includes(variantId))
                continue;
            // The modules the page loads must provide what the view requires (on-demand modules serve
            // only the declared fallback).
            const { load } = modulesFor(manifest, variant, layout);
            const provides = load.flatMap((m) => modules.get(m)?.provides ?? []);
            const result = negotiate(manifest, provides);
            if (!result.ok)
                throw new Error(`view ${viewId}, variant ${variantId}: the runtime modules do not provide ${result.missingRequired.map((c) => `${c.name}@${c.version}`).join(', ')}`);
        }
    }
    return {
        modules,
        layout,
        moduleFiles,
        assets,
        assetUrls,
        manifests,
        pages,
        projections,
    };
}
const escapeAttr = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
/**
 * Fills a page shell's placeholders: {{luxel:styles}} (head), {{luxel:context}} (content),
 * {{luxel:runtime}} (end of body). `filled` (slot projection): each mounted view's filled
 * template and resume block, written inside its context element; then the page carries what the
 * first paint needs (content, per-view CSS) before anything else.
 */
export function renderBootPage(app, config, viewId, variant, filled) {
    const view = config.views[viewId];
    const mounted = (view.contexts ?? [viewId]).map((id) => ({ id, ...app.manifests.get(id) }));
    const styleNames = [...new Set([...(config.styles ?? []), ...(view.contexts ?? [viewId]).flatMap((id) => config.views[id]?.styles ?? []), ...(view.styles ?? [])])];
    return assemblePage(app, config, { template: app.pages.get(viewId), mounted, variant, styleNames, ...(view.css ? { css: view.css } : {}), ...(view.criticalCss ? { criticalCss: view.criticalCss } : {}), ...(filled ? { filled } : {}) });
}
/**
 * The page of a dynamic surface: one context, a page the server did not fill (the dynamic module
 * projects it from the manifest), the app's global stylesheets.
 */
export function renderSurfacePage(app, config, surfaceId, variant, entry) {
    const settings = config.variants[variant];
    return assemblePage(app, config, { template: app.pages.get(surfaceId), mounted: [entry], variant, styleNames: config.styles ?? [], settings: { renderer: settings.renderer, ...(settings.profile ? { profile: settings.profile } : {}) } });
}
function assemblePage(app, config, page) {
    const { template, mounted, variant, filled } = page;
    const settings = page.settings ?? config.variants[variant];
    const projected = settings.projection === 'slots';
    /* ── styles ── */
    const scripts = new Set();
    const styles = [];
    let head = '';
    /** Sprint 8 (ADR-034): the whole page CSS, applied after the paint by the "styles" module. */
    let deferredCss;
    const css = projected && page.css ? app.assets.get(app.assetUrls.get(page.css) ?? '') : undefined;
    if (projected && page.css && !css)
        throw new Error(`css: unknown asset "${page.css}"`);
    const critical = css && page.criticalCss ? app.assets.get(app.assetUrls.get(page.criticalCss) ?? '') : undefined;
    if (page.criticalCss && css && !critical)
        throw new Error(`css: unknown asset "${page.criticalCss}"`);
    const inlineStyle = (text) => {
        if (/<\/style/i.test(text))
            throw new Error(`css of ${mounted[0]?.id}: "</style" inside CSS`);
        styles.push(`sha256-${sha(text, 'base64')}`);
        head += `<style>${text}</style>`;
    };
    if (css) {
        const envMode = process.env['LUXEL_CSS'];
        const mode = envMode === 'inline' || envMode === 'link' || envMode === 'auto' ? envMode : (config.css?.mode ?? 'auto');
        const limit = config.css?.inlineLimit ?? 4096;
        const inline = mode === 'inline' || (mode === 'auto' && css.body.length <= limit);
        if (inline) {
            inlineStyle(css.body.toString('utf8'));
        }
        else if (mode === 'auto' && critical && critical.body.length <= limit && app.modules.has('styles')) {
            inlineStyle(critical.body.toString('utf8'));
            deferredCss = { url: app.assetUrls.get(page.css), integrity: `sha256-${sha(css.body, 'base64')}` };
        }
        else {
            head += `<link rel="stylesheet" href="${escapeAttr(app.assetUrls.get(page.css))}">`;
        }
    }
    else {
        for (const name of page.styleNames) {
            const url = app.assetUrls.get(name);
            if (!url)
                throw new Error(`styles: unknown asset "${name}"`);
            head += `<link rel="stylesheet" href="${escapeAttr(url)}">`;
        }
    }
    /* ── content ── */
    const context = mounted
        .map(({ id, url, integrity }) => `<div data-luxel-context data-luxel-view="${escapeAttr(id)}" data-luxel-manifest="${escapeAttr(url)}" data-luxel-manifest-integrity="${escapeAttr(integrity)}"` +
        ` data-luxel-renderer="${escapeAttr(settings.renderer)}"${settings.profile ? ` data-luxel-profile="${escapeAttr(settings.profile)}"` : ''}` +
        ` data-luxel-gateway="/_luxel" data-luxel-route="/${escapeAttr(variant)}/{view}"` +
        `${config.transportTimeoutMs ? ` data-luxel-timeout-ms="${config.transportTimeoutMs}"` : ''}>${filled?.get(id) ?? ''}</div>`)
        .join('');
    /* ── runtime: after the content, never competing with the first paint ── */
    const load = new Set();
    const onDemand = new Set();
    for (const { manifest } of mounted) {
        const needs = modulesFor(manifest, settings, app.layout);
        for (const m of needs.load)
            load.add(m);
        for (const m of needs.onDemand)
            onDemand.add(m);
    }
    const module = (name) => {
        const m = app.modules.get(name);
        if (!m)
            throw new Error(`runtime module "${name}" is not available`);
        return m;
    };
    const mapped = [...new Set([...load, ...onDemand])].filter((m) => m !== 'core').sort();
    let runtime = '';
    if (mapped.length) {
        // The core imports these as "luxel:<name>"; integrity covers modules loaded on demand too.
        const importMap = JSON.stringify({
            imports: Object.fromEntries(mapped.map((m) => [`luxel:${m}`, module(m).url])),
            integrity: Object.fromEntries(mapped.map((m) => [module(m).url, module(m).integrity])),
        });
        scripts.add(`sha256-${sha(importMap, 'base64')}`);
        runtime += `<script type="importmap">${importMap}</script>`;
    }
    const env = process.env['LUXEL_BOOT_PRELOAD'];
    const preload = env === undefined ? config.preload === true : env === '1';
    // The runtime fetches manifests (with their integrity) and state with credentials "same-origin"
    // (crossorigin="anonymous"). A filled page asks for the manifest at low priority: it is not
    // needed to paint. A page the runtime renders keeps the Sprint 4 preloads (ADR-008).
    // (No integrity attribute on the preload: Chromium ignores it for fetch destinations,
    // crbug.com/981419; the runtime's own fetch carries the manifest's integrity.)
    for (const { id, url } of mounted) {
        if (projected)
            runtime += `<link rel="preload" href="${escapeAttr(url)}" as="fetch" crossorigin="anonymous" fetchpriority="low">`;
        else if (preload)
            runtime += `<link rel="preload" href="${escapeAttr(url)}" as="fetch" crossorigin="anonymous"><link rel="preload" href="/_luxel/view/${escapeAttr(id)}" as="fetch" crossorigin="anonymous">`;
    }
    for (const name of ['core', ...[...load].filter((m) => m !== 'core').sort()]) {
        const m = module(name);
        runtime += `<script type="module" src="${escapeAttr(m.url)}" integrity="${escapeAttr(m.integrity)}"${projected ? ' fetchpriority="low"' : ''}></script>`;
    }
    for (const name of ['core', ...mapped])
        scripts.add(module(name).integrity);
    if (deferredCss) {
        // After everything that matters for the paint and the runtime: a low-priority preload (it
        // blocks nothing) that the "styles" module turns into the page's stylesheet.
        const m = module('styles');
        runtime += `<link rel="preload" href="${escapeAttr(deferredCss.url)}" as="style" integrity="${escapeAttr(deferredCss.integrity)}" fetchpriority="low" data-luxel-css>`;
        runtime += `<script type="module" src="${escapeAttr(m.url)}" integrity="${escapeAttr(m.integrity)}" fetchpriority="low"></script>`;
        scripts.add(m.integrity);
    }
    for (const placeholder of ['{{luxel:styles}}', '{{luxel:context}}', '{{luxel:runtime}}']) {
        if (!template.includes(placeholder))
            throw new Error(`page for ${mounted[0]?.id} lacks ${placeholder}`);
    }
    // One pass, with a function: inserted text (a filled page carries user data) is never scanned
    // for placeholders again, and `$&`, `$'`, `$\`` in it are never read as replacement patterns.
    const values = { styles: head, context, runtime };
    const html = template.replace(/\{\{luxel:(styles|context|runtime)\}\}/g, (_match, name) => values[name]);
    return { html, scripts: [...scripts], styles };
}
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const marker = (i) => `\u0000luxel-fill-${i}\u0000`;
export function pageShape(app, config, viewId, variant, mounted) {
    const page = renderBootPage(app, config, viewId, variant, new Map(mounted.map((id, i) => [id, marker(i)])));
    const pieces = [];
    let rest = page.html;
    for (const i of mounted.keys()) {
        const at = rest.indexOf(marker(i));
        if (at < 0)
            throw new Error(`page ${viewId}: no place for the fill of ${mounted[i]}`);
        pieces.push(rest.slice(0, at));
        rest = rest.slice(at + marker(i).length);
    }
    pieces.push(rest);
    // The cut is at the start of the page's content (the empty context element): head, critical CSS
    // and nothing that paints. A partial template paints and then moves when the rest arrives in a
    // centered layout (the device panel measured CLS 0.129 with the template's first chunk sent early).
    const prefix = '';
    const early = `${pieces[0]}${prefix}`;
    // Elements open at the cut (style, script and comments skipped; templates are well formed).
    const stack = [];
    const scan = early.replace(/<!--[\s\S]*?-->|<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    for (const m of scan.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g)) {
        const [, closing, name, rest2] = m;
        const tag = name.toLowerCase();
        if (tag === '!doctype' || VOID.has(tag) || rest2.endsWith('/'))
            continue;
        if (closing) {
            const index = stack.map((e) => e.tag).lastIndexOf(tag);
            if (index >= 0)
                stack.splice(index);
        }
        else
            stack.push({ tag, context: /\sdata-luxel-context\b/.test(rest2) });
    }
    const contextAt = stack.findIndex((e) => e.context);
    const inside = contextAt < 0 ? [] : stack.slice(contextAt + 1);
    const outside = contextAt < 0 ? stack : stack.slice(0, contextAt + 1);
    const manifest = app.manifests.get(mounted[0])?.manifest;
    const message = manifest?.messages?.unexpected ?? 'Ocurrió un error inesperado. Vuelve a cargar la página.';
    const errorClass = findErrorClass(manifest);
    const close = (list) => list.map((e) => `</${e.tag}>`).reverse().join('');
    const errorTail = `${close(inside)}<p role="alert"${errorClass ? ` class="${escapeAttr(errorClass)}"` : ''}>${escapeAttr(message)}</p>${close(outside)}`;
    return { page, early, pieces, sent: prefix.length, errorTail };
}
function findErrorClass(manifest) {
    let found;
    const walk = (node) => {
        if (found || !node || typeof node !== 'object')
            return;
        const n = node;
        if (typeof n.errorClass === 'string')
            found = n.errorClass;
        for (const c of n.children ?? [])
            walk(c);
    };
    walk(manifest?.extensions?.['render.dom@1']?.root);
    return found;
}
/**
 * The views a host serves: the bindings' hand-written adapters plus, for handlers written with
 * defineEvent/defineLoad (ADR-018), the adapters @luxel/server builds with the framework's
 * idempotency, transaction, version control and authorization. Shared with the security tests.
 */
export async function loadViews(config, dir, app) {
    const bindings = (await import(pathToFileURL(resolve(dir, config.bindings)).href));
    // ADR-018: views written with defineEvent/defineLoad become adapters with the framework's
    // idempotency, transaction, version control and authorization; hand-written adapters stay.
    const handwritten = bindings.views ?? [];
    let defined = [];
    const contractFile = resolve(dir, '.luxel', 'events.json');
    const contract = existsSync(contractFile) ? JSON.parse(readFileSync(contractFile, 'utf8')).views : {};
    let surface;
    if (config.events) {
        const module = (await import(pathToFileURL(resolve(dir, config.events)).href));
        const definitions = Object.values(module).flat().filter((d) => typeof d === 'object' && d !== null && (d.kind === 'event' || d.kind === 'load'));
        if (!bindings.eventStore || !bindings.formatMoney)
            throw new Error('bindings: handlers written with defineEvent need `eventStore` and `formatMoney`');
        const locale = config.locale;
        const factory = createAdapterFactory({
            contract,
            definitions,
            store: bindings.eventStore,
            formatMoney: bindings.formatMoney,
            // Sprint 7: values formatted by the host, in the page's language (the browser formats nothing).
            ...(locale ? { formatters: (lang) => intlFormatters(lang, locale.currency), lang: (viewId) => config.views[viewId]?.lang, defaultLang: locale.lang } : {}),
            ...(bindings.scopes ? { scopes: bindings.scopes } : {}),
            manifest: (viewId) => app.manifests.get(viewId)?.manifest,
            isPublic: (viewId) => config.views[viewId]?.public === true,
            isStatic: (viewId) => config.views[viewId]?.static === true,
        });
        defined = factory.adapters;
        surface = factory.surface;
        // Sprint 7: a view compiled in another language runs its contract view's handlers.
        for (const [viewId, view] of Object.entries(config.views)) {
            if (!view.contract || view.manifest === undefined)
                continue;
            const manifest = app.manifests.get(viewId)?.manifest;
            if (!manifest || !contract[view.contract])
                throw new Error(`view "${viewId}": contract view "${view.contract}" has no handlers`);
            defined.push(factory.surface({ viewId, contractView: view.contract, zones: contract[view.contract].zones, manifest }));
        }
        for (const adapter of defined)
            if (handwritten.some((v) => v.viewId === adapter.viewId))
                throw new Error(`view "${adapter.viewId}" has both a hand-written adapter and defineEvent handlers`);
    }
    return { bindings, views: [...handwritten, ...defined], contract, ...(surface ? { surface } : {}) };
}
/**
 * Sprint 9 (H-PROD-CONFIG, ADR-040): a host that cannot run safely refuses to start. The message
 * names what is wrong and never a value (no secret, no URL, no key).
 */
export class HostStartError extends Error {
}
/**
 * Sprint 10 (ADR-046): static views, filled once per slots variant with a state read without a
 * session, a placeholder view token no gateway accepts and no CSRF token (the runtime then asks for
 * a form token before each send). Sprint 11: exported, so `luxel sign` hashes the very pages the
 * host will serve (ADR-048); a load that returns something else at start-up stops the host.
 */
export async function fillStaticPages(config, app, views) {
    const staticPages = new Map();
    for (const [viewId, view] of Object.entries(config.views)) {
        if (!view.static)
            continue;
        if (!view.public)
            throw new HostStartError(`view "${viewId}": a static view must be public`);
        const adapter = views.find((v) => v.viewId === viewId);
        if (!adapter)
            throw new HostStartError(`view "${viewId}": static, but the bindings have no adapter for it`);
        for (const [variant, spec] of Object.entries(config.variants)) {
            if (spec.projection !== 'slots' || (view.variants && !view.variants.includes(variant)))
                continue;
            const { projection } = app.projections.get(viewId);
            const { stateVersion, zones, fill } = await adapter.load(STATIC_SESSION);
            const state = { vsa: PROTOCOL_VERSION, type: 'DynamicState', viewId, stateVersion, viewToken: STATIC_PLACEHOLDER_TOKEN, zones };
            const checked = validateDynamicState(state);
            if (!checked.ok)
                throw new HostStartError(`view "${viewId}": its load produced an invalid state`);
            const filled = new Map([[viewId, fillProjection(projection, checked.value, '', 'luxel-resume', fill)]]);
            const page = renderBootPage(app, config, viewId, variant, filled);
            staticPages.set(`${variant}/${viewId}`, { file: served(Buffer.from(page.html), TYPES['.html']), page });
        }
    }
    return staticPages;
}
/**
 * Sprint 11 (ADR-048): the sha256 of every byte the host serves as a public file: runtime modules,
 * assets (templates, slot maps, stylesheets), manifests as served, and the static pages
 * (`static:<variant>/<view>`). Filled private pages are not artifacts (their template is).
 */
export function servedHashes(app, staticPages) {
    const out = {};
    for (const [url, file] of app.moduleFiles)
        out[url] = sha256(file.body);
    for (const [url, file] of app.assets)
        out[url] = sha256(file.body);
    for (const [key, { file }] of staticPages)
        out[`static:${key}`] = sha256(file.body);
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
const ENV_CHOICES = {
    LUXEL_ENV: ['production', 'development', 'test'],
    LUXEL_STREAM: ['0', '1'],
    LUXEL_CSS: ['inline', 'link', 'auto'],
    LUXEL_BOOT_PRELOAD: ['0', '1'],
    LUXEL_GATEWAY_LOG: ['0', '1'],
    LUXEL_ACCESS_LOG: ['0', '1'],
    LUXEL_TRUST_PROXY: ['0', '1'],
};
const ENV_INTEGERS = ['LUXEL_VIEW_TOKEN_TTL_MS', 'LUXEL_NODES', 'LUXEL_SHUTDOWN_GRACE_MS', 'LUXEL_SHUTDOWN_DELAY_MS', 'LUXEL_REVOCATION_POLL_MS'];
/** Everything that keeps a host from starting in production, without any value in the text. */
export function productionProblems(env, stores) {
    const problems = [];
    for (const [name, choices] of Object.entries(ENV_CHOICES)) {
        const value = env[name];
        if (value !== undefined && !choices.includes(value))
            problems.push(`${name} must be one of ${choices.join(', ')}`);
    }
    for (const name of ENV_INTEGERS) {
        const value = env[name];
        if (value !== undefined && !/^[1-9][0-9]{0,9}$/.test(value))
            problems.push(`${name} must be a positive integer`);
    }
    const revoked = env['LUXEL_REVOKED_BUILDS'];
    if (revoked !== undefined && !revoked.split(',').every((d) => BUILD_DIGEST.test(d.trim())))
        problems.push('LUXEL_REVOKED_BUILDS must list build digests (64 hex characters), separated by commas');
    if (env['LUXEL_PROVENANCE_KEYS'] !== undefined) {
        try {
            parseProvenanceKeys(env['LUXEL_PROVENANCE_KEYS']);
        }
        catch (error) {
            problems.push(error instanceof Error ? error.message : 'LUXEL_PROVENANCE_KEYS is invalid');
        }
    }
    if (env['LUXEL_ENV'] !== 'production')
        return problems;
    if (!env['LUXEL_VIEW_KEYS'])
        problems.push('LUXEL_VIEW_KEYS is required in production (no key is generated at start-up)');
    // Sprint 11 (ADR-048): production serves only a signed build whose files all match.
    if (!env['LUXEL_PROVENANCE_KEYS'])
        problems.push('LUXEL_PROVENANCE_KEYS is required in production (the host serves only a signed build: `luxel sign`)');
    const nodes = Number(env['LUXEL_NODES'] ?? 1);
    if (nodes > 1) {
        if (!stores.sessions)
            problems.push(`LUXEL_NODES=${nodes} needs a SessionStore in the bindings (sessionStore)`);
        else if (!stores.sessions.shared)
            problems.push(`LUXEL_NODES=${nodes} with the "${stores.sessions.kind}" session store: every node needs the same sessions (postgres or delegated)`);
        if (!stores.rateLimiter?.shared)
            problems.push(`LUXEL_NODES=${nodes} needs a shared rate limiter in the bindings (rateLimiter): an in-memory one multiplies the limit by the nodes`);
        // Sprint 10 (ADR-046): a static view's form tokens are spent once and its login limit is global.
        if (stores.staticViews && !stores.replayGuard?.shared)
            problems.push(`LUXEL_NODES=${nodes} with static views needs a shared replay guard in the bindings (replayGuard): otherwise a form token can be used once per node`);
        if (stores.staticViews && !stores.publicRateLimiter?.shared)
            problems.push(`LUXEL_NODES=${nodes} with static views needs a shared login rate limiter in the bindings (publicRateLimiter)`);
        // Sprint 11 (ADR-048): a revoked build must stop on every node, not only on the one told.
        if (!stores.revocations?.shared)
            problems.push(`LUXEL_NODES=${nodes} needs a shared revocation list in the bindings (revocations)`);
    }
    if (env['LUXEL_STREAM'] !== undefined)
        problems.push('LUXEL_STREAM is a measurement override; set "stream" per view in luxel.config instead');
    // Sprint 11 (red team RT-10): server timing opens an unauthenticated measurement endpoint.
    if (env['LUXEL_SERVER_TIMING'] !== undefined)
        problems.push('LUXEL_SERVER_TIMING is a measurement switch (it opens an unauthenticated endpoint); never in production');
    return problems;
}
/**
 * `listenHost`: the address to listen on (default: every interface, as a server behind a proxy needs).
 * Sprint 11: `luxel dev` passes 127.0.0.1 (a development host is never reachable from the network).
 */
export async function startHost(configPath, port, listenHost) {
    // Production checks that need no file come first: nothing is loaded or connected before them.
    const early = productionProblems(process.env, {}).filter((p) => !p.startsWith('LUXEL_NODES='));
    if (early.length)
        throw new HostStartError(early.join('; '));
    let viewKeys;
    try {
        viewKeys = parseViewKeys(process.env['LUXEL_VIEW_KEYS']);
    }
    catch (error) {
        // parseViewKeys names key ids and lengths only, never a secret.
        throw new HostStartError(error instanceof Error ? error.message : 'LUXEL_VIEW_KEYS is invalid');
    }
    let config;
    let dir;
    let app;
    const invalid = (error) => new HostStartError(`invalid configuration: ${error instanceof SyntaxError ? 'the config is not valid JSON' : error instanceof Error ? error.message : String(error)}`);
    try {
        // Data only: the config is parsed and checked field by field; nothing of the build runs.
        ({ config, dir } = readHostConfig(configPath));
    }
    catch (error) {
        throw invalid(error);
    }
    // Sprint 11 (H-PROVENANCE, ADR-048): in production, the signature and every build file are checked
    // BEFORE anything of the build is loaded or run (manifests, templates, bindings, handlers).
    const verifying = process.env['LUXEL_ENV'] === 'production' || process.env['LUXEL_PROVENANCE_KEYS'] !== undefined;
    let signed;
    if (verifying) {
        const files = checkBuildFiles(dir, parseProvenanceKeys(process.env['LUXEL_PROVENANCE_KEYS']));
        if (files.problems.length || !files.provenance)
            throw new HostStartError(`provenance: ${files.problems.slice(0, 5).join('; ')}${files.problems.length > 5 ? `; and ${files.problems.length - 5} more` : ''}`);
        signed = { provenance: files.provenance, digest: files.digest };
    }
    try {
        app = buildApp(config, dir);
    }
    catch (error) {
        throw invalid(error);
    }
    const { bindings, views: allViews, contract, surface: surfaceAdapter } = await loadViews(config, dir, app);
    const hasStatic = Object.values(config.views).some((v) => v.static === true);
    const late = productionProblems(process.env, {
        ...(bindings.sessionStore ? { sessions: bindings.sessionStore } : {}),
        ...(bindings.rateLimiter ? { rateLimiter: bindings.rateLimiter } : {}),
        staticViews: hasStatic,
        ...(bindings.publicRateLimiter ? { publicRateLimiter: bindings.publicRateLimiter } : {}),
        ...(bindings.replayGuard ? { replayGuard: bindings.replayGuard } : {}),
        ...(bindings.revocations ? { revocations: bindings.revocations } : {}),
    });
    if (late.length)
        throw new HostStartError(late.join('; '));
    const revocations = bindings.revocations ?? createMemoryRevocationList((process.env['LUXEL_REVOKED_BUILDS'] ?? '').split(',').map((d) => d.trim()));
    const sessions = bindings.sessionStore ? storeSessions(bindings.sessionStore) : undefined;
    const resolver = bindings.resolveSession ?? sessions?.resolveSession;
    if (!resolver)
        throw new HostStartError('the bindings export neither resolveSession nor sessionStore');
    const resolveSession = resolver;
    const startSession = bindings.startSession ?? sessions?.startSession;
    for (const [id, surface] of Object.entries(config.surfaces ?? {})) {
        if (!bindings.surfaces?.[id])
            throw new Error(`surface "${id}": the bindings export no surfaces.${id}`);
        if (!surfaceAdapter || !contract[surface.contract])
            throw new Error(`surface "${id}": view "${surface.contract}" has no defineEvent/defineLoad handlers`);
    }
    /** Surfaces projected at run time, by view id (bounded: oldest first out). */
    const surfaces = new Map();
    const SURFACE_LIMIT = 256;
    for (const [id, variant] of Object.entries(config.variants)) {
        if (variant.projection !== 'slots')
            continue;
        for (const [viewId, view] of Object.entries(config.views)) {
            if (view.variants && !view.variants.includes(id))
                continue;
            if (view.manifest !== undefined && !app.projections.has(viewId))
                throw new Error(`variant "${id}" projects slots, but view "${viewId}" has no compiled slot template`);
        }
    }
    for (const view of allViews) {
        const declared = config.views[view.viewId];
        if (!declared?.manifest)
            throw new Error(`bindings expose view "${view.viewId}" that the config does not declare`);
        if (Boolean(declared.public) !== Boolean(view.public))
            throw new Error(`view "${view.viewId}": config and adapter disagree on "public"`);
    }
    // Files and redirects carry no script; each page gets its own CSP (renderBootPage).
    const headers = securityHeaders({ scripts: [] });
    const pageHeaders = (page) => securityHeaders({ scripts: page.scripts, styles: page.styles });
    const staticPages = await fillStaticPages(config, app, allViews);
    // Sprint 11 (H-PROVENANCE, ADR-048): in production, every byte the host is about to serve (and
    // every build file) must match the signed provenance; otherwise it does not start. The build
    // digest enters every view and form token (a token of another build fails its MAC) and is what a
    // revocation names.
    const servedFiles = servedHashes(app, staticPages);
    const digest = signed ? signed.digest : buildDigest(dir);
    if (signed) {
        const problems = checkServed(signed.provenance, servedFiles);
        if (problems.length)
            throw new HostStartError(`provenance: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? `; and ${problems.length - 5} more` : ''}`);
    }
    if ((await revocations.list()).includes(digest))
        throw new HostStartError(`this build is revoked (${digest.slice(0, 12)})`);
    let revoked = false;
    const pollMs = Number(process.env['LUXEL_REVOCATION_POLL_MS'] ?? 5_000);
    const revocationTimer = setInterval(() => {
        revocations.list().then((list) => {
            if (!revoked && list.includes(digest))
                jsonLogger('error', 'luxel.revoked', { build: digest.slice(0, 12) });
            revoked = revoked || list.includes(digest);
        }, () => { });
    }, pollMs);
    revocationTimer.unref();
    const gateway = createGateway({
        views: allViews,
        manifests: (viewId) => app.manifests.get(viewId)?.manifest,
        resolveSession,
        ...(startSession ? { startSession } : {}),
        ...(bindings.rateLimiter ? { rateLimiter: bindings.rateLimiter } : {}),
        ...(sessions ? { endSession: (session) => sessions.logout(session.id) } : {}),
        // Sprint 10: a handler signs a principal in; the framework rotates the session (no fixation).
        ...(sessions ? { signIn: async (previous, principal) => (await sessions.login(previous?.id || null, principal)).setCookie } : {}),
        // Sprint 11 (RT-1): a public, non-static view that names its identity gets the sign-in limits too.
        signInViews: (viewId) => (config.views[viewId]?.public === true && config.views[viewId]?.static !== true && config.views[viewId]?.identity ? { identity: config.views[viewId]?.identity, ...(config.views[viewId]?.accountLimit ? { accountLimit: config.views[viewId]?.accountLimit } : {}) } : undefined),
        staticViews: (viewId) => (config.views[viewId]?.static === true ? { ...(config.views[viewId]?.identity ? { identity: config.views[viewId]?.identity } : {}), ...(config.views[viewId]?.accountLimit ? { accountLimit: config.views[viewId]?.accountLimit } : {}) } : undefined),
        ...(bindings.replayGuard ? { replayGuard: bindings.replayGuard } : {}),
        ...(bindings.publicRateLimiter ? { publicRateLimiter: bindings.publicRateLimiter } : {}),
        ...(bindings.anonymousRateLimiter ? { anonymousRateLimiter: bindings.anonymousRateLimiter } : {}),
        ...(bindings.sessionStartLimiter ? { sessionStartLimiter: bindings.sessionStartLimiter } : {}),
        viewKeys,
        ...(bindings.surfaceStore ? { resolveView: (viewId, session) => loadStoredSurface(viewId, session.id).then(Boolean) } : {}),
        // Sprint 11 (red team RT-7): a surface projected for one session is used by that session only.
        mayUse: async (viewId, session) => Boolean(surfaces.get(viewId)?.owners.has(hashSessionId(session.id))) || (bindings.surfaceStore ? Boolean(await loadStoredSurface(viewId, session.id)) : false),
        // The build of a view is its manifest's content hash: a redeploy with a new manifest
        // invalidates the viewTokens issued for the old one (ADR-007).
        // Sprint 11 (ADR-048): and the build digest, so another build's tokens fail on this node.
        buildId: (viewId) => `${/\.([0-9a-f]{12})\.json$/.exec(app.manifests.get(viewId)?.url ?? surfaces.get(viewId)?.url ?? '')?.[1] ?? 'none'}.${digest.slice(0, 16)}`,
        ...(process.env['LUXEL_VIEW_TOKEN_TTL_MS'] ? { viewTokenTtlMs: Number(process.env['LUXEL_VIEW_TOKEN_TTL_MS']) } : {}),
        ...(process.env['LUXEL_GATEWAY_LOG'] === '0' ? { logger: () => { } } : { logger: jsonLogger }),
    });
    const sendServed = (req, res, file, cacheControl, fileHeaders = headers) => {
        const br = /\bbr\b/.test(String(req.headers['accept-encoding'] ?? ''));
        // Sprint 11 (red team RT-14): one entity tag per encoding (the Brotli bytes are another entity),
        // and Vary on the 304 too.
        const etag = br ? `${file.etag.slice(0, -1)}-br"` : file.etag;
        if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, { ...fileHeaders, ETag: etag, 'Cache-Control': cacheControl, Vary: 'Accept-Encoding' }).end();
            return;
        }
        const body = br ? file.br : file.body;
        res.writeHead(200, {
            ...fileHeaders,
            'Content-Type': file.type,
            'Cache-Control': cacheControl,
            ETag: etag,
            Vary: 'Accept-Encoding',
            'Content-Length': String(body.length),
            ...(br ? { 'Content-Encoding': 'br' } : {}),
        });
        res.end(req.method === 'HEAD' ? undefined : body);
    };
    const redirect = (res, location) => {
        res.writeHead(302, { ...headers, Location: location, 'Cache-Control': 'no-store', 'Content-Length': '0' }).end();
    };
    // Sprint 8 (cluster tests): LUXEL_ACCESS_LOG=1 prints one line per request (which node served what).
    const accessLog = process.env['LUXEL_ACCESS_LOG'] === '1';
    let draining = false;
    const server = createServer((req, res) => {
        // Sprint 9: while draining, answer what arrived and close the connection after it.
        if (draining)
            res.setHeader('Connection', 'close');
        if (accessLog)
            res.on('finish', () => process.stdout.write(`${JSON.stringify({ access: `${req.method} ${(req.url ?? '/').split('?')[0]}`, status: res.statusCode })}\n`));
        timing().request(res, () => handle(req, res));
    });
    const handle = (req, res) => {
        // Sprint 11 (ADR-048): a revoked build serves nothing (no page, no state, no event, no token);
        // /healthz says so too, so a balancer takes the node out.
        if (revoked) {
            res.writeHead(503, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('revoked');
            return;
        }
        if (handleTimingRequest(req, res))
            return;
        const path = (req.url ?? '/').split('?')[0] ?? '/';
        // Public files first: the gateway owns the rest of /_luxel/ (view state and events).
        const isRead = req.method === 'GET' || req.method === 'HEAD';
        const publicFile = isRead ? (app.moduleFiles.get(path) ?? app.assets.get(path)) : undefined;
        if (publicFile)
            return sendServed(req, res, publicFile, IMMUTABLE);
        // A surface's manifest: private (it was generated for this session), never cached.
        const surfaceManifest = isRead ? [...surfaces.values()].find((s) => s.url === path) : undefined;
        if (surfaceManifest) {
            void Promise.resolve(resolveSession(req.headers.cookie)).then((session) => {
                if (!session || !surfaceManifest.owners.has(hashSessionId(session.id))) {
                    res.writeHead(404, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('Not Found');
                    return;
                }
                sendDynamic(res, 200, surfaceManifest.body, TYPES['.json'], { ...headers, 'Cache-Control': 'no-store', Vary: 'Cookie' });
            });
            return;
        }
        // Sprint 8: a surface produced on another node, from the shared store (owner checked there).
        const storedManifest = isRead && bindings.surfaceStore ? /^\/_luxel\/m\/([a-z][a-z0-9-]{0,62})\.[0-9a-f]{12}\.json$/.exec(path) : null;
        if (storedManifest && !app.manifests.has(storedManifest[1])) {
            void (async () => {
                const session = await resolveSession(req.headers.cookie);
                const entry = session ? await loadStoredSurface(storedManifest[1], session.id) : null;
                if (!entry || entry.url !== path) {
                    res.writeHead(404, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('Not Found');
                    return;
                }
                sendDynamic(res, 200, entry.body, TYPES['.json'], { ...headers, 'Cache-Control': 'no-store', Vary: 'Cookie' });
            })().catch(() => {
                if (!res.headersSent)
                    res.writeHead(500, { ...headers, 'Cache-Control': 'no-store' }).end();
            });
            return;
        }
        if (gateway.handle(req, res))
            return;
        if (path === '/favicon.ico') {
            // No icon: answer "nothing" instead of a 404 that lands in the console as an error.
            res.writeHead(204, { ...headers, 'Cache-Control': 'public, max-age=86400' }).end();
            return;
        }
        if (path === '/healthz') {
            // No data: a word and a status. 503 while draining, so a balancer stops sending here.
            res.writeHead(draining ? 503 : 200, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end(draining ? 'draining' : 'ok');
            return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { ...headers, Allow: 'GET, HEAD', 'Content-Type': 'text/plain' }).end('Method Not Allowed');
            return;
        }
        if (path === '/')
            return redirect(res, config.home);
        const match = /^\/([a-z][a-z0-9-]{0,62})\/([a-z][a-z0-9-]{0,62})$/.exec(path);
        const variant = match?.[1];
        const viewId = match?.[2];
        const view = viewId ? config.views[viewId] : undefined;
        const surface = viewId && !view ? config.surfaces?.[viewId] : undefined;
        if (variant && viewId && surface && config.variants[variant]) {
            void surfacePage(req, res, viewId, variant, surface).catch((failure) => {
                jsonLogger('error', 'luxel.surface', { path, error: failure instanceof Error ? failure.message : String(failure) });
                if (!res.headersSent)
                    res.writeHead(500, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('Internal Server Error');
                else
                    res.end();
            });
            return;
        }
        if (!variant || !viewId || !view || !config.variants[variant] || (view.variants && !view.variants.includes(variant))) {
            res.writeHead(404, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('Not Found');
            return;
        }
        void route(req, res, path, viewId, variant, view).catch((failure) => {
            jsonLogger('error', 'luxel.page', { path, error: failure instanceof Error ? failure.message : String(failure) });
            if (!res.headersSent)
                res.writeHead(500, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('Internal Server Error');
            else
                res.end();
        });
    };
    /** A page request: the session once (it may live in PostgreSQL, Sprint 8), redirects, then the page. */
    async function route(req, res, _path, viewId, variant, view) {
        // Sprint 10 (ADR-046): a static view's page was filled once at start-up. No session is read or
        // opened, no cookie is set: the same bytes for everyone, cacheable as public (revalidated by ETag).
        const fixed = view.static ? staticPages.get(`${variant}/${viewId}`) : undefined;
        if (fixed)
            return sendServed(req, res, fixed.file, STATIC_CACHE, pageHeaders(fixed.page));
        const session = await resolveSession(req.headers.cookie);
        const signedIn = Boolean(session?.userId);
        if (!view.public && !signedIn)
            return redirect(res, `/${variant}/${view.loginView ?? 'login'}`);
        if (view.public && signedIn && view.whenAuthenticated)
            return redirect(res, `/${variant}/${view.whenAuthenticated}`);
        // Slot projection: fill each mounted view's template with this session's state. The page
        // carries user data: private, never stored, never shared between users.
        if (config.variants[variant]?.projection === 'slots')
            return fillPage(req, res, viewId, variant, view, session);
        const page = renderBootPage(app, config, viewId, variant);
        // The page is the same for everyone (no user data): revalidate, but do not vary by user.
        sendServed(req, res, served(Buffer.from(page.html), TYPES['.html']), 'no-cache', pageHeaders(page));
    }
    /**
     * A dynamic surface (ADR-017): the bindings produce untrusted JSON for this session; luxel check
     * refuses it unless it passes the grammar and the policies (nothing is projected or registered
     * then); otherwise it is projected to a manifest (path addressing), registered with the gateway
     * bound to its contract view's handlers, and served on a page the dynamic module projects.
     */
    /** Registers a projected surface with the gateway (once) and keeps its manifest for this node. */
    function registerSurface(s) {
        if (!surfaces.has(s.viewId)) {
            if (surfaces.size >= SURFACE_LIMIT) {
                const oldest = surfaces.keys().next().value;
                surfaces.delete(oldest);
                gateway.unregister(oldest);
            }
            gateway.register(surfaceAdapter({ viewId: s.viewId, contractView: s.contractView, zones: s.zones, manifest: s.manifest }), s.manifest);
        }
        const entry = surfaces.get(s.viewId) ?? { body: s.body, url: s.url, owners: new Set() };
        surfaces.set(s.viewId, entry);
        return entry;
    }
    /**
     * Sprint 8: a surface another node projected, from the shared store, if this session owns it. Its
     * manifest is checked again (core grammar, every extension grammar, its view id and URL hash)
     * before it is registered here.
     */
    async function loadStoredSurface(viewId, owner) {
        const local = surfaces.get(viewId);
        if (local?.owners.has(hashSessionId(owner)))
            return local;
        // Sprint 9: a shared store keeps the hash of the owning session, never its id.
        const stored = await bindings.surfaceStore?.get(viewId, hashSessionId(owner));
        if (!stored || !surfaceAdapter)
            return null;
        const body = Buffer.from(stored.body, 'utf8');
        if (stored.url !== `/_luxel/m/${viewId}.${sha(body, 'hex').slice(0, 12)}.json`)
            return null;
        const core = validateStaticManifest(JSON.parse(stored.body));
        const checked = core.ok ? validateExtensions(core.value, KNOWN_EXTENSIONS) : core;
        if (!checked.ok || checked.value.viewId !== viewId || !contract[stored.contractView])
            return null;
        const entry = registerSurface({ viewId, url: stored.url, body, contractView: stored.contractView, zones: stored.zones, manifest: checked.value });
        entry.owners.add(hashSessionId(owner));
        return entry;
    }
    async function surfacePage(req, res, surfaceId, variant, surface) {
        const session = await resolveSession(req.headers.cookie);
        const contractPublic = config.views[surface.contract]?.public === true;
        if (!session || (!session.userId && !contractPublic))
            return redirect(res, `/${variant}/${surface.loginView ?? 'login'}`);
        const produce = bindings.surfaces?.[surfaceId];
        const proposed = await produce({ id: session.id, userId: session.userId }, { params: new URL(req.url ?? '/', 'http://host').searchParams });
        const ctx = {
            contract: Object.fromEntries(Object.entries(contract).map(([id, v]) => [id, { paths: v.paths ?? {}, events: v.events }])),
            manifest: (id) => app.manifests.get(id)?.manifest,
            ...(config.policies ? { policies: config.policies } : {}),
        };
        const checked = checkSurface(proposed, ctx);
        if (!checked.ok || !checked.surface) {
            // Refused before projection: nothing is registered, nothing of the surface is sent.
            jsonLogger('warn', 'luxel.surface.refused', { surface: surfaceId, codes: [...new Set(checked.diagnostics.map((d) => d.code))].join(',') });
            res.writeHead(422, { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('Surface refused by policy.');
            return;
        }
        const projected = projectSurface(checked.surface, ctx, surface.style ?? {});
        const body = Buffer.from(JSON.stringify(projected.manifest));
        const url = `/_luxel/m/${projected.viewId}.${sha(body, 'hex').slice(0, 12)}.json`;
        const entry = registerSurface({ viewId: projected.viewId, url, body, contractView: checked.surface.contract, zones: projected.zones, manifest: projected.manifest });
        // Sprint 11 (red team RT-7): owners are kept as session hashes, never ids.
        entry.owners.add(hashSessionId(session.id));
        await bindings.surfaceStore?.put({ viewId: projected.viewId, url, body: body.toString('utf8'), contractView: checked.surface.contract, zones: projected.zones }, hashSessionId(session.id));
        const page = renderSurfacePage(app, config, surfaceId, variant, { id: projected.viewId, url, integrity: `sha256-${sha(body, 'base64')}`, manifest: projected.manifest });
        sendDynamic(res, 200, Buffer.from(page.html), TYPES['.html'], { ...pageHeaders(page), 'Cache-Control': 'no-store', Vary: 'Cookie' });
    }
    async function fillPage(req, res, viewId, variant, view, session) {
        const mounted = view.contexts ?? [viewId];
        // Authentication, the view's authorization and redirects: all decided before the first byte.
        const access = await gateway.pageSession(req.headers.cookie, mounted, session, clientAddress(req));
        if (!access)
            return redirect(res, `/${variant}/${view.loginView ?? 'login'}`);
        // Sprint 11 (red team RT-2): too many anonymous sessions started from this address.
        if ('limited' in access) {
            res.writeHead(429, { ...headers, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', 'Retry-After': String(Math.ceil(access.limited / 1000)) }).end('Too Many Requests');
            return;
        }
        if (streaming(view) && req.method !== 'HEAD')
            return streamPage(req, res, viewId, variant, mounted, access);
        const filled = new Map();
        for (const [index, id] of mounted.entries()) {
            const { projection } = app.projections.get(id);
            const { fill, ...state } = await gateway.viewState(access.session, id);
            filled.set(id, timing().span('projection', () => fillProjection(projection, state, access.session.csrfToken, index === 0 ? 'luxel-resume' : `luxel-resume-${index}`, fill)));
        }
        const page = timing().span('projection', () => renderBootPage(app, config, viewId, variant, filled));
        sendDynamic(res, 200, Buffer.from(page.html), TYPES['.html'], {
            ...pageHeaders(page),
            'Cache-Control': 'no-store',
            Vary: 'Cookie',
            ...(access.setCookie ? { 'Set-Cookie': access.setCookie } : {}),
        });
    }
    /** Early send (Sprint 8). Sprint 9: per view, off by default; LUXEL_STREAM=0|1 overrides (measurements). */
    const streaming = (view) => {
        const env = process.env['LUXEL_STREAM'];
        return env === undefined ? (view.stream ?? config.stream ?? false) : env === '1';
    };
    const shapes = new Map();
    const shapeOf = (viewId, variant, mounted) => {
        const key = `${variant}/${viewId}`;
        let shape = shapes.get(key);
        if (!shape) {
            shape = pageShape(app, config, viewId, variant, mounted);
            shapes.set(key, shape);
        }
        return shape;
    };
    /**
     * Early send (Sprint 8, Step 2; ADR-033). The session was validated and the view authorized by
     * the caller. Everything sent before the data query is public and the same for everyone (the
     * page's head with its critical CSS, up to the empty context element); the headers,
     * the CSP with its hashes included, are fixed before the first byte and depend on nothing the
     * data brings. The slots are completed in the SAME document when the data arrives (no script
     * inserts anything); the resume block and the runtime come last. A failure after the first byte
     * ends the document with the view's compiled, generic error state and is logged here.
     */
    async function streamPage(req, res, viewId, variant, mounted, access) {
        const shape = shapeOf(viewId, variant, mounted);
        const accepted = String(req.headers['accept-encoding'] ?? '').split(',').map((part) => part.trim().split(';')[0]);
        const encoding = accepted.includes('br') ? 'br' : accepted.includes('gzip') ? 'gzip' : null;
        res.writeHead(200, {
            ...pageHeaders(shape.page),
            'Content-Type': TYPES['.html'],
            'Cache-Control': 'no-store',
            Vary: encoding ? 'Cookie, Accept-Encoding' : 'Cookie',
            ...(encoding ? { 'Content-Encoding': encoding } : {}),
            ...(access.setCookie ? { 'Set-Cookie': access.setCookie } : {}),
        });
        // The lab's rule for dynamic bodies (Brotli 4 or gzip 6), as a stream flushed after the early part.
        const out = encoding === 'br' ? createBrotliCompress({ params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } }) : encoding === 'gzip' ? createGzip({ level: 6 }) : null;
        if (out) {
            out.on('data', (chunk) => res.write(chunk));
            out.on('end', () => res.end());
        }
        const write = (text) => (out ? out.write(text) : res.write(text));
        const end = () => (out ? out.end() : res.end());
        write(shape.early);
        if (out)
            out.flush(encoding === 'br' ? zlib.BROTLI_OPERATION_FLUSH : zlib.Z_SYNC_FLUSH);
        let late;
        try {
            const fills = [];
            for (const [index, id] of mounted.entries()) {
                const { projection } = app.projections.get(id);
                const { fill, ...state } = await gateway.viewState(access.session, id);
                const html = timing().span('projection', () => fillProjection(projection, state, access.session.csrfToken, index === 0 ? 'luxel-resume' : `luxel-resume-${index}`, fill));
                // The first view's static prefix already left with the early part.
                fills.push(index === 0 ? html.slice(shape.sent) : html);
            }
            late = shape.pieces.map((piece, i) => (i === 0 ? '' : `${fills[i - 1]}${piece}`)).join('');
        }
        catch (failure) {
            jsonLogger('error', 'luxel.page.stream', { path: req.url?.split('?')[0], error: failure instanceof Error ? failure.message : String(failure) });
            late = shape.errorTail;
        }
        write(late);
        end();
    }
    await new Promise((done) => (listenHost ? server.listen(port, listenHost, done) : server.listen(port, done)));
    const address = server.address();
    jsonLogger('info', 'luxel.start', {
        port: typeof address === 'object' && address ? address.port : port,
        env: process.env['LUXEL_ENV'] ?? 'development',
        sessions: bindings.sessionStore?.kind ?? 'bindings',
        rateLimiter: bindings.rateLimiter?.kind ?? 'memory',
        nodes: Number(process.env['LUXEL_NODES'] ?? 1),
        viewKeys: viewKeys.map((k) => k.kid).join(','),
        build: digest.slice(0, 12),
        revocations: revocations.kind,
    });
    /** Stops accepting, lets requests in flight finish (up to graceMs), then closes the rest. */
    const stop = (graceMs) => new Promise((done) => {
        const force = setTimeout(() => server.closeAllConnections(), graceMs);
        force.unref();
        server.close(() => {
            clearTimeout(force);
            void Promise.resolve(bindings.sessionStore?.close?.()).finally(() => done());
        });
        // Keep-alive connections with no request in flight are closed now; busy ones after their answer.
        server.closeIdleConnections();
    });
    return {
        close: () => new Promise((done) => {
            clearInterval(revocationTimer);
            server.closeAllConnections();
            server.close(() => done());
        }),
        async shutdown(graceMs = Number(process.env['LUXEL_SHUTDOWN_GRACE_MS'] ?? 10_000), delayMs = Number(process.env['LUXEL_SHUTDOWN_DELAY_MS'] ?? 0)) {
            draining = true;
            clearInterval(revocationTimer);
            jsonLogger('info', 'luxel.shutdown', { graceMs, delayMs });
            // Sprint 9 (H-RESTART): keep serving for `delayMs` with /healthz at 503 (and every answer with
            // Connection: close), so the balancer's health check takes this node out BEFORE it stops
            // accepting: a rolling deploy fails no request.
            if (delayMs > 0)
                await new Promise((d) => setTimeout(d, delayMs));
            await stop(graceMs);
        },
        port: typeof address === 'object' && address ? address.port : port,
    };
}
//# sourceMappingURL=host.js.map