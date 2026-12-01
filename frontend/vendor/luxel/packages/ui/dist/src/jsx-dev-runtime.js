// Development JSX runtime: the same elements plus where each one was written, so compiler
// diagnostics can point at file:line:column. `luxel build` always compiles views this way.
import { createElement, FRAGMENT } from './element.js';
export const Fragment = FRAGMENT;
export function jsxDEV(type, props, key, _isStatic, source) {
    return createElement(type, props, key, source ?? null);
}
//# sourceMappingURL=jsx-dev-runtime.js.map