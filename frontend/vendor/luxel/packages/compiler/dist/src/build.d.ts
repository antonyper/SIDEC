import { compileView } from './compile-view.js';
import { type Diagnostic } from './diagnostics.js';
export declare const COMPILER_VERSION = "0.1.0";
export interface BuildOptions {
    /** Project directory (where luxel.config.ts is). */
    root: string;
    /** Overrides config.outDir (relative to root, or absolute). */
    outDir?: string;
    /** Compile only these views (by id); the corpus tests use it. */
    only?: string[];
    /**
     * Sprint 10 (`luxel dev`): reuse what did not change since the last build that used this cache.
     * A view is recompiled when its file, a file it imported, the config or the contract changed;
     * the handlers are bundled again when a file of their directory or the contract changed.
     * Everything else (CSS per page, manifests, host config) is recomputed: it is cheap.
     */
    cache?: BuildCache;
}
/** Sprint 10: what `buildProject` may reuse between builds of one project (`luxel dev`). */
export interface BuildCache {
    views: Map<string, {
        key: string;
        result: CompiledView;
    }>;
    events?: {
        key: string;
        code: string;
    };
    /** Filled by each build: how many views were compiled and how many were reused. */
    last?: {
        compiled: number;
        reused: number;
        events: 'bundled' | 'reused' | 'none';
    };
}
/** A compiled view as `compileView` returns it (success). */
type CompiledView = Awaited<ReturnType<typeof compileView>>;
export declare function createBuildCache(): BuildCache;
export interface BuildResult {
    ok: boolean;
    diagnostics: Diagnostic[];
    /** outDir-relative path → bytes, sorted by path. Empty when !ok. */
    files: Map<string, Buffer>;
    outDir: string;
    /** Project-relative files read (for `luxel dev`). */
    inputs: string[];
}
export declare function buildProject(options: BuildOptions): Promise<BuildResult>;
export declare function writeBuild(result: BuildResult): void;
export {};
//# sourceMappingURL=build.d.ts.map