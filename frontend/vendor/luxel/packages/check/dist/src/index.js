// @luxel/check — luxel check as a library (ADR-020): the same diagnostics as luxel build, the
// app's policies verified on a build, and the gate for dynamic surfaces.
export * from './diagnostics.js';
export { findExposures, lineColumn, SECRET_PATTERNS } from './exposure.js';
export { modulesFor } from './layout.js';
export { COMPONENT_OF_KIND, DATA_CLASS_RANK, DEFAULT_POLICIES, POLICY_KINDS } from './policies.js';
export { checkProject } from './project.js';
export { checkReadHandlers, checkSignInLimits, checkStaticLoads, eventRefs, viewRefs } from './read-check.js';
export { checkSurface, projectSurface, surfaceViewId } from './surface.js';
//# sourceMappingURL=index.js.map