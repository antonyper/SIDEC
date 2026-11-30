import { type DynamicState } from '@aegis/protocol';
import type { Slot, SlotMap } from '@aegis/protocol/ext/projection-slots';
type Hole = {
    slot: Slot;
    part: 'attrs';
} | {
    slot: Slot;
    part: 'content';
    fallback: string;
};
export interface CompiledProjection {
    viewId: string;
    map: SlotMap;
    /** Static chunks and holes, alternating in template order. */
    parts: (string | Hole)[];
}
/** What only the filled page shows (Sprint 7): the options every row select of a collection lists. */
export type Fill = Record<string, {
    options: {
        key: string;
        text: string;
    }[];
}>;
export declare const escapeText: (value: string) => string;
/** JSON for a `<script type="application/json">` data block: nothing in it can close the element. */
export declare function scriptJson(value: unknown): string;
/** Splits a template at its slots. Throws on anything a compiled template never contains. */
export declare function compileProjection(template: string, map: SlotMap): CompiledProjection;
export interface ResumeBlock {
    /** stateVersion */
    v: number;
    /** viewToken */
    t: string;
    /** CSRF token */
    c: string;
    /** Per zone, the state properties no slot shows. */
    z?: Record<string, Record<string, unknown>>;
}
/** Fills one view. Returns the view's HTML followed by its resume block. */
export declare function fillProjection(projection: CompiledProjection, state: DynamicState, csrfToken: string, resumeId: string, fill?: Fill): string;
export {};
//# sourceMappingURL=projector.d.ts.map