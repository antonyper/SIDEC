// Pure geometry for Aegis Visual: layout ↔ CSS ↔ device coordinates, hit
// testing, dirty-rectangle bookkeeping and text wrapping. No DOM: unit-tested.
export function computeScale(layoutWidth, layoutHeight, availableCssWidth, dpr) {
    const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    const cssWidth = Math.max(1, Math.min(layoutWidth, Math.floor(availableCssWidth)));
    const scale = cssWidth / layoutWidth;
    const cssHeight = Math.round(layoutHeight * scale);
    return {
        cssWidth,
        cssHeight,
        scale,
        dpr: safeDpr,
        deviceWidth: Math.round(cssWidth * safeDpr),
        deviceHeight: Math.round(cssHeight * safeDpr),
    };
}
/** A pointer position (client CSS px) to layout units, given the surface's bounding box. */
export function toLayout(clientX, clientY, box, scale) {
    return { x: (clientX - box.left) / scale, y: (clientY - box.top) / scale };
}
/** Layout rect → CSS px rect (for positioning native inputs and bridge elements). */
export function toCss(rect, scale) {
    return { x: rect.x * scale, y: rect.y * scale, w: rect.w * scale, h: rect.h * scale };
}
export const contains = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
export const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export function union(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
export function inflate(r, by) {
    return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by };
}
/** Clamps to the surface and snaps outwards to whole device pixels (no seams when clearing). */
export function snap(r, width, height, unitsPerDevicePx) {
    const g = unitsPerDevicePx;
    const x0 = Math.max(0, Math.floor(r.x / g) * g);
    const y0 = Math.max(0, Math.floor(r.y / g) * g);
    const x1 = Math.min(width, Math.ceil((r.x + r.w) / g) * g);
    const y1 = Math.min(height, Math.ceil((r.y + r.h) / g) * g);
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** Merges overlapping rects so each pixel is redrawn once. */
export function mergeRects(rects) {
    const out = [];
    for (const rect of rects) {
        let current = rect;
        for (let i = out.length - 1; i >= 0; i -= 1) {
            const other = out[i];
            if (intersects(current, other)) {
                current = union(current, other);
                out.splice(i, 1);
            }
        }
        out.push(current);
    }
    // A merge can create new overlaps with earlier rects: repeat until stable.
    return out.length === rects.length ? out : mergeRects(out);
}
/** Topmost (last declared) target under the point, or null. */
export function hitTest(targets, x, y) {
    for (let i = targets.length - 1; i >= 0; i -= 1) {
        const [id, rect] = targets[i];
        if (contains(rect, x, y))
            return id;
    }
    return null;
}
/** Greedy word wrap; words longer than a line are broken by characters. */
export function wrapText(text, maxWidth, measure) {
    const lines = [];
    for (const paragraph of text.split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            const candidate = line ? `${line} ${word}` : word;
            if (measure(candidate) <= maxWidth) {
                line = candidate;
                continue;
            }
            if (line)
                lines.push(line);
            line = '';
            if (measure(word) <= maxWidth) {
                line = word;
                continue;
            }
            let chunk = '';
            for (const char of word) {
                if (measure(chunk + char) > maxWidth && chunk) {
                    lines.push(chunk);
                    chunk = '';
                }
                chunk += char;
            }
            line = chunk;
        }
        lines.push(line);
    }
    return lines;
}
/** The rectangle of item `index` of a collection laid out on a grid starting at `box` (VSA 0.4). */
export function gridCell(box, grid, index) {
    const col = index % grid.columns;
    const row = Math.floor(index / grid.columns);
    return { x: box.x + col * (grid.itemW + grid.gapX), y: box.y + row * (grid.itemH + grid.gapY), w: grid.itemW, h: grid.itemH };
}
//# sourceMappingURL=geometry.js.map