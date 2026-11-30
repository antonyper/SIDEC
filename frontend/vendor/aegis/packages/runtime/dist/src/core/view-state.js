const has = (items, key) => items.some((i) => i.key === key);
/** `item` placed right after the item `after` ("" = first), by key: no index arithmetic. */
const place = (items, item, after) => after === '' ? [item, ...items] : items.flatMap((i) => (i.key === after ? [i, item] : [i]));
export class ViewState {
    viewId;
    stateVersion = -1;
    viewToken = '';
    zones = new Map();
    constructor(viewId) {
        this.viewId = viewId;
    }
    /** Replaces everything (initial load or full sync). Returns the zones that changed. */
    replace(state) {
        if (state.viewId !== this.viewId)
            throw new Error('state');
        const changed = new Set([...this.zones.keys(), ...Object.keys(state.zones)]);
        this.zones.clear();
        for (const [zoneId, zone] of Object.entries(state.zones))
            this.zones.set(zoneId, zone);
        this.stateVersion = state.stateVersion;
        this.viewToken = state.viewToken;
        return [...changed];
    }
    apply(delta, knownZones) {
        if (delta.viewId !== this.viewId || delta.ops.some((op) => !knownZones.has(op.zoneId)))
            return { kind: 'resync' };
        const next = new Map(this.zones);
        for (const op of delta.ops) {
            const zone = next.get(op.zoneId);
            if (op.op === 'clear')
                next.delete(op.zoneId);
            else if (op.op === 'set')
                next.set(op.zoneId, { ...zone, ...op.state });
            else {
                // Item ops (0.4 update; 0.7 insert, remove, move) work on the list held.
                let items = zone?.items ?? [];
                const found = has(items, op.key);
                const after = op.op === 'insert' || op.op === 'move' ? op.after : '';
                if (found === (op.op === 'insert') || after === op.key || (after !== '' && !has(items, after)))
                    return { kind: 'resync' };
                const item = items.find((i) => i.key === op.key);
                if (op.op === 'item')
                    items = items.map((i) => (i === item ? { ...i, ...op.state } : i));
                else {
                    items = items.filter((i) => i !== item);
                    if (op.op !== 'remove')
                        items = place(items, op.op === 'insert' ? { key: op.key, ...op.state } : item, after);
                }
                next.set(op.zoneId, { ...zone, items });
            }
        }
        this.zones.clear();
        for (const [zoneId, zone] of next)
            this.zones.set(zoneId, zone);
        this.stateVersion = delta.stateVersion;
        return { kind: 'applied', zoneIds: delta.ops.map((op) => op.zoneId) };
    }
}
//# sourceMappingURL=view-state.js.map