import type { StaticManifest } from '@luxel/protocol';
import type { DomNode } from '@luxel/protocol/ext/render-dom';
import type { RendererModule } from '../core/types.js';
/** What the optional "dynamic" module exports (packages/runtime/src/modules/dynamic.ts). */
export type ProjectFn = (host: HTMLElement, manifest: StaticManifest, layout: DomNode | undefined) => void;
export declare const domRenderer: RendererModule;
//# sourceMappingURL=dom.d.ts.map