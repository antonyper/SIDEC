import { type ErrorCode, type SourceOp, type StaticManifest, type TextValue, type ZoneState } from '@luxel/protocol';
export interface MoneyLeaf {
    readonly type: 'money';
}
export interface TextLeaf {
    readonly type: 'text';
}
/** Sprint 7: an ISO 8601 date (yyyy-mm-dd), formatted by the host. */
export interface DateLeaf {
    readonly type: 'date';
}
/** Sprint 7: a number shown as text, formatted by the host. */
export interface QuantityLeaf {
    readonly type: 'quantity';
}
/** Sprint 7: a raw finite number for a number slot. */
export interface NumberLeaf {
    readonly type: 'number';
}
/** Sprint 7: a list of raw finite numbers for a number-list slot. */
export interface NumbersLeaf {
    readonly type: 'numbers';
}
/** Sprint 7: the options of a select. */
export interface OptionsLeaf {
    readonly type: 'options';
}
/** An item field's type: a text kind, a number, a row input's value, or the states of a status. */
export type FieldType = 'text' | 'money' | 'date' | 'quantity' | 'number' | 'value' | readonly string[];
export interface CollectionLeaf<K extends string = string, F extends Record<string, FieldType> = Record<string, FieldType>> {
    readonly type: 'collection';
    readonly key: K;
    readonly fields: F;
}
export type Leaf = MoneyLeaf | TextLeaf | DateLeaf | QuantityLeaf | NumberLeaf | NumbersLeaf | OptionsLeaf | CollectionLeaf;
export interface EventSpec {
    readonly inputs: Readonly<Record<string, unknown>>;
    /** true when the event carries an item key (an action of a collection item). */
    readonly param: boolean;
    /** Sprint 11 (ADR-050): a read (the contract's `effect: 'read'`): its handler gets a ReadContext. */
    readonly read?: true;
}
export interface ViewSpec {
    readonly state: Readonly<Record<string, Leaf>>;
    /** Message key → its arguments (one string per placeholder). */
    readonly messages: Readonly<Record<string, string[]>>;
    readonly events: Readonly<Record<string, EventSpec>>;
}
declare const SPEC: unique symbol;
/** A compiled message of view V: its key and arguments (sent as [index, ...args] on the wire). */
export interface MessageRef<V extends ViewSpec = ViewSpec> {
    readonly [SPEC]?: V;
    readonly message: keyof V['messages'] & string;
    readonly args: readonly string[];
}
type MessageKey<V extends ViewSpec> = keyof V['messages'] & string;
type Text<V extends ViewSpec> = string | MessageRef<V>;
type StatePath<V extends ViewSpec> = keyof V['state'] & string;
/** What an item field takes. */
export type FieldValue<V extends ViewSpec, T> = T extends 'money' | 'number' | 'quantity' ? number : T extends 'date' | 'value' ? string : T extends readonly (infer S)[] ? S : Text<V>;
type ItemValue<V extends ViewSpec, F> = {
    readonly [f in keyof F]?: FieldValue<V, F[f]>;
};
/** What a path takes. */
export type ValueOf<V extends ViewSpec, L> = L extends MoneyLeaf | NumberLeaf | QuantityLeaf ? number : L extends TextLeaf ? Text<V> : L extends DateLeaf ? string : L extends NumbersLeaf ? readonly number[] : L extends OptionsLeaf ? ReadonlyArray<{
    readonly key: string;
    readonly label: Text<V>;
}> : L extends CollectionLeaf<infer K, infer F> ? ReadonlyArray<{
    readonly [k in K]: string;
} & ItemValue<V, F>> : never;
type CollectionPath<V extends ViewSpec> = {
    [P in StatePath<V>]: V['state'][P] extends CollectionLeaf ? P : never;
}[StatePath<V>];
type ItemFields<V extends ViewSpec, P extends StatePath<V>> = V['state'][P] extends CollectionLeaf<string, infer F> ? ItemValue<V, F> : never;
/** An event of view V, as the generated `events` object exposes it. */
export interface EventRef<V extends ViewSpec, E extends keyof V['events'] & string> {
    readonly view: string;
    readonly event: E;
    readonly [SPEC]?: V;
}
/** A view, as the generated `views` object exposes it. */
export interface ViewRef<V extends ViewSpec> {
    readonly view: string;
    readonly [SPEC]?: V;
}
export declare const eventRef: <V extends ViewSpec, E extends keyof V['events'] & string>(view: string, event: E) => EventRef<V, E>;
export declare const viewRef: <V extends ViewSpec>(view: string) => ViewRef<V>;
/** What a handler returns, recorded by path (serializable: stored for replays). */
export type Change = {
    kind: 'set';
    path: string;
    value: unknown;
} | {
    kind: 'item';
    path: string;
    key: string;
    fields: Record<string, unknown>;
} | {
    kind: 'insert';
    path: string;
    key: string;
    fields: Record<string, unknown>;
    after: string;
} | {
    kind: 'remove';
    path: string;
    key: string;
} | {
    kind: 'move';
    path: string;
    key: string;
    after: string;
} | {
    kind: 'success';
    message: string;
    args: string[];
} | {
    kind: 'navigate';
    view: string;
} | {
    kind: 'version';
    version: number;
} | {
    kind: 'signIn';
    principal: SignInPrincipal;
} | {
    kind: 'signOut';
};
/** Sprint 10: who signs in (the session store keeps it; the page never sees it). */
export interface SignInPrincipal {
    userId: string;
    roles?: readonly string[];
    /** Shown by the app (e.g. "Valeria Quispe"); never a secret. */
    displayName?: string;
}
declare const CHANGES: unique symbol;
declare const REJECTION: unique symbol;
declare const SNAPSHOT: unique symbol;
export interface Changes<V extends ViewSpec> {
    /** The new value of a state path; every zone bound to it changes. */
    set<P extends StatePath<V>>(path: P, value: ValueOf<V, V['state'][P]>): Changes<V>;
    /** One item of a collection, by key (only the fields given). */
    item<P extends CollectionPath<V>>(path: P, key: string, fields: ItemFields<V, P>): Changes<V>;
    /** Sprint 7: a new item, right after the item `after` ("" = first). */
    insert<P extends CollectionPath<V>>(path: P, key: string, fields: ItemFields<V, P>, after: string): Changes<V>;
    /** Sprint 7: removes one item. */
    remove<P extends CollectionPath<V>>(path: P, key: string): Changes<V>;
    /** Sprint 7: moves one item right after the item `after` ("" = first). */
    move<P extends CollectionPath<V>>(path: P, key: string, after: string): Changes<V>;
    /**
     * Sprint 9 (versioned collections, tombstones; ADR-043): brings a collection the page showed at
     * version `seen` (its keys in order, `before`) to what it is now (`now`: each item with its key,
     * the version of its row and its fields). A key gone is removed (a deletion or an annulment); a
     * key kept whose version is above `seen` is replaced whole (a correction by key); a new key is
     * inserted where it goes; a kept key whose place changed is moved. Exact for every older version:
     * the server computes `before` at `seen`; the browser computes nothing.
     */
    sync<P extends CollectionPath<V>>(path: P, before: readonly string[], now: readonly VersionedItem<ItemFields<V, P>>[], seen: number): Changes<V>;
    /** The message the action's status zone shows. Without one, the status zone is cleared. */
    success<K extends MessageKey<V>>(message: K, ...args: V['messages'][K]): Changes<V>;
    /** Ask the page to load another view next. */
    navigate(view: string): Changes<V>;
    /**
     * Sprint 10: sign this user in after the answer. The framework opens a NEW session (new id, new
     * CSRF token), drops the one the request carried (no session fixation) and sets the HttpOnly
     * cookie; the handler never sees or writes a cookie. Typical: `ctx.signIn({ userId, roles })
     * .navigate('home')` in the login event, after checking the credentials on the server.
     */
    signIn(principal: SignInPrincipal): Changes<V>;
    /**
     * Sprint 10: end this session after the answer (every node, with a shared store) and clear its
     * cookie. Typical: `ctx.signOut().navigate('login')`.
     */
    signOut(): Changes<V>;
    /**
     * Sprint 7: the view's version after this answer, when the handler read it with the state it
     * returns (e.g. the highest row version of a new page). Otherwise: the locked version after a
     * write, or the version the person sent for a read.
     */
    version(version: number): Changes<V>;
    readonly [CHANGES]: Change[];
}
/** An item of a versioned collection: its key, the version of the row behind it, its fields. */
export interface VersionedItem<F> {
    key: string;
    version: number;
    fields: F;
}
export type KeyedOp<F> = {
    op: 'remove';
    key: string;
} | {
    op: 'item';
    key: string;
    fields: F;
} | {
    op: 'insert';
    key: string;
    fields: F;
    after: string;
} | {
    op: 'move';
    key: string;
    after: string;
};
/**
 * The operations that turn the list `before` (keys, in order, as the page showed them at `seen`)
 * into `now` (Sprint 9, ADR-043). Applied in order by the browser's collection module, they give
 * exactly `now`: removals first, then each item of `now` in order is placed after its predecessor
 * (inserted if new, moved if it was elsewhere, replaced if its version is above `seen`).
 */
