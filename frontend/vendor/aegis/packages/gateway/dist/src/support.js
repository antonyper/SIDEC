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
/** Origin must name this host: https always, http only on loopback (local runs). */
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
    if (url.host !== host)
        return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.has(url.hostname));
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
//# sourceMappingURL=support.js.map