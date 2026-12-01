import { type Capability, type StaticManifest } from '@luxel/protocol';
import { type RuntimeLayout, type SurfaceContractView, type SurfaceStyle, type Policies } from '@luxel/check';
import { type EventStore, type ScopeFn, type ServerViewAdapter, type ServerViewContract } from '@luxel/server';
import { type SessionResolver, type SessionStarter, type ViewAdapter } from './gateway.js';
import { type CompiledProjection } from './projector.js';
import { type SessionStore } from './session-store.js';
import { type RateLimiter, type ReplayGuard, type RevocationList } from './support.js';
export interface HostConfig {
    /**
     * Server-side module exporting `resolveSession`, `startSession?`, hand-written `views`
     * (ViewAdapter[]) and, for handlers written with defineEvent, `eventStore` and `formatMoney`.
     */
    bindings: string;
    /** The handlers bundled by luxel build (defineEvent, defineLoad; ADR-018). */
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
     * never preload anything at high priority (Sprint 6). LUXEL_BOOT_PRELOAD=0|1 overrides it.
     */
    preload?: boolean;
    /**
     * Per-view CSS of filled pages (ADR-015): `inline` writes it in a <style> (allowed by its hash),
     * `link` serves it as one hashed file, `auto` (default) inlines it when it is at most
     * `inlineLimit` bytes (default 4096: Astro's `inlineStylesheets: "auto"` rule).
     * LUXEL_CSS=inline|link|auto overrides the mode (informative measurements).
     */
    css?: {
        mode?: 'auto' | 'inline' | 'link';
        inlineLimit?: number;
    };
    /** Verifiable policies (luxel check, ADR-020); the host applies them to dynamic surfaces. */
    policies?: Policies;
    surfaces?: Record<string, HostSurface>;
    /** Sprint 7: the app's language and currency (luxel-host formats money, dates and quantities). */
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
     * LUXEL_STREAM=0|1 overrides every view (measurements).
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
    /** Sprint 10 (ADR-046): a public view with no user data, served as one static page for everyone. */
    static?: boolean;
    /** Sprint 10: the input that names the account (the login rate limit per account). */
    identity?: string;
    /** Sprint 11 (ADR-049): refuse (default), delay or handler, when the per-account limit is spent. */
    accountLimit?: 'refuse' | 'delay' | 'handler';
}
/** A dynamic surface (ADR-017): the bindings produce it per request; luxel check gates it. */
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
     * Sprint 9 (ADR-039): where sessions live (memory, @luxel/postgres, delegated to the app's
     * backend). Gives the host logout (`endSession`) and the production checks.
     */
    sessionStore?: SessionStore;
    /** Sprint 9 (ADR-040): the gateway's rate limiter; a shared one makes the limit global. */
    rateLimiter?: RateLimiter;
    /**
     * Sprint 10 (ADR-046): the login rate limit of static views (per client address and per
     * account). Default in memory: 10 attempts, then one every 6 s. Several nodes need a shared one.
     */
    publicRateLimiter?: RateLimiter;
    /** Sprint 10: spends each static form token once. Default in memory; several nodes need a shared one. */
    replayGuard?: ReplayGuard;
    /** Sprint 11 (red team RT-1): events of anonymous sessions on public views, per address. Default: 30, then 1 per second. */
    anonymousRateLimiter?: RateLimiter;
    /** Sprint 11 (red team RT-2): anonymous sessions started per address. Default: 600, then 10 per second. */
    sessionStartLimiter?: RateLimiter;
    views?: ViewAdapter[];
    /** Dynamic surfaces (ADR-017): per request, untrusted JSON (e.g. from an agent). */
    surfaces?: Record<string, (session: {
        id: string;
        userId: string | null;
    }, request: {
        params: URLSearchParams;
    }) => Promise<unknown>>;
    /** For defineEvent handlers: the app's EventStore and money formatter (@luxel/server). */
    eventStore?: EventStore<unknown>;
    formatMoney?: (cents: number) => string;
    /** Sprint 7: the scope function of each resource kind the contract's refs name (object authorization). */
    scopes?: Record<string, ScopeFn<unknown>>;
    /**
     * Sprint 8 (several nodes, ADR-035): where projected dynamic surfaces are kept so any node can
     * serve their manifest and events. Without it a surface lives in the node that produced it.
     */
    surfaceStore?: SurfaceStore;
    /**
     * Sprint 11 (ADR-048): revoked builds. Default in memory (with LUXEL_REVOKED_BUILDS); several
     * nodes need a shared one (@luxel/postgres createPgRevocationList) so a revocation reaches all.
     */
    revocations?: RevocationList;
}
/** A dynamic surface as one node projected it (luxel check passed there), for the other nodes. */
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
    /** Every runtime module, by name; their files are served under /_luxel/r/. */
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
 * Fills a page shell's placeholders: {{luxel:styles}} (head), {{luxel:context}} (content),
 * {{luxel:runtime}} (end of body). `filled` (slot projection): each mounted view's filled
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
 * defineEvent/defineLoad (ADR-018), the adapters @luxel/server builds with the framework's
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
/**
 * Sprint 10 (ADR-046): static views, filled once per slots variant with a state read without a
 * session, a placeholder view token no gateway accepts and no CSRF token (the runtime then asks for
 * a form token before each send). Sprint 11: exported, so `luxel sign` hashes the very pages the
 * host will serve (ADR-048); a load that returns something else at start-up stops the host.
 */
export declare function fillStaticPages(config: HostConfig, app: BuiltApp, views: readonly ViewAdapter[]): Promise<Map<string, {
    file: Served;
    page: RenderedPage;
}>>;
/**
 * Sprint 11 (ADR-048): the sha256 of every byte the host serves as a public file: runtime modules,
 * assets (templates, slot maps, stylesheets), manifests as served, and the static pages
 * (`static:<variant>/<view>`). Filled private pages are not artifacts (their template is).
 */
export declare function servedHashes(app: BuiltApp, staticPages: ReadonlyMap<string, {
    file: Served;
}>): Record<string, string>;
/** Everything that keeps a host from starting in production, without any value in the text. */
export declare function productionProblems(env: NodeJS.ProcessEnv, stores: {
    sessions?: SessionStore;
    rateLimiter?: RateLimiter;
    staticViews?: boolean;
    publicRateLimiter?: RateLimiter;
    replayGuard?: ReplayGuard;
    revocations?: RevocationList;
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
/**
 * `listenHost`: the address to listen on (default: every interface, as a server behind a proxy needs).
 * Sprint 11: `luxel dev` passes 127.0.0.1 (a development host is never reachable from the network).
 */
export declare function startHost(configPath: string, port: number, listenHost?: string): Promise<RunningHost>;
export {};
//# sourceMappingURL=host.d.ts.map