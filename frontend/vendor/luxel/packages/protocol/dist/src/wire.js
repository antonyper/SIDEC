// The VSA event wire (VSA-0001 §5.3; 0.6 ADR-016, 0.7 Sprint 7). One semantics of operations, two forms of
// addressing:
//   - compiled views (the manifest has `addresses`) address a zone by its INDEX (the slot index);
//   - views generated at run time (no `addresses`) address a zone by its PATH (its zoneId).
// Messages travel as compiled templates: a text is either a plain string or [index, ...args],
// where `index` points into manifest.texts. Bind paths and server names never travel.
//
// Request (client → POST /_luxel/event), a JSON array (0.8, Sprint 9, ADR-042):
//   [vsa, viewId, event, eventId, stateVersion, inputs, param?]     a write
//   [vsa, viewId, event, stateVersion, inputs, param?]              0.9: a read (Sprint 11, ADR-050)
//     A read is an event whose manifest declaration has `read: true`: it has no effect, so it has
//     no event id (no idempotency). A read that carries one is refused, like a write without one.
//     The page's stable context travels in request headers, where HTTP/2's HPACK indexes it after
//     the first request: `Avt: <viewToken>` (0.8.1, Sprint 10; 0.8.0 named it `X-Luxel-View`) and
//     `X-CSRF-Token: <csrf>`. The body carries only what changes per event. (0.7 had the view token
//     at [5]; a 0.7 request is INCOMPATIBLE.)
//     event   index into manifest.events
//     inputs  the event's field values, in the order of manifest.events[event].fields; 0.7: a
//             `rows` field is [[key, ...input values]…], bounded by its collection and row
//     param   the item key, only for an event that declares one
// Success (gateway → client), a JSON array:
//   [stateVersion, ops, extras?]      extras: { t?: new viewToken, n?: navigate, r?: 1 (replayed) }
//     stateVersion  0.7: the version the view is at, derived by the server from the resources it
//                   shows; the client adopts it (it never computes with it)
//     op: [address, state]              set
//         [address]                     clear
//         [address, key, itemState]     item (update one item of a collection)
//         [address, key, 0]             remove one item (0.7)
//         [address, key, itemState, p]  insert an item after the item p ("" = first) (0.7)
//         [address, key, 0, p]          move an item after the item p (0.7)
//     state: { t?: text, d?: disabled, s?: 'i'|'p'|'e'|'s', v?: value, a?: amountCents,
//              o?: overlay, n?: number | number[] (0.7), l?: [item…] (the whole list of a
//              collection, or the options of a select) }
//     item:  { k, t?: text | text[] (rows), d?, v?: string[], n?: number[], e?: number[] }
// Failure (gateway → client), a JSON object:
//   { e: code, m: message (text or [index, ...args]), r: recovery, v?: stateVersion, w?: retryAfterMs }
//
// Decoding resolves addresses to zone ids and composes messages, then validates the result with
// the same closed grammar as the internal forms (validate.ts): nothing undecoded reaches the core.
import { EVENT_ID, ID, ITEM_KEY, LIMITS, MAX_OPS, MAX_TEXT_INDEX, plainTextProblem, SEMVER, TOKEN } from './grammar.js';
import { PROTOCOL_VERSION } from './messages.js';
import { isInt, itemProblem, zoneStateProblem } from './lean.js';
import { isRecord } from './schema.js';
import { ERROR_CODES } from './codes.js';
/**
 * 0.8.1 (Sprint 10, ADR-046): the request header that carries the view token. Short (RFC 6648: no
 * "X-" prefix) and not a CORS-safelisted name, so a cross-origin request with it needs a preflight
 * the gateway never grants. 0.8.0 called it `X-Luxel-View`; the gateway refuses that name.
 */
export const VIEW_TOKEN_HEADER = 'Avt';
/** The 0.8.0 name, refused by a 0.8.1 gateway (INCOMPATIBLE → the page loads again). */
export const LEGACY_VIEW_TOKEN_HEADER = 'X-Luxel-View';
const STATUS = { i: 'idle', p: 'processing', e: 'error', s: 'success' };
const STATUS_CODE = { idle: 'i', processing: 'p', error: 'e', success: 's' };
const bad = (path, message) => ({ ok: false, errors: [{ path, message }] });
/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */
/**
 * Composes a message: the template's {n} replaced by args[n]. The result is plain text. Every
 * argument must be used and every placeholder must have its argument (Sprint 7: checked without
 * counting, so the browser does no arithmetic here either).
 */
