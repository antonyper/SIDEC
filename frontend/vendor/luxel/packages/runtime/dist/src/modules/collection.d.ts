import type { ItemState } from '@luxel/protocol';
import type { EffectiveZone } from '../core/types.js';
/** Reads the items of a filled collection slot; fills `items` (key → element). */
export declare function read(list: HTMLElement, items: Map<string, HTMLElement>): ItemState[];
export declare function paint(list: HTMLElement, items: Map<string, HTMLElement>, zone: EffectiveZone): void;
/** The rows of a row collection as the person left them: [key, ...input values] per row (0.7). */
export declare const rows: (list: HTMLElement) => string[][];
//# sourceMappingURL=collection.d.ts.map