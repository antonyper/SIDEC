import { type Diagnostic, type Location } from './diagnostics.js';
type MisuseCode = 'LUXEL-E026' | 'LUXEL-E052' | 'LUXEL-E053' | 'LUXEL-E054';
export declare class ViewMisuse extends Error {
    readonly code: MisuseCode;
    readonly api: string;
    constructor(code: MisuseCode, api: string);
}
/** Installs the traps; returns the function that restores every global as it was. */
export declare function guardBuildTime(): () => void;
export declare function misuseDiagnostic(error: ViewMisuse, root: string, viewFile: string, inputs: readonly string[], fallback: Location): Diagnostic;
export {};
//# sourceMappingURL=guard.d.ts.map