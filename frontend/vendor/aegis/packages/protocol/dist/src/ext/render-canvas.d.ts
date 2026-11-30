import type { ExtensionGrammar } from '../extension.js';
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
export type VisualColor = 'text' | 'muted' | 'accent' | 'on-accent' | 'success' | 'error';
/** CSS font weight: 100–900 in steps of 50. */
export interface VisualFont {
    size: number;
    weight: number;
}
export interface VisualSlot {
    /** Where the zone is painted (and, for inputs and actions, hit-tested). */
    box: Rect;
    /** Where the zone's label is stamped, if it has one. */
    label?: Rect;
    font?: VisualFont;
    align?: 'left' | 'center' | 'right';
    color?: VisualColor;
    /** Style of the stamped label (default 14 px, 500, "text"). */
    labelFont?: VisualFont;
    labelColor?: VisualColor;
    /** Text zones: heading level for the semantic bridge (Accessible profile). */
    heading?: 1 | 2;
    /**
     * Collection zones only (0.4): items are laid out in a grid that starts at box.x/box.y,
     * row by row; the whole grid (maxItems) must fit inside `box`.
     */
    grid?: VisualGrid;
}
export interface VisualGrid {
    columns: number;
    itemW: number;
    itemH: number;
    gapX: number;
    gapY: number;
}
export interface VisualLayout {
    /** Same-origin path of the SVG drawn as the base layer (loaded as an image, never parsed). */
    template: string;
    width: number;
    height: number;
    slots: Record<string, VisualSlot>;
}
export declare const RENDER_CANVAS_KEY = "render.canvas@1";
export declare const renderCanvas: ExtensionGrammar<VisualLayout>;
//# sourceMappingURL=render-canvas.d.ts.map