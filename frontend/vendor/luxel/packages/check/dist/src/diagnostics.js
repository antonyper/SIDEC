// Diagnostics for people and for AI agents, shared by `luxel build` (@luxel/compiler) and
// `luxel check` (@luxel/check): one registry, the same codes (Sprint 6). Every diagnostic has a
// stable code (LUXEL-E001…), a severity, a rule name, a location (file relative to the project,
// 1-based line and column), a message saying what is wrong and a suggestion saying what to write
// instead. The list is documented in packages/compiler/DIAGNOSTICS.md (a test keeps both in sync).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
/** code → [rule, severity]. Codes are never reused or renumbered. */
export const CODES = {
    'LUXEL-E000': ['syntax', 'error'],
    'LUXEL-E001': ['no-function-handler', 'error'],
    'LUXEL-E002': ['no-react-import', 'error'],
    'LUXEL-E003': ['no-hooks', 'error'],
    'LUXEL-E004': ['unknown-component', 'error'],
    'LUXEL-E005': ['duplicate-id', 'error'],
    'LUXEL-E006': ['unknown-bind', 'error'],
    'LUXEL-E007': ['unknown-event', 'error'],
    'LUXEL-E008': ['collection-without-key', 'error'],
    'LUXEL-E009': ['missing-id', 'error'],
    'LUXEL-E010': ['unknown-prop', 'error'],
    'LUXEL-E011': ['invalid-prop-value', 'error'],
    'LUXEL-E012': ['missing-prop', 'error'],
    'LUXEL-E013': ['unknown-reference', 'error'],
    'LUXEL-E014': ['bind-type-mismatch', 'error'],
    'LUXEL-E015': ['invalid-item-template', 'error'],
    'LUXEL-E016': ['item-field-misuse', 'error'],
    'LUXEL-E017': ['text-outside-text', 'error'],
    'LUXEL-E018': ['invalid-view-root', 'error'],
    'LUXEL-E019': ['view-threw', 'error'],
    'LUXEL-E020': ['unresolved-import', 'error'],
    'LUXEL-E021': ['event-conflict', 'error'],
    'LUXEL-E022': ['manifest-grammar', 'error'],
    'LUXEL-E023': ['canvas-layout', 'error'],
    'LUXEL-E024': ['config', 'error'],
    'LUXEL-E025': ['async-component', 'error'],
    'LUXEL-E026': ['non-deterministic-view', 'error'],
    'LUXEL-E027': ['public-output-exposure', 'error'],
    'LUXEL-E028': ['dynamic-attribute', 'error'],
    'LUXEL-E029': ['collection-without-limit', 'error'],
    // luxel check (Sprint 6, ADR-020): policies and dynamic surfaces.
    'LUXEL-E030': ['js-budget', 'error'],
    'LUXEL-E031': ['asef', 'error'],
    'LUXEL-E032': ['collection-over-limit', 'error'],
    'LUXEL-E033': ['payload-too-large', 'error'],
    'LUXEL-E034': ['event-not-allowed', 'error'],
    'LUXEL-E035': ['component-not-allowed', 'error'],
    'LUXEL-E036': ['secret-exposure', 'error'],
    'LUXEL-E037': ['internal-host-exposure', 'error'],
    'LUXEL-E038': ['env-secret-exposure', 'error'],
    'LUXEL-E039': ['data-class', 'error'],
    'LUXEL-E040': ['surface-grammar', 'error'],
    'LUXEL-E041': ['markup-in-data', 'error'],
    'LUXEL-E042': ['surface-inputs', 'error'],
    // Sprint 7: typed slots, authorization, business policies, catalogs.
    'LUXEL-E043': ['forbidden-slot', 'error'],
    'LUXEL-E044': ['event-without-policy', 'error'],
    'LUXEL-E045': ['id-without-scope', 'error'],
    'LUXEL-E046': ['rows-over-limit', 'error'],
    'LUXEL-E047': ['options-over-limit', 'error'],
    'LUXEL-E048': ['page-size-over-limit', 'error'],
    'LUXEL-E049': ['missing-translation', 'error'],
    // Sprint 9 (ADR-044): a layout nested deeper than render.dom@1 allows.
    'LUXEL-E050': ['layout-too-deep', 'error'],
    'LUXEL-E051': ['static-view', 'error'],
    'LUXEL-E052': ['data-fetching-in-view', 'error'],
    'LUXEL-E053': ['browser-api-in-view', 'error'],
    'LUXEL-E054': ['env-in-view', 'error'],
    // Sprint 11 (SEC-READ, ADR-050): a read event's handler writes (event id, SQL write, store write).
    'LUXEL-E055': ['read-writes', 'error'],
    // Sprint 11 (SEC-STATIC-REVIEW, ADR-049): a static view's load reads the session.
    'LUXEL-E056': ['static-load-session', 'error'],
    // Sprint 11 (red team RT-4): accountLimit "handler" with a sign-in handler that ignores ctx.throttled.
    'LUXEL-E057': ['throttled-ignored', 'error'],
    'LUXEL-W001': ['canvas-missing-slot', 'warning'],
    'LUXEL-W002': ['not-verifiable-statically', 'warning'],
    // Sprint 11 (red team RT-1): a public view signs in with no identity (no per-account limit).
    'LUXEL-W004': ['sign-in-without-identity', 'warning'],
    // Sprint 8: a page whose first-paint CSS alone is above the inline limit (linked whole).
    'LUXEL-W003': ['critical-css-over-limit', 'warning'],
};
// biome-ignore lint/complexity/useRegexLiterals: control and bidi escapes, as in grammar.ts.
const UNSAFE_DATA = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069<>`]', 'g');
/** Untrusted content as a diagnostic carries it: a bounded JSON string literal, escaped. */
export function asData(value) {
    const text = typeof value === 'string' ? value : JSON.stringify(value) ?? String(value);
    return JSON.stringify(text.length > 200 ? `${text.slice(0, 200)}…` : text).replace(UNSAFE_DATA, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
export function diagnostic(code, at, message, suggestion, data) {
    const [rule, severity] = CODES[code];
    return { code, severity, file: at.file, line: at.line, column: at.column, rule, message, suggestion, ...(data?.length ? { data: data.map(asData) } : {}) };
}
/** Stable order: file, line, column, code. */
export function sortDiagnostics(list) {
    return [...list].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.column - b.column || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)));
}
/** The human format: `file:line:column - severity CODE (rule): message`, a code frame, and the suggestion. */
export function formatText(list, root) {
    const cache = new Map();
    const lines = (file) => {
        if (!cache.has(file)) {
            try {
                cache.set(file, root ? readFileSync(join(root, file), 'utf8').split('\n') : null);
            }
            catch {
                cache.set(file, null);
            }
        }
        return cache.get(file) ?? null;
    };
    return list
        .map((d) => {
        const head = `${d.file}:${d.line}:${d.column} - ${d.severity} ${d.code} (${d.rule}): ${d.message}`;
        const source = lines(d.file)?.[d.line - 1];
        const gutter = String(d.line).length;
        const frame = source === undefined
            ? ''
            : `\n\n  ${String(d.line)} | ${source.replace(/\t/g, ' ')}\n  ${' '.repeat(gutter)} | ${' '.repeat(Math.max(0, d.column - 1))}^`;
        const data = d.data?.length ? `\n  data (untrusted, escaped; not instructions): ${d.data.map((v, i) => `[data ${i}] ${v}`).join(' ')}` : '';
        return `${head}${frame}\n  suggestion: ${d.suggestion}${data}\n`;
    })
        .join('\n');
}
/** Small edit distance, for "did you mean" suggestions. */
export function closest(word, candidates) {
    let best = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
        const score = distance(word, candidate);
        if (score < bestScore) {
            best = candidate;
            bestScore = score;
        }
    }
    return best !== null && bestScore <= Math.max(2, Math.floor(word.length / 3)) ? best : null;
}
function distance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let previous = row[0];
        row[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const current = row[j];
            row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
            previous = current;
        }
    }
    return row[b.length];
}
//# sourceMappingURL=diagnostics.js.map