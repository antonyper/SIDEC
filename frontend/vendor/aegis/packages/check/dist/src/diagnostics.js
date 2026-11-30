// Diagnostics for people and for AI agents, shared by `aegis build` (@aegis/compiler) and
// `aegis check` (@aegis/check): one registry, the same codes (Sprint 6). Every diagnostic has a
// stable code (AEGIS-E001…), a severity, a rule name, a location (file relative to the project,
// 1-based line and column), a message saying what is wrong and a suggestion saying what to write
// instead. The list is documented in packages/compiler/DIAGNOSTICS.md (a test keeps both in sync).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
/** code → [rule, severity]. Codes are never reused or renumbered. */
export const CODES = {
    'AEGIS-E000': ['syntax', 'error'],
    'AEGIS-E001': ['no-function-handler', 'error'],
    'AEGIS-E002': ['no-react-import', 'error'],
    'AEGIS-E003': ['no-hooks', 'error'],
    'AEGIS-E004': ['unknown-component', 'error'],
    'AEGIS-E005': ['duplicate-id', 'error'],
    'AEGIS-E006': ['unknown-bind', 'error'],
    'AEGIS-E007': ['unknown-event', 'error'],
    'AEGIS-E008': ['collection-without-key', 'error'],
    'AEGIS-E009': ['missing-id', 'error'],
    'AEGIS-E010': ['unknown-prop', 'error'],
    'AEGIS-E011': ['invalid-prop-value', 'error'],
    'AEGIS-E012': ['missing-prop', 'error'],
    'AEGIS-E013': ['unknown-reference', 'error'],
    'AEGIS-E014': ['bind-type-mismatch', 'error'],
    'AEGIS-E015': ['invalid-item-template', 'error'],
    'AEGIS-E016': ['item-field-misuse', 'error'],
    'AEGIS-E017': ['text-outside-text', 'error'],
    'AEGIS-E018': ['invalid-view-root', 'error'],
    'AEGIS-E019': ['view-threw', 'error'],
    'AEGIS-E020': ['unresolved-import', 'error'],
    'AEGIS-E021': ['event-conflict', 'error'],
    'AEGIS-E022': ['manifest-grammar', 'error'],
    'AEGIS-E023': ['canvas-layout', 'error'],
    'AEGIS-E024': ['config', 'error'],
    'AEGIS-E025': ['async-component', 'error'],
    'AEGIS-E026': ['non-deterministic-view', 'error'],
    'AEGIS-E027': ['public-output-exposure', 'error'],
    'AEGIS-E028': ['dynamic-attribute', 'error'],
    'AEGIS-E029': ['collection-without-limit', 'error'],
    // aegis check (Sprint 6, ADR-020): policies and dynamic surfaces.
    'AEGIS-E030': ['js-budget', 'error'],
    'AEGIS-E031': ['asef', 'error'],
    'AEGIS-E032': ['collection-over-limit', 'error'],
    'AEGIS-E033': ['payload-too-large', 'error'],
    'AEGIS-E034': ['event-not-allowed', 'error'],
    'AEGIS-E035': ['component-not-allowed', 'error'],
    'AEGIS-E036': ['secret-exposure', 'error'],
    'AEGIS-E037': ['internal-host-exposure', 'error'],
    'AEGIS-E038': ['env-secret-exposure', 'error'],
    'AEGIS-E039': ['data-class', 'error'],
    'AEGIS-E040': ['surface-grammar', 'error'],
    'AEGIS-E041': ['markup-in-data', 'error'],
    'AEGIS-E042': ['surface-inputs', 'error'],
    // Sprint 7: typed slots, authorization, business policies, catalogs.
    'AEGIS-E043': ['forbidden-slot', 'error'],
    'AEGIS-E044': ['event-without-policy', 'error'],
    'AEGIS-E045': ['id-without-scope', 'error'],
    'AEGIS-E046': ['rows-over-limit', 'error'],
    'AEGIS-E047': ['options-over-limit', 'error'],
    'AEGIS-E048': ['page-size-over-limit', 'error'],
    'AEGIS-E049': ['missing-translation', 'error'],
    // Sprint 9 (ADR-044): a layout nested deeper than render.dom@1 allows.
    'AEGIS-E050': ['layout-too-deep', 'error'],
    'AEGIS-W001': ['canvas-missing-slot', 'warning'],
    'AEGIS-W002': ['not-verifiable-statically', 'warning'],
    // Sprint 8: a page whose first-paint CSS alone is above the inline limit (linked whole).
    'AEGIS-W003': ['critical-css-over-limit', 'warning'],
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