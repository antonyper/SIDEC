import type { ServerEvent } from './analyze.js';
import type { ServerContract } from './config.js';
/** `.luxel/server.ts`, deterministic (sorted where the source order is not meaningful). */
export declare function serverTypes(contract: ServerContract, compiled: ReadonlyMap<string, Record<string, ServerEvent>>, statics?: ReadonlySet<string>): string;
/**
 * Bundles the handlers (`entry`, project-relative) with the generated types served from memory.
 * Bare imports (@luxel/server, pg…) and files outside the project stay imports; the latter are
 * rewritten relative to `<outDir>/.luxel/`, so the output does not depend on where it was built.
 */
export declare function bundleEvents(projectRoot: string, entry: string, outDir: string, types: string): Promise<string>;
/**
 * Sprint 11 (red team RT-8, ADR-048): the app's own server files that luxel-host runs: every local
 * module the bindings and the handlers bundle import, followed through the module graph (esbuild,
 * nothing written); packages (node_modules) are left out. Paths are relative to `dir`, POSIX.
 */
export declare function serverModuleFiles(dir: string, entries: readonly string[]): Promise<string[]>;
//# sourceMappingURL=server-types.d.ts.map