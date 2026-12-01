import { ID, LIMITS, NUMBER_AFFIX, NUMBER_ATTRS } from '../grammar.js';
import { array, fail, integer, isRecord, literal, object, oneOf, opt, pattern, req, run, url } from '../schema.js';
export const PROJECTION_SLOTS_KEY = 'projection.slots@1';
const CLASS_LIST = /^[a-z][a-z0-9_-]{0,47}( [a-z][a-z0-9_-]{0,47}){0,7}$/;
const classList = pattern(CLASS_LIST, 'class tokens ([a-z][a-z0-9_-]*, at most 8, space-separated)');
const zoneId = pattern(ID, 'a zone id');
const samePath = (ext) => (value, path, errors) => {
    url(value, path, errors);
    if (typeof value === 'string' && (!value.startsWith('/') || !value.endsWith(ext)))
        fail(errors, path, `same-origin ${ext} path`);
};
const payload = object({ template: req(samePath('.html')), map: req(samePath('.json')) });
export const projectionSlots = {
    key: PROJECTION_SLOTS_KEY,
    validate: (value) => run(payload, value),
};
const base = { slot: req(integer(0, LIMITS.maxZones * 4)), zone: req(zoneId), path: req(pattern(/^[a-z][a-z0-9-]{0,62}\.(text|disabled|status|items|number|value)$/, 'a state path')) };
// Static markup of compiled templates (item parts, number-list children): no element or attribute
// that could execute or load anything. The projector refuses the same list on the page template, except
// src, srcdoc, href and style (its list never had them; not changed in Sprint 11).
// Sprint 11: a handler attribute after "/", a scheme hidden by character references or whitespace, and
// any character reference the compiler never writes (it writes &amp; &lt; &gt; &quot; only).
const FORBIDDEN_MARKUP = [/<script\b/i, /[\s/]on[a-z]+\s*=/i, /j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i, /&#|&(colon|tab|newline);/i, /<iframe\b/i, /<object\b/i, /<embed\b/i, /<base\b/i, /<meta\b/i, /<link\b/i, /<style\b/i, /\ssrc(doc)?\s*=/i, /\shref\s*=/i, /\sstyle\s*=/i];
const markup = (value, path, errors) => {
    if (typeof value !== 'string' || value.length > 4096)
        return fail(errors, path, 'static markup (at most 4096 characters)');
    if (FORBIDDEN_MARKUP.some((p) => p.test(value)))
        fail(errors, path, 'forbidden markup');
};
const index = req(integer(0, LIMITS.maxRowSlots - 1));
const itemPart = (value, path, errors) => {
    if (typeof value === 'string')
        return markup(value, path, errors);
    const h = isRecord(value) ? value['h'] : undefined;
    if (h === 'key' || h === 'disabled')
        object({ h: req(literal(h)) })(value, path, errors);
    else if (h === 'text' || h === 'value' || h === 'options' || h === 'number')
        object({ h: req(literal(h)), i: index })(value, path, errors);
    else
        object({ h: req(literal('enum')), i: index, values: req(array(classList, { min: 1, max: LIMITS.maxEnumValues })) })(value, path, errors);
};
const itemTemplate = object({ parts: req(array(itemPart, { min: 1, max: 128 })) }, (item, path, errors) => {
    const holes = item['parts'].filter((p) => typeof p !== 'string');
    if (holes.filter((h) => h.h === 'key').length !== 1)
        fail(errors, `${path}.parts`, 'exactly one key hole');
});
const affix = opt(pattern(NUMBER_AFFIX, 'digits, spaces, dots or minus signs'));
const slot = (value, path, errors) => {
    const kind = isRecord(value) ? value['kind'] : undefined;
    if (kind === 'text')
        object({ ...base, kind: req(literal('text')), escape: req(literal('text')) })(value, path, errors);
    else if (kind === 'attr')
        object({
            ...base,
            kind: req(literal('attr')),
            attr: req(literal('disabled')),
            escape: req(literal('boolean')),
            value: opt((v, p, e) => {
                if (v !== true)
                    fail(e, p, 'must be true');
            }),
        })(value, path, errors);
    else if (kind === 'status')
        object({
            ...base,
            kind: req(literal('status')),
            escape: req(literal('text')),
            message: req(object({ el: req(literal('p')), error: opt(classList), success: opt(classList) })),
        })(value, path, errors);
    else if (kind === 'number')
        object({ ...base, kind: req(literal('number')), attr: req(oneOf(NUMBER_ATTRS)), pre: affix, post: affix })(value, path, errors);
    else if (kind === 'numbers')
        object({ ...base, kind: req(literal('numbers')), children: req(array(array(markup, { min: 2, max: 2 }), { min: 1, max: LIMITS.maxItems })) })(value, path, errors);
    else if (kind === 'select')
        object({ ...base, kind: req(literal('select')) })(value, path, errors);
    else
        object({ ...base, kind: req(literal('collection')), maxItems: req(integer(1, LIMITS.maxItems)), item: req(itemTemplate) })(value, path, errors);
};
const PROPERTY = { text: 'text', attr: 'disabled', status: 'status', collection: 'items', number: 'number', numbers: 'number', select: 'value' };
const KINDS = {
    text: ['text', 'money'],
    attr: ['input', 'action'],
    status: ['status'],
    collection: ['collection'],
    number: ['number'],
    numbers: ['number'],
    select: ['input'],
};
const slotMap = (manifest) => object({ type: req(literal('SlotMap')), viewId: req(zoneId), slots: req(array(slot, { max: LIMITS.maxZones * 4 })) }, (map, path, errors) => {
    if (map['viewId'] !== manifest.viewId)
        fail(errors, `${path}.viewId`, '≠ manifest');
    // 0.6: slot i is address i of the wire (manifest.addresses).
    const zones = map['slots'].map((s) => s.zone);
    if (manifest.addresses && (manifest.addresses.length !== zones.length || zones.some((z, i) => manifest.addresses?.[i] !== z)))
        fail(errors, `${path}.slots`, '≠ manifest.addresses');
    const kindOf = new Map(manifest.zones.map((z) => [z.zoneId, z]));
    map['slots'].forEach((s, index) => {
        const at = `${path}.slots[${index}]`;
        if (s.slot !== index)
            fail(errors, `${at}.slot`, 'not dense (slot i at index i)');
        const zone = kindOf.get(s.zone);
        if (!zone) {
            fail(errors, `${at}.zone`, 'unknown zone');
            return;
        }
        if (!KINDS[s.kind]?.includes(zone.kind))
            fail(errors, `${at}.kind`, `wrong kind for ${zone.kind}`);
        if (s.path !== `${s.zone}.${PROPERTY[s.kind]}`)
            fail(errors, `${at}.path`, `must be "${s.zone}.${PROPERTY[s.kind]}"`);
        if (s.kind === 'collection' && s.maxItems !== zone.collection?.maxItems)
            fail(errors, `${at}.maxItems`, '≠ maxItems');
        if (s.kind === 'number' && (zone.number?.list !== undefined || s.attr !== zone.number?.attr))
            fail(errors, `${at}`, '≠ the zone\'s number');
        if (s.kind === 'numbers' && s.children.length !== zone.number?.list)
            fail(errors, `${at}.children`, '≠ the zone\'s list length');
        if (s.kind === 'select' && zone.input?.inputType !== 'select')
            fail(errors, `${at}.kind`, 'not a select input');
    });
    const seen = new Set();
    for (const s of map['slots']) {
        const id = `${s.zone}#${s.kind}`;
        if (seen.has(id))
            fail(errors, path, `two ${s.kind} slots: ${s.zone}`);
        seen.add(id);
    }
});
/** Validates a slot map against the (core-valid) manifest it belongs to. */
export function validateSlotMap(value, manifest) {
    return run(slotMap(manifest), value);
}
//# sourceMappingURL=projection-slots.js.map