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
    readonly 'AEGIS-E000': readonly ["syntax", "error"];
    readonly 'AEGIS-E001': readonly ["no-function-handler", "error"];
    readonly 'AEGIS-E002': readonly ["no-react-import", "error"];
    readonly 'AEGIS-E003': readonly ["no-hooks", "error"];
    readonly 'AEGIS-E004': readonly ["unknown-component", "error"];
    readonly 'AEGIS-E005': readonly ["duplicate-id", "error"];
    readonly 'AEGIS-E006': readonly ["unknown-bind", "error"];
    readonly 'AEGIS-E007': readonly ["unknown-event", "error"];
    readonly 'AEGIS-E008': readonly ["collection-without-key", "error"];
    readonly 'AEGIS-E009': readonly ["missing-id", "error"];
    readonly 'AEGIS-E010': readonly ["unknown-prop", "error"];
    readonly 'AEGIS-E011': readonly ["invalid-prop-value", "error"];
    readonly 'AEGIS-E012': readonly ["missing-prop", "error"];
    readonly 'AEGIS-E013': readonly ["unknown-reference", "error"];
    readonly 'AEGIS-E014': readonly ["bind-type-mismatch", "error"];
    readonly 'AEGIS-E015': readonly ["invalid-item-template", "error"];
    readonly 'AEGIS-E016': readonly ["item-field-misuse", "error"];
    readonly 'AEGIS-E017': readonly ["text-outside-text", "error"];
    readonly 'AEGIS-E018': readonly ["invalid-view-root", "error"];
    readonly 'AEGIS-E019': readonly ["view-threw", "error"];
    readonly 'AEGIS-E020': readonly ["unresolved-import", "error"];
    readonly 'AEGIS-E021': readonly ["event-conflict", "error"];
    readonly 'AEGIS-E022': readonly ["manifest-grammar", "error"];
    readonly 'AEGIS-E023': readonly ["canvas-layout", "error"];
    readonly 'AEGIS-E024': readonly ["config", "error"];
    readonly 'AEGIS-E025': readonly ["async-component", "error"];
    readonly 'AEGIS-E026': readonly ["non-deterministic-view", "error"];
    readonly 'AEGIS-E027': readonly ["public-output-exposure", "error"];
    readonly 'AEGIS-E028': readonly ["dynamic-attribute", "error"];
    readonly 'AEGIS-E029': readonly ["collection-without-limit", "error"];
    readonly 'AEGIS-E030': readonly ["js-budget", "error"];
    readonly 'AEGIS-E031': readonly ["asef", "error"];
    readonly 'AEGIS-E032': readonly ["collection-over-limit", "error"];
    readonly 'AEGIS-E033': readonly ["payload-too-large", "error"];
    readonly 'AEGIS-E034': readonly ["event-not-allowed", "error"];
    readonly 'AEGIS-E035': readonly ["component-not-allowed", "error"];
    readonly 'AEGIS-E036': readonly ["secret-exposure", "error"];
    readonly 'AEGIS-E037': readonly ["internal-host-exposure", "error"];
    readonly 'AEGIS-E038': readonly ["env-secret-exposure", "error"];
    readonly 'AEGIS-E039': readonly ["data-class", "error"];
    readonly 'AEGIS-E040': readonly ["surface-grammar", "error"];
    readonly 'AEGIS-E041': readonly ["markup-in-data", "error"];
    readonly 'AEGIS-E042': readonly ["surface-inputs", "error"];
    readonly 'AEGIS-E043': readonly ["forbidden-slot", "error"];
    readonly 'AEGIS-E044': readonly ["event-without-policy", "error"];
    readonly 'AEGIS-E045': readonly ["id-without-scope", "error"];
    readonly 'AEGIS-E046': readonly ["rows-over-limit", "error"];
    readonly 'AEGIS-E047': readonly ["options-over-limit", "error"];
    readonly 'AEGIS-E048': readonly ["page-size-over-limit", "error"];
    readonly 'AEGIS-E049': readonly ["missing-translation", "error"];
    readonly 'AEGIS-E050': readonly ["layout-too-deep", "error"];
    readonly 'AEGIS-W001': readonly ["canvas-missing-slot", "warning"];
    readonly 'AEGIS-W002': readonly ["not-verifiable-statically", "warning"];
    readonly 'AEGIS-W003': readonly ["critical-css-over-limit", "warning"];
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