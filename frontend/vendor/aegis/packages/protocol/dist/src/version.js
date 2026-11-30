// Semver handling for VSA. Protocol, runtime and manifest each carry their own
// version (CLAUDE.md decision 5); this module only compares versions.
import { SEMVER, SEMVER_RANGE } from './grammar.js';
export function parseSemver(value) {
    const match = SEMVER.exec(value);
    if (!match)
        return null;
    return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}
function compare(a, b) {
    return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}
/**
 * `^x.y.z`: same major (same minor too while major is 0) and ≥ x.y.z;
 * `~x.y.z`: same major and minor, ≥ x.y.z; `x.y.z`: exactly that version.
 */
export function satisfies(version, range) {
    const v = parseSemver(version);
    if (!v || !SEMVER_RANGE.test(range))
        return false;
    const operator = range[0] === '^' || range[0] === '~' ? range[0] : '';
    const base = parseSemver(operator ? range.slice(1) : range);
    if (!base)
        return false;
    if (operator === '')
        return compare(v, base) === 0;
    if (compare(v, base) < 0 || v.major !== base.major)
        return false;
    if (operator === '~' || base.major === 0)
        return v.minor === base.minor;
    return true;
}
/**
 * Two protocol versions can talk when they share the major version, and also
 * the minor version while the major is 0 (semver: 0.x minors may break).
 */
export function protocolCompatible(local, remote) {
    const a = parseSemver(local);
    const b = parseSemver(remote);
    if (!a || !b)
        return false;
    return a.major === b.major && (a.major !== 0 || a.minor === b.minor);
}
/** Matches a manifest's `requires` / `optional` against what a runtime `provides`. */
export function negotiate(manifest, provides) {
    const has = (wanted) => provides.some((p) => p.name === wanted.name && satisfies(p.version, wanted.version));
    const missingRequired = manifest.requires.filter((c) => !has(c));
    const missingOptional = manifest.optional.filter((c) => !has(c));
    return { ok: missingRequired.length === 0, missingRequired, missingOptional };
}
//# sourceMappingURL=version.js.map