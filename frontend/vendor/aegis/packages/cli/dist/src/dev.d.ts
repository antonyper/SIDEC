export declare const DEV_SCRIPT = "(()=>{const s=new EventSource('/_aegis/dev/events');s.onmessage=e=>{if(e.data==='reload')location.reload()}})();\n";
export interface DevServer {
    port: number;
    /** Resolves after the next build finishes (for tests). */
    nextBuild(): Promise<boolean>;
    close(): Promise<void>;
}
export declare function startDev(options: {
    root: string;
    port: number;
    log?: (line: string) => void;
}): Promise<DevServer>;
//# sourceMappingURL=dev.d.ts.map