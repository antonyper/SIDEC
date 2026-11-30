import type { ServerEvent } from './analyze.js';
import type { ServerContract } from './config.js';
/** `.aegis/server.ts`, deterministic (sorted where the source order is not meaningful). */
export declare function serverTypes(contract: ServerContract, compiled: ReadonlyMap<string, Record<string, ServerEvent>>): string;
/**
 * Bundles the handlers (`entry`, project-relative) with the generated types served from memory.
 * Bare imports (@aegis/server, pg…) and files outside the project stay imports; the latter are
 * rewritten relative to `<outDir>/.aegis/`, so the output does not depend on where it was built.
 */
export declare function bundleEvents(projectRoot: string, entry: string, outDir: string, types: string): Promise<string>;
//# sourceMappingURL=server-types.d.ts.map