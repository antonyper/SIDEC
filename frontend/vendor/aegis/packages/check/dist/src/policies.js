// Policies an app declares in aegis.config.ts (`policies`), copied by `aegis build` into the host
// config. Each policy is either verifiable statically (aegis check proves it from the build) or
// needs a measurement or a load test (aegis check says NOT VERIFIABLE STATICALLY and, where it
// can, gives a static bound).
/** Which policies aegis check can prove from the build alone. */
export const POLICY_KINDS = {
    jsBudgetKiB: 'static',
    initialTransferKiB: 'measurement',
    asef: 'static',
    maxCollectionItems: 'static',
    maxRows: 'static',
    maxOptions: 'static',
    pageSize: 'static',
    maxPayloadBytes: 'static',
    maxSurfaceBytes: 'static',
    allowedEvents: 'static',
    allowedComponents: 'static',
    exposure: 'static',
    publicMaxDataClass: 'static',
    scalability: 'measurement',
};
export const DEFAULT_POLICIES = {
    asef: 0,
    maxSurfaceBytes: 16 * 1024,
    allowedEvents: 'contract',
    publicMaxDataClass: 'internal',
};
export const DATA_CLASS_RANK = { public: 0, internal: 1, confidential: 2, restricted: 3 };
/** Zone kind → the component a compiled view or a surface uses for it. */
export const COMPONENT_OF_KIND = { text: 'Text', money: 'Text', input: 'Field', action: 'Action', status: 'Status', collection: 'Collection', link: 'Link', number: 'Chart' };
//# sourceMappingURL=policies.js.map