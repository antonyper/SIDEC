import type { IncomingMessage, ServerResponse } from 'node:http';
/**
 * API response header policy (ADR-006): the same minimal set as the lab's baselines
 * (examples/shared/server/api-headers.mjs). Documents keep securityHeaders(); JSON answers are
 * never rendered, so they carry only nosniff, no-store and same-origin CORP (they hold user data).
 */
export declare const API_HEADERS: Readonly<Record<string, string>>;
/**
 * Full set, for documents (pages) and static files. CLAUDE.md decision 13, as amended by decision
 * 15: script-src lists only the hashes of the runtime modules (and the import map) the page may
 * run; style-src adds the hash of the page's inline per-view CSS when there is one. Trusted Types
 * are required and no policy may be created. Everything else is closed.
 */
export declare function securityHeaders(policy: string | {
    scripts: readonly string[];
    styles?: readonly string[];
}): Record<string, string>;
/** Origin must name this host: https always, http only on loopback (local runs). */
export declare function isSameOrigin(req: IncomingMessage): boolean;
export type BodyResult = {
    ok: true;
    text: string;
} | {
    ok: false;
    reason: 'too-large';
};
/** Reads at most `limit` bytes; never buffers more than that. */
export declare function readBody(req: IncomingMessage, limit: number): Promise<BodyResult>;
export interface RateLimitOptions {
    /** Burst size. */
    capacity: number;
    /** Tokens added per second. */
    refillPerSecond: number;
}
export type RateLimitResult = {
    ok: true;
} | {
    ok: false;
    retryAfterMs: number;
};
/**
 * Sprint 9 (ADR-040): the rate-limit contract. `shared` is true when every node takes from the same
 * buckets (the limit is global, not per node); @aegis/postgres has one. Keys never carry a secret
 * (the gateway passes a hash of the session).
 */
export interface RateLimiter {
    readonly kind: string;
    readonly shared: boolean;
    take(key: string, now?: number): RateLimitResult | Promise<RateLimitResult>;
}
export interface MemoryRateLimiter extends RateLimiter {
    take(key: string, now?: number): RateLimitResult;
}
/** In-memory token buckets, one per key (session or client address). One process. */
export declare function createRateLimiter({ capacity, refillPerSecond }: RateLimitOptions): MemoryRateLimiter;
export type LogFields = Record<string, string | number | boolean | null | undefined>;
export type Logger = (level: 'info' | 'warn' | 'error', message: string, fields: LogFields) => void;
/** One JSON line per entry on stdout/stderr. */
export declare const jsonLogger: Logger;
/** Never log a full token: keep a prefix and the length, enough to correlate. */
export declare function redact(token: string | undefined | null): string | undefined;
/**
 * Dynamic JSON is compressed with the SAME rule as the lab's shared server
 * (examples/shared/server/server.mjs, compressDynamic): only 200 responses of at
 * least 1 KiB, Brotli quality 4 if accepted, else gzip level 6. Benchmark fairness.
 */
export declare const COMPRESS_MIN_BYTES = 1024;
export declare function sendJson(res: ServerResponse, status: number, body: unknown, headers?: Record<string, string | string[]>): void;
/** Any per-request body (JSON, filled pages): no-store by default, compressed with the rule above. */
export declare function sendDynamic(res: ServerResponse, status: number, payload: Buffer, contentType: string, headers?: Record<string, string | string[]>): void;
//# sourceMappingURL=support.d.ts.map