/** The last value written by the server into each input slot (typing is never reset). */
const written = new WeakMap();
/** The slot elements of an item: the item itself when it is one, then its marked descendants. */
const slots = (item) => [item, ...item.querySelectorAll('[data-f]')].filter((e) => e.dataset['f']);
const each = (list) => [...list.children].filter((c) => c.dataset['key'] !== undefined);
/** Reads the items of a filled collection slot; fills `items` (key → element). */
export function read(list, items) {
    return each(list).map((item) => {
        const key = item.dataset['key'];
        items.set(key, item);
        const texts = slots(item).filter((e) => /(^| )t/.test(e.dataset['f']));
        return {
            key,
            // A plain item is its own one text slot; a row has one per text slot (possibly none).
            text: item.dataset['f'] === 't0' ? (item.textContent ?? '') : texts.map((e) => e.textContent ?? ''),
            ...(item instanceof HTMLButtonElement ? { disabled: item.disabled } : {}),
        };
    });
}
const affixed = (d, n) => `${d.pre ?? ''}${n}${d.post ?? ''}`;
function write(node, item, zone) {
    const row = zone.decl.collection?.row;
    const texts = typeof item.text === 'string' ? [item.text] : item.text;
    // An element may carry several slots ("e0 t3": a badge's class and its text).
    for (const el of slots(node))
        for (const f of el.dataset['f'].split(' ')) {
            const i = f.slice(1);
            const kind = f[0];
            if (kind === 't') {
                const v = texts?.[i];
                if (v !== undefined && el.textContent !== v)
                    el.textContent = v;
            }
            else if (kind === 'v') {
                const v = item.values?.[i];
                if (v !== undefined && written.get(el) !== v) {
                    el.value = v;
                    written.set(el, v);
                }
            }
            else if (kind === 'n') {
                const v = item.numbers?.[i];
                const d = row?.numbers[i];
                if (v !== undefined && d)
                    el.setAttribute(d.attr, affixed(d, v));
            }
            else if (kind === 'e') {
                const v = item.enums?.[i];
                const d = row?.enums[i];
                const value = v === undefined ? undefined : d?.values[v];
                if (value !== undefined && d)
                    el.setAttribute(d.attr, value);
            }
        }
}
export function paint(list, items, zone) {
    const template = list.querySelector(':scope > template');
    if (zone.state.options) {
        const choices = zone.state.options;
        const updateOptions = (select) => {
            const selected = select.value;
            select.replaceChildren(...choices.map((choice) => {
                const option = document.createElement('option');
                option.value = choice.key;
                option.textContent = typeof choice.text === 'string' ? choice.text : '';
                return option;
            }));
            select.value = selected;
        };
        for (const select of template?.content.querySelectorAll('select[data-f^="v"]') ?? [])
            updateOptions(select);
        for (const node of items.values())
            for (const select of node.querySelectorAll('select[data-f^="v"]'))
                updateOptions(select);
    }
    const wanted = zone.state.items ?? [];
    const keys = new Set(wanted.map((i) => i.key));
    for (const [key, node] of items) {
        if (!keys.has(key)) {
            node.remove();
            items.delete(key);
        }
    }
    // Items follow the template, in the server's order.
    let previous = template;
    for (const item of wanted) {
        let node = items.get(item.key);
        if (!node) {
            node = template?.content.firstElementChild?.cloneNode(true);
            node.dataset['key'] = item.key;
            items.set(item.key, node);
        }
        const expected = previous ? previous.nextSibling : list.firstChild;
        if (node !== expected)
            list.insertBefore(node, expected);
        write(node, item, zone);
        for (const button of [node, ...node.querySelectorAll('button')])
            if (button instanceof HTMLButtonElement)
                button.disabled = zone.busy || item.disabled === true;
        previous = node;
    }
}
/** The rows of a row collection as the person left them: [key, ...input values] per row (0.7). */
export const rows = (list) => each(list).map((item) => [item.dataset['key'], ...[...item.querySelectorAll('[data-f^="v"]')].map((e) => e.value)]);
//# sourceMappingURL=collection.js.map