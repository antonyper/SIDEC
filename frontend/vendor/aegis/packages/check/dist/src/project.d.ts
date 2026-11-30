import { type Diagnostic } from './diagnostics.js';
import { type RuntimeShipment } from './layout.js';
import { type PolicyResult } from './policies.js';
export interface ProjectReport {
    ok: boolean;
    diagnostics: Diagnostic[];
    policies: PolicyResult[];
    /** Per page and variant: the modules it loads and their Brotli bytes. */
    pages: {
        page: string;
        variant: string;
        modules: string[];
        executableBrotli: number;
    }[];
}
export declare function checkProject(options: {
    dir: string;
    env?: Readonly<Record<string, string | undefined>>;
    runtime?: RuntimeShipment;
}): ProjectReport;
//# sourceMappingURL=project.d.ts.map