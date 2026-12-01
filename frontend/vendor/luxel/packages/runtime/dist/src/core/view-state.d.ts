import type { Delta, DynamicState, ZoneState } from '@luxel/protocol';
export type ApplyResult = {
    kind: 'applied';
    zoneIds: string[];
} | {
    kind: 'resync';
};
export declare class ViewState {
    readonly viewId: string;
    stateVersion: number;
    viewToken: string;
    readonly zones: Map<string, ZoneState>;
    constructor(viewId: string);
    /** Replaces everything (initial load or full sync). Returns the zones that changed. */
    replace(state: DynamicState): string[];
    apply(delta: Delta, knownZones: ReadonlySet<string>): ApplyResult;
}
//# sourceMappingURL=view-state.d.ts.map