export function composeMessage(templates, ref, path = '$') {
    if (!Array.isArray(ref) || ref.length < 1 || !isInt(ref[0], 0, MAX_TEXT_INDEX))
        return bad(path, 'message');
    const form = templates?.[ref[0]];
    if (form === undefined)
        return bad(path, `no message ${ref[0]}`);
    const args = ref.slice(1);
    for (const [i, arg] of args.entries()) {
        if (typeof arg !== 'string')
            return bad(`${path}[${i}]`, 'string');
        // Sprint 11 (SEC-FUZZ-DIFF): placeholders are {0}..{9}; an 11th argument has none ("{10}" is text).
        const problem = plainTextProblem(arg, 512) ?? (i < 10 && form.includes(`{${i}}`) ? null : 'argument not in the message');
        if (problem)
            return bad(`${path}[${i}]`, problem);
    }
    let missing = false;
    // biome-ignore lint/complexity/noCommaOperator: the smallest form; this code ships in the core module (byte budget).
    // biome-ignore lint/suspicious/noAssignInExpressions: same reason: it marks a missing argument while replacing.
    const text = form.replace(/\{(\d)\}/g, (_m, n) => args[n] ?? ((missing = true), ''));
    // Pieces that are plain text alone could still form markup together ("<" + "b>"): checked again.
    const problem = missing ? 'missing argument' : plainTextProblem(text);
    return problem ? bad(path, `composed message ${problem}`) : { ok: true, value: text };
}
function decodeText(templates, value, path) {
    if (typeof value === 'string')
        return { ok: true, value };
    return composeMessage(templates, value, path);
}
/**
 * First step on the gateway: the version and the view. A JSON object (the 0.5 and earlier
 * EventRequest) is reported as `legacy` so the gateway can answer INCOMPATIBLE in the format the
 * old client reads.
 */
export function readRequestHead(value) {
    if (isRecord(value)) {
        const vsa = typeof value['vsa'] === 'string' && SEMVER.test(value['vsa']) ? value['vsa'] : null;
        return { ok: false, legacy: true, vsa, errors: [{ path: '$', message: 'not a 0.6 request (an object)' }] };
    }
    // 5..8: a read is 5–6 elements (0.9); a 0.7 request (one element more) still reaches the version
    // check and gets INCOMPATIBLE.
    if (!Array.isArray(value) || value.length < 5 || value.length > 8)
        return bad('$', 'a request is [vsa, viewId, event, eventId?, stateVersion, inputs, param?]');
    const [vsa, viewId] = value;
    if (typeof vsa !== 'string' || !SEMVER.test(vsa))
        return bad('$[0]', 'must be a version x.y.z');
    if (typeof viewId !== 'string' || !ID.test(viewId))
        return bad('$[1]', 'must be a view id');
    return { ok: true, value: { vsa, viewId, body: value } };
}
/**
 * Second step on the gateway: the event against the view's manifest (index, fields, param). 0.8:
 * the view token comes from the `Avt` request header (`viewToken`, 0.8.1), never from the body or
 * the URL.
 */
