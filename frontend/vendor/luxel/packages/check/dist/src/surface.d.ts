import { type DataClass, type StaticManifest } from '@luxel/protocol';
import { type Diagnostic } from './diagnostics.js';
import { type Policies } from './policies.js';
export type SurfaceComponent = {
    type: 'Text';
    id: string;
    text: string;
    as?: 'h1' | 'h2' | 'p';
} | {
    type: 'Value';
    bind: string;
    label?: string;
    id?: string;
} | {
    type: 'Field';
    name: string;
    label: string;
    input?: 'text' | 'decimal' | 'password';
    maxLength?: number;
} | {
    type: 'Action';
    id: string;
    event: string;
    label: string;
    status?: string;
    busyLabel?: string;
} | {
    type: 'Status';
    id: string;
} | {
    type: 'List';
    bind: string;
    maxItems: number;
    id?: string;
    label?: string;
    event?: string;
    status?: string;
};
export interface Surface {
    surface: string;
    contract: string;
    title: string;
    dataClass: DataClass;
    components: SurfaceComponent[];
}
/** What a surface may use of one contract view (from .luxel/events.json). */
export interface SurfaceContractView {
    paths: Record<string, {
        type: 'text' | 'money' | 'collection';
        key?: string;
        fields?: string[];
    }>;
    events: Record<string, {
        fields: {
            name: string;
            input?: string;
            maxLength?: number;
        }[];
        param?: {
            collection: string;
        };
    }>;
}
export interface SurfaceContext {
    contract: Record<string, SurfaceContractView>;
    /** The compiled manifest of each contract view (data class, message templates, event shapes). */
    manifest: (viewId: string) => StaticManifest | undefined;
    policies?: Policies;
    env?: Readonly<Record<string, string | undefined>>;
}
export interface SurfaceCheck {
    ok: boolean;
    diagnostics: Diagnostic[];
    surface?: Surface;
}
/** Refuses an untrusted surface unless it passes the grammar and the policies. Projects nothing. */
export declare function checkSurface(value: unknown, ctx: SurfaceContext): SurfaceCheck;
/** The surface's view id: its name and the hash of its content (one build of one surface). */
export declare const surfaceViewId: (surface: Surface) => string;
/** Class names for the generated layout (the app's stylesheet; the framework holds none). */
export interface SurfaceStyle {
    container?: string;
    form?: string;
    button?: string;
    value?: string;
    valueLabel?: string;
    error?: string;
    success?: string;
    list?: string;
    item?: string;
    busy?: string;
}
/**
 * The 0.6 manifest of a checked surface (no address table: the wire addresses it by path) and the
 * server-side bindings of its zones (state path, item key and text field).
 */
export declare function projectSurface(surface: Surface, ctx: SurfaceContext, style?: SurfaceStyle): {
    viewId: string;
    manifest: StaticManifest;
    zones: Record<string, {
        kind: string;
        bind?: string;
        itemKey?: string;
        itemText?: string;
    }>;
};
//# sourceMappingURL=surface.d.ts.map