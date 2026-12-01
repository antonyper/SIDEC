const el = (tag, className) => {
    const node = document.createElement(tag);
    if (className)
        node.className = className;
    return node;
};
/** Element ids are scoped per projection: two contexts on one page never collide. */
function prefix() {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    return `luxel-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}
export function project(host, manifest, layout) {
    const zones = new Map(manifest.zones.map((z) => [z.zoneId, z]));
    const scope = prefix();
    const zone = (child, parent, inForm) => {
        const decl = zones.get(child.zone);
        if (!decl)
            return;
        const mark = (node) => {
            node.dataset['zone'] = decl.zoneId;
            return node;
        };
        switch (decl.kind) {
            case 'text': {
                const node = mark(el(child.el ?? 'p', child.class));
                node.textContent = decl.label ?? '';
                parent.append(node);
                return;
            }
            case 'money': {
                if (decl.label) {
                    const label = el('span', child.labelClass);
                    label.textContent = decl.label;
                    parent.append(label);
                }
                parent.append(mark(el('output', child.class)));
                return;
            }
            case 'input': {
                const id = `${scope}-${decl.zoneId}`;
                const label = el('label', child.labelClass);
                label.htmlFor = id;
                label.textContent = decl.label ?? '';
                const input = mark(el('input', child.class));
                input.id = id;
                input.name = decl.zoneId;
                const spec = decl.input;
                input.type = spec?.inputType === 'secret' ? 'password' : 'text';
                if (spec?.inputType === 'money')
                    input.inputMode = 'decimal';
                input.autocomplete = (spec?.autocomplete ?? 'off');
                if (spec)
                    input.maxLength = spec.maxLength;
                if (spec?.placeholder)
                    input.placeholder = spec.placeholder;
                parent.append(label, input);
                return;
            }
            case 'action': {
                const button = mark(el('button', child.class));
                button.type = inForm ? 'submit' : 'button';
                button.setAttribute('aria-busy', 'false');
                button.textContent = decl.label ?? '';
                parent.append(button);
                return;
            }
            case 'status': {
                const live = mark(el('div', child.class));
                live.setAttribute('aria-live', 'polite');
                parent.append(live);
                return;
            }
            case 'collection': {
                // Sprint 7: the collection module clones each item from the list's <template>; here it is
                // built with createElement (a plain item: a button for action items, a p for text items).
                // Row collections are compiled views only: a projected page has none.
                const list = mark(el('div', child.class));
                const template = document.createElement('template');
                const item = mark(el(decl.collection?.itemKind === 'action' ? 'button' : 'p', child.itemClass));
                if (item instanceof HTMLButtonElement)
                    item.type = 'button';
                item.dataset['f'] = 't0';
                template.content.append(item);
                list.append(template);
                parent.append(list);
                return;
            }
            default:
                // A kind no renderer provides never reaches here: negotiation stops the mount.
                return;
        }
    };
    const build = (node, inForm) => {
        const element = el(node.el, node.class);
        const form = element instanceof HTMLFormElement;
        if (form) {
            element.noValidate = true;
            element.method = 'post';
        }
        for (const child of node.children) {
            if ('zone' in child)
                zone(child, element, inForm || form);
            else
                element.append(build(child, inForm || form));
        }
        return element;
    };
    // Without a render.dom@1 layout, the zones are laid out in order.
    host.replaceChildren(build(layout ?? { el: 'div', children: manifest.zones.map((z) => ({ zone: z.zoneId })) }, false));
}
//# sourceMappingURL=dynamic.js.map