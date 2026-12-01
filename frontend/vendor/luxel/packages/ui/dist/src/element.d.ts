/** Marks an element object. */
export declare const ELEMENT: unique symbol;
/** Marks an @luxel/ui component function; the value is the component's name. */
export declare const COMPONENT: unique symbol;
/** The JSX fragment (`<>…</>`). */
export declare const FRAGMENT: unique symbol;
/** Marks a reference to a field of a collection item; the value is the field name. */
export declare const ITEM_FIELD: unique symbol;
/** Where an element was written: file (relative to the project), 1-based line and column. */
export interface SourceLocation {
    fileName: string;
    lineNumber: number;
    columnNumber: number;
}
/** What a JSX expression evaluates to at build time. */
export interface LuxelElement {
    readonly $$typeof: typeof ELEMENT;
    readonly type: unknown;
    readonly props: Readonly<Record<string, unknown>>;
    readonly key: string | null;
    /** Present when the view is compiled in development mode (always, in `luxel build`). */
    readonly source: SourceLocation | null;
}
/**
 * A field of a collection item, as seen from the item template. It is a placeholder for state
 * the server sends: it can be placed (`{device.label}`, `param={device.id}`) but not computed
 * with at build time (no `${device.label}`, no `device.label.toUpperCase()`).
 */
export interface ItemField {
    readonly [ITEM_FIELD]: string;
}
/** Anything a component accepts as a child. Arrays come from `.map()` over static data. */
export type LuxelNode = LuxelElement | string | number | boolean | null | undefined | ItemField | readonly LuxelNode[];
export declare function createElement(type: unknown, props: Record<string, unknown> | null, key: unknown, source: SourceLocation | null): LuxelElement;
export declare function isElement(value: unknown): value is LuxelElement;
export declare function isItemField(value: unknown): value is ItemField;
/** The @luxel/ui component name of a JSX type, or null when it is not one of ours. */
export declare function componentName(type: unknown): string | null;
//# sourceMappingURL=element.d.ts.map