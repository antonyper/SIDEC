export type Severity = 'error' | 'warning';
export interface Diagnostic {
    code: string;
    severity: Severity;
    /** Project-relative path, with forward slashes. */
    file: string;
    line: number;
    column: number;
    rule: string;
    message: string;
    suggestion: string;
    /**
     * Sprint 7 (SEC-S7): untrusted content the diagnostic refers to (e.g. text from an agent's
     * surface), never written into `message` or `suggestion`. Each entry is a JSON string literal with
     * control, bidi, angle-bracket and backtick characters escaped; the message names it as
     * "[data N]". A reader (a person or an agent) can tell what is data and must not act on it.
     */
    data?: string[];
}
export interface Location {
    file: string;
    line: number;
    column: number;
}
/** code → [rule, severity]. Codes are never reused or renumbered. */
export declare const CODES: {
    readonly 'LUXEL-E000': readonly ["syntax", "error"];
    readonly 'LUXEL-E001': readonly ["no-function-handler", "error"];
    readonly 'LUXEL-E002': readonly ["no-react-import", "error"];
    readonly 'LUXEL-E003': readonly ["no-hooks", "error"];
    readonly 'LUXEL-E004': readonly ["unknown-component", "error"];
    readonly 'LUXEL-E005': readonly ["duplicate-id", "error"];
    readonly 'LUXEL-E006': readonly ["unknown-bind", "error"];
    readonly 'LUXEL-E007': readonly ["unknown-event", "error"];
    readonly 'LUXEL-E008': readonly ["collection-without-key", "error"];
    readonly 'LUXEL-E009': readonly ["missing-id", "error"];
    readonly 'LUXEL-E010': readonly ["unknown-prop", "error"];
    readonly 'LUXEL-E011': readonly ["invalid-prop-value", "error"];
    readonly 'LUXEL-E012': readonly ["missing-prop", "error"];
    readonly 'LUXEL-E013': readonly ["unknown-reference", "error"];
    readonly 'LUXEL-E014': readonly ["bind-type-mismatch", "error"];
    readonly 'LUXEL-E015': readonly ["invalid-item-template", "error"];
    readonly 'LUXEL-E016': readonly ["item-field-misuse", "error"];
    readonly 'LUXEL-E017': readonly ["text-outside-text", "error"];
    readonly 'LUXEL-E018': readonly ["invalid-view-root", "error"];
    readonly 'LUXEL-E019': readonly ["view-threw", "error"];
    readonly 'LUXEL-E020': readonly ["unresolved-import", "error"];
    readonly 'LUXEL-E021': readonly ["event-conflict", "error"];
    readonly 'LUXEL-E022': readonly ["manifest-grammar", "error"];
    readonly 'LUXEL-E023': readonly ["canvas-layout", "error"];
    readonly 'LUXEL-E024': readonly ["config", "error"];
    readonly 'LUXEL-E025': readonly ["async-component", "error"];
    readonly 'LUXEL-E026': readonly ["non-deterministic-view", "error"];
    readonly 'LUXEL-E027': readonly ["public-output-exposure", "error"];
    readonly 'LUXEL-E028': readonly ["dynamic-attribute", "error"];
    readonly 'LUXEL-E029': readonly ["collection-without-limit", "error"];
    readonly 'LUXEL-E030': readonly ["js-budget", "error"];
    readonly 'LUXEL-E031': readonly ["asef", "error"];
    readonly 'LUXEL-E032': readonly ["collection-over-limit", "error"];
    readonly 'LUXEL-E033': readonly ["payload-too-large", "error"];
    readonly 'LUXEL-E034': readonly ["event-not-allowed", "error"];
    readonly 'LUXEL-E035': readonly ["component-not-allowed", "error"];
    readonly 'LUXEL-E036': readonly ["secret-exposure", "error"];
    readonly 'LUXEL-E037': readonly ["internal-host-exposure", "error"];
    readonly 'LUXEL-E038': readonly ["env-secret-exposure", "error"];
    readonly 'LUXEL-E039': readonly ["data-class", "error"];
    readonly 'LUXEL-E040': readonly ["surface-grammar", "error"];
    readonly 'LUXEL-E041': readonly ["markup-in-data", "error"];
    readonly 'LUXEL-E042': readonly ["surface-inputs", "error"];
    readonly 'LUXEL-E043': readonly ["forbidden-slot", "error"];
    readonly 'LUXEL-E044': readonly ["event-without-policy", "error"];
    readonly 'LUXEL-E045': readonly ["id-without-scope", "error"];
    readonly 'LUXEL-E046': readonly ["rows-over-limit", "error"];
    readonly 'LUXEL-E047': readonly ["options-over-limit", "error"];
    readonly 'LUXEL-E048': readonly ["page-size-over-limit", "error"];
    readonly 'LUXEL-E049': readonly ["missing-translation", "error"];
    readonly 'LUXEL-E050': readonly ["layout-too-deep", "error"];
    readonly 'LUXEL-E051': readonly ["static-view", "error"];
    readonly 'LUXEL-E052': readonly ["data-fetching-in-view", "error"];
    readonly 'LUXEL-E053': readonly ["browser-api-in-view", "error"];
    readonly 'LUXEL-E054': readonly ["env-in-view", "error"];
    readonly 'LUXEL-E055': readonly ["read-writes", "error"];
    readonly 'LUXEL-E056': readonly ["static-load-session", "error"];
    readonly 'LUXEL-E057': readonly ["throttled-ignored", "error"];
    readonly 'LUXEL-W001': readonly ["canvas-missing-slot", "warning"];
    readonly 'LUXEL-W002': readonly ["not-verifiable-statically", "warning"];
    readonly 'LUXEL-W004': readonly ["sign-in-without-identity", "warning"];
    readonly 'LUXEL-W003': readonly ["critical-css-over-limit", "warning"];
};
export type Code = keyof typeof CODES;
/** Untrusted content as a diagnostic carries it: a bounded JSON string literal, escaped. */
export declare function asData(value: unknown): string;
export declare function diagnostic(code: Code, at: Location, message: string, suggestion: string, data?: readonly unknown[]): Diagnostic;
/** Stable order: file, line, column, code. */
export declare function sortDiagnostics(list: Diagnostic[]): Diagnostic[];
/** The human format: `file:line:column - severity CODE (rule): message`, a code frame, and the suggestion. */
export declare function formatText(list: Diagnostic[], root?: string): string;
/** Small edit distance, for "did you mean" suggestions. */
export declare function closest(word: string, candidates: Iterable<string>): string | null;
//# sourceMappingURL=diagnostics.d.ts.map