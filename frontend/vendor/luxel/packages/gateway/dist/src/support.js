import { brotliCompressSync, gzipSync, constants as zlib } from 'node:zlib';
import { timing } from './timing.js';
/* ------------------------------------------------------------------ */
/* Headers                                                             */
/* ------------------------------------------------------------------ */
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/;
/**
 * API response header policy (ADR-006): the same minimal set as the lab's baselines
 * (examples/shared/server/api-headers.mjs). Documents keep securityHeaders(); JSON answers are
 * never rendered, so they carry only nosniff, no-store and same-origin CORP (they hold user data).
 */
export const API_HEADERS = Object.freeze({
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
});
/**
 * Full set, for documents (pages) and static files. CLAUDE.md decision 13, as amended by decision
 * 15: script-src lists only the hashes of the runtime modules (and the import map) the page may
 * run; style-src adds the hash of the page's inline per-view CSS when there is one. Trusted Types
 * are required and no policy may be created. Everything else is closed.
 */
export function securityHeaders(policy) {
    const { scripts, styles = [] } = typeof policy === 'string' ? { scripts: [policy] } : policy;
    for (const hash of [...scripts, ...styles])
        if (!HASH.test(hash))
            throw new Error('script and style hashes must look like sha256-<base64 of 32 bytes>');
    const csp = [
        "default-src 'none'",
        scripts.length ? `script-src ${scripts.map((h) => `'${h}'`).join(' ')}` : "script-src 'none'",
        `style-src 'self'${styles.map((h) => ` '${h}'`).join('')}`,
        "img-src 'self'",
        "font-src 'self'",
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "require-trusted-types-for 'script'",
        "trusted-types 'none'",
    ].join('; ');
    return {
        'Content-Security-Policy': csp,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), clipboard-read=(), display-capture=()',
        'X-Frame-Options': 'DENY',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Resource-Policy': 'same-origin',
    };
}
/* ------------------------------------------------------------------ */
/* Origin                                                              */
/* ------------------------------------------------------------------ */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
/**
 * Origin must name this host: https always, http only on loopback (local runs). Sprint 11 (red team
 * RT-11): it must be exactly a serialized origin (no path, no trailing slash) and its scheme must be
 * the request's: https on a TLS connection; else the scheme the proxy forwards (the last
 * `X-Forwarded-Proto` entry); else http on a loopback name (a direct local run) and https elsewhere
 * (TLS terminated in front, as production requires).
 */
export function isSameOrigin(req) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (!origin || !host)
        return false;
    let url;
    try {
        url = new URL(origin);
    }
    catch {
        return false;
    }
    if (url.origin !== origin || url.host !== host)
        return false;
    const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',').pop()?.trim().toLowerCase();
    const scheme = req.socket?.encrypted ? 'https:' : forwarded === 'https' || forwarded === 'http' ? `${forwarded}:` : LOOPBACK.has(url.hostname) ? 'http:' : 'https:';
    return url.protocol === scheme && (scheme === 'https:' || LOOPBACK.has(url.hostname));
}
/** Reads at most `limit` bytes; never buffers more than that. */
export function readBody(req, limit) {
    return new Promise((resolve, reject) => {
        if (Number(req.headers['content-length'] ?? 0) > limit) {
            req.resume();
            resolve({ ok: false, reason: 'too-large' });
            return;
        }
        let size = 0;
        let done = false;
        const chunks = [];
        req.on('data', (chunk) => {
            if (done)
                return;
            size += chunk.length;
            if (size > limit) {
                done = true;
                resolve({ ok: false, reason: 'too-large' });
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (!done)
                resolve({ ok: true, text: Buffer.concat(chunks).toString('utf8') });
        });
        req.on('error', reject);
    });
}
/** In-memory token buckets, one per key (session or client address). One process. */
export function createRateLimiter({ capacity, refillPerSecond }) {
    const buckets = new Map();
    const sweep = setInterval(() => {
        const cutoff = Date.now() - (capacity / refillPerSecond) * 1000 * 2;
        for (const [key, bucket] of buckets)
            if (bucket.updatedAt < cutoff)
                buckets.delete(key);
    }, 60_000);
    sweep.unref();
    return {
        kind: 'memory',
        shared: false,
        /** Takes one token; when empty, says how long until the next one. */
        take(key, now = Date.now()) {
            const bucket = buckets.get(key) ?? { tokens: capacity, updatedAt: now };
            bucket.tokens = Math.min(capacity, bucket.tokens + ((now - bucket.updatedAt) / 1000) * refillPerSecond);
            bucket.updatedAt = now;
            buckets.set(key, bucket);
            if (bucket.tokens >= 1) {
                bucket.tokens -= 1;
                return { ok: true };
            }
            return { ok: false, retryAfterMs: Math.ceil(((1 - bucket.tokens) / refillPerSecond) * 1000) };
        },
    };
}
/** One process: a map of spent keys, swept as they expire, bounded (oldest out). */
export function createMemoryReplayGuard(options = {}) {
    const max = options.max ?? 100_000;
    const spent = new Map();
    return {
        kind: 'memory',
        shared: false,
        claim(key, expiresAt, now = Date.now()) {
            const at = spent.get(key);
            if (at !== undefined && at > now)
                return false;
            if (spent.size >= max) {
                for (const [k, at] of spent)
                    if (at <= now)
                        spent.delete(k);
                // Sprint 11 (SEC-STATIC-REVIEW, ADR-049): still full of unexpired claims → refuse. Evicting the
                // oldest claim (Sprint 10) let a token whose nonce was evicted be used again before it expired.
                // Failing closed costs availability (a login waits until claims expire), never a replay.
                if (spent.size >= max)
                    return false;
            }
            spent.set(key, expiresAt);
            return true;
        },
    };
}
/**
 * The address a rate limit keys on. Behind a proxy every request comes from the proxy, so with
 * `LUXEL_TRUST_PROXY=1` the host takes the LAST address of X-Forwarded-For (the one the proxy in
 * front appended). Only for a host that is reachable through that proxy alone.
 */
export function clientAddress(req, trustProxy = process.env['LUXEL_TRUST_PROXY'] === '1') {
    if (trustProxy) {
        const forwarded = req.headers['x-forwarded-for'];
        const last = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',').pop()?.trim();
        if (last && /^[0-9A-Fa-f:.]{2,45}$/.test(last))
            return last;
    }
    return req.socket.remoteAddress ?? 'unknown';
}
/**
 * Sprint 11 (red team RT-5): the key of an address for rate limits. An IPv6 client usually holds a
 * whole /64, so its buckets are per /64; an IPv4-mapped IPv6 address is its IPv4 address.
 */
