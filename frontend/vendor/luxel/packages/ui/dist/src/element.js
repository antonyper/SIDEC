// The build-time element model. A view's JSX turns into these plain objects in Node, when the
// compiler runs the view; @luxel/compiler reads them and writes VSA manifests. None of this
// code, and no code of the app, ever reaches the browser.
//
// Everything is identified by registered symbols (Symbol.for), not by object identity, so the
// compiler recognizes elements even when the view bundle carries its own copy of this package.
/** Marks an element object. */
export const ELEMENT = Symbol.for('luxel.element');
/** Marks an @luxel/ui component function; the value is the component's name. */
export const COMPONENT = Symbol.for('luxel.component');
/** The JSX fragment (`<>…</>`). */
export const FRAGMENT = Symbol.for('luxel.fragment');
/** Marks a reference to a field of a collection item; the value is the field name. */
export const ITEM_FIELD = Symbol.for('luxel.item-field');
export function createElement(type, props, key, source) {
    return {
        $$typeof: ELEMENT,
        type,
        props: props ?? {},
        key: key === undefined || key === null ? null : String(key),
        source: source ?? null,
    };
}
export function isElement(value) {
    return typeof value === 'object' && value !== null && value.$$typeof === ELEMENT;
}
export function isItemField(value) {
    return typeof value === 'object' && value !== null && typeof value[ITEM_FIELD] === 'string';
}
/** The @luxel/ui component name of a JSX type, or null when it is not one of ours. */
export function componentName(type) {
    if (typeof type !== 'function')
        return null;
    const name = type[COMPONENT];
    return typeof name === 'string' ? name : null;
}
//# sourceMappingURL=element.js.map