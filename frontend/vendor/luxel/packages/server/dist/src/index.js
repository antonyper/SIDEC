// @luxel/server — the server side of an Luxel app (Sprint 6, ADR-018; Sprint 7, ADR-024/025).
//
//   defineEvent(events.transferSubmit, async (input, ctx) => ctx.set('account.balance', cents).success('paymentAuthorized', …), { lock })
//   defineLoad(views.secureTransfer, async (ctx) => ctx.snapshot(row.version, { 'account.balance': row.balanceCents }))
//
// A handler works with the server contract's names: STATE PATHS ('account.balance'), message keys
// and input field names. It never writes a zone id or an index. The compiler generates the types
// of every view (.luxel/server.ts), so an unknown path, a value of the wrong type, an unknown
// event, input or message, or a wrong number of message arguments is a TypeScript error.
//
// Built in, not optional, for every event (createViewAdapters):
//   - authorization, deny by default (Sprint 7): the event's policy from the contract (roles or
//     public) must allow the session; an event without one is refused. Every id the event carries
//     (its param, a select, a select column of a rows input) is re-checked against the session by
//     the app's scope function for its kind, inside the same transaction, before the handler runs;
//   - inputs re-validated by kind (integer, date, select key, required, rows bounds);
//   - writes: one transaction per event through the app's EventStore: the idempotency key (the
//     event id) is claimed in it, the resources the event changes are locked and their version
//     compared with the one the person saw (`lock`), the handler runs, the answer is stored, or
//     nothing happens; a duplicate event id gets the stored answer (replayed), never a second effect;
//   - reads (`effect: 'read'`: a search, a page, a recalculation): no claim, nothing stored;
//   - the changes a handler returns are translated to zone changes by the view's bindings, values
//     formatted by the host (money, dates, quantities) in the view's language (and the gateway
//     translates zones to slot indices on the wire).
//
// State versions (Sprint 7, ADR-024): a view's version is derived from the RESOURCES it shows (a
// version column per row; a shared sequence for shared resources), never a counter per view and
// user. A load reads the state and its version in one statement (`ctx.snapshot`), so the two always
// belong together; an event's `lock` reads the current version of what it changes, under lock.
import { createHash } from 'node:crypto';
import { composeMessage, ITEM_KEY } from '@luxel/protocol';
/** Sprint 11 (red team observation): an anonymous session's scope names a hash, never the session id. */
const anonymousScope = (sessionId) => `anonymous:${createHash('sha256').update(`luxel-scope:${sessionId}`).digest('base64url').slice(0, 22)}`;
export const eventRef = (view, event) => Object.freeze({ view, event });
export const viewRef = (view) => Object.freeze({ view });
const CHANGES = Symbol('luxel.changes');
const REJECTION = Symbol('luxel.rejection');
const SNAPSHOT = Symbol('luxel.snapshot');
/**
 * The operations that turn the list `before` (keys, in order, as the page showed them at `seen`)
 * into `now` (Sprint 9, ADR-043). Applied in order by the browser's collection module, they give
 * exactly `now`: removals first, then each item of `now` in order is placed after its predecessor
 * (inserted if new, moved if it was elsewhere, replaced if its version is above `seen`).
 */
