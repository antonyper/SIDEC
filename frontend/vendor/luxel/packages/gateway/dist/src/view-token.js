// viewToken: a VIEW token, not an authentication token (CLAUDE.md decision 12). Protocol
// 0.4 (ADR-007): it proves that the server issued "view V of build B for this session" and
// expires. It no longer carries the stateVersion: the version travels as an integer in each
// event and is checked against PostgreSQL in the same transaction as the change, so the token
// is not re-issued on every response, only when it is about to expire or the view changes.
//
//   v2.<kid>.<iat>.<exp>.<mac>
//   iat, exp  issue and expiry time, seconds since the epoch, base36
//   mac       base64url(HMAC-SHA256(key[kid], "v2|kid|viewId|buildId|sessionBinding|iat|exp")),
//             truncated to 128 bits (16 bytes, 22 characters)
//
// viewId, buildId and the session binding are NOT in the token: the verifier knows them (the
// event's viewId, the current build of that view, the request's session) and they are inside
// the MAC, so a token issued for another view, build or session fails its signature.
// Rotation: the first key signs; every configured key verifies. Dropping a key from the
// configuration invalidates the tokens it signed.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
const KID = /^[A-Za-z0-9_-]{1,16}$/;
const MIN_SECRET_BYTES = 32;
/** 128 bits: the floor ADR-007 sets for a truncated HMAC-SHA256. */
export const MAC_BYTES = 16;
const TOKEN = /^v2\.([A-Za-z0-9_-]{1,16})\.([0-9a-z]{1,11})\.([0-9a-z]{1,11})\.([A-Za-z0-9_-]{22})$/;
/** Parses LUXEL_VIEW_KEYS: "kid:base64secret[,kid:base64secret...]"; the first one signs. */
export function parseViewKeys(spec) {
    if (!spec)
        throw new Error('LUXEL_VIEW_KEYS is not set (kid:base64secret[,…])');
    const keys = spec.split(',').map((part) => {
        const at = part.indexOf(':');
        const kid = part.slice(0, at).trim();
        const secret = Buffer.from(part.slice(at + 1).trim(), 'base64');
        if (at < 1 || !KID.test(kid))
            throw new Error(`invalid view key id "${kid}"`);
        if (secret.length < MIN_SECRET_BYTES)
            throw new Error(`view key "${kid}" must be at least ${MIN_SECRET_BYTES} bytes`);
        return { kid, secret };
    });
    if (new Set(keys.map((k) => k.kid)).size !== keys.length)
        throw new Error('duplicate view key id');
    return keys;
}
/** Binds a token to a session without putting the session id in it. */
export function sessionBinding(sessionId) {
    return createHash('sha256').update(`luxel-view-binding:${sessionId}`).digest('base64url').slice(0, 22);
}
const seconds = (ms) => Math.floor(ms / 1000);
const mac = (key, c, iat, exp) => createHmac('sha256', key.secret)
    .update(['v2', key.kid, c.viewId, c.buildId, c.sessionBinding, iat, exp].join('|'))
    .digest()
    .subarray(0, MAC_BYTES)
    .toString('base64url');
export function mintViewToken(keys, claims) {
    const key = keys[0];
    if (!key)
        throw new Error('no view key configured');
    const iat = seconds(claims.issuedAt).toString(36);
    const exp = seconds(claims.expiresAt).toString(36);
    return `v2.${key.kid}.${iat}.${exp}.${mac(key, claims, iat, exp)}`;
}
export function verifyViewToken(keys, token, expected) {
    const parts = TOKEN.exec(token);
    if (!parts)
        return { ok: false, reason: 'malformed' };
    const [, kid, iat, exp, given] = parts;
    const key = keys.find((k) => k.kid === kid);
    if (!key)
        return { ok: false, reason: 'unknown-kid' };
    const expectedMac = Buffer.from(mac(key, expected, iat, exp));
    const givenMac = Buffer.from(given);
    // Wrong view, build or session also land here: they are inside the MAC.
    if (expectedMac.length !== givenMac.length || !timingSafeEqual(expectedMac, givenMac))
        return { ok: false, reason: 'bad-signature' };
    const issuedAt = Number.parseInt(iat, 36) * 1000;
    const expiresAt = Number.parseInt(exp, 36) * 1000;
    if (!Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(expiresAt))
        return { ok: false, reason: 'malformed' };
    if (expiresAt <= expected.now)
        return { ok: false, reason: 'expired' };
    return { ok: true, issuedAt, expiresAt };
}
const FORM_TOKEN = /^f1\.([A-Za-z0-9_-]{1,16})\.([A-Za-z0-9_-]{22})\.([0-9a-z]{1,11})\.([0-9a-z]{1,11})\.([A-Za-z0-9_-]{22})$/;
const formMac = (key, c, nonce, iat, exp) => createHmac('sha256', key.secret).update(['f1', key.kid, c.viewId, c.buildId, nonce, iat, exp].join('|')).digest().subarray(0, MAC_BYTES).toString('base64url');
export function mintFormToken(keys, claims) {
    const key = keys[0];
    if (!key)
        throw new Error('no view key configured');
    if (!/^[A-Za-z0-9_-]{22}$/.test(claims.nonce))
        throw new Error('form token nonce');
    const iat = seconds(claims.issuedAt).toString(36);
    const exp = seconds(claims.expiresAt).toString(36);
    return `f1.${key.kid}.${claims.nonce}.${iat}.${exp}.${formMac(key, claims, claims.nonce, iat, exp)}`;
}
export function verifyFormToken(keys, token, expected) {
    const parts = FORM_TOKEN.exec(token);
    if (!parts)
        return { ok: false, reason: 'malformed' };
    const [, kid, nonce, iat, exp, given] = parts;
    const key = keys.find((k) => k.kid === kid);
    if (!key)
        return { ok: false, reason: 'unknown-kid' };
    const expectedMac = Buffer.from(formMac(key, expected, nonce, iat, exp));
    const givenMac = Buffer.from(given);
    // Another form (view), another build, or any change to the token lands here.
    if (expectedMac.length !== givenMac.length || !timingSafeEqual(expectedMac, givenMac))
        return { ok: false, reason: 'bad-signature' };
    const expiresAt = Number.parseInt(exp, 36) * 1000;
    if (!Number.isSafeInteger(expiresAt))
        return { ok: false, reason: 'malformed' };
    if (expiresAt <= expected.now)
        return { ok: false, reason: 'expired' };
    return { ok: true, nonce, expiresAt };
}
//# sourceMappingURL=view-token.js.map