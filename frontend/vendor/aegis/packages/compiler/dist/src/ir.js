// Step 1 of a view's compilation: run the view's JSX (already executed into build-time elements)
// into a normalized tree of @aegis/ui components, text and item fields. Helper components (the
// author's own functions) are called here, lazily, so an error inside one is reported where it
// was used. Collection templates are called once with an item proxy.
import { COMPONENT_PROPS, componentName, isElement, isItemField } from '@aegis/ui';
import { diagnostic } from './diagnostics.js';
const FRAGMENT = Symbol.for('aegis.fragment');
const ITEM_FIELD = Symbol.for('aegis.item-field');
const MISUSE = Symbol.for('aegis.item-field-misuse');
const PROP_HINTS = {
    style: 'Inline styles are not part of the manifest grammar: use className and your stylesheet.',
    class: 'Use className, as in React.',
    dangerouslySetInnerHTML: 'HTML never travels in VSA: everything is written as text. Use <Text>.',
    ref: 'There are no refs: nothing of the view runs in the browser.',
    href: 'Links are not part of @aegis/ui v0.x.',
    disabled: 'Disabled comes from server state (the zone state), not from a prop.',
    value: 'Field values are typed by the user; the server can set them through state.',
    onSubmit: 'Logic runs on the server: use <Action event="..."> and defineEvent.',
};
const toLocation = (source, fallback) => source ? { file: source.fileName.replaceAll('\\', '/'), line: source.lineNumber, column: source.columnNumber } : fallback;
/** A placeholder for one field of a collection item; refuses to be computed with. */
function itemField(name) {
    const misuse = () => {
        const error = new Error(`item field "${name}" used in an expression`);
        Object.defineProperty(error, MISUSE, { value: name });
        throw error;
    };
    return Object.freeze({ [ITEM_FIELD]: name, [Symbol.toPrimitive]: misuse, toString: misuse, valueOf: misuse, toJSON: misuse });
}
function itemProxy() {
    return new Proxy({}, {
        get: (_target, prop) => (typeof prop === 'string' && prop !== 'then' ? itemField(prop) : undefined),
        set: () => false,
    });
}
function describeType(type) {
    if (typeof type === 'string')
        return `<${type}>`;
    if (typeof type === 'function')
        return `<${type.name || 'anonymous'}>`;
    return String(type);
}
const INTRINSIC_HINTS = {
    button: 'Use <Action event="..."> for a button that sends a server event.',
    input: 'Use <Field name="..." label="...">.',
    textarea: 'Use <Field name="..." label="...">.',
    select: 'Use <Select name="..." label="..." options="..."> (Sprint 7): the server sends the options.',
    a: 'Links are not part of @aegis/ui v0.x.',
    ul: 'Use <Collection bind="..." itemKey="..." maxItems={...}> for a list of server items.',
    ol: 'Use <Collection bind="..." itemKey="..." maxItems={...}> for a list of server items.',
    li: 'Use a <Collection> item template.',
    h1: 'Use <Text as="h1">.',
    h2: 'Use <Text as="h2">.',
    strong: 'Use <Text as="strong">.',
    img: 'Images are not part of @aegis/ui v0.x.',
    script: 'Scripts never reach the page: the runtime is the only executable.',
};
const CONTAINERS = new Set(['main', 'section', 'header', 'footer', 'div', 'p', 'form', 'span']);
function intrinsicSuggestion(tag) {
    if (CONTAINERS.has(tag))
        return `Use <Stack as="${tag}"> (or <Row as="${tag}">) with className.`;
    return INTRINSIC_HINTS[tag] ?? 'Use one of View, Stack, Row, Text, Field, Action, Collection or Status from "@aegis/ui".';
}
/**
 * Attributes no slot may ever write (Sprint 7, Step 3): identity and form names, inline style and
 * documents, URLs, and event handlers. Data aimed at one of them, or at any attribute outside the
 * closed list of typed slots (a free attribute), is AEGIS-E043.
 */