export function decodeEventRequest(head, manifest, viewToken) {
    if (manifest.viewId !== head.viewId)
        return bad('$[1]', 'manifest of another view');
    const event = head.body[2];
    if (!isInt(event, 0, LIMITS.maxEvents - 1))
        return bad('$[2]', 'must be an event index');
    const decl = manifest.events[event];
    if (!decl)
        return bad('$[2]', 'no such event in this view');
    // 0.9 (ADR-050): the manifest says which shape the body has. A read has no event id: every
    // later element moves one place left, and the error paths below name the real positions.
    const read = decl.read === true;
    const at = (i) => `$[${read ? i - 1 : i}]`;
    const body = read ? [head.body[0], head.body[1], head.body[2], undefined, ...head.body.slice(3)] : head.body;
    const [, , , eventId, stateVersion, inputs, param] = body;
    if (head.body.length > (read ? 6 : 7) || head.body.length < (read ? 5 : 6))
        return bad('$', read ? 'a request is [vsa, viewId, event, stateVersion, inputs, param?] for a read' : 'a request is [vsa, viewId, event, eventId, stateVersion, inputs, param?] for a write');
    if (!read && (typeof eventId !== 'string' || !EVENT_ID.test(eventId)))
        return bad('$[3]', 'must be an event id ([A-Za-z0-9_-]{16,64})');
    if (!isInt(stateVersion))
        return bad(at(4), 'must be a state version');
    if (typeof viewToken !== 'string' || !TOKEN.test(viewToken))
        return bad(VIEW_TOKEN_HEADER, 'must be a token');
    if (!Array.isArray(inputs) || inputs.length !== decl.fields.length)
        return bad(at(5), `must hold the event's ${decl.fields.length} input(s)`);
    const payload = {};
    for (const [i, field] of decl.fields.entries()) {
        const value = inputs[i];
        const zone = manifest.zones.find((z) => z.zoneId === field.name);
        if (field.type === 'rows') {
            const rows = decodeRows(value, zone, `${at(5)}[${i}]`);
            if (!rows.ok)
                return rows;
            payload[field.name] = rows.value;
            continue;
        }
        if (typeof value !== 'string')
            return bad(`${at(5)}[${i}]`, 'an input is a string');
        const max = Math.min(LIMITS.maxInputLength, zone?.input?.maxLength ?? LIMITS.maxInputLength);
        const problem = plainTextProblem(value, max);
        if (problem)
            return bad(`${at(5)}[${i}]`, problem);
        payload[field.name] = value;
    }
    if (decl.param) {
        if (typeof param !== 'string' || !ITEM_KEY.test(param))
            return bad(at(6), 'must be an item key');
    }
    else if (body.length === 7) {
        return bad(at(6), 'this event takes no parameter');
    }
    return {
        ok: true,
        value: {
            vsa: head.vsa,
            type: 'EventRequest',
            viewId: head.viewId,
            ...(read ? {} : { eventId: eventId }),
            event: decl.event,
            stateVersion,
            viewToken,
            payload,
            ...(decl.param ? { param: param } : {}),
        },
    };
}
/**
 * 0.7: the rows of a `rows` field, against the row template of its collection zone: at most
 * maxItems rows, each [key, ...one value per input slot], keys unique and well-formed, every value
 * bounded plain text. Depth is fixed (an array of arrays of strings): nothing deeper is accepted.
 */
function decodeRows(value, zone, path) {
    const row = zone?.collection?.row;
    if (!row || !Array.isArray(value) || value.length > (zone?.collection?.maxItems ?? 0))
        return bad(path, 'rows of a row collection, at most maxItems');
    const keys = new Set();
    for (const [r, cells] of value.entries()) {
        if (!Array.isArray(cells) || cells.length !== row.inputs.length + 1)
            return bad(`${path}[${r}]`, `a row is [key, ...${row.inputs.length} value(s)]`);
        const [key, ...values] = cells;
        if (typeof key !== 'string' || !ITEM_KEY.test(key) || keys.has(key))
            return bad(`${path}[${r}][0]`, 'a unique item key');
        keys.add(key);
        for (const [c, cell] of values.entries()) {
            const problem = typeof cell === 'string' ? plainTextProblem(cell, row.inputs[c]?.maxLength ?? LIMITS.maxInputLength) : 'string';
            if (problem)
                return bad(`${path}[${r}][${c + 1}]`, problem);
        }
    }
    return { ok: true, value: value };
}
/**
 * Client side: the compact request BODY for one event (index and field order from the manifest).
 * 0.8: the view token is not in it; the transport sends it in the `Avt` header (0.8.1).
 */
