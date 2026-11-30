// Entry of the core runtime module (decision 15): core + resume + transport + the DOM renderer,
// one universal ES module. It loads other universal modules only when a context needs them,
// through the specifiers the page's import map declares (with their integrity):
//   aegis:canvas   Aegis Visual (a context with data-aegis-renderer="visual");
//   aegis:bridge   the semantic bridge (Visual, accessible profile);
//   aegis:dynamic  dynamic projection (a page not filled by the server: the Canvas → DOM
//                  fallback, views generated at run time);
//   aegis:collection  the DOM side of zone.collection (a view with a collection zone);
//   aegis:forms    the options of select inputs (Sprint 7);
//   aegis:numeric  number and number-list slots (Sprint 7).
// A compiled DOM page loads this module only.
import { startBoot } from './boot-start.js';
import { domRenderer } from './renderers/dom.js';
// A closed list of specifiers: nothing a page or a server sends can choose what is imported.
const load = (name) => name === 'canvas'
    ? import('aegis:canvas')
    : name === 'bridge'
        ? import('aegis:bridge')
        : name === 'collection'
            ? import('aegis:collection')
            : name === 'forms'
                ? import('aegis:forms')
                : name === 'numeric'
                    ? import('aegis:numeric')
                    : import('aegis:dynamic');
startBoot(domRenderer, load);
//# sourceMappingURL=boot.js.map