export declare function keyedDelta<F>(before: readonly string[], now: readonly VersionedItem<F>[], seen: number): KeyedOp<F>[];
/** Business refusals a handler may return; the protocol's other codes are the framework's. */
export type RejectCode = 'VALIDATION' | 'INSUFFICIENT_FUNDS' | 'FORBIDDEN' | 'NOT_FOUND';
export interface Rejection {
    readonly [REJECTION]: {
        code: RejectCode;
        message: TextValue;
    };
}
/** A load's answer (Sprint 7): the state and the version it was read with, from one statement. */
export interface Snapshot<V extends ViewSpec> {
    readonly [SNAPSHOT]: {
        version: number;
        values: LoadValues<V>;
        fill?: FillValues<V>;
    };
}
export interface Session {
    readonly id: string;
    readonly userId: string | null;
    /** Sprint 7: the roles the session holds (the policies of the contract's events name them). */
    readonly roles?: readonly string[];
}
interface ContextBase<V extends ViewSpec, Tx> {
    readonly session: Session;
    /** The store's transaction (a write) or connection (a read or a load). */
    readonly tx: Tx;
    /** The page's language (Sprint 7), for anything language-dependent the handler chooses. */
    readonly lang: string;
    /** A message of this view, to use as a text value. */
    message<K extends MessageKey<V>>(message: K, ...args: V['messages'][K]): MessageRef<V>;
    /**
     * Sprint 7: a plural message: the variant `<key>.<category>` that the page's language selects for
     * `count` (Intl.PluralRules: zero, one, two, few, many, other), falling back to `<key>.other`.
     * The server chooses; the browser only fills the template.
     */
    plural(key: string, count: number, ...args: string[]): MessageRef<V>;
}
/** Inputs as a handler gets them: strings, and (Sprint 7) rows as keyed objects. */
export type Inputs = Readonly<Record<string, string | ReadonlyArray<Readonly<Record<string, string>>>>>;
export interface EventContext<V extends ViewSpec, E extends keyof V['events'] & string, Tx = unknown> extends ContextBase<V, Tx>, Changes<V> {
    readonly eventId: string;
    /** The version the person saw (what `lock` is compared with). */
    readonly seen: number;
    /**
     * Sprint 11 (ADR-049): true when the account this sign-in names has spent its login limit and the
     * static view's accountLimit is "handler": ask for a second factor or a CAPTCHA before signing in.
     */
    readonly throttled?: boolean;
    /** The item key, for an event of a collection item. */
    readonly param: V['events'][E]['param'] extends true ? string : undefined;
    /** A refusal; the message may be a message of the view (keys and arguments, never a phrase: i18n). */
    reject(code: RejectCode, message: string | MessageRef<V>): Rejection;
}
/**
 * Sprint 11 (ADR-050): the context of a READ (`effect: 'read'`: a search, a page, a recalculation).
 * No event id: a read has no effect to deduplicate. `tx` is the store's read-only connection (an
 * EventStore that can, runs it in a READ ONLY transaction: a write fails and changes nothing).
 * It can change what the page shows (`set`, `insert`…), never stored data. `luxel build` refuses a
 * read handler that writes (LUXEL-E055).
 */