export function addressGroup(address) {
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
    if (mapped)
        return mapped[1];
    if (!address.includes(':'))
        return address;
    const [head = '', tail = ''] = address.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const full = address.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
    return `${full.slice(0, 4).map((h) => (h || '0').toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
/** One JSON line per entry on stdout/stderr. */
export const jsonLogger = (level, message, fields) => {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, msg: message, ...fields });
    if (level === 'info')
        process.stdout.write(`${line}\n`);
    else
        process.stderr.write(`${line}\n`);
};
/** Never log a full token: keep a prefix and the length, enough to correlate. */
export function redact(token) {
    if (!token)
        return undefined;
    return `${token.slice(0, 6)}…(${token.length})`;
}
/* ------------------------------------------------------------------ */
/* Responses                                                           */
/* ------------------------------------------------------------------ */
/**
 * Dynamic JSON is compressed with the SAME rule as the lab's shared server
 * (examples/shared/server/server.mjs, compressDynamic): only 200 responses of at
 * least 1 KiB, Brotli quality 4 if accepted, else gzip level 6. Benchmark fairness.
 */
export const COMPRESS_MIN_BYTES = 1024;
export function sendJson(res, status, body, headers = {}) {
    sendDynamic(res, status, Buffer.from(JSON.stringify(body)), 'application/json; charset=utf-8', headers);
}
/** Any per-request body (JSON, filled pages): no-store by default, compressed with the rule above. */
export function sendDynamic(res, status, payload, contentType, headers = {}) {
    const accepted = String(res.req?.headers['accept-encoding'] ?? '')
        .split(',')
        .map((part) => part.trim().split(';')[0]);
    const encoding = status === 200 && payload.length >= COMPRESS_MIN_BYTES ? (accepted.includes('br') ? 'br' : accepted.includes('gzip') ? 'gzip' : null) : null;
    const sent = timing().span('compress', () => encoding === 'br' ? brotliCompressSync(payload, { params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } }) : encoding === 'gzip' ? gzipSync(payload, { level: 6 }) : payload);
    const vary = [headers['Vary'], encoding ? 'Accept-Encoding' : undefined].flat().filter(Boolean).join(', ');
    res.writeHead(status, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        ...headers,
        ...(vary ? { Vary: vary } : {}),
        ...(encoding ? { 'Content-Encoding': encoding } : {}),
        'Content-Length': String(sent.length),
    });
    res.end(res.req?.method === 'HEAD' ? undefined : sent);
}
export const BUILD_DIGEST = /^[0-9a-f]{64}$/;
/** One process. `initial`: digests revoked before start-up (e.g. from LUXEL_REVOKED_BUILDS). */
export function createMemoryRevocationList(initial = []) {
    const revoked = new Set(initial.filter((d) => BUILD_DIGEST.test(d)));
    return {
        kind: 'memory',
        shared: false,
        list: async () => [...revoked],
        async revoke(digest) {
            if (!BUILD_DIGEST.test(digest))
                throw new Error('a build digest is 64 hex characters');
            revoked.add(digest);
        },
    };
}
//# sourceMappingURL=support.js.map