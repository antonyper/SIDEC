import type { Delta, DynamicState, ErrorResponse, StaticManifest, VsaMessage } from './messages.js';
import { type DecodedAnswer, type WireView } from './wire.js';
import { type Check, type Result } from './schema.js';
export declare function zoneState(): Check;
export declare const deltaOp: Check;
export declare function deltaSchema(): Check;
export declare function errorSchema(): Check;
export declare const validateStaticManifest: (value: unknown) => Result<StaticManifest>;
export declare const validateDynamicState: (value: unknown) => Result<DynamicState>;
export declare const validateDelta: (value: unknown) => Result<Delta>;
export declare const validateErrorResponse: (value: unknown) => Result<ErrorResponse>;
/**
 * The strict check of an answer, for the server side and the conformance fixtures (Sprint 7): the
 * wire decoder (what the browser runs), plus the reference grammar of an error answer (closed set
 * of codes, the recovery each code demands). The browser's decoder checks a code only by its form
 * to stay within the core's byte budget; the gateway never sends what this refuses.
 */
export declare function checkEventAnswer(view: WireView, value: unknown, eventId: string): Result<DecodedAnswer>;
/** Validates a VSA document, dispatching on its `type` (StaticManifest or DynamicState). */
export declare function validateMessage(value: unknown): Result<VsaMessage>;
/** Size-checks, parses and validates a VSA document received as text. */
export declare function parseMessage(raw: string): Result<VsaMessage>;
//# sourceMappingURL=validate.d.ts.map