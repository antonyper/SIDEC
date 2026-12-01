// The JSX runtime of Luxel views (`"jsxImportSource": "@luxel/ui"`). It only records what was
// written: elements are plain objects that @luxel/compiler reads at build time. Helper
// components (your own functions) are called by the compiler, not here, so their errors can be
// reported at the place they were used.
import { createElement, FRAGMENT } from './element.js';
export const Fragment = FRAGMENT;
export function jsx(type, props, key) {
    return createElement(type, props, key, null);
}
export const jsxs = jsx;
//# sourceMappingURL=jsx-runtime.js.map