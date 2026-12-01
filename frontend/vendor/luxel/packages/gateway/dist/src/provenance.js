// Sprint 11 (H-PROVENANCE, ADR-048): what was built is what is served.
//
// `luxel sign` writes, next to the build, a provenance manifest and its ed25519 signature:
//
//   <outDir>/.luxel/provenance.json   canonical JSON (sorted keys, no spaces), see `Provenance`
//   <outDir>/.luxel/provenance.sig    {"alg":"ed25519","kid":"…","sig":"<base64url>"}
//
// The manifest names every build output (outDir-relative path → sha256), every byte the host
// serves (URL → sha256: runtime modules, templates, slot maps, stylesheets, manifests as served,
// and the static pages filled at start-up), the compiler, protocol and runtime versions, and the
// app's dependencies (name, version, integrity) as a CycloneDX SBOM. It holds no data and no secret.
//
// luxel-host, with LUXEL_ENV=production, refuses to start unless the signature verifies with one of
// LUXEL_PROVENANCE_KEYS and every file matches: a changed, missing or added build file, a runtime
// module that differs, or a static page that fills differently all stop it. The build digest
// (sha256 of provenance.json) also enters every view and form token's MAC, and is what a
// revocation names (incident-response.md).
import { createHash, createPrivateKey, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
export const PROVENANCE_FILE = '.luxel/provenance.json';
export const SIGNATURE_FILE = '.luxel/provenance.sig';
/** Build outputs that describe the build and are not themselves listed in it. */
const SELF = new Set(['.luxel/build.json', PROVENANCE_FILE, SIGNATURE_FILE]);
/** The directories and files the compiler owns inside outDir (build.ts OWNED). */
const OWNED_DIRS = ['manifests', 'pages', 'assets', '.luxel'];
const OWNED_FILES = ['luxel.config.json'];
const KID = /^[A-Za-z0-9_-]{1,16}$/;
export const sha256 = (body) => `sha256-${createHash('sha256').update(body).digest('base64')}`;
/** JSON with sorted keys and no spaces: the bytes that are hashed and signed. */
export function canonicalJson(value) {
    if (Array.isArray(value))
        return `[${value.map(canonicalJson).join(',')}]`;
    if (value && typeof value === 'object') {
        const entries = Object.entries(value).filter(([, v]) => v !== undefined);
        entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
    }
    return JSON.stringify(value);
}
const keyPart = (spec, what) => {
    const at = spec.indexOf(':');
    const kid = spec.slice(0, at).trim();
    if (at < 1 || !KID.test(kid))
        throw new Error(`invalid ${what} key id`);
    const raw = Buffer.from(spec.slice(at + 1).trim(), 'base64url');
    if (raw.length !== 32)
        throw new Error(`${what} key "${kid}" must be 32 bytes (base64url)`);
    return { kid, raw };
};
/** LUXEL_PROVENANCE_KEYS: "kid:<base64url public key>[,…]" (32-byte ed25519 public keys). */
export function parseProvenanceKeys(spec) {
    if (!spec)
        throw new Error('LUXEL_PROVENANCE_KEYS is not set');
    const keys = spec.split(',').map((part) => {
        const { kid, raw } = keyPart(part, 'provenance');
        return { kid, key: createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' }) };
    });
    if (new Set(keys.map((k) => k.kid)).size !== keys.length)
        throw new Error('duplicate provenance key id');
    return keys;
}
/** LUXEL_SIGNING_KEY: "kid:<base64url 32-byte ed25519 seed>" (kept out of the repository). */
export function parseSigningKey(spec) {
    if (!spec)
        throw new Error('LUXEL_SIGNING_KEY is not set (kid:<base64url seed>; `luxel keygen` makes one)');
    const { kid, raw } = keyPart(spec, 'signing');
    // PKCS#8 prefix of an ed25519 private key, followed by the 32-byte seed.
    const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), raw]);
    const key = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
    const jwk = createPublicKey(key).export({ format: 'jwk' });
    return { kid, key, publicKey: jwk.x };
}
export function signProvenance(bytes, signing) {
    const sig = edSign(null, bytes, signing.key).toString('base64url');
    return Buffer.from(`${canonicalJson({ alg: 'ed25519', kid: signing.kid, sig })}\n`);
}
export function verifySignature(bytes, signature, keys) {
    let parsed;
    try {
        parsed = JSON.parse(signature.toString('utf8'));
    }
    catch {
        return { ok: false, reason: 'the signature file is not valid JSON' };
    }
    if (parsed.alg !== 'ed25519' || typeof parsed.kid !== 'string' || typeof parsed.sig !== 'string')
        return { ok: false, reason: 'the signature file is malformed' };
    const key = keys.find((k) => k.kid === parsed.kid);
    if (!key)
        return { ok: false, reason: `the build is signed by key "${KID.test(parsed.kid) ? parsed.kid : '?'}", which is not in LUXEL_PROVENANCE_KEYS` };
    const sig = Buffer.from(parsed.sig, 'base64url');
    return sig.length === 64 && edVerify(null, bytes, key.key, sig) ? { ok: true, kid: key.kid } : { ok: false, reason: 'the provenance signature does not verify' };
}
/** The build digest: sha256 of provenance.json (or of build.json for an unsigned build), hex. */
export function buildDigest(dir) {
    const signed = join(dir, PROVENANCE_FILE);
    const file = existsSync(signed) ? signed : join(dir, '.luxel', 'build.json');
    return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'unbuilt';
}
function walk(dir, root, out) {
    if (!existsSync(dir))
        return;
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory())
            walk(full, root, out);
        else
            out.push(relative(root, full).split(sep).join('/'));
    }
}
/** Every file in the outputs the compiler owns, as outDir-relative POSIX paths. */
export function ownedFiles(dir) {
    const out = [];
    for (const d of OWNED_DIRS)
        walk(join(dir, d), dir, out);
    for (const f of OWNED_FILES)
        if (existsSync(join(dir, f)))
            out.push(f);
    return out.sort();
}
/** The app's dependencies from its package-lock.json (name, version, integrity), sorted. */
export function sbomFromLock(lockPath) {
    const components = [];
    if (existsSync(lockPath)) {
        const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
        for (const [path, info] of Object.entries(lock.packages ?? {})) {
            if (!path.startsWith('node_modules/') || info.link || !info.version)
                continue;
            const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
            const component = { type: 'library', name, version: info.version, purl: `pkg:npm/${name.replace('@', '%40')}@${info.version}` };
            const m = /^(sha512|sha384|sha256|sha1)-(.+)$/.exec(info.integrity ?? '');
            if (m)
                component.hashes = [{ alg: m[1].toUpperCase().replace('SHA', 'SHA-'), content: Buffer.from(m[2], 'base64').toString('hex') }];
            components.push(component);
        }
    }
    const unique = [...new Map(components.map((c) => [c.purl, c])).values()];
    unique.sort((a, b) => (a.purl < b.purl ? -1 : a.purl > b.purl ? 1 : 0));
    return { bomFormat: 'CycloneDX', specVersion: '1.5', version: 1, components: unique };
}
/**
 * Step 1, before anything of the build is loaded or run: the signature, then every build file
 * (changed, missing or added). Returns the problems and, when the signature verifies, the
 * provenance and the build digest. Never names a key or a file's content.
 */
