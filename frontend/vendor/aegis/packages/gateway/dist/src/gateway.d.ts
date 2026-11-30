import type { IncomingMessage, ServerResponse } from 'node:http';
import { type ErrorCode, type PayloadValue, type Recovery, type SourceOp, type StaticManifest, type ZoneState } from '@aegis/protocol';
import { type Logger, type RateLimitOptions, type RateLimiter } from './support.js';
import { type ViewKey } from './view-token.js';
import type { TextValue, WireView } from '@aegis/protocol';
/** What the decoder needs from a manifest. */
export declare const wireView: (manifest: StaticManifest) => WireView;
export interface GatewaySession {
    /** Opaque session id (from the HttpOnly cookie). Never logged in full, never in a token. */
    id: string;
    /** null for an anonymous session (only public views accept it). */
    userId: string | null;
    csrfToken: string;
    /** Sprint 7: the roles the session holds (the contract's event policies name them). */
    roles?: readonly string[];
}
/**
 * Resolves the Cookie header to a live session (anonymous or authenticated), or null. Sprint 8: it
 * may answer with a promise (sessions in PostgreSQL, for several nodes; ADR-035).
 */
export type SessionResolver = (cookieHeader: string | undefined) => GatewaySession | null | Promise<GatewaySession | null>;
/** Starts an anonymous session for a public view; returns it with its Set-Cookie value (or a promise of it). */
export type SessionStarter = () => {
    session: GatewaySession;
    setCookie: string;
} | Promise<{
    session: GatewaySession;
    setCookie: string;
}>;
export interface ViewEvent {
    event: string;
    eventId: string;
    stateVersion: number;
    payload: Record<string, PayloadValue>;
    /** The event's parameter (0.4): an item key, grammar-checked; the adapter checks it exists. */
    param?: string;
}
export type ViewEventResult = {
    ok: true;
    /** 0.7: the view's version after the answer, derived from its resources (no "+1"). */
    stateVersion: number;
    /** Zone-level changes; a text may be a compiled message ([index, ...args], 0.6). */
    ops: SourceOp[];
    replayed: boolean;
    /** Ask the client to load another view (a viewId). */
    navigate?: string;
    /** Cookies the adapter must set (e.g. a rotated session after login). */
    setCookies?: string[];
    /**
     * Sprint 9 (logout): end this session in the session store (every node) and clear its cookie,
     * after the answer is decided. Needs `GatewayOptions.endSession`.
     */
    endSession?: true;
} | {
    ok: false;
    code: ErrorCode;
    message: TextValue;
    recovery: Recovery;
    stateVersion?: number;
};
/** Sprint 7: what only the filled page shows (e.g. the options every row select lists). */
export type FillData = Record<string, {
    options: {
        key: string;
        text: string;
    }[];
}>;
export interface ViewAdapter {
    viewId: string;
    /** A public view accepts anonymous sessions (e.g. login). Default: authenticated only. */
    public?: boolean;
    load(session: GatewaySession): Promise<{
        stateVersion: number;
        zones: Record<string, ZoneState>;
        fill?: FillData;
    }>;
    handleEvent(session: GatewaySession, event: ViewEvent): Promise<ViewEventResult>;
}
export interface GatewayOptions {
    views: readonly ViewAdapter[];
    /**
     * 0.6: the manifest of each view (event and field indices, the address table, message
     * templates). The host passes the validated manifests; views registered at run time (dynamic
     * surfaces) are added with `register`.
     */
    manifests: (viewId: string) => StaticManifest | undefined;
    resolveSession: SessionResolver;
    /** Needed only if a view is public. */
    startSession?: SessionStarter;
    /** First key signs view tokens; all verify (rotation). See parseViewKeys. */
    viewKeys: readonly ViewKey[];
    viewTokenTtlMs?: number;
    /**
     * The build of each view (e.g. its manifest hash), bound into the viewToken: tokens issued for
     * an older build stop verifying after a redeploy (TOKEN_INVALID → refresh). Default "dev".
     */
    buildId?: (viewId: string) => string;
    maxEventBytes?: number;
    /**
     * Sprint 8 (several nodes): a view this gateway does not know yet may be registered on demand
     * (a dynamic surface produced on another node, read from a shared store). Answers whether it was.
     */
    resolveView?: (viewId: string, session: GatewaySession) => Promise<boolean>;
    rateLimit?: RateLimitOptions;
    /** Sprint 9 (ADR-040): a rate limiter (shared across nodes, or not); default in memory from `rateLimit`. */
    rateLimiter?: RateLimiter;
    /** Sprint 9 (logout): ends a session in the store and returns the Set-Cookie that clears it. */
    endSession?: (session: GatewaySession) => Promise<string>;
    logger?: Logger;
    now?: () => number;
}
export declare function createGateway(options: GatewayOptions): {
    /** A view generated at run time (a dynamic surface, checked by aegis check before this). */
    register(adapter: ViewAdapter, manifest: StaticManifest): void;
    unregister(viewId: string): void;
    /**
     * For a host that fills pages (slot projection): the session of a page request, starting an
     * anonymous one when every view of the page is public. null when the page cannot be shown.
     */
    pageSession(cookieHeader: string | undefined, viewIds: readonly string[], resolved?: GatewaySession | null): Promise<{
        session: GatewaySession;
        setCookie?: string;
    } | null>;
    /**
     * The DynamicState of one view for a session, with a fresh viewToken (same checks as GET
     * /_aegis/view), and (Sprint 7) the fill data only the page shows.
     */
    viewState(session: GatewaySession, viewId: string): Promise<import("@aegis/protocol").DynamicState & {
        fill?: FillData;
    }>;
    /** Handles /_aegis/* and returns true; any other path returns false untouched. */
    handle(req: IncomingMessage, res: ServerResponse): boolean;
};
/**
 * Fetch Metadata (Sprint 7, SEC-S7), in addition to Origin and CSRF. When a browser sends these
 * headers, an event must come from a same-origin script (`Sec-Fetch-Site: same-origin`, mode
 * `cors` or `same-origin`, destination `empty`), and so must a state read. A request without them
 * (a non-browser client, an old browser) is left to the Origin and CSRF checks.
 */
export declare function fetchMetadataAllows(req: IncomingMessage, event: boolean): boolean;
//# sourceMappingURL=gateway.d.ts.map