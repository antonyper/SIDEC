import type { ExtensionGrammar } from '../extension.js';
export type DomContainerTag = 'main' | 'section' | 'header' | 'footer' | 'div' | 'p' | 'form' | 'span' | 'table' | 'thead' | 'tbody' | 'tr' | 'td' | 'th' | 'ul' | 'ol' | 'li' | 'figure';
export type DomZoneTag = 'h1' | 'h2' | 'p' | 'span' | 'strong' | 'td' | 'th' | 'li';
export interface DomNode {
    el: DomContainerTag;
    /** Space-separated class tokens ([a-z][a-z0-9_-]*), at most 8. */
    class?: string;
    children: DomChild[];
}
export interface DomZoneRef {
    zone: string;
    el?: DomZoneTag;
    class?: string;
    labelClass?: string;
    /** Actions: class of the in-flight indicator element. */
    busyClass?: string;
    /** Status zones: classes of the message element per status. */
    errorClass?: string;
    successClass?: string;
    /** Collection zones (0.4): class of each item element. */
    itemClass?: string;
}
export type DomChild = DomNode | DomZoneRef;
export interface DomLayout {
    root: DomNode;
}
export declare const RENDER_DOM_KEY = "render.dom@1";
/** Elements nested in a layout (Sprint 9, ADR-044: 8 → 16; a real page nests about 9). */
export declare const MAX_DOM_DEPTH = 16;
export declare const renderDom: ExtensionGrammar<DomLayout>;
//# sourceMappingURL=render-dom.d.ts.map