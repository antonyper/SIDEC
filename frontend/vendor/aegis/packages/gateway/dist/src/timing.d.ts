import type { IncomingMessage, ServerResponse } from 'node:http';
interface Timing {
    enabled: boolean;
    request<T>(res: ServerResponse, fn: () => T): T;
    span<T>(name: string, fn: () => T): T;
    dump(): unknown;
}
export declare function timing(): Timing;
export declare function handleTimingRequest(req: IncomingMessage, res: ServerResponse): boolean;
export {};
//# sourceMappingURL=timing.d.ts.map