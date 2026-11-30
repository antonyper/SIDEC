const affixed = (d, n) => `${d.pre ?? ''}${n}${d.post ?? ''}`;
export function paint(node, zone) {
    const d = zone.decl.number;
    const value = zone.state.number;
    if (!d || value === undefined)
        return;
    if (!Array.isArray(value))
        return void node.setAttribute(d.attr, affixed(d, value));
    // A number-list: one value per child element of the slot, in order.
    const children = [...node.children];
    for (const [i, n] of value.entries())
        children[i]?.setAttribute(d.attr, affixed(d, n));
}
//# sourceMappingURL=numeric.js.map