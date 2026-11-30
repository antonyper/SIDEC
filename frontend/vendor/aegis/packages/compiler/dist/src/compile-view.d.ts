import { type ViewParts } from './analyze.js';
import type { ServerContract } from './config.js';
import { type Diagnostic, type Location } from './diagnostics.js';
export interface AnalyzedOk {
    ok: true;
    parts: ViewParts;
    diagnostics: Diagnostic[];
    inputs: string[];
}
export type Analyzed = AnalyzedOk | {
    ok: false;
    diagnostics: Diagnostic[];
    inputs: string[];
};
export declare function compileView(input: {
    root: string;
    file: string;
    viewId: string;
    contract: ServerContract;
    messages?: {
        network?: string;
        unexpected?: string;
    };
    /** Sprint 7 (i18n): each fixed text goes through it (to record it, or to translate it). */
    translate?: (text: string, at: Location) => string;
    /** The id of the compiled view, when it is not the file's (a translation: "<view>-<lang>"). */
    as?: string;
    /** Sprint 8: views.<id>.pollMs of aegis.config (the interval of an <Action poll>). */
    pollMs?: number;
}): Promise<Analyzed>;
//# sourceMappingURL=compile-view.d.ts.map