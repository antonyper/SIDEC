// Entry of the DOM-only runtime build. Informative measurements only (the
// universal build in boot.ts is the one verdicts use).
import { startBoot } from './boot-start.js';
import { domRenderer } from './renderers/dom.js';
startBoot([domRenderer]);
//# sourceMappingURL=boot-dom.js.map