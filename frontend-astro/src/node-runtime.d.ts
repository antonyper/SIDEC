// Types for the Node built-ins used here. The comparison lockfile does not include @types/node.
declare module 'node:process' {
  export const env: Record<string, string | undefined>;
}

declare module 'node:buffer' {
  export const Buffer: {
    from(value: string, encoding: 'base64url'): { toString(): string };
  };
}

declare module 'node:http' {
  export interface IncomingMessage {
    statusCode?: number;
    statusMessage?: string;
    headersDistinct: Record<string, string[] | undefined>;
    resume(): void;
    destroy(): void;
  }

  export interface ClientRequest {
    on(event: 'error', listener: (error: Error) => void): void;
    on(event: 'close', listener: () => void): void;
    destroy(error?: Error): void;
    end(): void;
  }

  export function request(
    url: URL,
    options: { method: string; headers: Record<string, string>; signal: AbortSignal },
    callback: (incoming: IncomingMessage) => void,
  ): ClientRequest;
}

declare module 'node:https' {
  export { request } from 'node:http';
}

declare module 'node:stream' {
  import type { ClientRequest, IncomingMessage } from 'node:http';

  export const Readable: {
    toWeb(incoming: IncomingMessage): ReadableStream<Uint8Array>;
    fromWeb(stream: ReadableStream<Uint8Array>): {
      on(event: 'error', listener: (error: Error) => void): void;
      destroy(): void;
      pipe(upstream: ClientRequest): void;
    };
  };
}
