/** What a view can show: element names, classes, attribute names and attribute=value pairs. */
export interface ViewVocabulary {
    tags: Set<string>;
    classes: Set<string>;
    attrs: Set<string>;
    /** "attr=value" for attributes whose values are known (closed set). */
    values: Set<string>;
    /** Attributes whose value varies (any value selector on them is kept). */
    openAttrs: Set<string>;
}
export declare function emptyVocabulary(): ViewVocabulary;
/** Adds what an HTML fragment (a compiled template, the page shell) contains. */
export declare function addHtml(vocabulary: ViewVocabulary, html: string): void;
/** The rules of `stylesheets` a view can use, minified. Deterministic: same input, same bytes. */
export declare function viewCss(stylesheets: readonly string[], vocabulary: ViewVocabulary, options?: {
    interactive?: boolean;
}): Promise<string>;
//# sourceMappingURL=css.d.ts.map