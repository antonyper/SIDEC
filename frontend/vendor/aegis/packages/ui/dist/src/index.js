// @aegis/ui — the author API of Aegis. Views are written in TSX with these components and
// compiled by @aegis/compiler into VSA 0.4 manifests. The JSX runs only at build time, in Node:
// the browser receives manifests, never this code.
//
// Looks like React, is not React: there is no state, no effect and no event handler here.
// Business logic runs on the server (defineEvent, Sprint 6); local interactivity (hover, focus,
// the transitions an <Action> declares) is what the manifest declares and the universal runtime
// projects.
import { COMPONENT, createElement } from './element.js';
export { componentName, isElement, isItemField } from './element.js';
function component(name) {
    const fn = (props) => createElement(fn, props, null, null);
    Object.defineProperty(fn, COMPONENT, { value: name });
    Object.defineProperty(fn, 'name', { value: name });
    return fn;
}
/**
 * The root of a view: one per `*.view.tsx` file, returned by its default export. The view id is
 * the file name (`secure-transfer.view.tsx` → "secure-transfer").
 *
 * @example
 * export default () => (
 *   <View title="Transferencia Segura" dataClass="confidential" className="scenario-a">…</View>
 * );
 */
export const View = component('View');
/**
 * A vertical group. In DOM it is a plain container (`as`, `className`): layout comes from your
 * stylesheet, as in any CSS project. `as="form"` scopes the fields an <Action> sends.
 */
export const Stack = component('Stack');
/** A horizontal group. Same as <Stack> in DOM (layout comes from `className`). */
export const Row = component('Row');
/**
 * Text: static (`<Text id="title" as="h1">Hola</Text>`) or bound to server state
 * (`<Text bind="panel.summary" />`). Always painted as text, never as HTML.
 */
export const Text = component('Text');
/**
 * An input. Its value is sent with the <Action> of its form; the server validates it (the
 * browser never decides). `type="decimal"` is money typed as text: never a float.
 */
export const Field = component('Field');
/**
 * A button that sends a server event. There is no onClick: the logic runs on the server
 * (defineEvent, Sprint 6). What changes locally after success is declared in `onSuccess`.
 */
export const Action = component('Action');
/**
 * A keyed, dynamic list: items arrive in the server state, up to `maxItems`. The child is the
 * item template, written as a function of the item:
 *
 * @example
 * <Collection bind="panel.devices" itemKey="id" maxItems={30}>
 *   {(device) => <Action event="device.select" param={device.id}>{device.label}</Action>}
 * </Collection>
 */
export const Collection = component('Collection');
/** Where the status of an action is shown: errors, confirmations, progress. */
export const Status = component('Status');
/** A select whose options the server sends (Sprint 7). */
export const Select = component('Select');
/** A column chart: fixed template, server values, SVG scaling (Sprint 7). */
export const Chart = component('Chart');
/** A horizontal bar, in an item template (Sprint 7). */
export const Bar = component('Bar');
/* ------------------------------------------------------------------ */
/* Metadata for the compiler                                           */
/* ------------------------------------------------------------------ */
/** The props each component accepts (the compiler reports any other one). */
export const COMPONENT_PROPS = {
    View: ['title', 'dataClass', 'version', 'trustDomain', 'as', 'className', 'messages', 'children'],
    Stack: ['as', 'className', 'children'],
    Row: ['as', 'className', 'children'],
    Text: ['id', 'bind', 'as', 'className', 'label', 'labelClassName', 'children', 'state', 'stateClasses'],
    Field: ['name', 'label', 'type', 'placeholder', 'autoComplete', 'maxLength', 'required', 'className', 'labelClassName', 'min', 'max'],
    Action: ['id', 'event', 'status', 'busyLabel', 'onSuccess', 'fields', 'param', 'className', 'busyClassName', 'poll', 'children'],
    Collection: ['bind', 'itemKey', 'id', 'label', 'maxItems', 'as', 'className', 'children', 'changeEvent', 'changeStatus'],
    Status: ['id', 'className', 'errorClassName', 'successClassName'],
    Select: ['name', 'label', 'options', 'searchEmpty', 'changeEvent', 'changeStatus', 'changeFields', 'required', 'className', 'labelClassName'],
    Chart: ['scale', 'columns', 'label', 'className', 'columnClassName'],
    Bar: ['value', 'scale', 'className', 'barClassName', 'vertical'],
};
//# sourceMappingURL=index.js.map