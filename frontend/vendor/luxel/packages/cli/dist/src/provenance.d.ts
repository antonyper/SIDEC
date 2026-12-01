export declare class ProvenanceError extends Error {
}
export declare function keygen(kid?: string): {
    signingKey: string;
    provenanceKey: string;
};
export declare function signBuild(dir: string, signingSpec: string | undefined): Promise<{
    digest: string;
    files: number;
    served: number;
}>;
export declare function verifyBuild(dir: string, keysSpec: string | undefined): Promise<{
    problems: string[];
    digest?: string;
}>;
export declare function revokeBuild(dir: string, digest: string): Promise<string>;
//# sourceMappingURL=provenance.d.ts.map