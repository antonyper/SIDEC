import { type AegisElement, type AegisNode, COMPONENT, type ItemField } from './element.js';
export type { AegisElement, AegisNode, ItemField, SourceLocation } from './element.js';
export { componentName, isElement, isItemField } from './element.js';
/** Elements a structural container may render as (render.dom@1 containers; Sprint 7: tables and lists). */
export type ContainerTag = 'main' | 'section' | 'header' | 'footer' | 'div' | 'p' | 'form' | 'span' | 'table' | 'thead' | 'tbody' | 'tr' | 'td' | 'th' | 'ul' | 'ol' | 'li' | 'figure';
/** Elements a <Text> may render as (render.dom@1 zone elements; Sprint 7: table cells). */
export type TextTag = 'h1' | 'h2' | 'p' | 'span' | 'strong' | 'td' | 'th' | 'li';
/** Classification of the data a view shows (VSA-0001 §5). */
export type DataClass = 'public' | 'internal' | 'confidential' | 'restricted';
/** Space-separated class tokens (`[a-z][a-z0-9_-]*`, at most 8): styles live in your stylesheet. */
export type ClassName = string;
/** Static text: what you write between tags. Numbers are printed as written. */
export type StaticText = string | number | readonly (string | number)[];
/** Texts the runtime shows on its own (it has no copy of its own: the app owns every string). */
export interface RuntimeMessages {
    /** Shown when the server cannot be reached. */
    network?: string;
    /** Shown on an unexpected error. */
    unexpected?: string;
}
/**
 * Local transitions applied by the runtime after a successful answer. Presentation only: they
 * never change server state, and the server no longer has to send them.
 */
export interface Transitions {
    /** Names of <Field>s whose typed value is cleared. */
    clear?: readonly string[];
    /** A <Field> name or an <Action> id that receives focus. */
    focus?: string;
}
/** A collection item seen from the item template: placeholders for server state. */
export type CollectionItem = {
    readonly [field: string]: ItemField;
};
export interface ViewProps {
    /** The view's title (manifest title and boot page title). */
    title: string;
    /** Classification of the data the view shows. Required: it is a security decision. */
    dataClass: DataClass;
    /** Manifest version, semver (default "1.0.0"). Bump it when the view changes incompatibly. */
    version?: string;
    /** Trust domain that may serve the view's state (default "self"). */
    trustDomain?: string;
    /** Root element (default "main"). */
    as?: ContainerTag;
    className?: ClassName;
    /** Overrides the project's runtime messages (aegis.config.ts) for this view. */
    messages?: RuntimeMessages;
    children?: AegisNode;
}
export interface StackProps {
    /** Element to render (default "div"). `as="form"` groups the <Field>s an <Action> sends. */
    as?: ContainerTag;
    className?: ClassName;
    children?: AegisNode;
}
export interface TextProps {
    /** Zone id, unique in the view. Required for static text; defaults to the last segment of `bind`. */
    id?: string;
    /**
     * Path of the server state this text shows, as declared in the server contract
     * (e.g. "panel.summary"). A path of type `money` makes a money zone (integer cents, formatted
     * by the server). The path itself never reaches the browser; only the zone id does.
     */
    bind?: string;
    /** Element to render (default: a span). */
    as?: TextTag;
    className?: ClassName;
    /** Money zones: the visible label next to the amount. */
    label?: string;
    /** Money zones: class of the label element. */
    labelClassName?: ClassName;
    /** Static text, or the initial text of a bound text zone. In an item template: `{item.field}`. */
    children?: StaticText | ItemField;
    /**
     * In an item template (Sprint 7): a `status` field of the item, shown as one of `stateClasses`
     * (an enumerated attribute: the class list for each declared state, written by the server).
     */
    state?: ItemField;
    /** The class list for each state of `state`, e.g. {{ active: 'badge badge--on', inactive: 'badge' }}. */
    stateClasses?: Readonly<Record<string, ClassName>>;
}
export interface FieldProps {
    /** Zone id and event field name, unique in the view (`[a-z][a-z0-9]*`). */
    name: string;
    /** Visible label (a native <label> in DOM, a stamped label in Canvas). */
    label: string;
    /**
     * "text" (default), "decimal" (money typed as text; the server parses it into integer cents),
     * "password", and (Sprint 7) "integer" (digits; `min`/`max` are hints, the server re-validates)
     * or "date" (the native date input; ISO 8601 yyyy-mm-dd travels).
     */
    type?: 'text' | 'decimal' | 'password' | 'integer' | 'date';
    /** integer inputs: bounds (a hint for the input; the server re-validates). */
    min?: number;
    max?: number;
    placeholder?: string;
    autoComplete?: 'off' | 'username' | 'current-password';
    /** Maximum length (default 512, the protocol limit). */
    maxLength?: number;
    required?: boolean;
    className?: ClassName;
    labelClassName?: ClassName;
}
/**
 * A select (Sprint 7): one of the options the server sends. Outside a collection, `options` names
 * an `options()` path of the contract (it may change with server events, e.g. a search the server
 * runs). In a row of a collection, `options` names the `options()` path whose list every row's
 * select shows (fixed for the page), and the chosen key is the row's value of `name`.
 */
