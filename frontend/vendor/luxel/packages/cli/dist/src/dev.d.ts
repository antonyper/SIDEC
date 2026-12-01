import { type Diagnostic } from '@luxel/compiler';
export declare const DEV_SCRIPT = "(()=>{const s=new EventSource('/_luxel/dev/events');s.onmessage=e=>{if(e.data==='reload')location.reload()}})();\n";
/** `luxel dev` will not run with LUXEL_ENV=production. */
export declare class DevRefused extends Error {
}
export interface DevServer {
    port: number;
    /** Resolves after the next build finishes (for tests and the reload benchmark). */
    nextBuild(): Promise<boolean>;
    close(): Promise<void>;
}
/** The page shown while the build is broken: every diagnostic as escaped text, nothing else runs. */
export declare function errorPage(diagnostics: readonly Diagnostic[], text: string): string;
export declare function startDev(options: {
    root: string;
    port: number;
    host?: string;
    log?: (line: string) => void;
}): Promise<DevServer>;
//# sourceMappingURL=dev.d.ts.map