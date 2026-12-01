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
/**
 * Origin must name this host: https always, http only on loopback (local runs). Sprint 11 (red team
 * RT-11): it must be exactly a serialized origin (no path, no trailing slash) and its scheme must be
 * the request's: https on a TLS connection; else the scheme the proxy forwards (the last
 * `X-Forwarded-Proto` entry); else http on a loopback name (a direct local run) and https elsewhere
 * (TLS terminated in front, as production requires).
 */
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
 * buckets (the limit is global, not per node); @luxel/postgres has one. Keys never carry a secret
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
/**
 * Spends a single-use value once. The static views' form tokens are stored nowhere when they are
 * issued; when one is USED its nonce is claimed here until the token would expire, so the same
 * token is refused a second time. `shared` is true when every node claims in the same place (several
 * nodes need it; @luxel/postgres has one). Keys are hashes, never the token.
 */
export interface ReplayGuard {
    readonly kind: string;
    readonly shared: boolean;
    /** True the first time `key` is claimed before `expiresAt` (ms since the epoch); false after. */
    claim(key: string, expiresAt: number, now?: number): boolean | Promise<boolean>;
}
/** One process: a map of spent keys, swept as they expire, bounded (oldest out). */
export declare function createMemoryReplayGuard(options?: {
    max?: number;
}): ReplayGuard;
/**
 * The address a rate limit keys on. Behind a proxy every request comes from the proxy, so with
 * `LUXEL_TRUST_PROXY=1` the host takes the LAST address of X-Forwarded-For (the one the proxy in
 * front appended). Only for a host that is reachable through that proxy alone.
 */
export declare function clientAddress(req: IncomingMessage, trustProxy?: boolean): string;
/**
 * Sprint 11 (red team RT-5): the key of an address for rate limits. An IPv6 client usually holds a
 * whole /64, so its buckets are per /64; an IPv4-mapped IPv6 address is its IPv4 address.
 */
export declare function addressGroup(address: string): string;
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
/**
 * Sprint 11 (H-PROVENANCE, ADR-048): builds an operator has revoked, by build digest (sha256 of the
 * signed provenance, hex). A host whose own build is listed stops serving (503 on every request,
 * /healthz included) within one poll; `shared` is true when every node reads the same list (several
 * nodes need it in production; @luxel/postgres has one).
 */
export interface RevocationList {
    readonly kind: string;
    readonly shared: boolean;
    /** The revoked digests (64 hex characters each). */
    list(): Promise<readonly string[]>;
    revoke(digest: string): Promise<void>;
}
export declare const BUILD_DIGEST: RegExp;
/** One process. `initial`: digests revoked before start-up (e.g. from LUXEL_REVOKED_BUILDS). */
export declare function createMemoryRevocationList(initial?: readonly string[]): RevocationList;
//# sourceMappingURL=support.d.ts.map