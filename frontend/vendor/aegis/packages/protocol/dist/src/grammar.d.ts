/** 64 KiB. */
export declare const MAX_MESSAGE_BYTES = 65536;
export declare const MAX_TEXT_LENGTH = 2048;
export declare const MAX_ZONES = 256;
export declare const MAX_OPS = 256;
export declare const MAX_EVENTS = 64;
export declare const MAX_INPUT_LENGTH = 512;
/** Items of one collection zone (0.4). */
export declare const MAX_ITEMS = 512;
/** Message templates of one view (0.6): indices 0…255. */
export declare const MAX_TEXTS = 256;
export declare const MAX_TEXT_INDEX = 255;
/** Slots of one row template (0.7): texts, inputs, numbers, enumerated attributes, actions. */
export declare const MAX_ROW_SLOTS = 16;
/** Values of one enumerated attribute slot (0.7): indices 0…7. */
export declare const MAX_ENUM_VALUES = 8;
export declare const MAX_ENUM_INDEX = 7;
export declare const LIMITS: {
    readonly maxMessageBytes: 65536;
    readonly maxTextLength: 2048;
    readonly maxTokenLength: 1024;
    readonly maxZones: 256;
    readonly maxOps: 256;
    readonly maxEvents: 64;
    readonly maxFields: 32;
    readonly maxCapabilities: 64;
    readonly maxInputLength: 512;
    readonly maxItems: 512;
    readonly maxTexts: 256;
    readonly maxRowSlots: 16;
    readonly maxEnumValues: 8;
    readonly maxExtensions: 8;
    /**
     * Nesting depth of an extension payload (objects and arrays). Sprint 9 (Gate 2, ADR-044): 12 → 40.
     * A DOM layout costs two levels per element (the node and its children list), so 12 allowed about
     * five nested elements and normal layouts (a table in a panel in a grid) reached it; the layout's
     * own limit (render.dom@1: 16 elements) is now the one that binds, with its own message.
     */
    readonly maxExtensionDepth: 40;
    /** Entries per object or array inside an extension payload. */
    readonly maxExtensionEntries: 256;
};
export declare const ID: RegExp;
/** 0.7: the attributes typed slots may write (closed lists; never id, name, style, href, src, on*). */
export declare const NUMBER_ATTRS: readonly ['x', 'y', 'width', 'height', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'viewBox'];
export declare const ENUM_ATTRS: readonly ['class', 'data-state'];
/** Fixed text around a number in its attribute: digits, spaces, dots and minus signs. */
export declare const NUMBER_AFFIX: RegExp;
export declare const EVENT_NAME: RegExp;
export declare const FIELD_NAME: RegExp;
export declare const CAPABILITY_NAME: RegExp;
/** An item key of a collection (0.4): lowercase, bounded, no separators an attacker could abuse. */
export declare const ITEM_KEY: RegExp;
export declare const EVENT_ID: RegExp;
export declare const TOKEN: RegExp;
export declare const SEMVER: RegExp;
/** "<capability>@<major>", the key of a capability extension (e.g. "render.canvas@1"). */
export declare const EXTENSION_KEY: RegExp;
/** Keys inside an extension payload. */
export declare const EXTENSION_FIELD: RegExp;
export declare const SEMVER_RANGE: RegExp;
/** Keys that must never become object properties on the receiving side. */
export declare const FORBIDDEN_KEYS: Set<string>;
/** Plain text: bounded, no markup, no control or bidi-override characters. */
export declare function plainTextProblem(value: string, maxLength?: number): string | null;
/** True when the string starts with a scheme that never travels (also disguised with case or controls). */
export declare function hasForbiddenScheme(value: string): boolean;
/**
 * Links: a same-origin absolute path ("/x", not "//x") or an https: URL. Anything
 * else — javascript:, data:, vbscript:, http:, relative paths — is rejected, also
 * when disguised with case, whitespace, control characters or backslashes.
 */
export declare function urlProblem(value: string): string | null;
//# sourceMappingURL=grammar.d.ts.map