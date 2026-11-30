// Entry of the Canvas-only runtime build (Aegis Visual, both profiles; no DOM
// fallback). Informative measurements only (the universal build in boot.ts is
// the one verdicts use).
import { startBoot } from './boot-start.js';
import { createSemanticBridge } from './renderers/visual/bridge.js';
import { createVisualRendererModule } from './renderers/visual/index.js';
startBoot([createVisualRendererModule(createSemanticBridge)]);
//# sourceMappingURL=boot-canvas.js.map