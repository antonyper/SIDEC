import { type AegisElement, type AegisNode, FRAGMENT } from './element.js';
export declare const Fragment: symbol;
export declare function jsx(type: unknown, props: Record<string, unknown> | null, key?: unknown): AegisElement;
export declare const jsxs: typeof jsx;
/**
 * Types for TSX. There are no intrinsic elements: `<div>` or `<button>` is a type error, as in
 * the compiler (use <Stack as="div">, <Action>…), because the browser renders only what the
 * manifest grammar allows.
 */
export declare namespace JSX {
    type Element = AegisElement;
    type ElementType = ((props: never) => AegisNode) | typeof FRAGMENT;
    interface IntrinsicElements {
    }
    interface ElementChildrenAttribute {
        children: {};
    }
    interface IntrinsicAttributes {
        /** Accepted for familiarity; Aegis identifies collection items with `itemKey`, not `key`. */
        key?: string | number;
    }
}
//# sourceMappingURL=jsx-runtime.d.ts.map