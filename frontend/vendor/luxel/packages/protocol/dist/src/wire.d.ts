import type { ErrorCode, ErrorResponse, EventRequest, EventResponse, MessageRef, Recovery, StaticManifest, TextValue, ZoneState } from './messages.js';
import { type Result, type ValidationError } from './schema.js';
/**
 * 0.8.1 (Sprint 10, ADR-046): the request header that carries the view token. Short (RFC 6648: no
 * "X-" prefix) and not a CORS-safelisted name, so a cross-origin request with it needs a preflight
 * the gateway never grants. 0.8.0 called it `X-Luxel-View`; the gateway refuses that name.
 */
export declare const VIEW_TOKEN_HEADER = "Avt";
/** The 0.8.0 name, refused by a 0.8.1 gateway (INCOMPATIBLE → the page loads again). */
export declare const LEGACY_VIEW_TOKEN_HEADER = "X-Luxel-View";
export type WireAddress = number | string;
export interface WireItem {
    k: string;
    t?: TextValue | TextValue[];
    d?: boolean;
    v?: string[];
    n?: number[];
    e?: number[];
}
export interface WireState {
    t?: TextValue;
    d?: boolean;
    s?: 'i' | 'p' | 'e' | 's';
    v?: string;
    a?: number;
    o?: string;
    n?: number | number[];
    l?: WireItem[];
}
type WireItemState = Omit<WireItem, 'k'>;
export type WireOp = [WireAddress, WireState] | [WireAddress] | [WireAddress, string, WireItemState | 0] | [WireAddress, string, WireItemState | 0, string];
type WireInputs = (string | string[][])[];
export type WireRequest = [string, string, number, string, number, string, WireInputs] | [string, string, number, string, number, string, WireInputs, string];
export type WireSuccess = [number, WireOp[]] | [number, WireOp[], {
    t?: string;
    n?: string;
    r?: 1;
}];
export interface WireError {
    e: ErrorCode;
    m: TextValue;
    r: Recovery;
    v?: number;
    w?: number;
}
/**
 * Composes a message: the template's {n} replaced by args[n]. The result is plain text. Every
 * argument must be used and every placeholder must have its argument (Sprint 7: checked without
 * counting, so the browser does no arithmetic here either).
 */
export declare function composeMessage(templates: readonly string[] | undefined, ref: unknown, path?: string): Result<string>;
/** The part of a request that is read before the view is known (to find its manifest). */
export interface RequestHead {
    vsa: string;
    viewId: string;
    body: unknown[];
}
/**
 * First step on the gateway: the version and the view. A JSON object (the 0.5 and earlier
 * EventRequest) is reported as `legacy` so the gateway can answer INCOMPATIBLE in the format the
 * old client reads.
 */
export declare function readRequestHead(value: unknown): Result<RequestHead> | {
    ok: false;
    legacy: true;
    vsa: string | null;
    errors: ValidationError[];
};
/**
 * Second step on the gateway: the event against the view's manifest (index, fields, param). 0.8:
 * the view token comes from the `Avt` request header (`viewToken`, 0.8.1), never from the body or
 * the URL.
 */
export declare function decodeEventRequest(head: RequestHead, manifest: Pick<StaticManifest, 'viewId' | 'events' | 'zones'>, viewToken: unknown): Result<EventRequest>;
/**
 * Client side: the compact request BODY for one event (index and field order from the manifest).
 * 0.8: the view token is not in it; the transport sends it in the `Avt` header (0.8.1).
 */
export declare function encodeEventRequest(manifest: Pick<StaticManifest, 'viewId' | 'events'>, request: {
    event: string;
    eventId?: string;
    stateVersion: number;
    payload: Record<string, string | string[][]>;
    param?: string;
}): string;
/** What the gateway encodes: zone-level ops whose texts may be compiled messages. */
export type SourceItemState = {
    text?: TextValue | TextValue[];
    disabled?: boolean;
    values?: string[];
    numbers?: number[];
    enums?: number[];
};
export type SourceItem = SourceItemState & {
    key: string;
};
export type SourceState = Omit<ZoneState, 'text' | 'items'> & {
    text?: TextValue;
    items?: SourceItem[];
};
export type SourceOp = {
    op: 'set';
    zoneId: string;
    state: SourceState;
} | {
    op: 'clear';
    zoneId: string;
} | {
    op: 'item';
    zoneId: string;
    key: string;
    state: SourceItemState;
} | {
    op: 'insert';
    zoneId: string;
    key: string;
    state: SourceItemState;
    after: string;
} | {
    op: 'remove';
    zoneId: string;
    key: string;
} | {
    op: 'move';
    zoneId: string;
    key: string;
    after: string;
};
/**
 * Gateway side: the compact success answer. `addresses` (the manifest's) switches to index
 * addressing; without it zones are addressed by path.
 */
export declare function encodeEventResponse(response: {
    stateVersion: number;
    ops: readonly SourceOp[];
    viewToken?: string;
    navigate?: string;
    replayed?: boolean;
}, addresses?: readonly string[]): string;
/** Gateway side: the compact failure answer (0.7: the message may be a compiled message ref). */
export declare function encodeErrorResponse(error: {
    code: ErrorCode;
    message: TextValue;
    recovery: Recovery;
    stateVersion?: number;
    retryAfterMs?: number;
}): string;
/** What the client needs from its manifest to decode an answer. */
export interface WireView {
    viewId: string;
    addresses?: readonly string[];
    texts?: readonly string[];
    zones: ReadonlySet<string>;
}
/**
 * Sprint 11 (ADR-037, ADR-050): the runtime's build defines `globalThis.__LUXEL_TERSE__` as true, so
 * the reasons of a refused answer fold to "" in the shipped core (it reports only "answer (HTTP n)").
 * Every refusal still happens: only `reject`'s text is affected, never a check. Everywhere else
 * (the gateway, the fixtures, the tests) the reasons stay.
 */
declare global {
    var __LUXEL_TERSE__: boolean | undefined;
}
/** The answer to an event, decoded: a success (zone-level ops) or an error. */
export type DecodedAnswer = {
    kind: 'success';
    response: EventResponse;
} | {
    kind: 'error';
    error: ErrorResponse;
};
/** Client side: decodes and validates an answer of the gateway against the view it was sent for. */
export declare function decodeEventAnswer(view: WireView, value: unknown, eventId: string): Result<DecodedAnswer>;
/** For the gateway's own check before sending: an error code/recovery pair is legal. */
export declare const isErrorCode: (code: string) => code is ErrorCode;
export type { MessageRef };
//# sourceMappingURL=wire.d.ts.map