export interface SelectProps {
    name: string;
    label: string;
    options: string;
    /** Text shown when an opt-in searchable select has no matching choices. */
    searchEmpty?: string;
    /** Sends a read event when the selection changes. */
    changeEvent?: string;
    /** Status zone for change event errors. */
    changeStatus?: string;
    /** Input and row collection fields sent with the change event. */
    changeFields?: readonly string[];
    required?: boolean;
    className?: ClassName;
    labelClassName?: ClassName;
}
/**
 * A column chart (Sprint 7): `columns` names a `numbers()` path (one value per column), `scale` a
 * `number()` path (the largest value, computed by the server or PostgreSQL). The template is fixed:
 * an SVG whose viewBox height is the scale and whose columns' heights are the values; the browser's
 * SVG engine scales them. Nothing is computed in the browser.
 */
export interface ChartProps {
    scale: string;
    columns: string;
    /** Accessible name of the chart (the values should also be shown as text, e.g. in a table). */
    label: string;
    className?: ClassName;
    columnClassName?: ClassName;
}
/** A horizontal bar in a collection's item template (Sprint 7): `value` over `scale`, both item fields. */
export interface BarProps {
    value: ItemField;
    scale: ItemField;
    className?: ClassName;
    barClassName?: ClassName;
    /** Sprint 8: a column (the scale is the drawing's height, the value the bar's height). */
    vertical?: boolean;
}
export interface ActionProps {
    /** Zone id, unique in the view. Not allowed in a collection's item template. */
    id?: string;
    /** The server event this action sends. It must be declared in the server contract. */
    event: string;
    /** Id of the <Status> where this action's errors and confirmations appear. */
    status?: string;
    /** Label while the event is in flight (e.g. "Autorizando…"). */
    busyLabel?: string;
    /** Local transitions after a successful answer, e.g. `{{ clear: ["amount"] }}`. */
    onSuccess?: Transitions;
    /**
     * Fields this action sends. Default: the <Field>s of the enclosing `as="form"` container. In an
     * item template (Sprint 7) an action may send fields too (e.g. a search text with a page key).
     */
    fields?: readonly string[];
    /** In an item template only: the item key sent as the event parameter (`param={item.id}`). */
    param?: ItemField;
    className?: ClassName;
    /** Class of the in-flight indicator element. */
    busyClassName?: ClassName;
    /**
     * Sprint 8 (Scenario B): this action is the view's refresh. It is rendered hidden and the `poll`
     * runtime module presses it every `views.<id>.pollMs` of aegis.config; the server answers with
     * the zones whose version is newer than the page's. At most one per view; no status, no form.
     */
    poll?: boolean;
    /** The label. In an item template: `{item.field}`. */
    children?: StaticText | ItemField;
}
export interface CollectionProps {
    /** Path of a collection in the server contract (e.g. "panel.devices"). Items arrive in the state. */
    bind: string;
    /** The item field that identifies each item, as the contract declares it (like React's `key`). */
    itemKey: string;
    /** Zone id (default: the last segment of `bind`). */
    id?: string;
    /** Accessible name of the list. */
    label?: string;
    /** Upper bound of items the state may carry (1–512). The item set itself is dynamic. */
    maxItems: number;
    /** Element of the list (default "div"; Sprint 7: "tbody", "ul", "ol"). */
    as?: 'div' | 'tbody' | 'ul' | 'ol';
    className?: ClassName;
    /**
     * The item template: one <Action> or one <Text>, or (Sprint 7) a row: a <Stack>/<Row> with
     * <Text>s, <Field>s, <Select>s, <Bar>s and <Action>s, written with the item's fields.
     */
    children: (item: CollectionItem) => AegisElement;
    /**
     * Sprint 7: the event a change in one of a row's inputs sends (when the field is left or a
     * select changes; never per keystroke). It sends the rows of this collection, keyed.
     */
    changeEvent?: string;
    /** Where the change event's errors and confirmations appear (a <Status> id). */
    changeStatus?: string;
}
export interface StatusProps {
    /** Zone id, unique in the view. Actions name it in `status`. */
    id: string;
    className?: ClassName;
    /** Class of the message when it is an error. */
    errorClassName?: ClassName;
    /** Class of the message when it is a confirmation. */
    successClassName?: ClassName;
}
/** An @aegis/ui component: called through JSX, it returns a build-time element. */
export type Component<P> = ((props: P) => AegisElement) & {
    readonly [COMPONENT]: string;
};
/**
 * The root of a view: one per `*.view.tsx` file, returned by its default export. The view id is
 * the file name (`secure-transfer.view.tsx` → "secure-transfer").
 *
 * @example
 * export default () => (
 *   <View title="Transferencia Segura" dataClass="confidential" className="scenario-a">…</View>
 * );
 */