export type ReadContext<V extends ViewSpec, E extends keyof V['events'] & string, Tx = unknown> = Omit<EventContext<V, E, Tx>, 'eventId'>;
/** The handler's context: a ReadContext for a read, an EventContext for a write. */
export type HandlerContext<V extends ViewSpec, E extends keyof V['events'] & string, Tx = unknown> = V['events'][E] extends {
    read: true;
} ? ReadContext<V, E, Tx> : EventContext<V, E, Tx>;
/**
 * Sprint 11 (SEC-STATIC-REVIEW, ADR-049): the context of a STATIC view's load. It runs once, at
 * start-up, and what it returns is shown to everyone: there is no session (no user, roles or
 * scopes). Reading `ctx.session` throws; `luxel build` refuses a static load that reads it (LUXEL-E056).
 */
export type StaticLoadContext<V extends ViewSpec, Tx = unknown> = Omit<LoadContext<V, Tx>, 'session'>;
export interface LoadContext<V extends ViewSpec, Tx = unknown> extends ContextBase<V, Tx> {
    /** The state and the version read with it, in the same statement (Sprint 7). */
    snapshot(version: number, values: LoadValues<V>, fill?: FillValues<V>): Snapshot<V>;
}
export type LoadValues<V extends ViewSpec> = {
    readonly [P in StatePath<V>]?: ValueOf<V, V['state'][P]>;
};
/** Data only the page shows and nothing updates (Sprint 7): the options every row select lists. */
export type FillValues<V extends ViewSpec> = {
    readonly [P in StatePath<V>]?: V['state'][P] extends OptionsLeaf ? ValueOf<V, V['state'][P]> : never;
};
/** The current version of what an event changes, read under lock in the event's transaction. */
export type LockFn = (ctx: {
    session: Session;
    tx: unknown;
    param: string | undefined;
    input: Inputs;
    seen: number;
}) => Promise<Locked>;
/**
 * What a lock reads: the current version, or (for "not-newer") the current version and `max`, the
 * highest version ever issued (e.g. the shared sequence's last value): a version above it was never
 * seen by anyone and is a conflict.
 */
