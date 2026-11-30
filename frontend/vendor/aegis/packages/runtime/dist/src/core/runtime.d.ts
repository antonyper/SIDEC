import type { Capability } from '@aegis/protocol';
import { Context } from './context.js';
import type { ContextSpec, ModuleLoader, RendererModule, TransportFactory } from './types.js';
export interface RuntimeOptions {
    transport: TransportFactory;
    renderers: readonly RendererModule[];
    /**
     * Decision 15: the renderers a context can use, resolved before it mounts (the boot loads the
     * Canvas module only for a context that asks for it). Default: `renderers`.
     */
    renderersFor?: (spec: ContextSpec) => Promise<readonly RendererModule[]>;
    /** Runtime modules on demand (e.g. "dynamic" for the Canvas → DOM fallback). */
    load?: ModuleLoader;
    /** Full-page navigation (default: location.assign). */
    navigate?: (url: string) => void;
    /** Client event ids (default: 16 random bytes, base64url). */
    randomId?: () => string;
}
export interface Runtime {
    /** Capabilities this runtime can grant in this environment. */
    provides(): Capability[];
    mount(spec: ContextSpec): Promise<Context>;
    unmount(contextId: string): void;
    context(contextId: string): Context | undefined;
    dispose(): void;
}
export declare function createRuntime(options: RuntimeOptions): Runtime;
//# sourceMappingURL=runtime.d.ts.map