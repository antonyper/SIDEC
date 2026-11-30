export interface Policies {
    /** Executable JavaScript a page of each view downloads, Brotli, KiB. Static. */
    jsBudgetKiB?: number;
    /** Bytes of a cold first load, KiB. Depends on the data: needs measurement (static lower bound reported). */
    initialTransferKiB?: number;
    /** App-specific executable bytes in the browser. Static; only 0 exists. */
    asef?: 0;
    /** Every collection declares maxItems, at most this many. Static. */
    maxCollectionItems?: number;
    /** Sprint 7: rows a row collection with inputs (a form's lines) may hold. Static. */
    maxRows?: number;
    /** Sprint 7: options a select may list (an options() path). Static. */
    maxOptions?: number;
    /** Sprint 7: items a table (a row collection without inputs) shows per page; the rest is paginated on the server. Static. */
    pageSize?: number;
    /** The largest event request a view or surface can produce, bytes. Static. */
    maxPayloadBytes?: number;
    /** Size of a dynamic surface (untrusted JSON from an agent), bytes. Static (per surface). */
    maxSurfaceBytes?: number;
    /** Events views and surfaces may send: "contract" (default: any the contract declares) or a list. Static. */
    allowedEvents?: 'contract' | readonly string[];
    /** Components a view or a dynamic surface may use. Static. */
    allowedComponents?: readonly string[];
    /** Exposure: what must never appear in a public output or a surface. Static. */
    exposure?: {
        /** Extra secret patterns (regular expression sources), besides the built-in ones. */
        secrets?: readonly string[];
        /** Internal host names or patterns ("*.internal", "db.lab.local", "10.0.*"). */
        internalHosts?: readonly string[];
        /** Environment variables whose values are secret (their values are looked for). */
        secretEnv?: readonly string[];
        /** Server-only names (tables, internal identifiers) that must stay on the server. */
        serverOnly?: readonly string[];
    };
    /** The most sensitive data class a public (anonymous) view may show. Static. Default "internal". */
    publicMaxDataClass?: 'public' | 'internal' | 'confidential' | 'restricted';
    /** Throughput and latency under load: never verifiable statically. */
    scalability?: {
        rps?: number;
        p95Ms?: number;
    };
}
export type Verifiability = 'static' | 'measurement';
/** Which policies aegis check can prove from the build alone. */
export declare const POLICY_KINDS: Record<keyof Policies, Verifiability>;
export declare const DEFAULT_POLICIES: Required<Pick<Policies, 'asef' | 'maxSurfaceBytes' | 'allowedEvents' | 'publicMaxDataClass'>>;
/** One policy's verdict in a check report. */
export interface PolicyResult {
    policy: keyof Policies;
    verifiability: Verifiability;
    verdict: 'pass' | 'fail' | 'NOT VERIFIABLE STATICALLY';
    detail: string;
}
export declare const DATA_CLASS_RANK: {
    readonly public: 0;
    readonly internal: 1;
    readonly confidential: 2;
    readonly restricted: 3;
};
/** Zone kind → the component a compiled view or a surface uses for it. */
export declare const COMPONENT_OF_KIND: Record<string, string>;
//# sourceMappingURL=policies.d.ts.map