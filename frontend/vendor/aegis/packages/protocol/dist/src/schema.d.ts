export interface ValidationError {
    path: string;
    message: string;
}
export type Result<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    errors: ValidationError[];
};
export type Check = (value: unknown, path: string, errors: ValidationError[]) => void;
export declare const fail: (errors: ValidationError[], path: string, message: string) => void;
/** A plain JSON object: Object.prototype or (Sprint 7, parseJson) no prototype at all. */
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
export declare function pattern(regex: RegExp, what: string): Check;
export declare function literal(expected: string): Check;
export declare function oneOf(options: readonly string[]): Check;
export declare function text(maxLength?: number): Check;
export declare const url: Check;
export declare function integer(min?: number, max?: number): Check;
export declare const boolean: Check;
export declare function array(item: Check, { min, max }: {
    min?: number;
    max: number;
}): Check;
export declare function record(key: RegExp, item: Check, max: number): Check;
export type Shape = Record<string, {
    check: Check;
    optional?: boolean;
}>;
export declare function req(check: Check): {
    check: Check;
};
export declare function opt(check: Check): {
    check: Check;
    optional: true;
};
/** An object with exactly these keys (optional ones may be absent). Unknown keys are errors. */
export declare function object(shape: Shape, refine?: (value: Record<string, unknown>, path: string, errors: ValidationError[]) => void): Check;
/** Runs a check from the root (`$`) and collects every error. */
export declare function run<T>(check: Check, value: unknown): Result<T>;
//# sourceMappingURL=schema.d.ts.map