// Semantic comparison of two manifests (H-COMPILE-EQ): key order and whitespace are ignored;
// `requires` and `optional` are compared as sets (capability negotiation does not depend on
// their order); every other array keeps its order (zones, events, fields, layout children and
// slots are ordered in VSA). Each difference names its JSON path and its category.
const SET_ARRAYS = new Set(['$.requires', '$.optional']);
function categorize(path) {
    if (/^\$\.zones\[\d+\]\.collection/.test(path))
        return 'collections';
    if (/^\$\.zones\[\d+\]\.action\.onSuccess/.test(path))
        return 'transitions';
    if (/^\$\.zones/.test(path))
        return 'zones';
    if (/^\$\.events\[\d+\]\.param/.test(path))
        return 'parameters';
    if (/^\$\.events/.test(path))
        return 'events';
    if (/^\$\.(requires|optional|fallbacks)/.test(path))
        return 'capabilities';
    if (/^\$\.extensions/.test(path))
        return 'extensions';
    if (/^\$\.(vsa|type|manifestVersion|viewId|title|trustDomain|dataClass|messages)/.test(path))
        return 'header';
    return 'other';
}
const key = (value) => JSON.stringify(sortKeys(value));
function sortKeys(value) {
    if (Array.isArray(value))
        return value.map(sortKeys);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value)
            .sort()
            .map((k) => [k, sortKeys(value[k])]));
    }
    return value;
}
export function compareManifests(expected, actual) {
    const out = [];
    const visit = (a, b, path) => {
        if (SET_ARRAYS.has(path) && Array.isArray(a) && Array.isArray(b)) {
            const left = new Map(a.map((x) => [key(x), x]));
            const right = new Map(b.map((x) => [key(x), x]));
            for (const [k, x] of left)
                if (!right.has(k))
                    out.push({ path: `${path}[${k}]`, category: categorize(path), expected: x, actual: undefined });
            for (const [k, x] of right)
                if (!left.has(k))
                    out.push({ path: `${path}[${k}]`, category: categorize(path), expected: undefined, actual: x });
            return;
        }
        if (Array.isArray(a) && Array.isArray(b)) {
            for (let i = 0; i < Math.max(a.length, b.length); i++)
                visit(a[i], b[i], `${path}[${i}]`);
            return;
        }
        if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
            const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
            for (const k of [...keys].sort())
                visit(a[k], b[k], `${path}.${k}`);
            return;
        }
        if (key(a) !== key(b))
            out.push({ path, category: categorize(path), expected: a, actual: b });
    };
    visit(expected, actual, '$');
    return out;
}
//# sourceMappingURL=compare.js.map