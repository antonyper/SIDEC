// The Aegis gateway (node:http). Two routes, nothing else:
//
//   GET  /_aegis/view/<viewId>   DynamicState for the session (Cache-Control: no-store)
//   POST /_aegis/event           the single endpoint for business events (decision 11), on the
//                                compact VSA 0.6 wire (ADR-016): the request addresses the event
//                                and its inputs by index in the view's manifest; the answer
//                                addresses zones by slot index (compiled views) or by path
//                                (views generated at run time) and sends messages as templates.
//
// The gateway knows no business rule. Sessions come from a SessionResolver
// (the examples' login, same cookie) and each view's state and events from a
// ViewAdapter; the adapter calls the shared business service, which keeps
// idempotency in the same transaction as the charge.
//
// Order of checks on POST /_aegis/event (cheapest and least revealing first):
//   rate limit → Fetch Metadata (Sprint 7) → Origin → Content-Type → size → session → CSRF →
//   grammar → protocol version → view → viewToken (signature, view, build, session, expiry)
//   → adapter (policy and object scope, input kinds, idempotency, resource versions, business
//   rules; one transaction for a write).
//
// Context binding (Sprint 7, Step 5): every event names its view in clear and carries the view
// token, whose MAC binds the view, the session and the BUILD of the view (the hash of its manifest,
// which covers the manifest version and the hashed URL of its compiled template). The gateway
// decodes event, field and row indices against the manifest of that build only: an index out of
// range, a token of another template or of another version is refused. Item and row keys are
// re-checked by the framework against the session's scope (object authorization).
import { randomUUID } from 'node:crypto';
import { checkEventAnswer, decodeEventRequest, encodeErrorResponse, encodeEventResponse, errorRecoveryProblem, PROTOCOL_VERSION, parseJson, protocolCompatible, readRequestHead, validateDynamicState, } from '@aegis/protocol';
import { createRateLimiter, isSameOrigin, jsonLogger, readBody, redact, API_HEADERS, sendDynamic, sendJson, } from './support.js';
import { timing } from './timing.js';
import { mintViewToken, sessionBinding, verifyViewToken } from './view-token.js';
/** What the decoder needs from a manifest. */
export const wireView = (manifest) => ({
    viewId: manifest.viewId,
    zones: new Set(manifest.zones.map((z) => z.zoneId)),
    ...(manifest.addresses ? { addresses: manifest.addresses } : {}),
    ...(manifest.texts ? { texts: manifest.texts } : {}),
});
const PREFIX = '/_aegis/';
const VIEW_PATH = /^\/_aegis\/view\/([a-z][a-z0-9-]{0,62})$/;
/* ------------------------------------------------------------------ */
/* Gateway                                                             */
/* ------------------------------------------------------------------ */
export function createGateway(options) {
    const views = new Map(options.views.map((view) => [view.viewId, view]));
    /** Views registered at run time (dynamic surfaces, ADR-017) and their manifests. */
    const dynamic = new Map();
    const manifestOf = (viewId) => dynamic.get(viewId) ?? options.manifests(viewId);
    // The gateway answers API calls only (API_HEADERS, ADR-006); documents and their CSP are the
    // host's (one per page since Sprint 6: the hashes of the modules that page may run).
    const ttl = options.viewTokenTtlMs ?? 15 * 60_000;
    const maxBytes = options.maxEventBytes ?? 16 * 1024;
    const limiter = options.rateLimiter ?? createRateLimiter(options.rateLimit ?? { capacity: 30, refillPerSecond: 10 });
    const log = options.logger ?? jsonLogger;
    const now = options.now ?? Date.now;
    if (options.viewKeys.length === 0)
        throw new Error('at least one view key is required');
    const buildOf = options.buildId ?? (() => 'dev');
    const mint = (session, viewId) => {
        const issuedAt = now();
        return timing().span('token', () => mintViewToken(options.viewKeys, {
            viewId,
            buildId: buildOf(viewId),
            sessionBinding: sessionBinding(session.id),
            issuedAt,
            expiresAt: issuedAt + ttl,
        }));
    };
    /** Every response leaves through here: protocol-validated, logged, with headers. */
    function respond(res, status, body, context, extra = {}) {
        sendJson(res, status, body, { ...API_HEADERS, ...extra });
        log(status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info', 'aegis.request', {
            reqId: context.reqId,
            path: context.path,
            status,
            ms: now() - context.started,
            session: context.session ? redact(sessionBinding(context.session.id)) : undefined,
            eventId: context.eventId,
            code: context.code,
        });
    }
    function error(res, status, code, message, recovery, context, extras = {}, headersExtra = {}) {
        if (errorRecoveryProblem(code, recovery, extras.retryAfterMs !== undefined))
            throw new Error(`gateway: illegal recovery ${recovery} for ${code}`);
        sendDynamic(res, status, Buffer.from(encodeErrorResponse({ code, message, recovery, ...extras })), 'application/json; charset=utf-8', { ...API_HEADERS, ...headersExtra });
        log(status >= 500 ? 'error' : 'warn', 'aegis.request', {
            reqId: context.reqId,
            path: context.path,
            status,
            ms: now() - context.started,
            session: context.session ? redact(sessionBinding(context.session.id)) : undefined,
            eventId: context.eventId,
            code,
        });
    }
    async function handleView(req, res, viewId, context) {
        if (req.method !== 'GET')
            return error(res, 405, 'VALIDATION', 'Método no permitido.', 'none', context, {}, { Allow: 'GET' });
        // Sprint 7: the state of a view is read by the runtime of its own page only.
        if (!fetchMetadataAllows(req, false))
            return error(res, 403, 'FORBIDDEN', 'Origen no permitido.', 'none', context);
        const view = views.get(viewId);
        let session = await options.resolveSession(req.headers.cookie);
        const extra = {};
        if (view?.public && !session && options.startSession) {
            const started = await options.startSession();
            session = started.session;
            extra['Set-Cookie'] = started.setCookie;
        }
        if (!session || (!view?.public && !session.userId))
            return error(res, 401, 'UNAUTHENTICATED', 'Sesión no válida.', 'none', context);
        const known = view ?? (options.resolveView && (await options.resolveView(viewId, session)) ? views.get(viewId) : undefined);
        if (!known)
            return error(res, 404, 'NOT_FOUND', 'Vista no encontrada.', 'none', { ...context, session });
        const { stateVersion, zones } = await known.load(session);
        const body = { vsa: PROTOCOL_VERSION, type: 'DynamicState', viewId, stateVersion, viewToken: mint(session, viewId), zones };
        const checked = validateDynamicState(body);
        if (!checked.ok)
            throw new Error(`adapter ${viewId} produced an invalid DynamicState: ${JSON.stringify(checked.errors)}`);
        // The CSRF token travels in a header of this same-origin, no-store response, so no
        // public resource (boot page, manifest) ever has to carry it. Sprint 8 (SEC-CACHE, S8-1): the
        // answer varies by session, like a filled page: `Vary: Cookie`, so a shared cache that ignores
        // Cache-Control but honours Vary still never serves one session's state to another.
        respond(res, 200, body, { ...context, session }, { ...extra, 'X-Aegis-CSRF': session.csrfToken, Vary: 'Cookie' });
    }
    async function handleEvent(req, res, context) {
        if (req.method !== 'POST')
            return error(res, 405, 'VALIDATION', 'Método no permitido.', 'none', context, {}, { Allow: 'POST' });
        // Sprint 9 (SEC-S9): an event has no query string. Whatever a URL carries (a token put there by
        // mistake or by an attacker) is refused, not read: URLs end up in logs, history and Referer.
        if ((req.url ?? '').includes('?')) {
            req.resume();
            return error(res, 400, 'VALIDATION', 'Mensaje inválido (URL).', 'none', context);
        }
        const session = await options.resolveSession(req.headers.cookie);
        // Sprint 9: the key never carries the session id (a shared limiter keeps keys in a table).
        const bucket = await limiter.take(session ? `s:${sessionBinding(session.id)}` : `a:${req.socket.remoteAddress ?? 'unknown'}`);
        if (!bucket.ok) {
            req.resume();
            return error(res, 429, 'RATE_LIMITED', 'Demasiadas solicitudes.', 'retry', context, { retryAfterMs: bucket.retryAfterMs }, {
                'Retry-After': String(Math.ceil(bucket.retryAfterMs / 1000)),
            });
        }
        // Sprint 7: Fetch Metadata first (a browser tells where the request comes from), then Origin.
        if (!fetchMetadataAllows(req, true) || !isSameOrigin(req)) {
            req.resume();
            return error(res, 403, 'FORBIDDEN', 'Origen no permitido.', 'none', context);
        }
        if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
            req.resume();
            return error(res, 415, 'VALIDATION', 'Se espera application/json.', 'none', context);
        }
        const body = await readBody(req, maxBytes);
        if (!body.ok)
            return error(res, 413, 'PAYLOAD_TOO_LARGE', 'Solicitud demasiado grande.', 'none', context, {}, { Connection: 'close' });
        if (!session)
            return error(res, 401, 'UNAUTHENTICATED', 'Sesión no válida.', 'none', context);
        const csrf = req.headers['x-csrf-token'];
        if (typeof csrf !== 'string' || !constantTimeEqual(csrf, session.csrfToken)) {
            return error(res, 403, 'FORBIDDEN', 'Token CSRF ausente o inválido.', 'none', { ...context, session });
        }
        const parsed = parseJson(body.text);
        const head = parsed.ok ? readRequestHead(parsed.value) : parsed;
        if (!head.ok) {
            // A 0.5-or-older runtime sends a JSON object: answer INCOMPATIBLE in the format it reads,
            // so it loads the page again (and gets the 0.6 runtime).
            const legacyVsa = 'legacy' in head ? head.vsa : null;
            if (legacyVsa && !protocolCompatible(PROTOCOL_VERSION, legacyVsa)) {
                const legacy = { vsa: legacyVsa, type: 'ErrorResponse', code: 'INCOMPATIBLE', message: 'Versión de protocolo no soportada.', recovery: 'full-sync' };
                return void respond(res, 400, legacy, { ...context, session, code: 'INCOMPATIBLE' });
            }
            return error(res, 400, 'VALIDATION', `Mensaje inválido (${head.errors[0]?.path ?? '$'}).`, 'none', { ...context, session });
        }
        if (!protocolCompatible(PROTOCOL_VERSION, head.value.vsa)) {
            return error(res, 400, 'INCOMPATIBLE', `Versión de protocolo ${head.value.vsa} no soportada (gateway ${PROTOCOL_VERSION}).`, 'full-sync', { ...context, session });
        }
        if (!views.has(head.value.viewId) && options.resolveView && /^[a-z][a-z0-9-]{0,62}$/.test(head.value.viewId))
            await options.resolveView(head.value.viewId, session);
        const view = views.get(head.value.viewId);
        const manifest = manifestOf(head.value.viewId);
        if (!view || !manifest)
            return error(res, 404, 'NOT_FOUND', 'Vista no encontrada.', 'none', { ...context, session });
        // 0.8 (Sprint 9, ADR-042): the view token is a request header, never the body or the URL.
        const decoded = decodeEventRequest(head.value, manifest, req.headers['x-aegis-view']);
        if (!decoded.ok)
            return error(res, 400, 'VALIDATION', `Mensaje inválido (${decoded.errors[0]?.path ?? '$'}).`, 'none', { ...context, session });
        const message = decoded.value;
        const ctx = { ...context, session, eventId: message.eventId, token: message.viewToken };
        if (!view.public && !session.userId)
            return error(res, 401, 'UNAUTHENTICATED', 'Sesión no válida.', 'none', ctx);
        const verified = verifyViewToken(options.viewKeys, message.viewToken, {
            viewId: message.viewId,
            buildId: buildOf(message.viewId),
            sessionBinding: sessionBinding(session.id),
            now: now(),
        });
        if (!verified.ok) {
            return verified.reason === 'expired'
                ? error(res, 401, 'TOKEN_EXPIRED', 'La vista caducó. Vuelve a cargarla.', 'refresh', ctx)
                : error(res, 403, 'TOKEN_INVALID', 'Token de vista inválido.', 'refresh', ctx);
        }
        // The stateVersion is not in the token (ADR-007): the adapter checks it against the store,
        // in the same transaction as the change (STATE_CONFLICT → refresh).
        const result = await view.handleEvent(session, {
            event: message.event,
            eventId: message.eventId,
            stateVersion: message.stateVersion,
            payload: message.payload,
            ...(message.param === undefined ? {} : { param: message.param }),
        });
        if (!result.ok) {
            // Sprint 7: the framework's authorization refusals keep their HTTP meaning.
            const status = { STATE_CONFLICT: 409, INSUFFICIENT_FUNDS: 422, IDEMPOTENCY_MISMATCH: 409, VALIDATION: 400, FORBIDDEN: 403, UNAUTHENTICATED: 401, NOT_FOUND: 404 }[result.code] ?? 400;
            return error(res, status, result.code, result.message, result.recovery, ctx, result.stateVersion === undefined ? {} : { stateVersion: result.stateVersion });
        }
        if (!Number.isSafeInteger(result.stateVersion) || result.stateVersion < 0)
            throw new Error(`adapter ${message.viewId}: a state version is a non-negative safe integer`);
        // Encoding resolves every zone to its address and fails on a zone the view does not have;
        // the result is decoded and checked like the runtime does before it is sent.
        const answer = encodeEventResponse({
            stateVersion: result.stateVersion,
            ops: result.ops,
            // Re-issued only in the last third of its lifetime: otherwise the client keeps its token.
            ...(verified.expiresAt - now() < ttl / 3 ? { viewToken: mint(session, message.viewId) } : {}),
            ...(result.navigate === undefined ? {} : { navigate: result.navigate }),
            replayed: result.replayed,
        }, manifest.addresses);
        const self = checkEventAnswer(wireView(manifest), JSON.parse(answer), message.eventId);
        if (!self.ok)
            throw new Error(`adapter ${message.viewId} produced an invalid answer: ${JSON.stringify(self.errors)}`);
        const cookies = [...(result.setCookies ?? [])];
        if (result.endSession) {
            if (!options.endSession)
                throw new Error(`adapter ${message.viewId}: endSession needs a session store`);
            cookies.push(await options.endSession(session));
        }
        sendDynamic(res, 200, Buffer.from(answer), 'application/json; charset=utf-8', { ...API_HEADERS, ...(cookies.length ? { 'Set-Cookie': cookies } : {}) });
        log('info', 'aegis.request', { reqId: ctx.reqId, path: ctx.path, status: 200, ms: now() - ctx.started, session: redact(sessionBinding(session.id)), eventId: ctx.eventId });
    }
    /**
     * Sprint 9 (logout, ADR-039): POST /_aegis/logout ends the session in the store (every node) and
     * clears its cookie. Not a business event (decision 11 keeps those on /_aegis/event); the same
     * checks as an event: rate limit, Fetch Metadata, Origin, session, CSRF header. No body is read.
     */
    async function handleLogout(req, res, context) {
        req.resume();
        if (req.method !== 'POST')
            return error(res, 405, 'VALIDATION', 'Método no permitido.', 'none', context, {}, { Allow: 'POST' });
        if (!options.endSession)
            return error(res, 404, 'NOT_FOUND', 'No encontrado.', 'none', context);
        const session = await options.resolveSession(req.headers.cookie);
        const bucket = await limiter.take(session ? `s:${sessionBinding(session.id)}` : `a:${req.socket.remoteAddress ?? 'unknown'}`);
        if (!bucket.ok)
            return error(res, 429, 'RATE_LIMITED', 'Demasiadas solicitudes.', 'retry', context, { retryAfterMs: bucket.retryAfterMs }, { 'Retry-After': String(Math.ceil(bucket.retryAfterMs / 1000)) });
        if (!fetchMetadataAllows(req, true) || !isSameOrigin(req))
            return error(res, 403, 'FORBIDDEN', 'Origen no permitido.', 'none', context);
        if (!session)
            return error(res, 401, 'UNAUTHENTICATED', 'Sesión no válida.', 'none', context);
        const csrf = req.headers['x-csrf-token'];
        if (typeof csrf !== 'string' || !constantTimeEqual(csrf, session.csrfToken))
            return error(res, 403, 'FORBIDDEN', 'Token CSRF ausente o inválido.', 'none', { ...context, session });
        const cleared = await options.endSession(session);
        res.writeHead(204, { ...API_HEADERS, 'Set-Cookie': cleared, 'Clear-Site-Data': '"cache"' }).end();
        log('info', 'aegis.logout', { reqId: context.reqId, path: context.path, status: 204, ms: now() - context.started, session: redact(sessionBinding(session.id)) });
    }
    return {
        /** A view generated at run time (a dynamic surface, checked by aegis check before this). */
        register(adapter, manifest) {
            if (adapter.viewId !== manifest.viewId)
                throw new Error('register: adapter and manifest of different views');
            if (views.has(adapter.viewId) && !dynamic.has(adapter.viewId))
                throw new Error(`register: "${adapter.viewId}" is a compiled view`);
            views.set(adapter.viewId, adapter);
            dynamic.set(adapter.viewId, manifest);
        },
        unregister(viewId) {
            if (!dynamic.has(viewId))
                return;
            dynamic.delete(viewId);
            views.delete(viewId);
        },
        /**
         * For a host that fills pages (slot projection): the session of a page request, starting an
         * anonymous one when every view of the page is public. null when the page cannot be shown.
         */
        async pageSession(cookieHeader, viewIds, resolved) {
            const pageViews = viewIds.map((id) => views.get(id));
            if (pageViews.some((v) => !v))
                return null;
            // Sprint 8: a caller that already resolved the session passes it (one lookup per page).
            const session = resolved === undefined ? await options.resolveSession(cookieHeader) : resolved;
            if (session)
                return pageViews.every((v) => v?.public || session.userId) ? { session } : null;
            if (!pageViews.every((v) => v?.public) || !options.startSession)
                return null;
            const started = await options.startSession();
            return { session: started.session, setCookie: started.setCookie };
        },
        /**
         * The DynamicState of one view for a session, with a fresh viewToken (same checks as GET
         * /_aegis/view), and (Sprint 7) the fill data only the page shows.
         */
        async viewState(session, viewId) {
            const view = views.get(viewId);
            if (!view || (!view.public && !session.userId))
                throw new Error(`view ${viewId} is not available to this session`);
            const { stateVersion, zones, fill } = await view.load(session);
            const body = { vsa: PROTOCOL_VERSION, type: 'DynamicState', viewId, stateVersion, viewToken: mint(session, viewId), zones };
            const checked = validateDynamicState(body);
            if (!checked.ok)
                throw new Error(`adapter ${viewId} produced an invalid DynamicState: ${JSON.stringify(checked.errors)}`);
            return Object.assign(checked.value, fill ? { fill } : {});
        },
        /** Handles /_aegis/* and returns true; any other path returns false untouched. */
        handle(req, res) {
            const path = (req.url ?? '/').split('?')[0] ?? '/';
            if (!path.startsWith(PREFIX))
                return false;
            const context = { reqId: randomUUID(), started: now(), path };
            const viewMatch = VIEW_PATH.exec(path);
            const work = viewMatch
                ? handleView(req, res, viewMatch[1], context)
                : path === '/_aegis/event'
                    ? handleEvent(req, res, context)
                    : path === '/_aegis/logout'
                        ? handleLogout(req, res, context)
                        : Promise.resolve(error(res, 404, 'NOT_FOUND', 'No encontrado.', 'none', context));
            work.catch((failure) => {
                log('error', 'aegis.failure', { reqId: context.reqId, path, error: failure instanceof Error ? failure.message : String(failure) });
                if (!res.headersSent) {
                    sendDynamic(res, 500, Buffer.from(encodeErrorResponse({ code: 'INTERNAL', message: 'Error interno.', recovery: 'retry', retryAfterMs: 1000 })), 'application/json; charset=utf-8', API_HEADERS);
                }
                else {
                    res.end();
                }
            });
            return true;
        },
    };
}
/**
 * Fetch Metadata (Sprint 7, SEC-S7), in addition to Origin and CSRF. When a browser sends these
 * headers, an event must come from a same-origin script (`Sec-Fetch-Site: same-origin`, mode
 * `cors` or `same-origin`, destination `empty`), and so must a state read. A request without them
 * (a non-browser client, an old browser) is left to the Origin and CSRF checks.
 */
export function fetchMetadataAllows(req, event) {
    const site = req.headers['sec-fetch-site'];
    const mode = req.headers['sec-fetch-mode'];
    const dest = req.headers['sec-fetch-dest'];
    if (site !== undefined && site !== 'same-origin')
        return false;
    if (mode !== undefined && mode !== 'cors' && mode !== 'same-origin')
        return false;
    if (dest !== undefined && dest !== 'empty')
        return false;
    // A state read may also be a same-origin preload (`Sec-Fetch-Mode: cors`, destination empty).
    return event || site === undefined || site === 'same-origin';
}
function constantTimeEqual(a, b) {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    if (left.length !== right.length)
        return false;
    let diff = 0;
    for (let i = 0; i < left.length; i += 1)
        diff |= left[i] ^ right[i];
    return diff === 0;
}
//# sourceMappingURL=gateway.js.map