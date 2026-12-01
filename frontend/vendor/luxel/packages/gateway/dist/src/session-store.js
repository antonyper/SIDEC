// The SessionStore contract (Sprint 9, ADR-039) and the adapters the gateway ships: memory (the
// default, one node) and delegated (the app's backend keeps, validates and revokes its own
// sessions; luxel-host keeps only an opaque id in a cookie). The PostgreSQL adapter lives outside
// the core, in @luxel/postgres.
//
// What every adapter guarantees (tests/conformance/session-store.test.mjs runs the same cases on
// the three):
//   - the session id is 256 random bits, lives only in an HttpOnly, Secure, SameSite=Strict
//     `__Host-` cookie, and is NEVER stored: a store keeps `hashSessionId(id)`;
//   - the CSRF token is derived from the id (`csrfFor(id)`, another hash domain): nothing to store,
//     the same on every node, a new one whenever the id changes;
//   - login rotates the id (the previous one stops resolving: no fixation);
//   - logout and revocation are in the shared store: every node refuses the session on its next
//     request; expiry is checked on every resolve and `purgeExpired` deletes the rows.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
export const DEFAULT_LIFETIMES = Object.freeze({ anonymousMs: 30 * 60_000, authenticatedMs: 8 * 60 * 60_000 });
/** `__Host-`: Secure, Path=/, no Domain — the browser enforces all three. */
export const SESSION_COOKIE = '__Host-luxel_session';
const SESSION_ID = /^[A-Za-z0-9_-]{43}$/;
export const newSessionId = () => randomBytes(32).toString('base64url');
/** What a store keeps instead of the id (and the key of everything about it). */
export const hashSessionId = (id) => createHash('sha256').update(`luxel-session:${id}`).digest('base64url');
/** The session's CSRF token: derived, so no store keeps it; changes with the id. */
export const csrfFor = (id) => createHash('sha256').update(`luxel-csrf:${id}`).digest('base64url');
export const isSessionId = (value) => SESSION_ID.test(value);
export function csrfMatches(record, token) {
    if (typeof token !== 'string' || token === '')
        return false;
    const a = Buffer.from(token);
    const b = Buffer.from(record.csrfToken);
    return a.length === b.length && timingSafeEqual(a, b);
}
/** The session id the Cookie header names, or null (only a well-formed id is returned). */
export function readSessionCookie(header, name = SESSION_COOKIE) {
    if (!header)
        return null;
    for (const part of header.split(';')) {
        const at = part.indexOf('=');
        if (at === -1 || part.slice(0, at).trim() !== name)
            continue;
        const value = part.slice(at + 1).trim();
        return isSessionId(value) ? value : null;
    }
    return null;
}
export function sessionSetCookie(record, now = Date.now(), name = SESSION_COOKIE) {
    const maxAge = Math.max(0, Math.floor((record.expiresAt - now) / 1000));
    return `${name}=${record.id}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
export const clearedSessionCookie = (name = SESSION_COOKIE) => `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
/** The record a store returns for an id and what it keeps about it. */
export function sessionRecord(id, kept) {
    return { id, principal: kept.principal, csrfToken: csrfFor(id), createdAt: kept.createdAt, expiresAt: kept.expiresAt };
}
/** One process. A restart ends every session; several nodes need a shared store (H-PROD-CONFIG). */
export function createMemorySessionStore(options = {}) {
    const life = { ...DEFAULT_LIFETIMES, ...options.lifetimes };
    const max = options.maxSessions ?? 50_000;
    // Sprint 11 (red team RT-2): anonymous sessions have their own cap and only ever evict each other.
    // Before, a flood of anonymous visits (50 000 requests, 1.6 s) evicted signed-in sessions.
    const maxAnonymous = Math.min(max, options.maxAnonymousSessions ?? Math.ceil(max / 2));
    const now = options.now ?? Date.now;
    const rows = options.map ?? new Map();
    /** The anonymous rows' hashes, oldest first. */
    const anonymous = new Set();
    for (const [hash, row] of rows)
        if (!row.principal)
            anonymous.add(hash);
    const drop = (hash) => {
        anonymous.delete(hash);
        return rows.delete(hash);
    };
    const purge = (at = now()) => {
        let n = 0;
        for (const [hash, row] of rows)
            if (row.expiresAt <= at)
                n += Number(drop(hash));
        return n;
    };
    const sweeper = setInterval(purge, 60_000);
    sweeper.unref();
    const oldest = (set) => set[Symbol.iterator]().next().value;
    const open = (principal) => {
        if (!principal) {
            if (anonymous.size >= maxAnonymous)
                purge();
            if (anonymous.size >= maxAnonymous)
                drop(oldest(anonymous));
        }
        if (rows.size >= max)
            purge();
        // Room for a signed-in session is taken from anonymous ones first; a signed-in session is
        // evicted only by another sign-in (which takes valid credentials), never by an anonymous visit.
        if (rows.size >= max)
            drop((oldest(anonymous) ?? oldest(rows.keys())));
        const id = newSessionId();
        const createdAt = now();
        const kept = { principal: principal ? freeze(principal) : null, createdAt, expiresAt: createdAt + (principal ? life.authenticatedMs : life.anonymousMs) };
        const hash = hashSessionId(id);
        rows.set(hash, kept);
        if (!principal)
            anonymous.add(hash);
        return sessionRecord(id, kept);
    };
    return {
        kind: 'memory',
        shared: false,
        async resolve(id) {
            if (!isSessionId(id))
                return null;
            const hash = hashSessionId(id);
            const row = rows.get(hash);
            if (!row)
                return null;
            if (row.expiresAt <= now()) {
                drop(hash);
                return null;
            }
            return sessionRecord(id, row);
        },
        async createAnonymous() {
            return open(null);
        },
        async rotate(previousId, principal) {
            if (previousId && isSessionId(previousId))
                drop(hashSessionId(previousId));
            return open(principal);
        },
        async logout(id) {
            if (isSessionId(id))
                drop(hashSessionId(id));
        },
        async revokeUser(userId) {
            let n = 0;
            for (const [hash, row] of rows)
                if (row.principal?.userId === userId)
                    n += Number(drop(hash));
            return n;
        },
        async purgeExpired(at) {
            return purge(at);
        },
        async close() {
            clearInterval(sweeper);
        },
    };
}
const freeze = (p) => Object.freeze({ userId: p.userId, ...(p.roles ? { roles: Object.freeze([...p.roles]) } : {}), ...(p.displayName ? { displayName: p.displayName } : {}) });
export function createDelegatedSessionStore(delegate, options = {}) {
    const life = { ...DEFAULT_LIFETIMES, ...options.lifetimes };
    const now = options.now ?? Date.now;
    const open = async (principal) => {
        const id = newSessionId();
        const createdAt = now();
        const kept = { principal, createdAt, expiresAt: createdAt + (principal ? life.authenticatedMs : life.anonymousMs) };
        await delegate.open(hashSessionId(id), kept);
        return sessionRecord(id, kept);
    };
    return {
        kind: 'delegated',
        shared: options.shared ?? true,
        async resolve(id) {
            if (!isSessionId(id))
                return null;
            const kept = await delegate.validate(hashSessionId(id));
            // The backend decides; the expiry is checked here too (a backend that forgets is not trusted).
            return kept && kept.expiresAt > now() ? sessionRecord(id, kept) : null;
        },
        createAnonymous: () => open(null),
        async rotate(previousId, principal) {
            if (previousId && isSessionId(previousId))
                await delegate.revoke(hashSessionId(previousId));
            return open(principal);
        },
        async logout(id) {
            if (isSessionId(id))
                await delegate.revoke(hashSessionId(id));
        },
        revokeUser: (userId) => delegate.revokeUser(userId),
        purgeExpired: (at) => delegate.purge(at ?? now()),
    };
}
/**
 * A SessionDelegate over HTTP: POST <url>/<op> with a JSON body and `Authorization: Bearer
 * <secret>`. The backend answers JSON (`validate`: the session or null; `revokeUser`, `purge`:
 * { count }). Server to server only; nothing here reaches a browser.
 */
export function httpSessionDelegate(options) {
    if (!/^https?:\/\//.test(options.url))
        throw new Error('session delegate: url must be http(s)');
    if (options.secret.length < 32)
        throw new Error('session delegate: the shared secret must be at least 32 characters');
    const doFetch = options.fetch ?? fetch;
    const call = async (op, body) => {
        const response = await doFetch(`${options.url.replace(/\/$/, '')}/${op}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${options.secret}` },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(options.timeoutMs ?? 5_000),
        });
        // The status only: the backend's body is not echoed (it could carry anything).
        if (!response.ok)
            throw new Error(`session delegate: ${op} answered HTTP ${response.status}`);
        const text = await response.text();
        return text ? JSON.parse(text) : null;
    };
    const count = (value) => (typeof value?.count === 'number' ? value.count : 0);
    return {
        open: async (key, session) => void (await call('open', { key, ...session })),
        validate: async (key) => {
            const value = (await call('validate', { key }));
            if (!value || typeof value.expiresAt !== 'number' || typeof value.createdAt !== 'number')
                return null;
            const p = value.principal;
            if (p !== null && (typeof p?.userId !== 'string' || (p.roles !== undefined && !(Array.isArray(p.roles) && p.roles.every((r) => typeof r === 'string')))))
                return null;
            return { principal: p, createdAt: value.createdAt, expiresAt: value.expiresAt };
        },
        revoke: async (key) => void (await call('revoke', { key })),
        revokeUser: async (userId) => count(await call('revoke-user', { userId })),
        purge: async (now) => count(await call('purge', { now })),
    };
}
/** resolveSession / startSession / login / logout over a SessionStore, with the `__Host-` cookie. */
export function storeSessions(store, options = {}) {
    const name = options.cookie ?? SESSION_COOKIE;
    const now = options.now ?? Date.now;
    return {
        store,
        async resolveSession(cookieHeader) {
            const id = readSessionCookie(cookieHeader, name);
            const record = id ? await store.resolve(id) : null;
            if (!record)
                return null;
            const p = record.principal;
            return { id: record.id, userId: p?.userId ?? null, csrfToken: record.csrfToken, ...(p?.roles ? { roles: p.roles } : {}), ...(p?.displayName ? { displayName: p.displayName } : {}) };
        },
        async startSession() {
            const record = await store.createAnonymous();
            return { session: { id: record.id, userId: null, csrfToken: record.csrfToken }, setCookie: sessionSetCookie(record, now(), name) };
        },
        async login(previousId, principal) {
            const record = await store.rotate(previousId, principal);
            return { record, setCookie: sessionSetCookie(record, now(), name) };
        },
        async logout(id) {
            await store.logout(id);
            return clearedSessionCookie(name);
        },
    };
}
//# sourceMappingURL=session-store.js.map