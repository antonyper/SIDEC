import type { Result } from './schema.js';
/** {0}…{9}: a message template's placeholders must be dense from 0 (each argument used). */
export declare function placeholderCount(form: string): number | null;
export declare const ERROR_CODES: readonly ['STATE_CONFLICT', 'TOKEN_EXPIRED', 'TOKEN_INVALID', 'INCOMPATIBLE', 'VALIDATION', 'UNAUTHENTICATED', 'FORBIDDEN', 'RATE_LIMITED', 'PAYLOAD_TOO_LARGE', 'INSUFFICIENT_FUNDS', 'IDEMPOTENCY_MISMATCH', 'NOT_FOUND', 'INTERNAL'];
/** The recovery each code demands is part of the protocol (VSA-0001 §7). */
export declare function errorRecoveryProblem(code: string, recovery: string, hasRetryAfter: boolean): string | null;
/**
 * JSON.parse reviver (Sprint 7, SEC-S7): refuses `__proto__`, `constructor` and `prototype` as a
 * key at any depth, and turns every object into one without a prototype, so nothing parsed can
 * reach Object.prototype through a later merge or lookup.
 */
export declare function revive(key: string, value: unknown): unknown;
/** Size-checks and parses JSON received as text (before any grammar check). */
export declare function parseJson(raw: string): Result<unknown>;
//# sourceMappingURL=codes.d.ts.map