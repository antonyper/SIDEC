export interface ManifestDifference {
    path: string;
    category: 'header' | 'zones' | 'collections' | 'events' | 'parameters' | 'transitions' | 'capabilities' | 'extensions' | 'other';
    expected: unknown;
    actual: unknown;
}
export declare function compareManifests(expected: unknown, actual: unknown): ManifestDifference[];
//# sourceMappingURL=compare.d.ts.map