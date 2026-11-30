import type { DynamicState, ZoneState } from './messages.js';
import { type Result } from './schema.js';
export declare const isInt: (v: unknown, min?: number, max?: number) => v is number;
/** null when `value` is a valid item (key and at least one more property); otherwise "<path> <problem>". */
export declare const itemProblem: (value: unknown, path?: string) => string | null;
/** null when `value` is a valid ZoneState; otherwise "<path> <problem>". */
export declare const zoneStateProblem: (value: unknown, path?: string) => string | null;
/** A DynamicState, checked with the same grammar as validateDynamicState. */
export declare function checkDynamicState(value: unknown): Result<DynamicState>;
/** For callers that build a state from parts (the resumed page) and want one verdict. */
export declare const isZoneState: (value: unknown) => value is ZoneState;
//# sourceMappingURL=lean.d.ts.map