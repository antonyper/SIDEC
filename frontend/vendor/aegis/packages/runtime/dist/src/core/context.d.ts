import { type StaticManifest } from '@aegis/protocol';
import type { ModuleLoader } from './types.js';
import { type Selection } from './capabilities.js';
import { type ContextEventName, type ContextPhase, type ContextSpec, type EffectiveZone, type RendererModule, type Transport } from './types.js';
export interface ContextDeps {
    transport: Transport;
    renderers: readonly RendererModule[];
    navigate: (url: string) => void;
    randomId: () => string;
    /** Runtime modules on demand (decision 15). Default: none available. */
    load?: ModuleLoader;
}
export declare class Context {
    #private;
    readonly spec: ContextSpec;
    phase: ContextPhase;
    manifest: StaticManifest | null;
    selection: Selection | null;
    failure: string | null;
    constructor(spec: ContextSpec, deps: ContextDeps);
    /** Each context owns its listeners: contexts never hear each other (H-MULTICONTEXT). */
    on(name: ContextEventName, listener: (detail: unknown) => void): () => void;
    mount(): Promise<void>;
    unmount(): void;
    zone(zoneId: string): EffectiveZone;
    /** Presentation state only: typing never re-renders the input (no value reset per key). */
    input(zoneId: string, value: string): void;
    get stateVersion(): number;
    /**
     * `key`: the item of a collection whose action was activated (0.4). `act` (0.7, rows): which of
     * the row's actions (its index), or "c" for the row's change event.
     */
    submit(actionZoneId: string, key?: string, act?: string): Promise<void>;
    /** GET the state again (new version, new token) and re-render what changed. */
    resync(): Promise<void>;
    /**
     * INCOMPATIBLE: the view's build changed. Its manifest URL and integrity are in the page, so the
     * page is loaded again (Sprint 6: also for contexts not resumed; re-fetching the same immutable
     * manifest URL could only return the old manifest).
     */
    fullSync(): void;
}
//# sourceMappingURL=context.d.ts.map