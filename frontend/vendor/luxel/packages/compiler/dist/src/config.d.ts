import type { Policies, SurfaceStyle } from '@luxel/check';
export type { Policies, SurfaceStyle };
/**
 * A dynamic surface (ADR-017): a UI generated at run time (e.g. by an agent) for a view of the
 * server contract. The host asks the bindings for it per request, refuses it with luxel check
 * unless it passes the policies, and projects it (dynamic projection, path addressing).
 */
export interface SurfaceConfig {
    /** The contract view whose state paths and events the surface may use. */
    contract: string;
    /** <title> of the page (the surface's own title goes into its manifest). */
    title: string;
    loginView?: string;
    /** Class names of the generated layout (from the app's stylesheet). */
    style?: SurfaceStyle;
}
/** One renderer variant, served under /<variant>/<view>. */
export interface VariantConfig {
    renderer: string;
    profile?: string;
    /** "slots": the server fills the compiled template per request (decision 14). */
    projection?: 'slots';
}
/** How the host serves one view (routing and access; the view itself lives in its .view.tsx). */
export interface ViewRouteConfig {
    /** A public view accepts anonymous sessions (e.g. login). */
    public?: boolean;
    /** Public views: where a signed-in user is sent instead. */
    whenAuthenticated?: string;
    /** Private views: where an anonymous user is sent. */
    loginView?: string;
    /** Extra stylesheets for this view only (paths relative to the project). */
    styles?: string[];
    /** Sprint 7: the variants that serve this view (default: all), e.g. ["dom"] for a DOM-only view. */
    variants?: string[];
    /**
     * Sprint 8 (Scenario B): how often, in ms, the view's `<Action poll>` asks the server whether
     * anything changed (an integer in [1000, 600000]). The `poll` runtime module reads it from the
     * compiled template; the server answers with the zones whose version is newer than the page's.
     */
    pollMs?: number;
    /**
     * Sprint 9 (Gate 2, ADR-041): early send for this view's page. OFF by default. On: the headers
     * and the head leave before the data is read, and a failure after that ends the page with the
     * view's generic error state (status 200, logged). Off: a failure answers 500.
     */
    stream?: boolean;
    /**
     * Sprint 10 (ADR-046): a public view with no user data (a login page) served as a STATIC page:
     * filled once when the host starts, the same bytes for everyone, cacheable as public, and served
     * without opening a session or setting a cookie. Its form is protected without a session: Origin,
     * Fetch Metadata, the `Avt` header (CORS preflight) and a stateless, single-use, short-lived form
     * token the runtime asks for right before each send. Needs `public: true`; not with
     * `whenAuthenticated` (the page cannot depend on who asks). Its load runs once, without a session.
     */
    static?: boolean;
    /**
     * Sprint 10: for a static view, the input that names the account (e.g. "username"): the login
     * rate limit applies per IP AND per value of this input (case-insensitive), on every node when the
     * limiter is shared.
     */
    identity?: string;
    /**
     * Sprint 11 (SEC-STATIC-REVIEW, ADR-049): what happens when the per-account limit is spent (anyone
     * can spend another person's): "refuse" (default: 429 until it refills), "delay" (the attempt waits
     * for the account's next slot, at most 6 s; the wait holds no exclusive slot) or "handler" (the
     * attempt goes on and the handler sees `ctx.throttled`, to ask for a second factor or a CAPTCHA).
     * The per-address limit always refuses.
     */
    accountLimit?: 'refuse' | 'delay' | 'handler';
}
/** A page that mounts several views side by side, each in its own context. */
export interface CompositePageConfig extends ViewRouteConfig {
    title: string;
    contexts: string[];
}
export interface LuxelConfig {
    /** `lang` of the generated boot pages (default "en"). */
    lang?: string;
    /** Appended to each view title in the boot page's <title> (default ""). */
    titleSuffix?: string;
    /**
     * Where outputs are written, relative to the project (default "dist"). The layout inside is
     * fixed: luxel.config.json, manifests/, pages/, assets/ and .luxel/ (server-only files).
     */
    outDir?: string;
    server: {
        /** Server module exporting resolveSession, startSession? and views (path relative to the project). */
        bindings: string;
        /** The server contract the compiler checks binds and events against (default "server/contract.ts"). */
        contract?: string;
        /**
         * The handlers (defineEvent, defineLoad), project-relative (e.g. "server/events.ts"). The build
         * writes their types to .luxel/server.ts and bundles them to .luxel/events.mjs for the host.
         */
        events?: string;
    };
    /** Runtime package (default "@luxel/runtime"). */
    runtime?: string;
    /** Stylesheets linked from every boot page (paths relative to the project). */
    styles?: string[];
    /** Runtime messages for every view (a <View messages> overrides them). */
    messages?: {
        network?: string;
        unexpected?: string;
    };
    /** Per-view routing; views are discovered from src/views/*.view.tsx. */
    views?: Record<string, ViewRouteConfig>;
    /** Composite pages (several views in one page). */
    pages?: Record<string, CompositePageConfig>;
    variants: Record<string, VariantConfig>;
    /** Where "/" redirects. */
    home: string;
    /** Preload manifest and state from pages the runtime renders (ADR-008; filled pages never do). */
    preload?: boolean;
    /**
     * Per-view CSS of filled pages (ADR-015): the compiler keeps only the rules a view can use;
     * `inline` (in a <style> allowed by its hash), `link` (one hashed file) or `auto` (default:
     * inline when at most `inlineLimit` bytes, 4096 by default, as Astro's `inlineStylesheets`).
     */
    css?: {
        mode?: 'auto' | 'inline' | 'link';
        inlineLimit?: number;
    };
    /** Runtime transport timeout per request, in ms. */
    transportTimeoutMs?: number;
    /** Verifiable policies (luxel check, ADR-020). */
    policies?: Policies;
    /** Dynamic surfaces served under /<variant>/<id> (ADR-017). */
    surfaces?: Record<string, SurfaceConfig>;
    /**
     * Sprint 7: the app's language and currency. luxel-host formats dates and quantities with them
     * (and money, for views that declare a language); the browser formats nothing.
     */
    locale?: {
        lang: string;
        currency: string;
    };
    /**
     * Sprint 7: the bases of several languages. The fixed texts of the views (titles, labels, static
     * text, placeholders, the contract's message templates) are extracted to
     * `<catalogs>/<source>.json`; each view in `views` is also built in each listed language from
     * `<catalogs>/<lang>.json`, as the view `<view>-<lang>` with that language's `lang`. A missing
     * translation fails the build (LUXEL-E049). The runtime is the same file in every language.
     */
    i18n?: {
        /** The language the views are written in (a key of `languages`). */
        source: string;
        /** Language code → BCP 47 tag of the page and of the host's formatting, e.g. { es: 'es-PE', en: 'en-US' }. */
        languages: Record<string, string>;
        /** Directory of the catalogs, relative to the project (default "i18n"). */
        catalogs?: string;
        /** View → the languages it is also built in. */
        views: Record<string, string[]>;
    };
}
export declare function defineConfig(config: LuxelConfig): LuxelConfig;
export interface TextState {
    readonly type: 'text';
}
/** An amount in integer cents; luxel-host formats it with the app's locale and currency. */
export interface MoneyState {
    readonly type: 'money';
}
/** A date (ISO 8601 yyyy-mm-dd); luxel-host formats it with the page's language (Sprint 7). */
export interface DateState {
    readonly type: 'date';
}
/** A number shown as text; luxel-host formats it with the page's language (Sprint 7). */
export interface QuantityState {
    readonly type: 'quantity';
}
/** A raw finite number for number slots (a bar, a viewBox), bounded at build time (Sprint 7). */
export interface NumberState {
    readonly type: 'number';
    readonly min: number;
    readonly max: number;
}
/** A list of raw finite numbers, exactly `length` of them (a number-list slot, Sprint 7). */
export interface NumbersState {
    readonly type: 'numbers';
    readonly min: number;
    readonly max: number;
    readonly length: number;
}
/** One of a closed list of states, shown as an enumerated attribute (e.g. a class; Sprint 7). */
export interface StatusState {
    readonly type: 'status';
    readonly values: readonly string[];
}
/** The value of an input inside a row (what the server proposes; the person may change it; Sprint 7). */
export interface ValueState {
    readonly type: 'value';
}
/** The options of a select (key + label), at most `max` (Sprint 7). */
export interface OptionsState {
    readonly type: 'options';
    readonly max: number;
}
/** A field of a collection item. */
export type ItemFieldState = TextState | MoneyState | DateState | QuantityState | NumberState | StatusState | ValueState;
export interface CollectionState {
    readonly type: 'collection';
    /** The item field that identifies an item (it travels as the item key). */
    readonly key: string;
    /** Item fields a template may show. */
    readonly fields: Readonly<Record<string, ItemFieldState>>;
}
export type StateLeaf = TextState | MoneyState | DateState | QuantityState | NumberState | NumbersState | OptionsState | CollectionState;
export interface StateTree {
    readonly [segment: string]: StateLeaf | StateTree;
}
/**
 * The authorization policy of one event (Sprint 7, mandatory: an event without one does not
 * compile, and the gateway denies it). Deny by default:
 *   roles     the session must hold one of them (a public event takes `public: true` instead);
 *   effect    "write" (default: idempotent, one transaction, version check) or "read" (a query:
 *             a search, a page, a recalculation; nothing is stored);
 *   refs      object authorization: for each id the event carries (its param, a select input, a
 *             column of a rows input), the kind of resource it names. The app's scope function for
 *             that kind re-checks every id against the session before the handler runs. `local`
 *             marks an id that names no resource (e.g. a row key of a form being filled).
 */