export type Locked = number | {
    version: number;
    max: number;
};
export interface EventDefinition {
    readonly kind: 'event';
    readonly view: string;
    readonly event: string;
    readonly handler: (input: Inputs, ctx: EventContext<ViewSpec, string, unknown>) => Promise<Changes<ViewSpec> | Rejection>;
    /** Extra checks beyond the contract's policy (it can only refuse more, never allow more). */
    readonly authorize?: (ctx: {
        session: Session;
        param: string | undefined;
    }) => boolean | Promise<boolean>;
    readonly lock?: LockFn;
    readonly compare?: 'equal' | 'not-newer';
}
export interface LoadDefinition {
    readonly kind: 'load';
    readonly view: string;
    readonly load: (ctx: LoadContext<ViewSpec, unknown>) => Promise<LoadValues<ViewSpec> | Snapshot<ViewSpec>>;
}
export type Definition = EventDefinition | LoadDefinition;
export interface EventOptions<Tx> {
    authorize?: (ctx: {
        session: Session;
        param: string | undefined;
    }) => boolean | Promise<boolean>;
    /**
     * Sprint 7: the version of the resources this event changes, read under lock in its transaction
     * (e.g. `SELECT version … FOR UPDATE`). When it is above the version the person saw, the event
     * is refused with STATE_CONFLICT and nothing changes. Without it, the event changes nothing the
     * person saw (e.g. it creates a new record) and no version is compared.
     */
    lock?: (ctx: {
        session: Session;
        tx: Tx;
        param: string | undefined;
        input: Inputs;
        seen: number;
    }) => Promise<Locked>;
    /**
     * How the locked version is compared with the one the person saw. "equal" (default): the view
     * shows exactly this resource, so any other version is a conflict. "not-newer": the view's version
     * is the highest of several resources (a page of rows), so the locked row may be older than it; it
     * must not be newer. With "not-newer" the lock also returns `max`, the highest version ever issued,
     * and a claimed version above it is refused.
     */
    compare?: 'equal' | 'not-newer';
}
export declare function defineEvent<V extends ViewSpec, E extends keyof V['events'] & string, Tx = unknown>(ref: EventRef<V, E>, handler: (input: V['events'][E]['inputs'], ctx: HandlerContext<V, E, Tx>) => Promise<Changes<V> | Rejection>, options?: EventOptions<Tx>): EventDefinition;
export declare function defineLoad<V extends ViewSpec, Tx = unknown>(ref: ViewRef<V>, load: (ctx: V extends {
    static: true;
} ? StaticLoadContext<V, Tx> : LoadContext<V, Tx>) => Promise<LoadValues<V> | Snapshot<V>>): LoadDefinition;
export interface Scope {
    viewId: string;
    userId: string;
}
/** What is stored for a replay (JSON): the changes and the version, a refusal, or a conflict. */
export type StoredResult = {
    ok: true;
    changes: Change[];
    version: number;
} | {
    ok: false;
    code: RejectCode;
    message: TextValue;
    version?: number;
} | {
    ok: false;
    code: 'STATE_CONFLICT';
    version: number;
};
export type WriteOutcome = {
    kind: 'done';
    result: StoredResult;
    replayed: boolean;
} | {
    kind: 'mismatch';
};
/**
 * The app's persistence of events (Sprint 7 contract):
 *   read   runs `work` on a connection, without a transaction: a load reads its state and version
 *          in ONE statement (ctx.snapshot), so they come from one snapshot. `{ snapshot: true }`
 *          asks for a REPEATABLE READ transaction instead, for a load that cannot be one statement;
 *   write  in ONE transaction: claims (user, eventId) with `requestHash` (a claimed key returns its
 *          stored result, or `mismatch` for another request); runs `work` (which locks, compares
 *          versions, and runs the handler); stores the result with the key; commits. Claimed keys
 *          may expire (the store decides when; a replay after that runs again).
 */
