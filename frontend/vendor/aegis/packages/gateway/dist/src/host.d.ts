import { type Capability, type StaticManifest } from '@aegis/protocol';
import { type RuntimeLayout, type SurfaceContractView, type SurfaceStyle, type Policies } from '@aegis/check';
import { type EventStore, type ScopeFn, type ServerViewAdapter, type ServerViewContract } from '@aegis/server';
import { type SessionResolver, type SessionStarter, type ViewAdapter } from './gateway.js';
import { type CompiledProjection } from './projector.js';
import { type SessionStore } from './session-store.js';
import { type RateLimiter } from './support.js';
export interface HostConfig {
    /**
     * Server-side module exporting `resolveSession`, `startSession?`, hand-written `views`
     * (ViewAdapter[]) and, for handlers written with defineEvent, `eventStore` and `formatMoney`.
     */
    bindings: string;
    /** The handlers bundled by aegis build (defineEvent, defineLoad; ADR-018). */
    events?: string;
    /** Package name (or path) of the runtime; must ship dist/runtime-manifest.json. */
    runtime: string;
    /** Public assets: logical name → file. Manifests refer to them as "asset:<name>". */
    assets: Record<string, string>;
    /**
     * A view has a manifest; a composite page has `contexts` instead: the views it
     * mounts side by side, each as its own context (H-MULTICONTEXT).
     */
    views: Record<string, HostView>;
    /** URL prefix → renderer settings, written into the boot page's context element. */
    variants: Record<string, HostVariant>;
    home: string;
    /** Stylesheets linked from every boot page (asset names). */
    styles?: string[];
    /** Runtime transport timeout per request, in ms (default: the runtime's, 15 000). */
    transportTimeoutMs?: number;
    /**
     * Boot path (ADR-008), for pages the runtime renders (Visual, Pure): preload each manifest and
     * each view's state, so they load in parallel with the runtime. Filled pages (slot projection)
     * never preload anything at high priority (Sprint 6). AEGIS_BOOT_PRELOAD=0|1 overrides it.
     */
    preload?: boolean;
    /**
     * Per-view CSS of filled pages (ADR-015): `inline` writes it in a <style> (allowed by its hash),
     * `link` serves it as one hashed file, `auto` (default) inlines it when it is at most
     * `inlineLimit` bytes (default 4096: Astro's `inlineStylesheets: "auto"` rule).
     * AEGIS_CSS=inline|link|auto overrides the mode (informative measurements).
     */
    css?: {
        mode?: 'auto' | 'inline' | 'link';
        inlineLimit?: number;
    };
    /** Verifiable policies (aegis check, ADR-020); the host applies them to dynamic surfaces. */
    policies?: Policies;
    surfaces?: Record<string, HostSurface>;
    /** Sprint 7: the app's language and currency (aegis-host formats money, dates and quantities). */
    locale?: {
        lang: string;
        currency: string;
    };
    /**
     * Early send of filled pages (Sprint 8, ADR-033). Sprint 9 (Gate 2, ADR-041): OFF by default, and
     * per view (`HostView.stream`); this is the app-wide default. When on, once the session is
     * validated the host sends the headers and the head (critical CSS) BEFORE the data query and
     * completes the same document when the data arrives; a failure after the first byte ends the
     * page with the generic error state (status 200). When off, a failure answers 500.
     * AEGIS_STREAM=0|1 overrides every view (measurements).
     */
    stream?: boolean;
}
export interface HostVariant {
    renderer: string;
    profile?: string;
    /** "slots": pages are the compiled templates with their slots filled per request (decision 14). */
    projection?: 'slots';
}
export interface HostView {
    manifest?: string;
    contexts?: string[];
    page: string;
    public?: boolean;
    whenAuthenticated?: string;
    loginView?: string;
    /** Extra stylesheets (asset names) for this page only. */
    styles?: string[];
    /** The page's own CSS for filled pages (an asset name; ADR-015). */
    css?: string;
    /**
     * Sprint 8 (ADR-034): the first-paint part of `css` when `css` is above the inline limit (an asset
     * name). It is inlined; the whole `css` is then loaded without blocking the paint.
     */
    criticalCss?: string;
    /** Sprint 7: the page's language (its `lang`; the host formats this view's values in it). */
    lang?: string;
    /** Sprint 7: the contract view whose handlers this view runs (the same view in another language). */
    contract?: string;
    /** Sprint 7: the variants that serve this view (default: all). Others answer 404. */
    variants?: string[];
    /** Sprint 9: early send for this view's page (default: the app's `stream`, itself off). */
    stream?: boolean;
}
/** A dynamic surface (ADR-017): the bindings produce it per request; aegis check gates it. */
export interface HostSurface {
    contract: string;
    page: string;
    loginView?: string;
    style?: SurfaceStyle;
}
export interface Bindings {
    /** Optional when `sessionStore` is given (the host then reads the `__Host-` cookie itself). */
    resolveSession?: SessionResolver;
    startSession?: SessionStarter;
    /**
     * Sprint 9 (ADR-039): where sessions live (memory, @aegis/postgres, delegated to the app's
     * backend). Gives the host logout (`endSession`) and the production checks.
     */
    sessionStore?: SessionStore;
    /** Sprint 9 (ADR-040): the gateway's rate limiter; a shared one makes the limit global. */
    rateLimiter?: RateLimiter;
    views?: ViewAdapter[];
    /** Dynamic surfaces (ADR-017): per request, untrusted JSON (e.g. from an agent). */
    surfaces?: Record<string, (session: {
        id: string;
        userId: string | null;
    }, request: {
        params: URLSearchParams;
    }) => Promise<unknown>>;
    /** For defineEvent handlers: the app's EventStore and money formatter (@aegis/server). */
    eventStore?: EventStore<unknown>;
    formatMoney?: (cents: number) => string;
    /** Sprint 7: the scope function of each resource kind the contract's refs name (object authorization). */
    scopes?: Record<string, ScopeFn<unknown>>;
    /**
     * Sprint 8 (several nodes, ADR-035): where projected dynamic surfaces are kept so any node can
     * serve their manifest and events. Without it a surface lives in the node that produced it.
     */
    surfaceStore?: SurfaceStore;
}
/** A dynamic surface as one node projected it (aegis check passed there), for the other nodes. */
export interface StoredSurface {
    viewId: string;
    url: string;
    body: string;
    contractView: string;
    zones: ServerViewContract['zones'];
}
export interface SurfaceStore {
    /** Keeps the surface and adds `owner` (a session id) to the sessions it belongs to. */
    put(entry: StoredSurface, owner: string): Promise<void>;
    /** The surface, if `owner` is one of its sessions; otherwise null. */
    get(viewId: string, owner: string): Promise<StoredSurface | null>;
}
interface Served {
    body: Buffer;
    br: Buffer;
    type: string;
    etag: string;
}
/** Throws on anything unexpected: a host that cannot validate its app must not start. */
export declare function readHostConfig(path: string): {
    config: HostConfig;
    dir: string;
};
/** A universal runtime module as the host serves it. */
export interface HostModule {
    name: string;
    url: string;
    integrity: string;
    provides: Capability[];
}
export interface BuiltApp {
    /** Every runtime module, by name; their files are served under /_aegis/r/. */
    modules: Map<string, HostModule>;
    layout: RuntimeLayout;
    moduleFiles: Map<string, Served>;
    assets: Map<string, Served>;
    assetUrls: Map<string, string>;
    /** `integrity`: the SRI of the exact bytes served (the runtime fetches the manifest with it). */
    manifests: Map<string, {
        url: string;
        integrity: string;
        manifest: StaticManifest;
    }>;
    pages: Map<string, string>;
    /** Views compiled for slot projection: template split at its slots, and the slot map's URL. */
    projections: Map<string, {
        projection: CompiledProjection;
        mapUrl: string;
    }>;
}
/** Everything public, hashed and validated. Pure: reads files, starts nothing. */
export declare function buildApp(config: HostConfig, dir: string): BuiltApp;
export interface RenderedPage {
    html: string;
    /** The page's own CSP inputs: module and import map hashes, inline CSS hash. */
    scripts: string[];
    styles: string[];
}
/**
 * Fills a page shell's placeholders: {{aegis:styles}} (head), {{aegis:context}} (content),
 * {{aegis:runtime}} (end of body). `filled` (slot projection): each mounted view's filled
 * template and resume block, written inside its context element; then the page carries what the
 * first paint needs (content, per-view CSS) before anything else.
 */
