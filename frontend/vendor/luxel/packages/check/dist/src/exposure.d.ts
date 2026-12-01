import type { Policies } from './policies.js';
export interface Finding {
    code: 'LUXEL-E027' | 'LUXEL-E036' | 'LUXEL-E037' | 'LUXEL-E038';
    what: string;
    /** The matched text, redacted (enough to find it, not enough to reuse it). */
    match: string;
    index: number;
}
/** Built-in secret patterns: well-known key formats, private keys, tokens, credentials in URLs. */
export declare const SECRET_PATTERNS: readonly {
    name: string;
    pattern: RegExp;
}[];
export interface ExposureContext {
    /** Server state paths (bind paths of the contract): server-side names. */
    serverPaths: readonly string[];
    policies: Policies;
    /** Environment to read secret values from (default process.env). */
    env?: Readonly<Record<string, string | undefined>>;
}
/** Everything in `text` that must not be public. */
export declare function findExposures(text: string, ctx: ExposureContext): Finding[];
/** 1-based line and column of an index (for diagnostics on a public output). */
export declare function lineColumn(text: string, index: number): {
    line: number;
    column: number;
};
//# sourceMappingURL=exposure.d.ts.map