export interface EventStore<Tx = unknown> {
    /**
     * Sprint 11 (ADR-050): `readOnly: true` for a read event's handler. A store that can SHOULD run
     * `work` in a READ ONLY transaction (PostgreSQL: START TRANSACTION READ ONLY), so a write
     * attempted through `tx` fails and changes nothing.
     */
    read<T>(scope: Scope, work: (tx: Tx) => Promise<T>, options?: {
        snapshot?: boolean;
        readOnly?: boolean;
    }): Promise<T>;
    write(scope: Scope & {
        eventId: string;
        requestHash: string;
    }, work: (tx: Tx) => Promise<StoredResult>): Promise<WriteOutcome>;
}
/** An in-memory EventStore with the same contract, for unit tests only (decision 12). */
export declare function createMemoryEventStore(): EventStore<null> & {
    claims: Map<string, {
        hash: string;
        result: StoredResult;
    }>;
};
export interface Formatters {
    money(cents: number): string;
    date(iso: string): string;
    quantity(value: number): string;
}
/** Formatters for a language and currency (Intl, on the server). Money stays integer cents. */
export declare function intlFormatters(lang: string, currency: string): Formatters;
export interface ServerRowContract {
    texts: {
        field: string;
        format?: 'money' | 'date' | 'quantity';
    }[];
    values: string[];
    numbers: {
        field: string;
        min: number;
        max: number;
    }[];
    enums: {
        field: string;
        values: string[];
    }[];
    options?: string;
}
export interface ServerColumnContract {
    name: string;
    input: string;
    maxLength: number;
    required: boolean;
    min?: number;
    max?: number;
}
export interface ServerFieldContract extends Partial<ServerColumnContract> {
    name: string;
    type?: 'text' | 'rows';
    columns?: ServerColumnContract[];
}
/** An event's authorization policy, as the compiler copies it from the contract (Sprint 7). */
export interface PolicyContract {
    roles?: readonly string[];
    public?: true;
    effect?: 'write' | 'read';
    refs?: Readonly<Record<string, string>>;
}
/** The server-only contract the compiler writes (.luxel/events.json), per view. */
export interface ServerViewContract {
    zones: Record<string, {
        kind: string;
        bind?: string;
        itemKey?: string;
        itemText?: string;
        format?: 'money' | 'date' | 'quantity';
        options?: string;
        min?: number;
        max?: number;
        length?: number;
        row?: ServerRowContract;
    }>;
    events: Record<string, {
        fields: ServerFieldContract[];
        param?: {
            collection: string;
        };
        policy?: PolicyContract | null;
    }>;
    messages?: Record<string, number>;
}
type AdapterSession = {
    id: string;
    userId: string | null;
    csrfToken: string;
    roles?: readonly string[];
};
/** The gateway's ViewAdapter shape (kept structural: @luxel/server does not depend on the gateway). */
export interface ServerViewAdapter {
    viewId: string;
    public?: boolean;
    load(session: AdapterSession): Promise<{
        stateVersion: number;
        zones: Record<string, ZoneState>;
        fill?: Record<string, {
            options: {
                key: string;
                text: string;
            }[];
        }>;
    }>;
    handleEvent(session: AdapterSession, event: {
        event: string;
        eventId?: string;
        stateVersion: number;
        payload: Record<string, string | number | boolean | string[][]>;
        param?: string;
        throttled?: true;
    }): Promise<{
        ok: true;
        stateVersion: number;
        ops: SourceOp[];
        replayed: boolean;
        navigate?: string;
        signIn?: SignInPrincipal;
        endSession?: true;
    } | {
        ok: false;
        code: ErrorCode;
        message: TextValue;
        recovery: 'none' | 'refresh';
        stateVersion?: number;
    }>;
}
/**
 * Object authorization (Sprint 7): for each resource kind the contract's `refs` name, the ids the
 * session may use. Called with every id an event carries, inside its transaction (or connection, for
 * a read); any id not returned refuses the event (VALIDATION with the generic message: the same
 * answer for an id that does not exist and one of another scope).
 */
