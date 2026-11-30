import { type Diagnostic } from './diagnostics.js';
export declare const COMPILER_VERSION = "0.1.0";
export interface BuildOptions {
    /** Project directory (where aegis.config.ts is). */
    root: string;
    /** Overrides config.outDir (relative to root, or absolute). */
    outDir?: string;
    /** Compile only these views (by id); the corpus tests use it. */
    only?: string[];
}
export interface BuildResult {
    ok: boolean;
    diagnostics: Diagnostic[];
    /** outDir-relative path → bytes, sorted by path. Empty when !ok. */
    files: Map<string, Buffer>;
    outDir: string;
    /** Project-relative files read (for `aegis dev`). */
    inputs: string[];
}
export declare function buildProject(options: BuildOptions): Promise<BuildResult>;
export declare function writeBuild(result: BuildResult): void;
//# sourceMappingURL=build.d.ts.map