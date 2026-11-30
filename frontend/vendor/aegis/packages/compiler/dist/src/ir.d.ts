import { type Diagnostic, type Location } from './diagnostics.js';
export interface ComponentNode {
    kind: 'component';
    name: string;
    props: Record<string, unknown>;
    children: IrNode[];
    at: Location;
    /** Collection only: the expanded item template (null when it could not be expanded). */
    template?: IrNode[] | null;
}
export interface TextNode {
    kind: 'text';
    value: string;
    at: Location;
}
export interface FieldNode {
    kind: 'field';
    field: string;
    at: Location;
}
export type IrNode = ComponentNode | TextNode | FieldNode;
export interface ExpandContext {
    diagnostics: Diagnostic[];
    /** Where to point when an element has no source (should not happen with the dev runtime). */
    fallback: Location;
}
/** Expands any child value into IR nodes. `depth` guards against runaway recursion. */
export declare function expand(value: unknown, parentAt: Location, ctx: ExpandContext, depth?: number): IrNode[];
//# sourceMappingURL=ir.d.ts.map