export interface SessionPrincipal {
    userId: string;
    roles?: readonly string[];
    /** Shown by the app (e.g. "Valeria Quispe"); never a secret. */
    displayName?: string;
}
export interface SessionRecord {
    /** The id in clear: only in this request's memory and in the cookie. */
    id: string;
    principal: SessionPrincipal | null;
    csrfToken: string;
    createdAt: number;
    expiresAt: number;
}
export interface SessionStore {
    /** "memory" | "postgres" | "delegated" | another adapter's name (logged at start-up). */
    readonly kind: string;
    /** True when every node sees the same sessions (required to run several nodes). */
    readonly shared: boolean;
    /** The live session with this id, or null (unknown, expired, logged out or revoked). */
    resolve(id: string): Promise<SessionRecord | null>;
    createAnonymous(): Promise<SessionRecord>;
    /** Login: drops `previousId` (if any) and opens a new session (new id, new CSRF token). */
    rotate(previousId: string | null, principal: SessionPrincipal): Promise<SessionRecord>;
    /** Ends this session everywhere. */
    logout(id: string): Promise<void>;
    /** Ends every session of a user everywhere (an administrator's revocation). Returns how many. */
    revokeUser(userId: string): Promise<number>;
    /** Deletes expired sessions. Returns how many. */
    purgeExpired(now?: number): Promise<number>;
    /** Releases what the adapter holds (timers, pools it owns). */
    close?(): Promise<void>;
}
export interface SessionLifetimes {
    anonymousMs: number;
    authenticatedMs: number;
}
export declare const DEFAULT_LIFETIMES: Readonly<SessionLifetimes>;
/** `__Host-`: Secure, Path=/, no Domain — the browser enforces all three. */
export declare const SESSION_COOKIE = "__Host-luxel_session";
export declare const newSessionId: () => string;
/** What a store keeps instead of the id (and the key of everything about it). */
export declare const hashSessionId: (id: string) => string;
/** The session's CSRF token: derived, so no store keeps it; changes with the id. */
export declare const csrfFor: (id: string) => string;
export declare const isSessionId: (value: string) => boolean;
export declare function csrfMatches(record: Pick<SessionRecord, 'csrfToken'>, token: unknown): boolean;
/** The session id the Cookie header names, or null (only a well-formed id is returned). */
export declare function readSessionCookie(header: string | undefined | null, name?: string): string | null;
export declare function sessionSetCookie(record: Pick<SessionRecord, 'id' | 'expiresAt'>, now?: number, name?: string): string;
export declare const clearedSessionCookie: (name?: string) => string;
/** The record a store returns for an id and what it keeps about it. */
export declare function sessionRecord(id: string, kept: {
    principal: SessionPrincipal | null;
    createdAt: number;
    expiresAt: number;
}): SessionRecord;
export interface MemorySessionStoreOptions {
    lifetimes?: Partial<SessionLifetimes>;
    /** Live sessions kept at most; the oldest is dropped beyond it. Default 50 000. */
    maxSessions?: number;
    /** Sprint 11 (RT-2): the most anonymous sessions kept (default: half of maxSessions); they evict only each other. */
    maxAnonymousSessions?: number;
    now?: () => number;
    /** Where rows live (tests pass one to look inside: keys are hashes, never ids). */
    map?: Map<string, {
        principal: SessionPrincipal | null;
        createdAt: number;
        expiresAt: number;
    }>;
}
/** One process. A restart ends every session; several nodes need a shared store (H-PROD-CONFIG). */
export declare function createMemorySessionStore(options?: MemorySessionStoreOptions): SessionStore;
/**
 * What the app's backend implements. Every call names the session by `hashSessionId(id)`: the
 * backend never sees the id (nor the cookie), and luxel-host keeps nothing. The backend decides
 * whether a session is valid (its own expiry, revocation, the user still active…) and may keep
 * its own credentials for it (SIDEC: the JWT FastAPI issued, which never leaves the server).
 */
export interface SessionDelegate {
    /** Opens a session under `key`; `principal` null for an anonymous one. */
    open(key: string, session: {
        principal: SessionPrincipal | null;
        createdAt: number;
        expiresAt: number;
    }): Promise<void>;
    /** The session under `key` if the backend still considers it valid, else null. */
    validate(key: string): Promise<{
        principal: SessionPrincipal | null;
        createdAt: number;
        expiresAt: number;
    } | null>;
    revoke(key: string): Promise<void>;
    revokeUser(userId: string): Promise<number>;
    purge(now: number): Promise<number>;
}
export interface DelegatedSessionStoreOptions {
    lifetimes?: Partial<SessionLifetimes>;
    now?: () => number;
    /** Whether the backend is shared by every node (true for an app backend with its own database). */
    shared?: boolean;
}
export declare function createDelegatedSessionStore(delegate: SessionDelegate, options?: DelegatedSessionStoreOptions): SessionStore;
export interface HttpSessionDelegateOptions {
    /** The backend's session endpoint, e.g. "http://127.0.0.1:8000/internal/luxel/sessions". */
    url: string;
    /** Shared secret between luxel-host and the backend (an environment variable; never logged). */
    secret: string;
    fetch?: typeof fetch;
    timeoutMs?: number;
}
/**
 * A SessionDelegate over HTTP: POST <url>/<op> with a JSON body and `Authorization: Bearer
 * <secret>`. The backend answers JSON (`validate`: the session or null; `revokeUser`, `purge`:
 * { count }). Server to server only; nothing here reaches a browser.
 */
export declare function httpSessionDelegate(options: HttpSessionDelegateOptions): SessionDelegate;
export interface StoreSessions {
    resolveSession(cookieHeader: string | undefined): Promise<{
        id: string;
        userId: string | null;
        csrfToken: string;
        roles?: readonly string[];
        displayName?: string;
    } | null>;
    startSession(): Promise<{
        session: {
            id: string;
            userId: null;
            csrfToken: string;
        };
        setCookie: string;
    }>;
    /** Login: rotates the session; returns the cookie to set. */
    login(previousId: string | null, principal: SessionPrincipal): Promise<{
        record: SessionRecord;
        setCookie: string;
    }>;
    /** Logout: ends the session in the store (every node); returns the cookie that clears it. */
    logout(id: string): Promise<string>;
    store: SessionStore;
}
/** resolveSession / startSession / login / logout over a SessionStore, with the `__Host-` cookie. */
export declare function storeSessions(store: SessionStore, options?: {
    cookie?: string;
    now?: () => number;
}): StoreSessions;
//# sourceMappingURL=session-store.d.ts.map