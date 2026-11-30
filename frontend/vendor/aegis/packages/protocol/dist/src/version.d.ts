import type { Capability, StaticManifest } from './messages.js';
export interface Semver {
    major: number;
    minor: number;
    patch: number;
}
export declare function parseSemver(value: string): Semver | null;
/**
 * `^x.y.z`: same major (same minor too while major is 0) and ≥ x.y.z;
 * `~x.y.z`: same major and minor, ≥ x.y.z; `x.y.z`: exactly that version.
 */
export declare function satisfies(version: string, range: string): boolean;
/**
 * Two protocol versions can talk when they share the major version, and also
 * the minor version while the major is 0 (semver: 0.x minors may break).
 */
export declare function protocolCompatible(local: string, remote: string): boolean;
export interface Negotiation {
    ok: boolean;
    /** Required capabilities the runtime does not provide in a matching version: the view cannot mount. */
    missingRequired: Capability[];
    /** Optional capabilities not provided: the view mounts without them. */
    missingOptional: Capability[];
}
/** Matches a manifest's `requires` / `optional` against what a runtime `provides`. */
export declare function negotiate(manifest: Pick<StaticManifest, 'requires' | 'optional'>, provides: readonly Capability[]): Negotiation;
//# sourceMappingURL=version.d.ts.map