/**
 * The render.dom@1 layout, or zones in order when absent. Sprint 6 (ADR-016): the manifest
 * arrives with its Subresource Integrity, as the host validated it at start-up (core grammar and
 * every extension grammar, render.dom@1 included), so the runtime reads it without re-parsing.
 */
function layoutOf(manifest) {
    return manifest.extensions?.['render.dom@1']?.root;
}
/** Zone references of the render.dom@1 layout. */
function refsOf(manifest) {
    const refs = new Map();
    const walk = (child) => {
        if ('zone' in child)
            refs.set(child.zone, child);
        else
            for (const c of child.children)
                walk(c);
    };
    const layout = layoutOf(manifest);
    if (layout)
        walk(layout);
    return refs;
}
const el = (tag, className) => {
    const node = document.createElement(tag);
    if (className)
        node.className = className;
    return node;
};
class DomRenderer {
    #host = null;
    #nodes = new Map();
    #view = null;
    #stop = null;
    #collection = null;
    #numeric = null;
    #forms = null;
    /** A page not filled by the server: the dynamic module builds the structure, then it is painted. */
    async mount(host, view, actions) {
        const { project } = (await view.load('dynamic'));
        project(host, view.manifest, layoutOf(view.manifest));
        this.listen(host, actions);
        await this.#bind(host, view);
        this.update(view.zoneIds);
    }
    /** Zone elements by data-zone (and collection items by key), on a filled or projected page. */
    async #bind(host, view) {
        this.#host = host;
        this.#view = view;
        // Decision 15: each capability is its own module, loaded only when the view has a zone of it.
        const { zones } = view.manifest;
        if (zones.some((z) => z.kind === 'collection'))
            this.#collection = (await view.load('collection'));
        if (zones.some((z) => z.kind === 'number'))
            this.#numeric = (await view.load('numeric'));
        if (zones.some((z) => z.input?.inputType === 'select'))
            this.#forms = (await view.load('forms'));
        const refs = refsOf(view.manifest);
        for (const node of host.querySelectorAll('[data-zone]:not([data-key])')) {
            const zone = node.dataset['zone'];
            const items = view.manifest.zones.find((z) => z.zoneId === zone)?.kind === 'collection' ? new Map() : undefined;
            this.#nodes.set(zone, { el: node, ref: refs.get(zone) ?? { zone }, ...(items ? { items } : {}) });
        }
    }
    /** Delegated listeners on the painted page; installed once, before the manifest arrives. */
    listen(host, actions) {
        if (this.#stop)
            return;
        const onInput = (event) => {
            const target = event.target;
            if (target.dataset?.['zone'])
                actions.input(target.dataset['zone'], target.value);
        };
        const onSubmit = (event) => {
            event.preventDefault();
            const button = event.target.querySelector('button[data-zone]');
            if (button)
                actions.submit(button.dataset['zone']);
        };
        // A zone's button, an item's button, or (0.7) one of a row's buttons: its zone and key are the
        // item's, and `data-a` says which of the row's actions it is.
        const onClick = (event) => {
            const button = event.target.closest?.('button');
            if (!button || !host.contains(button) || button.type === 'submit')
                return;
            const { zone, key } = (button.closest('[data-key]') ?? button).dataset;
            if (zone)
                actions.submit(zone, key, button.dataset['a']);
        };
        // 0.7: a change in a row's input (the field left, a select changed; never per keystroke) sends
        // the row's change event.
        const onChange = (event) => {
            const row = event.target.closest?.('[data-key]');
            if (row && host.contains(row))
                actions.submit(row.dataset['zone'], row.dataset['key'], 'c');
            else if (event.target instanceof HTMLSelectElement && event.target.dataset['zone'] && host.contains(event.target))
                actions.submit(event.target.dataset['zone']);
        };
        const on = [
            ['input', onInput],
            ['submit', onSubmit],
            ['click', onClick],
            ['change', onChange],
        ];
        for (const [type, fn] of on)
            host.addEventListener(type, fn);
        this.#stop = () => {
            for (const [type, fn] of on)
                host.removeEventListener(type, fn);
        };
    }
    async resume(host, view, actions) {
        const { manifest } = view;
        await this.#bind(host, view);
        const decls = new Map(manifest.zones.map((z) => [z.zoneId, z]));
        // Slots by index: dense and in document order, each on the zone the manifest's address table
        // gives that index (0.6: the same indices the wire uses), or no resume.
        const state = {};
        for (const [index, node] of [...host.querySelectorAll('[data-s]')].entries()) {
            const zoneId = node.dataset['zone'];
            const decl = decls.get(zoneId);
            if (node.dataset['s'] !== String(index) || !decl || (manifest.addresses && manifest.addresses[index] !== zoneId))
                throw new Error('slots');
            state[zoneId] ??= {};
            const zone = state[zoneId];
            const kind = decl.kind;
            if (kind === 'text' || kind === 'money')
                zone.text = node.textContent ?? '';
            else if (kind === 'input') {
                zone.disabled = node.hasAttribute('disabled');
                const input = node;
                zone.value = input.value;
                if (input instanceof HTMLSelectElement)
                    zone.items = [...input.options].map((option) => ({ key: option.value, text: option.textContent ?? '' }));
            }
            else if (kind === 'action')
                zone.disabled = node.hasAttribute('disabled');
            else if (kind === 'status') {
                const message = node.firstElementChild;
                if (message) {
                    zone.status = message.getAttribute('role') === 'alert' ? 'error' : 'success';
                    zone.text = message.textContent ?? '';
                }
            }
            else if (kind === 'collection' && this.#collection) {
                zone.items = this.#collection.read(node, this.#nodes.get(zoneId).items);
            }
        }
        // What the user typed (or chose) before the runtime arrived is kept, not reset.
        for (const [zone, { el }] of this.#nodes) {
            if (el.matches('input,select') && el.value)
                actions.input(zone, el.value);
        }
        this.#forms?.enhance(host);
        return state;
    }
    rows(zoneId) {
        const nodes = this.#nodes.get(zoneId);
        return nodes && this.#collection ? this.#collection.rows(nodes.el) : [];
    }
    focus(zoneId) {
        this.#nodes.get(zoneId)?.el.focus();
    }
    update(zoneIds) {
        for (const zoneId of zoneIds)
            this.#paint(zoneId);
    }
    #paint(zoneId) {
        const nodes = this.#nodes.get(zoneId);
        if (!nodes || !this.#view)
            return;
        const zone = this.#view.zone(zoneId);
        const { el: node, ref } = nodes;
        switch (zone.decl.kind) {
            case 'text':
                node.textContent = zone.label;
                return;
            case 'money':
                node.textContent = zone.state.text ?? '';
                return;
            case 'input': {
                const input = node;
                // 0.7: a select's options, when the server sends them (a search on the server).
                if (zone.state.items)
                    this.#forms?.options(input, zone.state.items);
                // Written only when it differs (a server-set value): typing is never reset.
                if (input.value !== zone.value)
                    input.value = zone.value;
                input.disabled = zone.disabled;
                this.#forms?.enhance(this.#host);
                return;
            }
            case 'number':
                this.#numeric?.paint(node, zone);
                return;
            case 'action': {
                const button = node;
                button.disabled = zone.disabled;
                button.setAttribute('aria-busy', String(zone.busy));
                const parts = [];
                if (zone.busy && ref.busyClass) {
                    const indicator = el('span', ref.busyClass);
                    indicator.setAttribute('aria-hidden', 'true');
                    parts.push(indicator);
                }
                parts.push(document.createTextNode(zone.label));
                button.replaceChildren(...parts);
                return;
            }
            case 'collection':
                if (nodes.items)
                    this.#collection?.paint(node, nodes.items, zone);
                this.#forms?.enhance(this.#host);
                return;
            case 'status': {
                const { status, text } = zone.state;
                if ((status === 'error' || status === 'success') && text) {
                    const message = el('p', status === 'error' ? ref.errorClass : ref.successClass);
                    if (status === 'error')
                        message.setAttribute('role', 'alert');
                    message.textContent = text;
                    node.replaceChildren(message);
                }
                else {
                    node.replaceChildren();
                }
                return;
            }
            default:
                return;
        }
    }
    unmount() {
        this.#stop?.();
        this.#stop = null;
        this.#host?.firstElementChild?.remove();
        this.#host = null;
        this.#nodes.clear();
        this.#view = null;
    }
}
export const domRenderer = {
    capability: { name: 'render.dom', version: '1.0.0' },
    provides: [{ name: 'projection.slots', version: '1.0.0' }],
    available: () => typeof document !== 'undefined',
    // It resumes a filled page or projects one (dynamic module), with any layout the host validated.
    supports: () => true,
    create: () => new DomRenderer(),
};
//# sourceMappingURL=dom.js.map