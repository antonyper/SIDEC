import { type Diagnostic } from './diagnostics.js';
export declare const toPosix: (path: string) => string;
export interface Loaded {
    ok: true;
    module: Record<string, unknown>;
    /** Project-relative files the bundle read (for `aegis dev`). */
    inputs: string[];
}
export type LoadResult = Loaded | {
    ok: false;
    diagnostics: Diagnostic[];
};
/**
 * Bundles `entry` (absolute) and imports it. `jsx` compiles TSX with @aegis/ui's dev runtime.
 * Determinism: no timestamps, no absolute paths in the bundle (absWorkingDir = project root).
 */
export declare function loadModule(root: string, entry: string, options: {
    jsx: boolean;
}): Promise<LoadResult>;
//# sourceMappingURL=load.d.ts.map