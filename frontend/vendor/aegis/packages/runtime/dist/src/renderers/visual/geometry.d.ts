export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
export interface Scale {
    /** CSS pixels of the drawing surface. */
    cssWidth: number;
    cssHeight: number;
    /** CSS px per layout unit (≤ 1: the layout shrinks to fit, never grows). */
    scale: number;
    dpr: number;
    /** Backing-store size in device pixels. */
    deviceWidth: number;
    deviceHeight: number;
}
export declare function computeScale(layoutWidth: number, layoutHeight: number, availableCssWidth: number, dpr: number): Scale;
/** A pointer position (client CSS px) to layout units, given the surface's bounding box. */
export declare function toLayout(clientX: number, clientY: number, box: {
    left: number;
    top: number;
}, scale: number): {
    x: number;
    y: number;
};
/** Layout rect → CSS px rect (for positioning native inputs and bridge elements). */
export declare function toCss(rect: Rect, scale: number): Rect;
export declare const contains: (r: Rect, x: number, y: number) => boolean;
export declare const intersects: (a: Rect, b: Rect) => boolean;
export declare function union(a: Rect, b: Rect): Rect;
export declare function inflate(r: Rect, by: number): Rect;
/** Clamps to the surface and snaps outwards to whole device pixels (no seams when clearing). */
export declare function snap(r: Rect, width: number, height: number, unitsPerDevicePx: number): Rect | null;
/** Merges overlapping rects so each pixel is redrawn once. */
export declare function mergeRects(rects: readonly Rect[]): Rect[];
/** Topmost (last declared) target under the point, or null. */
export declare function hitTest(targets: readonly [string, Rect][], x: number, y: number): string | null;
/** Greedy word wrap; words longer than a line are broken by characters. */
export declare function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[];
/** The rectangle of item `index` of a collection laid out on a grid starting at `box` (VSA 0.4). */
export declare function gridCell(box: Rect, grid: {
    columns: number;
    itemW: number;
    itemH: number;
    gapX: number;
    gapY: number;
}, index: number): Rect;
//# sourceMappingURL=geometry.d.ts.map