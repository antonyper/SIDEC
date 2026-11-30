import { type Transport } from '../core/types.js';
/** A request (headers and body) that takes longer than this is a network error. */
export declare const DEFAULT_TIMEOUT_MS = 15000;
export interface HttpTransportOptions {
    fetch?: typeof fetch;
    /** Per request, headers and body included. Default DEFAULT_TIMEOUT_MS. */
    timeoutMs?: number;
}
export declare function createHttpTransport(gateway: string, options?: HttpTransportOptions): Transport;
//# sourceMappingURL=http.d.ts.map