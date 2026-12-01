import type { IncomingMessage, ServerResponse } from 'node:http';
import { type ErrorCode, type PayloadValue, type Recovery, type SourceOp, type StaticManifest, type ZoneState } from '@luxel/protocol';
import { type Logger, type RateLimitOptions, type RateLimiter, type ReplayGuard } from './support.js';
import { type ViewKey } from './view-token.js';
import type { SessionPrincipal } from './session-store.js';
import type { TextValue, WireView } from '@luxel/protocol';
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
/** Sprint 11 (ADR-049): the longest an attempt waits for its account's next slot (accountLimit "delay"). */
export declare const ACCOUNT_DELAY_MAX_MS = 6000;
export interface ViewEvent {
    event: string;
    /** Sprint 11 (ADR-049): the account's login limit is spent and the view's accountLimit is "handler". */
    throttled?: true;
    /** 0.9 (ADR-050): absent for a read (no effect, no idempotency); present for every write. */
    eventId?: string;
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
    /**
     * Sprint 10: sign this principal in. The framework opens a NEW session (new id, new CSRF
     * token), drops the one the request carried (no fixation) and sets the cookie; a handler never
     * touches cookies. Needs `GatewayOptions.signIn`.
     */
    signIn?: SessionPrincipal;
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
    /**
     * Sprint 11 (red team RT-7): whether this session may use a view registered at run time (a dynamic
     * surface is projected for one session). A view this refuses is answered as not found.
     */
    mayUse?: (viewId: string, session: GatewaySession) => boolean | Promise<boolean>;
    rateLimit?: RateLimitOptions;
    /** Sprint 9 (ADR-040): a rate limiter (shared across nodes, or not); default in memory from `rateLimit`. */
    rateLimiter?: RateLimiter;
    /** Sprint 9 (logout): ends a session in the store and returns the Set-Cookie that clears it. */
    endSession?: (session: GatewaySession) => Promise<string>;
    /** Sprint 10: opens a new session for a principal, dropping `previous`; returns its Set-Cookie. */
    signIn?: (previous: GatewaySession | null, principal: SessionPrincipal) => Promise<string>;
    /**
     * Sprint 10 (ADR-046): the static public views (served the same to everyone, no session before
     * login), with the input that names the account for the login rate limit.
     */
    staticViews?: (viewId: string) => {
        identity?: string;
        accountLimit?: 'refuse' | 'delay' | 'handler';
    } | undefined;
    /**
     * Sprint 11 (red team RT-1): the sign-in views that are not static (a public view with an
     * `identity`): their events from anonymous sessions get the same per-account limit as a static
     * form, with its `accountLimit`.
     */
    signInViews?: (viewId: string) => {
        identity?: string;
        accountLimit?: 'refuse' | 'delay' | 'handler';
    } | undefined;
    /**
     * Sprint 11 (RT-1): events from anonymous sessions on public views (a sign-in form), per client
     * address (IPv6 per /64). Default in memory: a burst of 30, then one per second.
     */
    anonymousRateLimiter?: RateLimiter;
    /**
     * Sprint 11 (RT-2): anonymous sessions started per client address. Default in memory: a burst of
     * 600, then 10 per second (a flood of visits cannot fill the session store).
     */
    sessionStartLimiter?: RateLimiter;
    /** Lifetime of a static view's form token. Default 120 000 ms (it is asked for right before a send). */
    formTokenTtlMs?: number;
    /** Spends each form token once. Default in memory (one node); several nodes need a shared one. */
    replayGuard?: ReplayGuard;
    /**
     * The login rate limit of static views: one bucket per client address and one per account (the
     * `identity` input). Default in memory, 10 attempts then one every 6 s; several nodes need a
     * shared one.
     */
    publicRateLimiter?: RateLimiter;
    logger?: Logger;
    now?: () => number;
}
/**
 * Sprint 10 (ADR-046): what a static view's load and handlers see when the request has no session.
 * No id, no user, no CSRF token: nothing to fix, steal or store.
 */
export declare const STATIC_SESSION: GatewaySession;
export declare function createGateway(options: GatewayOptions): {
    /** A view generated at run time (a dynamic surface, checked by luxel check before this). */
    register(adapter: ViewAdapter, manifest: StaticManifest): void;
    unregister(viewId: string): void;
    /**
     * For a host that fills pages (slot projection): the session of a page request, starting an
     * anonymous one when every view of the page is public. null when the page cannot be shown.
     */
    pageSession(cookieHeader: string | undefined, viewIds: readonly string[], resolved?: GatewaySession | null, address?: string): Promise<{
        session: GatewaySession;
        setCookie?: string;
    } | {
        limited: number;
    } | null>;
    /**
     * The DynamicState of one view for a session, with a fresh viewToken (same checks as GET
     * /_luxel/view), and (Sprint 7) the fill data only the page shows.
     */
    viewState(session: GatewaySession, viewId: string): Promise<import("@luxel/protocol").DynamicState & {
        fill?: FillData;
    }>;
    /** Handles /_luxel/* and returns true; any other path returns false untouched. */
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