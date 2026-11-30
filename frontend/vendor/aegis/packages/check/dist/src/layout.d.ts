import type { Capability, StaticManifest } from '@aegis/protocol';
export interface RuntimeLayout {
    renderers: Record<string, {
        capability: string;
        module: string;
        zones: Record<string, string>;
        inputs?: Record<string, string>;
        unfilled?: string;
        capabilities?: Record<string, string>;
    }>;
    profiles: Record<string, {
        module: string;
    }>;
}
export interface RuntimeModuleInfo {
    file: string;
    sha256: string;
    integrity: string;
    bytes: number;
    brotli: number;
    provides: Capability[];
}
export interface RuntimeShipment extends RuntimeLayout {
    protocol: string;
    modules: Record<string, RuntimeModuleInfo>;
}
export interface VariantSettings {
    renderer: string;
    profile?: string;
    projection?: 'slots';
}
/**
 * `load`: the modules in the page (core first); `onDemand`: only through the import map, for the
 * manifest's declared fallback on a page the server did not fill for it.
 */
export declare function modulesFor(manifest: Pick<StaticManifest, 'zones' | 'fallbacks'> & Partial<Pick<StaticManifest, 'requires'>>, variant: VariantSettings, layout: RuntimeLayout): {
    load: string[];
    onDemand: string[];
};
//# sourceMappingURL=layout.d.ts.map