import type { VisualLayout } from '@aegis/protocol/ext/render-canvas';
import type { RendererActions, RenderView } from '../../core/types.js';
export interface BridgeHooks {
    hover(zoneId: string | null): void;
    focus(zoneId: string | null): void;
}
export interface SemanticBridge {
    /** `layout` is the render.canvas@1 extension, already validated by the renderer. */
    mount(layer: HTMLElement, view: RenderView, layout: VisualLayout, actions: RendererActions, hooks: BridgeHooks): void;
    layout(scale: number): void;
    update(zoneIds: readonly string[]): void;
    unmount(): void;
}
export declare function createSemanticBridge(): SemanticBridge;
//# sourceMappingURL=bridge.d.ts.map