export interface EventPolicy {
    readonly roles?: readonly string[];
    readonly public?: true;
    readonly effect?: 'write' | 'read';
    readonly refs?: Readonly<Record<string, string>>;
}
export interface ViewContract {
    /** State the server can show in the view, as a tree of paths. Server-side names: never published. */
    state: StateTree;
    /** Events the server handles for this view, each with its authorization policy (Sprint 7). */
    events: Readonly<Record<string, EventPolicy>>;
    /**
     * Message templates the server sends as compiled references (VSA 0.6): a delta carries the
     * message's index and its arguments ("Pago de {0} autorizado" + ["$250.00"]). The keys are
     * server names (never published); the templates are public text, with placeholders {0}…{9}.
     * Plurals (Sprint 7): one key per variant ("count.one", "count.other"); the server picks it.
     */
    messages?: Readonly<Record<string, string>>;
}
export type ServerContract = Readonly<Record<string, ViewContract>>;
/** Text the server formats (a summary, a name…). */
export declare const text: () => TextState;
/** An amount in integer cents; luxel-host formats it. */
export declare const money: () => MoneyState;
/** A date, ISO 8601 (yyyy-mm-dd); luxel-host formats it. */
export declare const date: () => DateState;
/** A number shown as text; luxel-host formats it. */
export declare const quantity: () => QuantityState;
/** A raw number for a number slot (finite, within [min, max]). */
export declare const number: (spec: {
    min: number;
    max: number;
}) => NumberState;
/** A list of exactly `length` raw numbers for a number-list slot. */
export declare const numbers: (spec: {
    min: number;
    max: number;
    length: number;
}) => NumbersState;
/** One of a closed list of states (shown as an enumerated attribute). */
export declare const status: (values: readonly string[]) => StatusState;
/** The value of an input inside a row. */
export declare const value: () => ValueState;
/** The options of a select, at most `max`. */
export declare const options: (spec: {
    max: number;
}) => OptionsState;
/** A dynamic, keyed list of items. */
export declare const collection: (spec: {
    key: string;
    fields: Record<string, ItemFieldState>;
}) => CollectionState;
/** An event any session may send (e.g. login). */
export declare const publicEvent: (rest?: Omit<EventPolicy, 'roles' | 'public'>) => EventPolicy;
/** An event the session's roles must allow. */
export declare const allow: (roles: readonly string[], rest?: Omit<EventPolicy, 'roles' | 'public'>) => EventPolicy;
/** The `refs` kind of an id that names no resource (e.g. the key of a row of a form). */
export declare const LOCAL = "local";
export declare function defineContract(contract: ServerContract): ServerContract;
//# sourceMappingURL=config.d.ts.map