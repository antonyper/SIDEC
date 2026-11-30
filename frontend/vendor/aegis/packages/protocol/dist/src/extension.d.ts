import type { StaticManifest } from './messages.js';
import type { Result } from './schema.js';
export interface ExtensionGrammar<T> {
    /** "<capability>@<major>", e.g. "render.dom@1". */
    readonly key: string;
    /** Validates the payload against the manifest it belongs to (a core-valid manifest). */
    validate(payload: unknown, manifest: StaticManifest): Result<T>;
}
/** Splits "render.dom@1" into its capability name and major version. */
export declare function parseExtensionKey(key: string): {
    capability: string;
    major: number;
} | null;
/**
 * The validated payload of `grammar`'s extension in `manifest`; `null` when the
 * manifest has none. Implementers of a capability read their data only through this.
 */
export declare function readExtension<T>(manifest: StaticManifest, grammar: ExtensionGrammar<T>): Result<T> | null;
/**
 * For hosts and authoring tools, which see the whole manifest: every extension
 * must have a grammar in `grammars` and pass it (closed at authoring time).
 */
export declare function validateExtensions(manifest: StaticManifest, grammars: readonly ExtensionGrammar<unknown>[]): Result<StaticManifest>;
//# sourceMappingURL=extension.d.ts.map