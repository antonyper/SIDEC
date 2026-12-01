import { diagnostic } from './diagnostics.js';
const SQL_WRITE = /\b(INSERT\s+INTO|UPDATE\s+[A-Za-z_"][\w".]*\s+SET|DELETE\s+FROM|MERGE\s+INTO|TRUNCATE\b|CREATE\s+(TABLE|INDEX|SCHEMA|VIEW|SEQUENCE|TYPE|FUNCTION)|DROP\s+(TABLE|INDEX|SCHEMA|VIEW|SEQUENCE|TYPE|FUNCTION)|ALTER\s+(TABLE|INDEX|SCHEMA|VIEW|SEQUENCE|TYPE)|GRANT\s|COPY\s+[\w".]+\s+FROM)/i;
/** The end of the call that starts at `open` (an opening parenthesis), skipping strings and comments. */
function closing(source, open) {
    let depth = 0;
    for (let i = open; i < source.length; i += 1) {
        const c = source[i];
        if (c === '"' || c === "'" || c === '`') {
            const quote = c;
            for (i += 1; i < source.length && source[i] !== quote; i += 1)
                if (source[i] === '\\')
                    i += 1;
            continue;
        }
        if (c === '/' && source[i + 1] === '/') {
            i = source.indexOf('\n', i);
            if (i < 0)
                return source.length;
            continue;
        }
        if (c === '/' && source[i + 1] === '*') {
            i = source.indexOf('*/', i + 2) + 1;
            if (i <= 0)
                return source.length;
            continue;
        }
        if (c === '(' || c === '{' || c === '[')
            depth += 1;
        else if (c === ')' || c === '}' || c === ']') {
            depth -= 1;
            if (depth === 0)
                return i;
        }
    }
    return source.length;
}
const position = (source, index) => {
    const before = source.slice(0, index).split('\n');
    return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
};
/**
 * `refs`: the generated `events.<key>` → [view, event]; `isRead(view, event)` from the contract.
 * Returns one diagnostic per read handler that writes.
 */
export function checkReadHandlers(file, source, refs, isRead) {
    const out = [];
    for (const m of source.matchAll(/\bdefineEvent\s*\(\s*events\.([A-Za-z_$][\w$]*)\s*,/g)) {
        const ref = refs.get(m[1]);
        if (!ref || !isRead(ref[0], ref[1]))
            continue;
        const open = m.index + m[0].indexOf('(');
        const text = source.slice(open, closing(source, open) + 1);
        const at = { file, ...position(source, m.index) };
        const why = /\bctx\s*\.\s*eventId\b|\beventId\b/.test(text)
            ? 'reads the event id, which a read does not have'
            : SQL_WRITE.test(text)
                ? `holds an SQL statement that writes (${(SQL_WRITE.exec(text)?.[1] ?? '').replace(/\s+/g, ' ').trim()})`
                : /\.\s*write\s*\(/.test(text)
                    ? "calls a store's write()"
                    : null;
        if (why) {
            out.push(diagnostic('LUXEL-E055', at, `The handler of "${ref[1]}" (view "${ref[0]}") is a read (effect: 'read') and ${why}.`, "A read changes nothing: no event id, no idempotency, a read-only connection. If it changes data, make it a write (remove effect: 'read' from its policy in server/contract.ts)."));
        }
    }
    return out;
}
/**
 * Sprint 11 (SEC-STATIC-REVIEW, ADR-049): the load of a STATIC view runs once, at start-up, without a
 * session, and what it returns is shown to everyone. Its context has no session, user, roles or
 * scopes; `luxel build` (and `luxel check` on the bundle) refuses a static load whose own text reads
 * them (LUXEL-E056). At run time the context has no `session` either: reading it throws.
 */
export function checkStaticLoads(file, source, refs, isStatic) {
    const out = [];
    for (const m of source.matchAll(/\bdefineLoad\s*\(\s*views\.([A-Za-z_$][\w$]*)\s*,/g)) {
        const view = refs.get(m[1]);
        if (!view || !isStatic(view))
            continue;
        const open = m.index + m[0].indexOf('(');
        const text = source.slice(open, closing(source, open) + 1);
        const found = /\b(session|userId|roles|scopes?)\b/.exec(text);
        if (found) {
            out.push(diagnostic('LUXEL-E056', { file, ...position(source, m.index) }, `The load of the static view "${view}" reads "${found[1]}". A static view is filled once, at start-up, for everyone: there is no session, user, role or scope.`, 'Show only what is the same for everyone, or make the view non-static (drop static: true) to read the session.'));
        }
    }
    return out;
}
/**
 * Sprint 11 (red team RT-4, RT-1): sign-in handlers and their limits, from their own text.
 *   - a view whose accountLimit is "handler" must read `ctx.throttled` in every handler that signs
 *     in (LUXEL-E057): otherwise the per-account limit is gone;
 *   - a public view whose handler signs in, with no `identity`, has no per-account limit
 *     (LUXEL-W004, a warning: the address limit still applies).
 */
export function checkSignInLimits(file, source, refs, view) {
    const out = [];
    for (const m of source.matchAll(/\bdefineEvent\s*\(\s*events\.([A-Za-z_$][\w$]*)\s*,/g)) {
        const ref = refs.get(m[1]);
        if (!ref)
            continue;
        const open = m.index + m[0].indexOf('(');
        const text = source.slice(open, closing(source, open) + 1);
        if (!/\bsignIn\s*\(/.test(text))
            continue;
        const spec = view(ref[0]);
        const at = { file, ...position(source, m.index) };
        if (spec?.accountLimit === 'handler' && !/\bthrottled\b/.test(text)) {
            out.push(diagnostic('LUXEL-E057', at, `The sign-in handler of "${ref[1]}" (view "${ref[0]}") never reads ctx.throttled, and the view's accountLimit is "handler": its per-account limit would be gone.`, 'Read ctx.throttled and ask for a second factor or a CAPTCHA when it is true, or use accountLimit "refuse" or "delay".'));
        }
        else if (spec?.public && !spec.identity) {
            out.push(diagnostic('LUXEL-W004', at, `The handler of "${ref[1]}" (view "${ref[0]}") signs in, and the view names no identity: only the per-address limit applies, no per-account limit.`, `Add identity: '<the username field>' to views.${ref[0]} in luxel.config.ts.`));
        }
    }
    return out;
}
/** The `views.<key>` → view id table from the generated .luxel/server.ts. */
export function viewRefs(types) {
    const refs = new Map();
    for (const m of types.matchAll(/^\s+([A-Za-z_$][\w$]*): viewRef<[^>]+>\("([^"]+)"\)/gm))
        refs.set(m[1], m[2]);
    return refs;
}
/** The `events.<key>` → [view, event] table from the generated .luxel/server.ts. */
export function eventRefs(types) {
    const refs = new Map();
    for (const m of types.matchAll(/^\s+([A-Za-z_$][\w$]*): eventRef<[^>]+>\("([^"]+)", "([^"]+)"\)/gm))
        refs.set(m[1], [m[2], m[3]]);
    return refs;
}
//# sourceMappingURL=read-check.js.map