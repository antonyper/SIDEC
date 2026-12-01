import type { ExtensionGrammar } from '../extension.js';
import type { NumberAttr, StaticManifest } from '../messages.js';
import { type Result } from '../schema.js';
export declare const PROJECTION_SLOTS_KEY = "projection.slots@1";
export interface ProjectionSlots {
    /** Same-origin path of the HTML template (`.html`). */
    template: string;
    /** Same-origin path of the slot map (`.json`). */
    map: string;
}
/** Class tokens, as in render.dom@1. */
export type ClassList = string;
/** A zone's text (bound text, money text): written as text, escaped for HTML text. */
export interface TextSlot {
    slot: number;
    zone: string;
    kind: 'text';
    /** `<zoneId>.text`: where the value lives in DynamicState.zones. */
    path: string;
    escape: 'text';
}
/** A boolean attribute from the closed list (v0.x: `disabled`): present when the value is true. */
export interface AttrSlot {
    slot: number;
    zone: string;
    kind: 'attr';
    attr: 'disabled';
    path: string;
    escape: 'boolean';
    /**
     * Sprint 11 (SIDEC gap): an input's slot also writes the zone's `value` as the value attribute,
     * escaped as an attribute, so an edit form shows its current values at first paint. Never on a
     * password input (the compiler does not set it there).
     */
    value?: true;
}
/**
 * A status zone: empty, or one message element whose class is enumerated per status. An error
 * message also carries role="alert". The text is escaped for HTML text.
 */
export interface StatusSlot {
    slot: number;
    zone: string;
    kind: 'status';
    path: string;
    escape: 'text';
    message: {
        el: 'p';
        error?: ClassList;
        success?: ClassList;
    };
}
/**
 * One piece of a compiled item template (Sprint 7): static markup written by the compiler, or a
 * typed hole the projector fills, escaped for its context:
 *   key       the item key, in data-key (grammar-checked again where it becomes markup);
 *   text      text slot i, as HTML text;
 *   value     input slot i, as the value attribute (escaped as an attribute);
 *   options   the options of a row select (from the page's fill data), the one equal to input
 *             slot i selected;
 *   number    number slot i, a finite number inside its attribute (fixed text around it);
 *   enum      enumerated slot i: one of `values` (class lists), written whole;
 *   disabled  " disabled" on a row's buttons when the item is disabled.
 * Free attributes do not exist: a hole never writes an attribute name, a URL or markup.
 */
export type ItemPart = string | {
    h: 'key';
} | {
    h: 'text';
    i: number;
} | {
    h: 'value';
    i: number;
} | {
    h: 'options';
    i: number;
} | {
    h: 'number';
    i: number;
} | {
    h: 'enum';
    i: number;
    values: string[];
} | {
    h: 'disabled';
};
/** How one item is written (Sprint 7): the compiled item template, as static parts and holes. */
export interface ItemTemplate {
    parts: ItemPart[];
}
/**
 * A collection zone: a compiled <template> of its item (inert, for the runtime to clone), then its
 * items, in order, each written with the item template.
 */
export interface CollectionSlot {
    slot: number;
    zone: string;
    kind: 'collection';
    path: string;
    /** Declared upper bound; the projector refuses a state with more items. */
    maxItems: number;
    item: ItemTemplate;
}
/**
 * A number (Sprint 7): the attribute `attr` of the slot's element, written as pre + the number +
 * post. The template does not carry the attribute: the projector adds it. A number-list writes one
 * child element per value, each from its fixed `children` markup around its value.
 */
export interface NumberSlot {
    slot: number;
    zone: string;
    kind: 'number';
    path: string;
    attr: NumberAttr;
    pre?: string;
    post?: string;
}
export interface NumbersSlot {
    slot: number;
    zone: string;
    kind: 'numbers';
    path: string;
    /** For value i: children[i][0] + the number + children[i][1]. */
    children: [string, string][];
}
/** A select (Sprint 7): " disabled" in its tag when disabled, then its options, the value's selected. */
export interface SelectSlot {
    slot: number;
    zone: string;
    kind: 'select';
    path: string;
}
export type Slot = TextSlot | AttrSlot | StatusSlot | CollectionSlot | NumberSlot | NumbersSlot | SelectSlot;
export interface SlotMap {
    type: 'SlotMap';
    viewId: string;
    /** Slot `i` is at index `i`: indices are dense, stable and in document order. */
    slots: Slot[];
}
export declare const projectionSlots: ExtensionGrammar<ProjectionSlots>;
/** Validates a slot map against the (core-valid) manifest it belongs to. */
export declare function validateSlotMap(value: unknown, manifest: StaticManifest): Result<SlotMap>;
//# sourceMappingURL=projection-slots.d.ts.map