export function encodeEventRequest(manifest, request) {
    const index = manifest.events.findIndex((e) => e.event === request.event);
    const decl = manifest.events[index];
    if (!decl)
        throw new Error(`no event ${request.event}`);
    const inputs = decl.fields.map((f) => request.payload[f.name] ?? '');
    // 0.9 (ADR-050): a read carries no event id.
    const body = [PROTOCOL_VERSION, manifest.viewId, index, ...(decl.read ? [] : [request.eventId]), request.stateVersion, inputs];
    if (decl.param && request.param !== undefined)
        body.push(request.param);
    return JSON.stringify(body);
}
function encodeItem(item) {
    const out = {};
    if (item.text !== undefined)
        out.t = item.text;
    if (item.disabled !== undefined)
        out.d = item.disabled;
    if (item.values !== undefined)
        out.v = item.values;
    if (item.numbers !== undefined)
        out.n = item.numbers;
    if (item.enums !== undefined)
        out.e = item.enums;
    return out;
}
function encodeState(state) {
    const out = {};
    if (state.text !== undefined)
        out.t = state.text;
    if (state.disabled !== undefined)
        out.d = state.disabled;
    if (state.status !== undefined)
        out.s = STATUS_CODE[state.status];
    if (state.value !== undefined)
        out.v = state.value;
    if (state.amountCents !== undefined)
        out.a = state.amountCents;
    if (state.overlay !== undefined)
        out.o = state.overlay;
    if (state.number !== undefined)
        out.n = state.number;
    if (state.items !== undefined)
        out.l = state.items.map(({ key, ...rest }) => ({ k: key, ...encodeItem(rest) }));
    return out;
}
/**
 * Gateway side: the compact success answer. `addresses` (the manifest's) switches to index
 * addressing; without it zones are addressed by path.
 */
export function encodeEventResponse(response, addresses) {
    const index = addresses ? new Map(addresses.map((z, i) => [z, i])) : null;
    const address = (zoneId) => {
        if (!index)
            return zoneId;
        const i = index.get(zoneId);
        if (i === undefined)
            throw new Error(`zone ${zoneId} has no address in this view`);
        return i;
    };
    const ops = response.ops.map((op) => {
        const a = address(op.zoneId);
        switch (op.op) {
            case 'clear':
                return [a];
            case 'item':
                return [a, op.key, encodeItem(op.state)];
            case 'remove':
                return [a, op.key, 0];
            case 'insert':
                return [a, op.key, encodeItem(op.state), op.after];
            case 'move':
                return [a, op.key, 0, op.after];
            default:
                return [a, encodeState(op.state)];
        }
    });
    const extras = {};
    if (response.viewToken)
        extras.t = response.viewToken;
    if (response.navigate)
        extras.n = response.navigate;
    if (response.replayed)
        extras.r = 1;
    return JSON.stringify(Object.keys(extras).length ? [response.stateVersion, ops, extras] : [response.stateVersion, ops]);
}
/** Gateway side: the compact failure answer (0.7: the message may be a compiled message ref). */
export function encodeErrorResponse(error) {
    return JSON.stringify({
        e: error.code,
        m: error.message,
        r: error.recovery,
        ...(error.stateVersion === undefined ? {} : { v: error.stateVersion }),
        ...(error.retryAfterMs === undefined ? {} : { w: error.retryAfterMs }),
    });
}
const reject = (path, message) => {
    throw { path, message };
};
const KEYS = { t: 'text', d: 'disabled', s: 'status', v: 'value', a: 'amountCents', o: 'overlay', n: 'number', l: 'items' };
const ITEM_KEYS = { k: 'key', t: 'text', d: 'disabled', v: 'values', n: 'numbers', e: 'enums' };
function decodeTextOrThrow(view, value, path) {
    const text = decodeText(view.texts, value, path);
    return text.ok ? text.value : reject(text.errors[0].path, text.errors[0].message);
}
/** Compact item → ItemState (keys renamed, texts composed); itemProblem / zoneStateProblem check it. */
function decodeItem(view, value, path) {
    if (!isRecord(value))
        reject(path, globalThis.__LUXEL_TERSE__ ? '' : 'object');
    const out = {};
    for (const [k, v] of Object.entries(value)) {
        const at = `${path}.${k}`;
        out[Object.hasOwn(ITEM_KEYS, k) ? ITEM_KEYS[k] : reject(at, globalThis.__LUXEL_TERSE__ ? '' : 'unknown field')] =
            // A row's texts are one text per text slot (0.7); a list of plain items has one.
            k === 't' ? (Array.isArray(v) && typeof v[0] !== 'number' ? v.map((x, i) => decodeTextOrThrow(view, x, `${at}[${i}]`)) : decodeTextOrThrow(view, v, at)) : v;
    }
    return out;
}
/** Compact state → ZoneState (keys renamed, messages composed); zoneStateProblem then checks it. */
function decodeState(view, value, path) {
    if (!isRecord(value))
        reject(path, globalThis.__LUXEL_TERSE__ ? '' : 'object');
    const out = {};
    for (const [k, v] of Object.entries(value)) {
        const at = `${path}.${k}`;
        const key = Object.hasOwn(KEYS, k) ? KEYS[k] : reject(at, globalThis.__LUXEL_TERSE__ ? '' : 'unknown field');
        out[key] =
            k === 't'
                ? decodeTextOrThrow(view, v, at)
                : k === 's'
                    ? typeof v === 'string' && Object.hasOwn(STATUS, v)
                        ? STATUS[v]
                        : reject(at, globalThis.__LUXEL_TERSE__ ? '' : 'status')
                    : k === 'l'
                        ? (Array.isArray(v) ? v : reject(at, globalThis.__LUXEL_TERSE__ ? '' : 'list')).map((item, i) => decodeItem(view, item, `${at}[${i}]`))
                        : v;
    }
    return out;
}
function decodeAddress(view, value, path) {
    // An index the table has: its entry exists (no bound computed in the browser).
    if (view.addresses)
        return isInt(value) && view.addresses[value] !== undefined ? view.addresses[value] : reject(path, globalThis.__LUXEL_TERSE__ ? '' : 'by index');
    return typeof value === 'string' && ID.test(value) && view.zones.has(value) ? value : reject(path, globalThis.__LUXEL_TERSE__ ? '' : 'by path');
}
/**
 * An error answer. Sprint 7: in the browser the code is checked by its form, not against the list,
 * and the code/recovery pairing is not re-checked: the gateway enforces both before it sends
 * (gateway.ts `error`, and validateErrorResponse on its own answers), and the runtime only shows
 * the message and follows the recovery, which stays one of four. This keeps the core module within
 * its byte budget.
 */