export function keyedDelta(before, now, seen) {
    const keys = new Set();
    for (const item of now) {
        if (keys.has(item.key))
            throw new Error(`keyedDelta: duplicate key ${item.key}`);
        keys.add(item.key);
    }
    const ops = [];
    const order = [];
    for (const key of before) {
        if (keys.has(key))
            order.push(key);
        else
            ops.push({ op: 'remove', key });
    }
    const had = new Set(order);
    // `order` is what the page holds after the removals; walk `now` and fix each position in turn.
    let at = 0;
    now.forEach((item, i) => {
        const after = i === 0 ? '' : now[i - 1].key;
        if (!had.has(item.key)) {
            ops.push({ op: 'insert', key: item.key, fields: item.fields, after });
            order.splice(at, 0, item.key);
        }
        else {
            if (order[at] !== item.key) {
                ops.push({ op: 'move', key: item.key, after });
                order.splice(order.indexOf(item.key), 1);
                order.splice(at, 0, item.key);
            }
            if (item.version > seen)
                ops.push({ op: 'item', key: item.key, fields: item.fields });
        }
        at += 1;
    });
    return ops;
}
export function defineEvent(ref, handler, options = {}) {
    return Object.freeze({
        kind: 'event',
        view: ref.view,
        event: ref.event,
        handler: handler,
        ...(options.authorize ? { authorize: options.authorize } : {}),
        ...(options.lock ? { lock: options.lock } : {}),
        ...(options.compare ? { compare: options.compare } : {}),
    });
}
export function defineLoad(ref, load) {
    return Object.freeze({ kind: 'load', view: ref.view, load: load });
}
function changes(list) {
    const self = {
        set: (path, value) => changes([...list, { kind: 'set', path, value }]),
        item: (path, key, fields) => changes([...list, { kind: 'item', path, key, fields: fields }]),
        insert: (path, key, fields, after) => changes([...list, { kind: 'insert', path, key, fields: fields, after }]),
        remove: (path, key) => changes([...list, { kind: 'remove', path, key }]),
        move: (path, key, after) => changes([...list, { kind: 'move', path, key, after }]),
        sync: (path, before, now, seen) => changes([
            ...list,
            ...keyedDelta(before, now, seen).map((o) => o.op === 'remove'
                ? { kind: 'remove', path, key: o.key }
                : o.op === 'move'
                    ? { kind: 'move', path, key: o.key, after: o.after }
                    : o.op === 'insert'
                        ? { kind: 'insert', path, key: o.key, fields: o.fields, after: o.after }
                        : { kind: 'item', path, key: o.key, fields: o.fields }),
        ]),
        success: (message, ...args) => changes([...list, { kind: 'success', message, args: args }]),
        navigate: (view) => changes([...list, { kind: 'navigate', view }]),
        signIn: (principal) => changes([...list, { kind: 'signIn', principal: { userId: principal.userId, ...(principal.roles ? { roles: [...principal.roles] } : {}), ...(principal.displayName ? { displayName: principal.displayName } : {}) } }]),
        signOut: () => changes([...list, { kind: 'signOut' }]),
        version: (version) => changes([...list, { kind: 'version', version }]),
        [CHANGES]: list,
    };
    return self;
}
/** An in-memory EventStore with the same contract, for unit tests only (decision 12). */
export function createMemoryEventStore() {
    const claims = new Map();
    let queue = Promise.resolve();
    const serial = (fn) => {
        const run = queue.then(fn);
        queue = run.then(() => undefined, () => undefined);
        return run;
    };
    return {
        claims,
        read: (_scope, work) => serial(() => work(null)),
        write: (scope, work) => serial(async () => {
            const id = `${scope.viewId}|${scope.userId}|${scope.eventId}`;
            const known = claims.get(id);
            if (known)
                return known.hash === scope.requestHash ? { kind: 'done', result: known.result, replayed: true } : { kind: 'mismatch' };
            const result = await work(null);
            claims.set(id, { hash: scope.requestHash, result });
            return { kind: 'done', result, replayed: false };
        }),
    };
}
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Formatters for a language and currency (Intl, on the server). Money stays integer cents. */
export function intlFormatters(lang, currency) {
    const money = new Intl.NumberFormat(lang, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
    const quantity = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
    return {
        // Integer cents → an exact decimal string first (no float arithmetic on the amount).
        money: (cents) => money.format(`${cents < 0 ? '-' : ''}${String(Math.abs(cents)).padStart(3, '0').replace(/(\d\d)$/, '.$1')}`),
        date: (iso) => {
            const m = ISO_DATE.exec(iso);
            if (!m)
                throw new Error(`not an ISO date: ${iso}`);
            return date.format(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        },
        quantity: (value) => quantity.format(value),
    };
}
const DEFAULT_TEXTS = {
    unsupported: 'Evento no soportado por la vista.',
    conflict: 'La vista cambió. Vuelve a cargar el estado.',
    mismatch: 'El eventId ya se usó con otra solicitud.',
    forbidden: 'Acción no permitida.',
    invalid: 'Revisa los datos ingresados.',
};
/** Sprint 10: the framework's own refusals in English, for views whose language is not Spanish. */
const DEFAULT_TEXTS_EN = {
    unsupported: 'This view does not handle that event.',
    conflict: 'The view changed. Reload its state.',
    mismatch: 'This event id was already used for another request.',
    forbidden: 'Action not allowed.',
    invalid: 'Check the data you entered.',
};
const isMessage = (value) => typeof value === 'object' && value !== null && typeof value.message === 'string' && Array.isArray(value.args);
const isSnapshot = (value) => typeof value === 'object' && value !== null && SNAPSHOT in value;
const INTEGER = /^-?\d{1,15}$/;
const validDate = (value) => {
    const m = ISO_DATE.exec(value);
    if (!m)
        return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
};
/** A value of one input, re-validated by its kind (Sprint 7). The browser never decides. */
function inputProblem(spec, value) {
    if (value === '')
        return spec.required === true;
    switch (spec.input) {
        case 'integer': {
            if (!INTEGER.test(value))
                return true;
            const n = Number(value);
            return (spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max);
        }
        case 'date':
            return !validDate(value);
        case 'select':
            return !ITEM_KEY.test(value);
        default:
            return false;
    }
}
export function createViewAdapters(options) {
    return createAdapterFactory(options).adapters;
}
/**
 * The adapters of the defined views, and `surface()`: the adapter of a dynamic surface (ADR-017)
 * bound to a contract view. A surface runs that view's handlers and store scope with its own zone
 * bindings and manifest, so the framework's guarantees are the same for a compiled view and for a UI
 * an agent generated. Sprint 7: `alias()`: a compiled view bound to another contract view (the same
 * view in another language).
 */
export function createAdapterFactory(options) {
    // Sprint 10: the defaults follow the view's language (Spanish, else English); options.texts and
    // the contract's `luxel.*` messages still win.
    const textsFor = (lang) => ({ ...(/^es\b/i.test(lang) ? DEFAULT_TEXTS : DEFAULT_TEXTS_EN), ...options.texts });
    const byView = new Map();
    for (const definition of options.definitions) {
        const view = byView.get(definition.view) ?? { events: new Map() };
        if (!Object.hasOwn(options.contract, definition.view))
            throw new Error(`defineEvent/defineLoad: view "${definition.view}" is not in the compiled contract`);
        if (definition.kind === 'load') {
            if (view.load)
                throw new Error(`defineLoad: view "${definition.view}" has two loads`);
            view.load = definition;
        }
        else {
            if (!Object.hasOwn(options.contract[definition.view]?.events ?? {}, definition.event))
                throw new Error(`defineEvent: "${definition.event}" is not an event of view "${definition.view}" in the compiled contract`);
            if (view.events.has(definition.event))
                throw new Error(`defineEvent: "${definition.event}" of "${definition.view}" is defined twice`);
            view.events.set(definition.event, definition);
        }
        byView.set(definition.view, view);
    }
    // Sprint 7: every kind the contract's refs name has a scope function (deny by default: a host
    // that cannot check an id does not start).
    for (const [viewId, view] of Object.entries(options.contract)) {
        for (const [event, spec] of Object.entries(view.events)) {
            for (const kind of Object.values(spec.policy?.refs ?? {})) {
                if (kind !== 'local' && !options.scopes?.[kind])
                    throw new Error(`view "${viewId}", event "${event}": no scope function for resource kind "${kind}" (bindings.scopes.${kind})`);
            }
        }
    }
    const build = (viewId, scopeView, contract, defined, manifestOf) => {
        // Sprint 10: a view that shows no server state (a login form) needs no defineLoad.
        const stateless = Object.values(contract.zones ?? {}).every((zone) => !zone.bind && !zone.options);
        if (!defined.load && !stateless)
            throw new Error(`view "${scopeView}" has events but no defineLoad (it shows server state: write defineLoad(views.<view>, …))`);
        const load = defined.load ?? { kind: 'load', view: scopeView, load: async () => ({}) };
        const declared = options.lang?.(viewId);
        const lang = declared ?? options.defaultLang ?? 'en';
        const texts = textsFor(lang);
        const formats = options.formatters ? options.formatters(lang) : { money: options.formatMoney, date: (d) => d, quantity: (q) => String(q) };
        const formatMoney = declared && options.formatters ? formats.money : options.formatMoney;
        const plurals = new Intl.PluralRules(lang);
        const manifest = () => {
            const m = manifestOf();
            if (!m)
                throw new Error(`no manifest for view ${viewId}`);
            return m;
        };
        const messageIndex = (key) => {
            const index = contract.messages?.[key];
            if (index === undefined)
                throw new Error(`view ${viewId}: no message "${key}" in the compiled contract`);
            return index;
        };
        /** A text value as the wire carries it: plain, or [index, ...args]. */
        const wireText = (value) => {
            if (typeof value === 'string')
                return value;
            if (isMessage(value))
                return [messageIndex(value.message), ...value.args];
            throw new Error(`view ${viewId}: a text value must be a string or a message`);
        };
        /** A text value composed (pages and DynamicState carry plain text). */
        const plainText = (value) => {
            const wire = wireText(value);
            if (typeof wire === 'string')
                return wire;
            const composed = composeMessage(manifest().texts, wire);
            if (!composed.ok)
                throw new Error(`view ${viewId}: message ${JSON.stringify(wire)}: ${composed.errors[0]?.message}`);
            return composed.value;
        };
        const formatted = (format, value, text, where) => {
            if (format === 'money' || format === 'quantity') {
                if (typeof value !== 'number' || !Number.isFinite(value) || (format === 'money' && !Number.isSafeInteger(value)))
                    throw new Error(`view ${viewId}: "${where}" is ${format}: a ${format === 'money' ? 'safe integer (cents)' : 'finite number'}`);
                return format === 'money' ? formatMoney(value) : formats.quantity(value);
            }
            if (format === 'date') {
                if (typeof value !== 'string' || !validDate(value))
                    throw new Error(`view ${viewId}: "${where}" is a date: ISO 8601 yyyy-mm-dd`);
                return formats.date(value);
            }
            return text(value);
        };
        const bounded = (value, min, max, where) => {
            if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
                throw new Error(`view ${viewId}: "${where}" must be a finite number in [${min}, ${max}]`);
            return value;
        };
        const zonesOf = (path) => Object.entries(contract.zones).filter(([, z]) => z.bind === path || z.options === path);
        /** One item, or the fields given of it, as the item's slots take them. */
        const itemState = (zone, fields, text, where, full) => {
            // Sprint 8: an item may say its actions are unavailable (`disabled: true`, e.g. a pager's
            // "previous" on the first page). The server decides; the page only writes the attribute.
            const disabled = fields['disabled'];
            if (disabled !== undefined && typeof disabled !== 'boolean')
                throw new Error(`view ${viewId}: "${where}.disabled" must be a boolean`);
            const off = disabled === undefined ? {} : { disabled };
            if (!zone.row) {
                const shown = fields[zone.itemText];
                return shown === undefined ? off : { text: formatted(zone.format, shown, text, where), ...off };
            }
            const row = zone.row;
            const out = { ...off };
            const pick = (list, f) => {
                if (list.length === 0)
                    return undefined;
                const values = list.map((spec) => f(spec));
                if (!full && values.every(([field]) => fields[field] === undefined))
                    return undefined;
                return values.map(([field, value]) => {
                    if (value === undefined)
                        throw new Error(`view ${viewId}: "${where}" needs every ${field === '' ? 'slot' : `field (${field})`} of a row when it changes one of a kind`);
                    return value;
                });
            };
            const t = pick(row.texts, (s) => [s.field, fields[s.field] === undefined ? undefined : formatted(s.format, fields[s.field], text, `${where}.${s.field}`)]);
            if (t)
                out.text = t;
            const v = pick(row.values, (name) => [name, fields[name] === undefined ? undefined : String(fields[name])]);
            if (v)
                out.values = v;
            const n = pick(row.numbers, (s) => [s.field, fields[s.field] === undefined ? undefined : bounded(fields[s.field], s.min, s.max, `${where}.${s.field}`)]);
            if (n)
                out.numbers = n;
            const e = pick(row.enums, (s) => {
                const value = fields[s.field];
                if (value === undefined)
                    return [s.field, undefined];
                const index = s.values.indexOf(value);
                if (index < 0)
                    throw new Error(`view ${viewId}: "${where}.${s.field}" must be one of ${s.values.join(', ')}`);
                return [s.field, index];
            });
            if (e)
                out.enums = e;
            return out;
        };
        /** State paths → zone states (text composed, or as the wire carries it). */
        const stateFor = (path, value, text) => 
        // A path no zone of this view shows changes nothing here (a surface may show a subset).
        zonesOf(path).map(([zoneId, zone]) => {
            if (zone.kind === 'money')
                return [zoneId, { text: formatted('money', value, text, path) }];
            if (zone.kind === 'number') {
                if (zone.length !== undefined) {
                    if (!Array.isArray(value) || value.length !== zone.length)
                        throw new Error(`view ${viewId}: "${path}" is a list of exactly ${zone.length} numbers`);
                    return [zoneId, { number: value.map((n, i) => bounded(n, zone.min, zone.max, `${path}[${i}]`)) }];
                }
                return [zoneId, { number: bounded(value, zone.min, zone.max, path) }];
            }
            if (zone.kind === 'input') {
                // A select's options (Sprint 7): key + label, bounded by the manifest's maxOptions.
                const max = manifest().zones.find((z) => z.zoneId === zoneId)?.input?.maxOptions ?? 0;
                if (!Array.isArray(value) || value.length > max)
                    throw new Error(`view ${viewId}: "${path}" is a list of at most ${max} options`);
                return [zoneId, { items: value.map((o) => ({ key: optionKey(o.key, path), text: text(o.label) })) }];
            }
            if (zone.kind === 'collection') {
                if (!Array.isArray(value))
                    throw new Error(`view ${viewId}: "${path}" is a collection: a list`);
                return [
                    zoneId,
                    {
                        items: value.map((item) => {
                            const key = item[zone.itemKey];
                            if (typeof key !== 'string')
                                throw new Error(`view ${viewId}: an item of "${path}" has no key "${zone.itemKey}"`);
                            return { key, ...itemState(zone, item, text, path, true) };
                        }),
                    },
                ];
            }
            return [zoneId, { text: formatted(zone.format, value, text, path) }];
        });
        const optionKey = (key, where) => {
            if (typeof key !== 'string' || !ITEM_KEY.test(key))
                throw new Error(`view ${viewId}: an option of "${where}" has an invalid key`);
            return key;
        };
        /** Status zones of the actions that send `event` (manifest). */
        const statusZones = (event) => {
            const zones = new Set();
            for (const z of manifest().zones) {
                if (z.action?.event === event && z.action.statusZone)
                    zones.add(z.action.statusZone);
                if (z.collection?.action?.event === event && z.collection.action.statusZone)
                    zones.add(z.collection.action.statusZone);
                for (const a of [...(z.collection?.row?.actions ?? []), ...(z.collection?.row?.change ? [z.collection.row.change] : [])])
                    if (a.event === event && a.statusZone)
                        zones.add(a.statusZone);
            }
            return [...zones];
        };
        const toOps = (event, list) => {
            const ops = new Map();
            let success = false;
            let navigate;
            let signIn;
            let signOut = false;
            const collectionZones = (path) => zonesOf(path).map(([zoneId, zone]) => {
                if (zone.kind !== 'collection')
                    throw new Error(`view ${viewId}: "${path}" is not a collection`);
                return [zoneId, zone];
            });
            for (const change of list) {
                switch (change.kind) {
                    case 'set':
                        for (const [zoneId, state] of stateFor(change.path, change.value, wireText))
                            ops.set(zoneId, { op: 'set', zoneId, state });
                        break;
                    case 'item':
                    case 'insert':
                        for (const [zoneId, zone] of collectionZones(change.path)) {
                            const state = itemState(zone, change.fields, wireText, change.path, change.kind === 'insert');
                            if (change.kind === 'item' && Object.keys(state).length === 0)
                                continue;
                            ops.set(`${zoneId}#${change.key}`, change.kind === 'item' ? { op: 'item', zoneId, key: change.key, state } : { op: 'insert', zoneId, key: change.key, state, after: change.after });
                        }
                        break;
                    case 'remove':
                        for (const [zoneId] of collectionZones(change.path))
                            ops.set(`${zoneId}#${change.key}`, { op: 'remove', zoneId, key: change.key });
                        break;
                    case 'move':
                        for (const [zoneId] of collectionZones(change.path))
                            ops.set(`${zoneId}#${change.key}`, { op: 'move', zoneId, key: change.key, after: change.after });
                        break;
                    case 'success': {
                        success = true;
                        const text = [messageIndex(change.message), ...change.args];
                        for (const zoneId of statusZones(event))
                            ops.set(zoneId, { op: 'set', zoneId, state: { status: 'success', text } });
                        break;
                    }
                    case 'signIn':
                        signIn = change.principal;
                        break;
                    case 'signOut':
                        signOut = true;
                        break;
                    case 'navigate':
                        navigate = change.view;
                        break;
                    default:
                        break;
                }
            }
            // Each answer replaces what the action's status zone showed: no message, no stale message.
            if (!success)
                for (const zoneId of statusZones(event))
                    if (!ops.has(zoneId))
                        ops.set(zoneId, { op: 'clear', zoneId });
            return { ops: [...ops.values()], ...(navigate ? { navigate } : {}), ...(signIn ? { signIn } : {}), ...(signOut ? { signOut: true } : {}) };
        };
        const messageFn = (message, ...args) => ({ message, args });
        /**
         * A framework message (Sprint 7, i18n): a key of the view's messages when its contract declares
         * `luxel.<name>` (the client fills it in the page's language), else the configured text.
         */
        const framework = (name) => (contract.messages && Object.hasOwn(contract.messages, `luxel.${name}`) ? [messageIndex(`luxel.${name}`)] : texts[name]);
        const pluralFn = (key, count, ...args) => {
            const variant = `${key}.${plurals.select(count)}`;
            return { message: contract.messages && Object.hasOwn(contract.messages, variant) ? variant : `${key}.other`, args };
        };
        const contextBase = (session, tx) => ({ session: { id: session.id, userId: session.userId, ...(session.roles ? { roles: session.roles } : {}) }, tx, lang, message: messageFn, plural: pluralFn });
        const allowedBy = (policy, session) => {
            // Deny by default (Sprint 7): no policy, no roles, or none of the session's.
            if (!policy)
                return false;
            if (policy.public === true)
                return true;
            return Boolean(session.userId) && (policy.roles ?? []).some((r) => session.roles?.includes(r));
        };
        return {
            viewId,
            ...(options.isPublic?.(scopeView) ? { public: true } : {}),
            async load(session) {
                if (!session.userId && !options.isPublic?.(scopeView))
                    throw new Error(`view ${viewId} needs a signed-in session`);
                const scope = { viewId: scopeView, userId: session.userId ?? anonymousScope(session.id) };
                const isStatic = options.isStatic?.(scopeView) === true;
                const returned = await options.store.read(scope, (tx) => {
                    const ctx = {
                        ...contextBase(session, tx),
                        snapshot: (version, values, fill) => ({ [SNAPSHOT]: { version, values, ...(fill ? { fill } : {}) } }),
                    };
                    // Sprint 11 (ADR-049): a static view's load has no session at all, not even an anonymous one.
                    if (isStatic)
                        Object.defineProperty(ctx, 'session', {
                            get() {
                                throw new Error(`view ${viewId} is static: its load runs once, for everyone, and has no session`);
                            },
                        });
                    return load.load(ctx);
                });
                // A load without a snapshot shows no versioned resource (e.g. a new, empty form): version 0.
                const { version, values, fill } = isSnapshot(returned) ? returned[SNAPSHOT] : { version: 0, values: returned, fill: undefined };
                if (!Number.isSafeInteger(version) || version < 0)
                    throw new Error(`view ${viewId}: a version is a non-negative safe integer`);
                const zones = {};
                for (const [path, v] of Object.entries(values)) {
                    if (v === undefined)
                        continue;
                    for (const [zoneId, state] of stateFor(path, v, plainText))
                        zones[zoneId] = state;
                }
                // Fill data: the options every row select of a collection lists (fixed for the page).
                const filled = {};
                for (const [zoneId, zone] of Object.entries(contract.zones)) {
                    const path = zone.row?.options;
                    const list = path ? fill?.[path] : undefined;
                    if (!path)
                        continue;
                    if (!Array.isArray(list))
                        throw new Error(`view ${viewId}: the load must give ctx.snapshot(…, …, { "${path}": options }) for the selects of "${zoneId}"`);
                    filled[zoneId] = { options: list.map((o) => ({ key: optionKey(o.key, path), text: plainText(o.label) })) };
                }
                return { stateVersion: version, zones, ...(Object.keys(filled).length ? { fill: filled } : {}) };
            },
            async handleEvent(session, event) {
                const definition = defined.events.get(event.event);
                const spec = contract.events[event.event];
                if (!definition || !spec)
                    return { ok: false, code: 'VALIDATION', message: framework('unsupported'), recovery: 'none' };
                if (!session.userId && !options.isPublic?.(scopeView) && spec.policy?.public !== true)
                    return { ok: false, code: 'UNAUTHENTICATED', message: framework('forbidden'), recovery: 'none' };
                if (!allowedBy(spec.policy, session))
                    return { ok: false, code: 'FORBIDDEN', message: framework('forbidden'), recovery: 'none' };
                const names = spec.fields.map((f) => f.name);
                // The gateway decoded the inputs by field index; check them against the contract again.
                if (Object.keys(event.payload).length !== names.length)
                    return { ok: false, code: 'VALIDATION', message: framework('unsupported'), recovery: 'none' };
                if ((spec.param !== undefined) !== (event.param !== undefined))
                    return { ok: false, code: 'VALIDATION', message: framework('unsupported'), recovery: 'none' };
                // Inputs by kind; rows as keyed objects (Sprint 7). Any problem: one generic answer.
                const input = {};
                for (const field of spec.fields) {
                    const value = event.payload[field.name];
                    if (field.type === 'rows') {
                        if (!Array.isArray(value))
                            return { ok: false, code: 'VALIDATION', message: framework('invalid'), recovery: 'none' };
                        const columns = field.columns ?? [];
                        const rows = [];
                        const keys = new Set();
                        for (const cells of value) {
                            // Sprint 11 (found by mutation testing): the adapter checks a row's shape itself, as the
                            // gateway's decoder does (exactly one key and one cell per column, a unique item key); a
                            // short row reached the handler with undefined cells and skipped their scope check.
                            if (!Array.isArray(cells) || cells.length !== columns.length + 1 || typeof cells[0] !== 'string' || !ITEM_KEY.test(cells[0]) || keys.has(cells[0]))
                                return { ok: false, code: 'VALIDATION', message: framework('invalid'), recovery: 'none' };
                            keys.add(cells[0]);
                            const row = { key: cells[0] };
                            for (const [c, column] of columns.entries()) {
                                const cell = cells[c + 1];
                                if (inputProblem(column, cell))
                                    return { ok: false, code: 'VALIDATION', message: framework('invalid'), recovery: 'none' };
                                row[column.name] = cell;
                            }
                            rows.push(row);
                        }
                        input[field.name] = rows;
                    }
                    else {
                        if (typeof value !== 'string' || inputProblem(field, value))
                            return { ok: false, code: 'VALIDATION', message: framework('invalid'), recovery: 'none' };
                        input[field.name] = value;
                    }
                }
                if (definition.authorize && !(await definition.authorize({ session: { id: session.id, userId: session.userId, ...(session.roles ? { roles: session.roles } : {}) }, param: event.param }))) {
                    return { ok: false, code: 'FORBIDDEN', message: framework('forbidden'), recovery: 'none' };
                }
                /** Object authorization: every id the event carries, against the session's scope. */
                const scoped = async (tx) => {
                    const byKind = new Map();
                    const add = (kind, id) => {
                        if (!kind || kind === 'local' || id === undefined || id === '')
                            return;
                        const set = byKind.get(kind) ?? new Set();
                        set.add(id);
                        byKind.set(kind, set);
                    };
                    const refs = spec.policy?.refs ?? {};
                    add(refs['param'], event.param);
                    for (const field of spec.fields) {
                        if (field.type === 'rows')
                            for (const row of input[field.name])
                                for (const column of field.columns ?? [])
                                    add(refs[`${field.name}.${column.name}`], row[column.name]);
                        else
                            add(refs[field.name], input[field.name]);
                    }
                    for (const [kind, ids] of byKind) {
                        const fn = options.scopes?.[kind];
                        const allowed = new Set(await fn(tx, { id: session.id, userId: session.userId, ...(session.roles ? { roles: session.roles } : {}) }, [...ids]));
                        for (const id of ids)
                            if (!allowed.has(id))
                                return false;
                    }
                    return true;
                };
                // An id outside the session's scope is answered exactly like an id that does not exist: a
                // generic VALIDATION, which says nothing of other scopes (a missing role is FORBIDDEN).
                const outOfScope = { ok: false, code: 'VALIDATION', message: framework('invalid') };
                const run = async (tx, write) => {
                    if (!(await scoped(tx)))
                        return outOfScope;
                    const lockCtx = { session: { id: session.id, userId: session.userId }, tx, param: event.param, input, seen: event.stateVersion };
                    if (write && definition.lock) {
                        const locked = await definition.lock(lockCtx);
                        const current = typeof locked === 'number' ? locked : locked.version;
                        const max = typeof locked === 'number' ? current : locked.max;
                        const conflict = definition.compare === 'not-newer' ? current > event.stateVersion || event.stateVersion > max : current !== event.stateVersion;
                        if (conflict)
                            return { ok: false, code: 'STATE_CONFLICT', version: current };
                    }
                    const ctx = {
                        ...changes([]),
                        ...contextBase(session, tx),
                        // Sprint 11 (ADR-050): a read's context has no event id.
                        ...(write ? { eventId: event.eventId } : {}),
                        ...(event.throttled ? { throttled: true } : {}),
                        seen: event.stateVersion,
                        param: event.param,
                        reject: (code, message) => ({ [REJECTION]: { code, message: wireText(message) } }),
                    };
                    const returned = await definition.handler(input, ctx);
                    if (REJECTION in returned)
                        return { ok: false, ...returned[REJECTION] };
                    if (!(CHANGES in returned))
                        throw new Error(`defineEvent ${viewId}/${event.event}: the handler must return ctx changes or ctx.reject()`);
                    const list = returned[CHANGES];
                    const chosen = list.findLast((c) => c.kind === 'version');
                    // The version after the answer: the handler's, else the locked resources' after a write,
                    // else the one the person saw.
                    const relocked = !chosen && write && definition.lock ? await definition.lock(lockCtx) : undefined;
                    const version = chosen?.version ?? (relocked === undefined ? event.stateVersion : typeof relocked === 'number' ? relocked : relocked.version);
                    return { ok: true, changes: list, version };
                };
                const scope = { viewId: scopeView, userId: session.userId ?? anonymousScope(session.id) };
                let result;
                let replayed = false;
                if (spec.policy?.effect === 'read') {
                    result = await options.store.read(scope, (tx) => run(tx, false), { readOnly: true });
                }
                else if (!event.eventId) {
                    // The decoder never lets a write through without an id; a hand-built call could.
                    return { ok: false, code: 'VALIDATION', message: framework('invalid'), recovery: 'none' };
                }
                else {
                    const requestHash = createHash('sha256').update(JSON.stringify([event.event, names.map((n) => event.payload[n]), event.param ?? null, event.stateVersion])).digest('base64url');
                    const outcome = await options.store.write({ ...scope, eventId: event.eventId, requestHash }, (tx) => run(tx, true));
                    if (outcome.kind === 'mismatch')
                        return { ok: false, code: 'IDEMPOTENCY_MISMATCH', message: framework('mismatch'), recovery: 'none' };
                    result = outcome.result;
                    replayed = outcome.replayed;
                }
                if (!result.ok) {
                    if (result.code === 'STATE_CONFLICT')
                        return { ok: false, code: 'STATE_CONFLICT', message: framework('conflict'), recovery: 'refresh', stateVersion: result.version };
                    return { ok: false, code: result.code, message: result.message, recovery: 'none', ...(result.version !== undefined ? { stateVersion: result.version } : {}) };
                }
                const { ops, navigate, signIn, signOut } = toOps(event.event, result.changes);
                if (ops.length === 0)
                    ops.push(...statusZones(event.event).map((zoneId) => ({ op: 'clear', zoneId })));
                // Sprint 10: a replayed answer never signs in again (the session was opened the first time).
                return { ok: true, stateVersion: result.version, ops, replayed, ...(navigate ? { navigate } : {}), ...(signIn && !replayed ? { signIn } : {}), ...(signOut ? { endSession: true } : {}) };
            },
        };
    };
    const adapters = [];
    for (const [viewId, defined] of byView)
        adapters.push(build(viewId, viewId, options.contract[viewId], defined, () => options.manifest(viewId)));
    return {
        adapters,
        surface: ({ viewId, contractView, zones, manifest }) => {
            const defined = byView.get(contractView);
            if (!defined)
                throw new Error(`surface ${viewId}: view "${contractView}" has no defineEvent/defineLoad`);
            const base = options.contract[contractView];
            return build(viewId, contractView, { ...base, zones }, defined, () => manifest);
        },
    };
}
//# sourceMappingURL=index.js.map