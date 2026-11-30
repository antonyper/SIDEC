import { ID, LIMITS } from '../grammar.js';
import { fail, integer, object, oneOf, opt, record, req, run, url } from '../schema.js';
export const RENDER_CANVAS_KEY = 'render.canvas@1';
const rect = object({ x: req(integer(0, 4096)), y: req(integer(0, 4096)), w: req(integer(1, 4096)), h: req(integer(1, 4096)) });
const color = oneOf(['text', 'muted', 'accent', 'on-accent', 'success', 'error']);
const font = object({
    size: req(integer(8, 96)),
    weight: req((value, path, errors) => {
        integer(100, 900)(value, path, errors);
        if (typeof value === 'number' && value % 50 !== 0)
            fail(errors, path, 'must be a multiple of 50');
    }),
});
const slot = object({
    box: req(rect),
    label: opt(rect),
    font: opt(font),
    align: opt(oneOf(['left', 'center', 'right'])),
    color: opt(color),
    labelFont: opt(font),
    labelColor: opt(color),
    heading: opt(integer(1, 2)),
    grid: opt(object({
        columns: req(integer(1, 12)),
        itemW: req(integer(1, 4096)),
        itemH: req(integer(1, 4096)),
        gapX: req(integer(0, 256)),
        gapY: req(integer(0, 256)),
    })),
});
/** The template is loaded as an image, never parsed: a same-origin .svg path only. */
const templatePath = (value, path, errors) => {
    url(value, path, errors);
    if (typeof value === 'string' && (!value.startsWith('/') || !/\.svg$/.test(value))) {
        fail(errors, path, 'must be a same-origin path to an .svg file');
    }
};
const layout = (manifest) => object({
    template: req(templatePath),
    width: req(integer(1, 4096)),
    height: req(integer(1, 4096)),
    slots: req(record(ID, slot, LIMITS.maxZones)),
}, (value, path, errors) => {
    const kindOf = new Map(manifest.zones.map((z) => [z.zoneId, z.kind]));
    const maxItemsOf = new Map(manifest.zones.map((z) => [z.zoneId, z.collection?.maxItems ?? 0]));
    const width = value['width'];
    const height = value['height'];
    for (const [zoneId, s] of Object.entries(value['slots'])) {
        if (!kindOf.has(zoneId))
            fail(errors, `${path}.slots.${zoneId}`, 'unknown zone');
        if (s.heading !== undefined && kindOf.get(zoneId) !== 'text')
            fail(errors, `${path}.slots.${zoneId}.heading`, 'only for text zones');
        if ((kindOf.get(zoneId) === 'collection') !== (s.grid !== undefined)) {
            fail(errors, `${path}.slots.${zoneId}.grid`, 'required for collection zones, forbidden for others');
        }
        else if (s.grid) {
            const g = s.grid;
            const rows = Math.ceil((maxItemsOf.get(zoneId) ?? 0) / g.columns);
            const w = g.columns * g.itemW + (g.columns - 1) * g.gapX;
            const h = rows * g.itemH + Math.max(0, rows - 1) * g.gapY;
            if (w > s.box.w || h > s.box.h)
                fail(errors, `${path}.slots.${zoneId}.grid`, `the grid for maxItems (${w}×${h}) does not fit in the box`);
        }
        for (const part of ['box', 'label']) {
            const r = s[part];
            if (r && (r.x + r.w > width || r.y + r.h > height))
                fail(errors, `${path}.slots.${zoneId}.${part}`, 'outside the canvas');
        }
    }
});
export const renderCanvas = {
    key: RENDER_CANVAS_KEY,
    validate: (payload, manifest) => run(layout(manifest), payload),
};
//# sourceMappingURL=render-canvas.js.map