export declare function renderBootPage(app: BuiltApp, config: HostConfig, viewId: string, variant: string, filled?: ReadonlyMap<string, string>): RenderedPage;
/**
 * The page of a dynamic surface: one context, a page the server did not fill (the dynamic module
 * projects it from the manifest), the app's global stylesheets.
 */
export declare function renderSurfacePage(app: BuiltApp, config: HostConfig, surfaceId: string, variant: string, entry: {
    id: string;
    url: string;
    integrity: string;
    manifest: StaticManifest;
}): RenderedPage;
/**
 * Sprint 8 (early send, ADR-033): what of a filled page does not depend on the data, computed once
 * per view and variant. `early` is the page up to its content (head, critical CSS, the empty context
 * element); `pieces` are the page's static parts around each view's fill;
 * `sent` is how much of the first view's fill already left with `early`; `errorTail` closes what is
 * open at the cut and writes the view's compiled, generic error state (its "unexpected" message,
 * in the view's error class) instead of the rest: no detail, no resume block, no runtime.
 */
export interface PageShape {
    page: RenderedPage;
    early: string;
    pieces: string[];
    sent: number;
    errorTail: string;
}
export declare function pageShape(app: BuiltApp, config: HostConfig, viewId: string, variant: string, mounted: string[]): PageShape;
/**
 * The views a host serves: the bindings' hand-written adapters plus, for handlers written with
 * defineEvent/defineLoad (ADR-018), the adapters @aegis/server builds with the framework's
 * idempotency, transaction, version control and authorization. Shared with the security tests.
 */
export declare function loadViews(config: HostConfig, dir: string, app: BuiltApp): Promise<{
    bindings: Bindings;
    views: ViewAdapter[];
    contract: Record<string, ServerViewContract & {
        paths?: SurfaceContractView['paths'];
    }>;
    surface?: (spec: {
        viewId: string;
        contractView: string;
        zones: ServerViewContract['zones'];
        manifest: StaticManifest;
    }) => ServerViewAdapter;
}>;
/**
 * Sprint 9 (H-PROD-CONFIG, ADR-040): a host that cannot run safely refuses to start. The message
 * names what is wrong and never a value (no secret, no URL, no key).
 */
export declare class HostStartError extends Error {
}
/** Everything that keeps a host from starting in production, without any value in the text. */
export declare function productionProblems(env: NodeJS.ProcessEnv, stores: {
    sessions?: SessionStore;
    rateLimiter?: RateLimiter;
}): string[];
export interface RunningHost {
    port: number;
    /** Stops at once (tests). */
    close: () => Promise<void>;
    /**
     * Graceful stop: /healthz answers 503, no new connection is accepted, requests in flight finish
     * (up to `graceMs`), then the remaining connections are closed.
     */
    shutdown: (graceMs?: number, delayMs?: number) => Promise<void>;
}
export declare function startHost(configPath: string, port: number): Promise<RunningHost>;
export {};
//# sourceMappingURL=host.d.ts.map