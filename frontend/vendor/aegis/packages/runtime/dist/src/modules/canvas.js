import { createVisualRendererModule } from '../renderers/visual/index.js';
export { createVisualRendererModule };
export async function create(profile, load) {
    const bridge = profile === 'accessible' ? (await load('bridge')).createSemanticBridge : null;
    return createVisualRendererModule(bridge);
}
//# sourceMappingURL=canvas.js.map