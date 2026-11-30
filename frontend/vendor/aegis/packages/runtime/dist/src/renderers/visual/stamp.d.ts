import { type Rect } from './geometry.js';
/** The subset of CanvasRenderingContext2D the stamper uses. */
export interface StampContext {
    font: string;
    fillStyle: string | CanvasGradient | CanvasPattern;
    textAlign: CanvasTextAlign;
    textBaseline: CanvasTextBaseline;
    fillText(text: string, x: number, y: number): void;
    measureText(text: string): {
        width: number;
    };
}
export interface TextStyle {
    size: number;
    weight: number;
    align: 'left' | 'center' | 'right';
    color: string;
}
export declare const FONT_STACK = "system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif";
export declare const fontFor: (style: Pick<TextStyle, 'size' | 'weight'>) => string;
/**
 * Stamps `text` inside `box`: wrapped to its width, vertically centred when it
 * fits, clipped to the lines that fit otherwise. Returns the lines drawn.
 */
export declare function stampText(ctx: StampContext, text: string, box: Rect, style: TextStyle, padding?: number): string[];
//# sourceMappingURL=stamp.d.ts.map