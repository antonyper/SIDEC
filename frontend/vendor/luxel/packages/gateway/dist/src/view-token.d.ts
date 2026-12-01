export interface ViewKey {
    kid: string;
    secret: Buffer;
}
export interface ViewTokenClaims {
    viewId: string;
    /** The build of the view (e.g. its manifest hash): a redeploy invalidates older tokens. */
    buildId: string;
    sessionBinding: string;
    /** ms since the epoch; encoded with second precision. */
    issuedAt: number;
    expiresAt: number;
}
export type VerifyResult = {
    ok: true;
    issuedAt: number;
    expiresAt: number;
} | {
    ok: false;
    reason: 'malformed' | 'unknown-kid' | 'bad-signature' | 'expired';
};
/** 128 bits: the floor ADR-007 sets for a truncated HMAC-SHA256. */
export declare const MAC_BYTES = 16;
/** Parses LUXEL_VIEW_KEYS: "kid:base64secret[,kid:base64secret...]"; the first one signs. */
export declare function parseViewKeys(spec: string | undefined): ViewKey[];
/** Binds a token to a session without putting the session id in it. */
export declare function sessionBinding(sessionId: string): string;
export declare function mintViewToken(keys: readonly ViewKey[], claims: ViewTokenClaims): string;
export declare function verifyViewToken(keys: readonly ViewKey[], token: string, expected: {
    viewId: string;
    buildId: string;
    sessionBinding: string;
    now: number;
}): VerifyResult;
export interface FormTokenClaims {
    viewId: string;
    buildId: string;
    nonce: string;
    issuedAt: number;
    expiresAt: number;
}
export type FormVerifyResult = {
    ok: true;
    nonce: string;
    expiresAt: number;
} | {
    ok: false;
    reason: 'malformed' | 'unknown-kid' | 'bad-signature' | 'expired';
};
export declare function mintFormToken(keys: readonly ViewKey[], claims: FormTokenClaims): string;
export declare function verifyFormToken(keys: readonly ViewKey[], token: string, expected: {
    viewId: string;
    buildId: string;
    now: number;
}): FormVerifyResult;
//# sourceMappingURL=view-token.d.ts.map