export declare const View: Component<ViewProps>;
/**
 * A vertical group. In DOM it is a plain container (`as`, `className`): layout comes from your
 * stylesheet, as in any CSS project. `as="form"` scopes the fields an <Action> sends.
 */
export declare const Stack: Component<StackProps>;
/** A horizontal group. Same as <Stack> in DOM (layout comes from `className`). */
export declare const Row: Component<StackProps>;
/**
 * Text: static (`<Text id="title" as="h1">Hola</Text>`) or bound to server state
 * (`<Text bind="panel.summary" />`). Always painted as text, never as HTML.
 */
export declare const Text: Component<TextProps>;
/**
 * An input. Its value is sent with the <Action> of its form; the server validates it (the
 * browser never decides). `type="decimal"` is money typed as text: never a float.
 */
export declare const Field: Component<FieldProps>;
/**
 * A button that sends a server event. There is no onClick: the logic runs on the server
 * (defineEvent, Sprint 6). What changes locally after success is declared in `onSuccess`.
 */
export declare const Action: Component<ActionProps>;
/**
 * A keyed, dynamic list: items arrive in the server state, up to `maxItems`. The child is the
 * item template, written as a function of the item:
 *
 * @example
 * <Collection bind="panel.devices" itemKey="id" maxItems={30}>
 *   {(device) => <Action event="device.select" param={device.id}>{device.label}</Action>}
 * </Collection>
 */
export declare const Collection: Component<CollectionProps>;
/** Where the status of an action is shown: errors, confirmations, progress. */
export declare const Status: Component<StatusProps>;
/** A select whose options the server sends (Sprint 7). */
export declare const Select: Component<SelectProps>;
/** A column chart: fixed template, server values, SVG scaling (Sprint 7). */
export declare const Chart: Component<ChartProps>;
/** A horizontal bar, in an item template (Sprint 7). */
export declare const Bar: Component<BarProps>;
/** The props each component accepts (the compiler reports any other one). */
export declare const COMPONENT_PROPS: Readonly<Record<string, readonly string[]>>;
//# sourceMappingURL=index.d.ts.map