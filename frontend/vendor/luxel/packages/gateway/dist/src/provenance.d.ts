import { type KeyObject } from 'node:crypto';
export declare const PROVENANCE_FILE = ".luxel/provenance.json";
export declare const SIGNATURE_FILE = ".luxel/provenance.sig";
export interface SbomComponent {
    type: 'library';
    name: string;
    version: string;
    purl: string;
    hashes?: {
        alg: 'SHA-512' | 'SHA-384' | 'SHA-256' | 'SHA-1';
        content: string;
    }[];
}
export interface Provenance {
    format: 'luxel-provenance/1';
    compiler: string;
    vsa: string;
    runtime: {
        version: string;
        modules: Record<string, string>;
    };
    /** outDir-relative build output → `sha256-<base64>` (from .luxel/build.json, checked on disk). */
    files: Record<string, string>;
    /** URL (or `static:<variant>/<view>`) → `sha256-<base64>` of the exact bytes the host serves. */
    served: Record<string, string>;
    /**
     * Sprint 11 (red team RT-8): the app's own server code the host runs (the bindings module and every
     * local module it and the handlers import), path relative to the build directory → sha256.
     */
    server: Record<string, string>;
    /** CycloneDX 1.5 (no timestamp and no serial number: the same build gives the same bytes). */
    sbom: {
        bomFormat: 'CycloneDX';
        specVersion: '1.5';
        version: 1;
        components: SbomComponent[];
    };
}
export interface ProvenanceKey {
    kid: string;
    key: KeyObject;
}
export declare const sha256: (body: Buffer | string) => string;
/** JSON with sorted keys and no spaces: the bytes that are hashed and signed. */
export declare function canonicalJson(value: unknown): string;
/** LUXEL_PROVENANCE_KEYS: "kid:<base64url public key>[,…]" (32-byte ed25519 public keys). */
export declare function parseProvenanceKeys(spec: string | undefined): ProvenanceKey[];
/** LUXEL_SIGNING_KEY: "kid:<base64url 32-byte ed25519 seed>" (kept out of the repository). */
export declare function parseSigningKey(spec: string | undefined): {
    kid: string;
    key: KeyObject;
    publicKey: string;
};
export declare function signProvenance(bytes: Buffer, signing: {
    kid: string;
    key: KeyObject;
}): Buffer;
export declare function verifySignature(bytes: Buffer, signature: Buffer, keys: readonly ProvenanceKey[]): {
    ok: true;
    kid: string;
} | {
    ok: false;
    reason: string;
};
/** The build digest: sha256 of provenance.json (or of build.json for an unsigned build), hex. */
export declare function buildDigest(dir: string): string;
/** Every file in the outputs the compiler owns, as outDir-relative POSIX paths. */
export declare function ownedFiles(dir: string): string[];
/** The app's dependencies from its package-lock.json (name, version, integrity), sorted. */
export declare function sbomFromLock(lockPath: string): Provenance['sbom'];
/**
 * Step 1, before anything of the build is loaded or run: the signature, then every build file
 * (changed, missing or added). Returns the problems and, when the signature verifies, the
 * provenance and the build digest. Never names a key or a file's content.
 */
export declare function checkBuildFiles(dir: string, keys: readonly ProvenanceKey[]): {
    problems: string[];
    provenance?: Provenance;
    digest?: string;
};
/** Step 2, once the host has computed what it will serve: every URL and its bytes, exactly. */
export declare function checkServed(provenance: Provenance, served: Record<string, string>): string[];
/** Both steps (luxel verify). */
export declare function checkProvenance(dir: string, keys: readonly ProvenanceKey[], served: Record<string, string>): {
    problems: string[];
    digest?: string;
};
//# sourceMappingURL=provenance.d.ts.map