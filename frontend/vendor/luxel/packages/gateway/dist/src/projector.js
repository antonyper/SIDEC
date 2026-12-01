// The slot projector (decision 14, ADR-011): compiled template + slot map + DynamicState → HTML.
// No component engine, no virtual tree, no layout: the template is split once, at start-up, into
// static chunks and holes; per request each hole gets its value by index, escaped for its
// context. Text is written as text; attributes come from closed lists with enumerated or typed
// values; never HTML, never URLs, never an attribute name taken from data.
//
// Sprint 7 (typed slots, ADR-026): a number is written inside the attribute its slot declares
// (fixed text around a finite number); a number-list writes one child per value from fixed markup;
// a select writes its options, the value's selected; a collection writes the compiled <template> of
// its item first (inert: the runtime clones it), then each item from the item's compiled parts.
//
// What no slot shows (the token, the stateVersion, the CSRF token, state properties without a
// slot) goes into a minimal resume block. A text that is in a slot is never repeated there.
import { ITEM_KEY } from '@luxel/protocol';
const MARKER = / data-s="(\d+)"/g;
// Sprint 11 (found while killing mutants): a handler attribute after "/" (`<svg/onload=…>`) and a scheme
// hidden by character references or whitespace (`javascript&colon;`, `java&#x09;script:`) passed. The
// compiler never writes a character reference other than &amp; &lt; &gt; &quot;, so any other is refused.
const FORBIDDEN = [
    /<script\b/i,
    /[\s/]on[a-z]+\s*=/i,
    /j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i,
    /&#|&(colon|tab|newline);/i,
    /<iframe\b/i,
    /<object\b/i,
    /<embed\b/i,
    /<base\b/i,
    /<meta\b/i,
    /<link\b/i,
    /<style\b/i,
];
export const escapeText = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeAttr = (value) => escapeText(value).replaceAll('"', '&quot;');
/** JSON for a `<script type="application/json">` data block: nothing in it can close the element. */
export function scriptJson(value) {
    return JSON.stringify(value)
        .replaceAll('<', '\\u003c')
        .replaceAll('>', '\\u003e')
        .replaceAll('&', '\\u0026')
        .replaceAll(' ', '\\u2028')
        .replaceAll(' ', '\\u2029');
}
/** Slots that write into the tag (an attribute), and slots that also write content (a select). */
const IN_TAG = new Set(['attr', 'number', 'select']);
const CONTENT = new Set(['text', 'status', 'collection', 'numbers', 'select']);
/** Splits a template at its slots. Throws on anything a compiled template never contains. */
export function compileProjection(template, map) {
    for (const pattern of FORBIDDEN)
        if (pattern.test(template))
            throw new Error(`template ${map.viewId}: forbidden content ${pattern}`);
    for (const slot of map.slots) {
        const statics = slot.kind === 'collection' ? slot.item.parts.filter((p) => typeof p === 'string') : slot.kind === 'numbers' ? slot.children.flat() : [];
        for (const piece of statics)
            for (const pattern of FORBIDDEN)
                if (pattern.test(piece))
                    throw new Error(`template ${map.viewId}: forbidden content ${pattern} in slot ${slot.slot}`);
    }
    const parts = [];
    const seen = new Set();
    let cursor = 0;
    for (const match of template.matchAll(MARKER)) {
        const index = Number(match[1]);
        const slot = map.slots[index];
        if (!slot || seen.has(index))
            throw new Error(`template ${map.viewId}: marker data-s="${index}" is ${slot ? 'repeated' : 'not in the slot map'}`);
        seen.add(index);
        const tagEnd = template.indexOf('>', match.index);
        if (tagEnd < 0)
            throw new Error(`template ${map.viewId}: unterminated tag at slot ${index}`);
        if (IN_TAG.has(slot.kind)) {
            parts.push(template.slice(cursor, tagEnd), { slot, part: 'attrs' });
            cursor = tagEnd;
        }
        if (!CONTENT.has(slot.kind))
            continue;
        // Content slots hold text only (or nothing): the fallback runs up to the closing tag.
        const close = template.indexOf('<', tagEnd + 1);
        if (close < 0)
            throw new Error(`template ${map.viewId}: unterminated element at slot ${index}`);
        parts.push(template.slice(cursor, tagEnd + 1), { slot, part: 'content', fallback: template.slice(tagEnd + 1, close) });
        cursor = close;
    }
    parts.push(template.slice(cursor));
    if (seen.size !== map.slots.length)
        throw new Error(`template ${map.viewId}: ${map.slots.length - seen.size} slot(s) of the map have no marker`);
    return { viewId: map.viewId, map, parts };
}
function statusMessage(slot, zone) {
    const { status, text } = zone;
    if ((status !== 'error' && status !== 'success') || !text)
        return '';
    const cls = slot.message[status];
    return `<p${cls ? ` class="${escapeAttr(cls)}"` : ''}${status === 'error' ? ' role="alert"' : ''}>${escapeText(text)}</p>`;
}
/** A finite number as it goes into markup (it was range-checked by the server's contract). */
function finite(value, where) {
    if (typeof value !== 'number' || !Number.isFinite(value))
        throw new Error(`${where}: not a finite number`);
    return String(value);
}
function key(value, where) {
    // Keys are grammar-checked by the protocol; checked again here, where they become markup.
    // A string, first: RegExp.test turns undefined into "undefined" and 12 into "12" (Sprint 11).
    if (typeof value !== 'string' || !ITEM_KEY.test(value))
        throw new Error(`${where}: invalid item key`);
    return value;
}
const options = (list, chosen, where) => list.map((o) => `<option value="${key(o.key, where)}"${o.key === chosen ? ' selected' : ''}>${escapeText(o.text)}</option>`).join('');
/** One item from the compiled parts; `item` null writes the inert template (empty holes). */
function item(slot, state, fill) {
    const where = `collection ${slot.zone}`;
    const texts = typeof state?.text === 'string' ? [state.text] : state?.text;
    let out = '';
    for (const part of slot.item.parts) {
        if (typeof part === 'string') {
            out += part;
            continue;
        }
        switch (part.h) {
            case 'key':
                out += state ? key(state.key, where) : '';
                break;
            case 'text':
                out += escapeText(texts?.[part.i] ?? '');
                break;
            case 'value':
                out += escapeAttr(state?.values?.[part.i] ?? '');
                break;
            case 'options':
                out += options(fill?.[slot.zone]?.options ?? [], state?.values?.[part.i], where);
                break;
            case 'number':
                out += state?.numbers?.[part.i] === undefined ? '0' : finite(state.numbers[part.i], where);
                break;
            case 'enum': {
                const value = part.values[state?.enums?.[part.i] ?? 0];
                if (value === undefined)
                    throw new Error(`${where}: enumerated value out of range`);
                out += escapeAttr(value);
                break;
            }
            case 'disabled':
                out += state?.disabled === true ? ' disabled' : '';
                break;
        }
    }
    return out;
}
function items(slot, zone, fill) {
    const list = zone.items ?? [];
    if (list.length > slot.maxItems)
        throw new Error(`collection ${slot.zone}: ${list.length} items, the slot map allows ${slot.maxItems}`);
    return `<template>${item(slot, null, fill)}</template>${list.map((i) => item(slot, i, fill)).join('')}`;
}
function numberAttr(slot, zone) {
    if (zone.number === undefined)
        return '';
    return ` ${slot.attr}="${slot.pre ?? ''}${finite(zone.number, `number ${slot.zone}`)}${slot.post ?? ''}"`;
}
function numberList(slot, zone) {
    const values = Array.isArray(zone.number) ? zone.number : [];
    return slot.children.map(([open, close], i) => `${open}${values[i] === undefined ? '0' : finite(values[i], `numbers ${slot.zone}`)}${close}`).join('');
}
/** The properties of a zone's state that its slots show; the rest goes to the resume block. */
function covered(slot, zone) {
    switch (slot.kind) {
        case 'text':
            return ['text'];
        case 'attr':
            return slot.value ? ['disabled', 'value'] : ['disabled'];
        case 'status':
            return (zone.status === 'error' || zone.status === 'success') && zone.text ? ['status', 'text'] : [];
        case 'collection':
            return ['items'];
        case 'number':
        case 'numbers':
            return ['number'];
        case 'select':
            return ['disabled', 'items', 'value'];
    }
}
/** Item properties no item slot shows (a `disabled` on items without buttons), kept by key. */
function itemLeftovers(slot, zone) {
    if (slot.item.parts.some((p) => typeof p !== 'string' && p.h === 'disabled'))
        return [];
    return (zone.items ?? []).filter((i) => i.disabled !== undefined).map((i) => ({ key: i.key, disabled: i.disabled }));
}
/** Fills one view. Returns the view's HTML followed by its resume block. */
export function fillProjection(projection, state, csrfToken, resumeId, fill) {
    let html = '';
    for (const part of projection.parts) {
        if (typeof part === 'string') {
            html += part;
            continue;
        }
        const { slot } = part;
        const zone = state.zones[slot.zone] ?? {};
        if (part.part === 'attrs') {
            if (slot.kind === 'number')
                html += numberAttr(slot, zone);
            else {
                if (zone.disabled === true)
                    html += ' disabled';
                // Sprint 11 (SIDEC gap): an input's current value, escaped as an attribute.
                if (slot.kind === 'attr' && slot.value && typeof zone.value === 'string' && zone.value !== '')
                    html += ` value="${escapeAttr(zone.value)}"`;
            }
            continue;
        }
        if (slot.kind === 'text')
            html += zone.text !== undefined ? escapeText(zone.text) : part.fallback;
        else if (slot.kind === 'status')
            html += statusMessage(slot, zone);
        else if (slot.kind === 'collection')
            html += items(slot, zone, fill);
        else if (slot.kind === 'numbers')
            html += numberList(slot, zone);
        else if (slot.kind === 'select')
            html += options((zone.items ?? []).map((o) => ({ key: o.key, text: typeof o.text === 'string' ? o.text : '' })), zone.value, `select ${slot.zone}`);
    }
    const shown = new Map();
    for (const slot of projection.map.slots) {
        const set = shown.get(slot.zone) ?? new Set();
        for (const property of covered(slot, state.zones[slot.zone] ?? {}))
            set.add(property);
        shown.set(slot.zone, set);
    }
    const leftovers = {};
    for (const [zoneId, zone] of Object.entries(state.zones)) {
        const rest = {};
        for (const [property, value] of Object.entries(zone))
            if (!shown.get(zoneId)?.has(property))
                rest[property] = value;
        const slot = projection.map.slots.find((s) => s.zone === zoneId && s.kind === 'collection');
        const extra = slot ? itemLeftovers(slot, zone) : [];
        if (extra.length)
            rest['items'] = extra;
        if (Object.keys(rest).length)
            leftovers[zoneId] = rest;
    }
    const block = { v: state.stateVersion, t: state.viewToken, c: csrfToken, ...(Object.keys(leftovers).length ? { z: leftovers } : {}) };
    return `${html}<script type="application/json" id="${escapeAttr(resumeId)}">${scriptJson(block)}</script>`;
}
//# sourceMappingURL=projector.js.map