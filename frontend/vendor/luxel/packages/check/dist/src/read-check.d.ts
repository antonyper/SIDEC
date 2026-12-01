import type { Diagnostic } from './diagnostics.js';
/**
 * `refs`: the generated `events.<key>` → [view, event]; `isRead(view, event)` from the contract.
 * Returns one diagnostic per read handler that writes.
 */
export declare function checkReadHandlers(file: string, source: string, refs: ReadonlyMap<string, readonly [string, string]>, isRead: (view: string, event: string) => boolean): Diagnostic[];
/**
 * Sprint 11 (SEC-STATIC-REVIEW, ADR-049): the load of a STATIC view runs once, at start-up, without a
 * session, and what it returns is shown to everyone. Its context has no session, user, roles or
 * scopes; `luxel build` (and `luxel check` on the bundle) refuses a static load whose own text reads
 * them (LUXEL-E056). At run time the context has no `session` either: reading it throws.
 */
export declare function checkStaticLoads(file: string, source: string, refs: ReadonlyMap<string, string>, isStatic: (view: string) => boolean): Diagnostic[];
/**
 * Sprint 11 (red team RT-4, RT-1): sign-in handlers and their limits, from their own text.
 *   - a view whose accountLimit is "handler" must read `ctx.throttled` in every handler that signs
 *     in (LUXEL-E057): otherwise the per-account limit is gone;
 *   - a public view whose handler signs in, with no `identity`, has no per-account limit
 *     (LUXEL-W004, a warning: the address limit still applies).
 */
export declare function checkSignInLimits(file: string, source: string, refs: ReadonlyMap<string, readonly [string, string]>, view: (viewId: string) => {
    public?: boolean;
    identity?: string;
    accountLimit?: string;
} | undefined): Diagnostic[];
/** The `views.<key>` → view id table from the generated .luxel/server.ts. */
export declare function viewRefs(types: string): Map<string, string>;
/** The `events.<key>` → [view, event] table from the generated .luxel/server.ts. */
export declare function eventRefs(types: string): Map<string, readonly [string, string]>;
//# sourceMappingURL=read-check.d.ts.map