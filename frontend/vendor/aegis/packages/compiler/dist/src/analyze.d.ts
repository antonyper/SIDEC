import type { DataClass, EventDecl, ZoneDecl } from '@aegis/protocol';
import type { DomNode } from '@aegis/protocol/ext/render-dom';
import type { Slot } from '@aegis/protocol/ext/projection-slots';
import type { ServerContract } from './config.js';
import { type Diagnostic, type Location } from './diagnostics.js';
import type { IrNode } from './ir.js';
/** Where a row's slot gets its value: a field of the item (and how the host formats a text). */
export interface ServerRow {
    texts: {
        field: string;
        format?: 'money' | 'date' | 'quantity';
    }[];
    values: string[];
    numbers: {
        field: string;
        min: number;
        max: number;
    }[];
    enums: {
        field: string;
        values: string[];
    }[];
    /** The options path every row select shows (fill data, fixed for the page). */
    options?: string;
}
export interface ServerZone {
    kind: string;
    bind?: string;
    /** Text zones (Sprint 7): how aegis-host formats the value. */
    format?: 'money' | 'date' | 'quantity';
    /** Select inputs: the options path. */
    options?: string;
    /** Number zones: bounds; a number-list: its length. */
    min?: number;
    max?: number;
    length?: number;
    itemKey?: string;
    itemText?: string;
    /** Row collections (Sprint 7). */
    row?: ServerRow;
}
export type InputKind = 'text' | 'decimal' | 'password' | 'integer' | 'date' | 'select';
export interface ServerColumn {
    name: string;
    input: InputKind;
    maxLength: number;
    required: boolean;
    min?: number;
    max?: number;
}
export interface ServerEventField {
    name: string;
    type: 'text' | 'rows';
    input: InputKind | 'rows';
    maxLength: number;
    required: boolean;
    min?: number;
    max?: number;
    /** Rows fields: the inputs of each row, in slot order. */
    columns?: ServerColumn[];
}
export interface ServerEvent {
    fields: ServerEventField[];
    param?: {
        type: 'key';
        collection: string;
        bind: string;
        itemKey: string;
    };
}
export interface ViewParts {
    viewId: string;
    title: string;
    dataClass: DataClass;
    version: string;
    trustDomain: string;
    messages?: {
        network?: string;
        unexpected?: string;
    };
    zones: ZoneDecl[];
    events: EventDecl[];
    kinds: string[];
    domRoot: DomNode;
    template: string;
    slots: Slot[];
    /** Server-only: how zones bind to state, and what each event sends. */
    server: {
        zones: Record<string, ServerZone>;
        events: Record<string, ServerEvent>;
    };
    /** Sprint 8: the view has an `<Action poll>` (its manifest requires refresh.poll@1). */
    polls?: boolean;
    /** Where each zone was declared (for locating manifest-level errors). */
    zoneAt: Map<string, Location>;
    viewAt: Location;
}
export declare function analyzeView(viewId: string, nodes: IrNode[], contract: ServerContract, fallback: Location, diagnostics: Diagnostic[], defaults: {
    messages?: {
        network?: string;
        unexpected?: string;
    };
    translate?: (text: string, at: Location) => string;
    pollMs?: number;
}): ViewParts | null;
//# sourceMappingURL=analyze.d.ts.map