const FORBIDDEN_SLOT = new Set(['id', 'name', 'style', 'srcdoc', 'href', 'src', 'action', 'formaction', 'xlink:href', 'srcset', 'poster', 'data', 'background', 'ping']);
const isForbiddenSlot = (prop) => FORBIDDEN_SLOT.has(prop.toLowerCase()) || /^on/i.test(prop);
/** Item fields and state-path references: the two forms data takes in a view. */
const carriesData = (value) => isItemField(value) || (typeof value === 'object' && value !== null && Object.values(value).some((v) => isItemField(v)));
function checkProps(name, props, at, ctx) {
    const allowed = new Set(COMPONENT_PROPS[name] ?? []);
    const kept = {};
    for (const [prop, value] of Object.entries(props)) {
        if (carriesData(value) && (isForbiddenSlot(prop) || !allowed.has(prop))) {
            ctx.diagnostics.push(diagnostic('AEGIS-E043', at, `"${prop}" on <${name}> takes data: ${isForbiddenSlot(prop) ? 'no slot may ever write this attribute' : 'it is not a typed slot (a free attribute)'}.`, 'Data goes only into typed slots: text ({item.field}), an enumerated attribute (state={item.x} with stateClasses), numbers (<Chart>, <Bar>) and input values. Identity, names, styles, URLs and handlers are fixed at build time.'));
            continue;
        }
        if (typeof value === 'function' && !(name === 'Collection' && prop === 'children')) {
            ctx.diagnostics.push(diagnostic('AEGIS-E001', at, `"${prop}" on <${name}> is a function. Functions never run in the browser in Aegis: there are no event handlers.`, 'Logic runs on the server: use <Action event="..."> and handle the event with defineEvent. Local presentation changes go in onSuccess (clear, focus).'));
            continue;
        }
        if (!allowed.has(prop)) {
            if (/^on[A-Z]/.test(prop)) {
                ctx.diagnostics.push(diagnostic('AEGIS-E001', at, `"${prop}" is an event handler; <${name}> has none.`, 'Logic runs on the server: use <Action event="..."> and defineEvent.'));
            }
            else if (isItemField(value)) {
                ctx.diagnostics.push(diagnostic('AEGIS-E028', at, `"${prop}" on <${name}> takes an item field: a dynamic attribute outside the closed list.`, 'Only text ({item.field}) and the event parameter (param={item.key}) come from an item. Dynamic attributes are limited to the ones the compiler manages (disabled, data-key, the status class); compose the text on the server instead.'));
            }
            else {
                ctx.diagnostics.push(diagnostic('AEGIS-E010', at, `<${name}> has no prop "${prop}".`, PROP_HINTS[prop] ?? `Props of <${name}>: ${[...allowed].filter((p) => p !== 'children').join(', ')}.`));
            }
            continue;
        }
        // Typed slots that take an item field: text (children), the event parameter, an enumerated
        // attribute (Text state, Sprint 7) and numbers (Bar value and scale, Sprint 7).
        if (isItemField(value) && !((name === 'Action' && prop === 'param') || prop === 'children' || (name === 'Text' && prop === 'state') || (name === 'Bar' && (prop === 'value' || prop === 'scale')))) {
            ctx.diagnostics.push(diagnostic('AEGIS-E028', at, `"${prop}" on <${name}> takes an item field: a dynamic attribute outside the closed list.`, 'Only text ({item.field}) and param={item.key} come from an item; the rest of an item template is static.'));
            continue;
        }
        kept[prop] = value;
    }
    return kept;
}
function misuseOf(error) {
    const name = error?.[MISUSE];
    return typeof name === 'string' ? name : null;
}
/** Expands any child value into IR nodes. `depth` guards against runaway recursion. */
export function expand(value, parentAt, ctx, depth = 0) {
    if (value === null || value === undefined || typeof value === 'boolean')
        return [];
    if (typeof value === 'string')
        return value === '' ? [] : [{ kind: 'text', value, at: parentAt }];
    if (typeof value === 'number')
        return [{ kind: 'text', value: String(value), at: parentAt }];
    if (Array.isArray(value))
        return value.flatMap((v) => expand(v, parentAt, ctx, depth));
    if (isItemField(value))
        return [{ kind: 'field', field: value[ITEM_FIELD], at: parentAt }];
    if (typeof value === 'function') {
        ctx.diagnostics.push(diagnostic('AEGIS-E015', parentAt, 'A function was given as a child. Only <Collection> takes a function (its item template).', 'Call the function, or move it into a <Collection> as its item template.'));
        return [];
    }
    if (value instanceof Promise) {
        ctx.diagnostics.push(diagnostic('AEGIS-E025', parentAt, 'A child is a Promise: async components are not supported.', 'Load data before the view (a static import), or bind server state with <Text bind="...">.'));
        return [];
    }
    if (!isElement(value)) {
        ctx.diagnostics.push(diagnostic('AEGIS-E017', parentAt, `A child is not text or an element (${Object.prototype.toString.call(value)}).`, 'Render objects through <Text> with a string, or map them to elements.'));
        return [];
    }
    const at = toLocation(value.source, parentAt);
    const { type } = value;
    if (type === FRAGMENT)
        return expand(value.props['children'], at, ctx, depth);
    const name = componentName(type);
    if (name) {
        const props = checkProps(name, value.props, at, ctx);
        const node = { kind: 'component', name, props, children: [], at };
        if (name === 'Collection') {
            const render = value.props['children'];
            if (typeof render !== 'function') {
                node.template = null;
                ctx.diagnostics.push(diagnostic('AEGIS-E015', at, '<Collection> needs an item template: a function from the item to one <Action> or <Text>.', 'Write {(item) => <Action event="...">{item.label}</Action>} as the child.'));
            }
            else {
                try {
                    node.template = expand(render(itemProxy()), at, ctx, depth + 1);
                }
                catch (error) {
                    node.template = null;
                    const field = misuseOf(error);
                    ctx.diagnostics.push(field
                        ? diagnostic('AEGIS-E016', at, `The item template computes with "item.${field}" at build time. Items arrive later, in the server state: their fields are placeholders.`, `Place the field as it is ({item.${field}}); compose or format the text on the server.`)
                        : diagnostic('AEGIS-E019', at, `The item template threw at build time: ${error instanceof Error ? error.message : String(error)}`, 'Fix the template function; it runs once at build time with a placeholder item.'));
                }
            }
            return [node];
        }
        node.children = expand(value.props['children'], at, ctx, depth);
        return [node];
    }
    if (typeof type === 'string') {
        ctx.diagnostics.push(diagnostic('AEGIS-E004', at, `<${type}> is not an Aegis component: there are no HTML elements in a view.`, intrinsicSuggestion(type)));
        return [];
    }
    if (typeof type === 'function') {
        const source = Function.prototype.toString.call(type);
        if (/^class\b/.test(source) || type.prototype?.isReactComponent) {
            ctx.diagnostics.push(diagnostic('AEGIS-E004', at, `${describeType(type)} is a class component; Aegis helper components are plain functions.`, 'Write it as a function that returns @aegis/ui elements.'));
            return [];
        }
        if (depth > 64) {
            ctx.diagnostics.push(diagnostic('AEGIS-E019', at, `${describeType(type)} recursed more than 64 levels.`, 'Check the helper component for unbounded recursion.'));
            return [];
        }
        let rendered;
        try {
            rendered = type(value.props);
        }
        catch (error) {
            const field = misuseOf(error);
            ctx.diagnostics.push(field
                ? diagnostic('AEGIS-E016', at, `${describeType(type)} computes with "item.${field}" at build time.`, `Pass the field through as it is ({item.${field}}); format it on the server.`)
                : diagnostic('AEGIS-E019', at, `${describeType(type)} threw at build time: ${error instanceof Error ? error.message : String(error)}`, 'Helper components run once, at build time, with static data. Fix the error in the component.'));
            return [];
        }
        if (rendered instanceof Promise) {
            ctx.diagnostics.push(diagnostic('AEGIS-E025', at, `${describeType(type)} is async (it returned a Promise).`, 'Helper components must be synchronous; import static data instead of fetching it.'));
            return [];
        }
        return expand(rendered, at, ctx, depth + 1);
    }
    ctx.diagnostics.push(diagnostic('AEGIS-E004', at, `Unknown component: ${describeType(type)}.`, 'Check the import: components come from "@aegis/ui" or are your own functions.'));
    return [];
}
//# sourceMappingURL=ir.js.map