function decodeError(view, value) {
    for (const key of Object.keys(value))
        if (!['e', 'm', 'r', 'v', 'w'].includes(key))
            reject(`$.${key}`, globalThis.__LUXEL_TERSE__ ? '' : 'unknown field');
    const { e: code, m: raw, r: recovery, v: version, w: retry } = value;
    if (typeof code !== 'string' || !/^[A-Z_]{1,32}$/.test(code))
        reject('$.e', globalThis.__LUXEL_TERSE__ ? '' : 'code');
    // 0.7: a message is plain text or a compiled message of the view ([index, ...args]).
    const message = decodeTextOrThrow(view, raw, '$.m');
    const problem = plainTextProblem(message, 512);
    if (problem)
        reject('$.m', problem);
    if (!['none', 'retry', 'refresh', 'full-sync'].includes(recovery))
        reject('$.r', globalThis.__LUXEL_TERSE__ ? '' : 'recovery');
    if (version !== undefined && !isInt(version))
        reject('$.v', globalThis.__LUXEL_TERSE__ ? '' : 'state version');
    if (retry !== undefined && !isInt(retry, 0, 3_600_000))
        reject('$.w', globalThis.__LUXEL_TERSE__ ? '' : 'retry delay');
    return {
        vsa: PROTOCOL_VERSION,
        type: 'ErrorResponse',
        code: code,
        message,
        recovery: recovery,
        ...(version !== undefined ? { stateVersion: version } : {}),
        ...(retry !== undefined ? { retryAfterMs: retry } : {}),
    };
}
const problemOrThrow = (problem) => {
    if (problem) {
        const [at, ...rest] = problem.split(' ');
        reject(at, rest.join(' '));
    }
};
function decodeSuccess(view, value, eventId) {
    if (!Array.isArray(value) || value.length < 2 || value.length > 3)
        reject('$', globalThis.__LUXEL_TERSE__ ? '' : 'answer is');
    const [stateVersion, rawOps, extras] = value;
    if (!isInt(stateVersion))
        reject('$[0]', globalThis.__LUXEL_TERSE__ ? '' : 'state version');
    // 0.7.1 (Sprint 8): an empty list is "nothing changed" (a poll); the version is still checked.
    if (!Array.isArray(rawOps) || rawOps.length > MAX_OPS)
        reject('$[1]', globalThis.__LUXEL_TERSE__ ? '' : 'ops');
    // One op per zone (or per item), item ops never mixed with a set or clear of the same
    // collection; every state closed and valid (the internal grammar of a delta, validate.ts).
    const seen = new Set();
    const itemZones = new Set();
    const ops = rawOps.map((op, i) => {
        const at = `$[1][${i}]`;
        if (!Array.isArray(op) || op.length < 1 || op.length > 4)
            reject(at, globalThis.__LUXEL_TERSE__ ? '' : 'op');
        const raw = op;
        const [address, key, state, after] = raw;
        const zoneId = decodeAddress(view, address, `${at}[0]`);
        let decoded;
        if (raw.length === 1)
            decoded = { op: 'clear', zoneId };
        else if (raw.length === 2) {
            const zone = decodeState(view, key, `${at}[1]`);
            problemOrThrow(zoneStateProblem(zone, `${at}[1]`));
            decoded = { op: 'set', zoneId, state: zone };
        }
        else {
            if (typeof key !== 'string' || !ITEM_KEY.test(key))
                reject(`${at}[1]`, globalThis.__LUXEL_TERSE__ ? '' : 'item key');
            // 0.7: 0 instead of a state removes (3 elements) or moves (4 elements) the item.
            const item = state === 0 ? null : decodeItem(view, state, `${at}[2]`);
            // Sprint 11 (SEC-FUZZ-DIFF): the op names its item; a state with a key of its own would rename
            // the item in the browser (and could duplicate a key). `k` is never part of an op's state.
            if (item?.['key'] !== undefined)
                reject(`${at}[2].k`, globalThis.__LUXEL_TERSE__ ? '' : 'unknown field');
            if (item)
                problemOrThrow(itemProblem({ key, ...item }, `${at}[2]`));
            if (raw.length === 4 && (typeof after !== 'string' || (after !== '' && !ITEM_KEY.test(after))))
                reject(`${at}[3]`, globalThis.__LUXEL_TERSE__ ? '' : 'position');
            const k = key;
            decoded =
                raw.length === 3
                    ? item
                        ? { op: 'item', zoneId, key: k, state: item }
                        : { op: 'remove', zoneId, key: k }
                    : item
                        ? { op: 'insert', zoneId, key: k, state: item, after: after }
                        : { op: 'move', zoneId, key: k, after: after };
            itemZones.add(zoneId);
        }
        const id = raw.length > 2 ? `${zoneId}#${key}` : zoneId;
        if (seen.has(id))
            reject('$[1]', globalThis.__LUXEL_TERSE__ ? '' : 'more than one op');
        seen.add(id);
        return decoded;
    });
    if (ops.some((op) => (op.op === 'set' || op.op === 'clear') && itemZones.has(op.zoneId)))
        reject('$[1]', globalThis.__LUXEL_TERSE__ ? '' : 'item ops mixed');
    let viewToken;
    let navigate;
    let replayed = false;
    if (extras !== undefined) {
        if (!isRecord(extras))
            reject('$[2]', globalThis.__LUXEL_TERSE__ ? '' : 'extra');
        for (const [key, v] of Object.entries(extras)) {
            if (key === 't' && typeof v === 'string' && TOKEN.test(v))
                viewToken = v;
            else if (key === 'n' && typeof v === 'string' && ID.test(v))
                navigate = v;
            else if (key === 'r' && v === 1)
                replayed = true;
            else
                reject(`$[2].${key}`, globalThis.__LUXEL_TERSE__ ? '' : 'extra');
        }
    }
    return {
        vsa: PROTOCOL_VERSION,
        type: 'EventResponse',
        viewId: view.viewId,
        eventId,
        stateVersion: stateVersion,
        delta: { vsa: PROTOCOL_VERSION, type: 'Delta', viewId: view.viewId, stateVersion: stateVersion, ops },
        replayed,
        ...(viewToken ? { viewToken } : {}),
        ...(navigate ? { navigate } : {}),
    };
}
/** Client side: decodes and validates an answer of the gateway against the view it was sent for. */
export function decodeEventAnswer(view, value, eventId) {
    try {
        return { ok: true, value: isRecord(value) ? { kind: 'error', error: decodeError(view, value) } : { kind: 'success', response: decodeSuccess(view, value, eventId) } };
    }
    catch (error) {
        if (error instanceof Error)
            throw error;
        return { ok: false, errors: [error] };
    }
}
/** For the gateway's own check before sending: an error code/recovery pair is legal. */
export const isErrorCode = (code) => ERROR_CODES.includes(code);
//# sourceMappingURL=wire.js.map