export function checkBuildFiles(dir, keys) {
    const problems = [];
    const manifestPath = join(dir, PROVENANCE_FILE);
    const sigPath = join(dir, SIGNATURE_FILE);
    if (!existsSync(manifestPath) || !existsSync(sigPath))
        return { problems: ['the build has no signed provenance (run `luxel sign`)'] };
    const bytes = readFileSync(manifestPath);
    const signature = verifySignature(bytes, readFileSync(sigPath), keys);
    if (!signature.ok)
        return { problems: [signature.reason] };
    let provenance;
    try {
        provenance = JSON.parse(bytes.toString('utf8'));
    }
    catch {
        return { problems: ['the provenance is not valid JSON'] };
    }
    if (provenance.format !== 'luxel-provenance/1' || !provenance.files || !provenance.served || !provenance.server)
        return { problems: ['unknown provenance format'] };
    const listed = new Set(Object.keys(provenance.files));
    for (const [file, hash] of Object.entries(provenance.files)) {
        const path = join(dir, file);
        if (!existsSync(path))
            problems.push(`build file missing: ${file}`);
        else if (sha256(readFileSync(path)) !== hash)
            problems.push(`build file changed: ${file}`);
    }
    for (const file of ownedFiles(dir))
        if (!listed.has(file) && !SELF.has(file))
            problems.push(`build file added: ${file}`);
    // Sprint 11 (red team RT-8): the app's server code, checked before the host imports any of it.
    for (const [file, hash] of Object.entries(provenance.server)) {
        const path = join(dir, file);
        if (!existsSync(path))
            problems.push(`server file missing: ${file}`);
        else if (sha256(readFileSync(path)) !== hash)
            problems.push(`server file changed: ${file}`);
    }
    return { problems, provenance, digest: createHash('sha256').update(bytes).digest('hex') };
}
/** Step 2, once the host has computed what it will serve: every URL and its bytes, exactly. */
export function checkServed(provenance, served) {
    const problems = [];
    for (const [url, hash] of Object.entries(provenance.served)) {
        if (!(url in served))
            problems.push(`served file missing: ${url}`);
        else if (served[url] !== hash)
            problems.push(`served file changed: ${url}`);
    }
    for (const url of Object.keys(served))
        if (!(url in provenance.served))
            problems.push(`served file added: ${url}`);
    return problems;
}
/** Both steps (luxel verify). */
export function checkProvenance(dir, keys, served) {
    const files = checkBuildFiles(dir, keys);
    if (!files.provenance)
        return { problems: files.problems };
    return { problems: [...files.problems, ...checkServed(files.provenance, served)], ...(files.digest ? { digest: files.digest } : {}) };
}
//# sourceMappingURL=provenance.js.map