export type ScopeFn<Tx = unknown> = (tx: Tx, session: Session, ids: readonly string[]) => Promise<Iterable<string>>;
export interface AdapterOptions<Tx> {
    /** .luxel/events.json `views`. */
    contract: Record<string, ServerViewContract>;
    definitions: readonly Definition[];
    store: EventStore<Tx>;
    /** The view's manifest (message templates, status zones of each event). */
    manifest: (viewId: string) => StaticManifest | undefined;
    /** Formats money (integer cents) as the text a money zone shows (the app's own rule). */
    formatMoney: (cents: number) => string;
    /** Sprint 7: the host's formatters per language (dates, quantities; money for views with a language). */
    formatters?: (lang: string) => Formatters;
    /**
     * Sprint 7: the language a view declares (its page's `lang`), or undefined. A view with a declared
     * language gets its money formatted by `formatters` too; others keep `formatMoney`.
     */
    lang?: (viewId: string) => string | undefined;
    /** The app's language, for views that declare none (default "en"). */
    defaultLang?: string;
    /** Sprint 7: the scope function of each resource kind the contract's refs name. */
    scopes?: Readonly<Record<string, ScopeFn<Tx>>>;
    /** Views that accept anonymous sessions. */
    isPublic?: (viewId: string) => boolean;
    /** Sprint 11 (ADR-049): static views: their load gets no session (reading ctx.session throws). */
    isStatic?: (viewId: string) => boolean;
    /**
     * Messages the framework itself answers with (the app owns every string). Sprint 7: generic, they
     * say what to do, never which rule refused (no business rule is revealed).
     */
    texts?: {
        unsupported?: string;
        conflict?: string;
        mismatch?: string;
        forbidden?: string;
        invalid?: string;
    };
}
export declare function createViewAdapters<Tx>(options: AdapterOptions<Tx>): ServerViewAdapter[];
/**
 * The adapters of the defined views, and `surface()`: the adapter of a dynamic surface (ADR-017)
 * bound to a contract view. A surface runs that view's handlers and store scope with its own zone
 * bindings and manifest, so the framework's guarantees are the same for a compiled view and for a UI
 * an agent generated. Sprint 7: `alias()`: a compiled view bound to another contract view (the same
 * view in another language).
 */
export declare function createAdapterFactory<Tx>(options: AdapterOptions<Tx>): {
    adapters: ServerViewAdapter[];
    surface(spec: {
        viewId: string;
        contractView: string;
        zones: ServerViewContract['zones'];
        manifest: StaticManifest;
    }): ServerViewAdapter;
};
export {};
//# sourceMappingURL=index.d.ts.map