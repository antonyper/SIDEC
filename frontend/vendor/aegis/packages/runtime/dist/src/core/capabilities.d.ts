import type { Capability, StaticManifest } from '@aegis/protocol';
import type { RendererModule } from './types.js';
/** Zone kinds this runtime version implements, in every renderer (also in runtime-manifest.json). */
export declare const CORE_PROVIDES: readonly Capability[];
export interface Selection {
    renderer: RendererModule;
    /** Set when the declared fallback replaced the requested renderer. */
    fallbackFrom?: string;
}
export type SelectionResult = {
    ok: true;
    selection: Selection;
} | {
    ok: false;
    reason: string;
};
export declare function selectRenderer(manifest: StaticManifest, requested: string, renderers: readonly RendererModule[]): SelectionResult;
//# sourceMappingURL=capabilities.d.ts.map