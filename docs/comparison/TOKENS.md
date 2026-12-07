# Session token handling (part of the comparison)

| | Next.js (pinned 9a4dfc1) | Astro | Luxel |
|---|---|---|---|
| Where the JWT lives | Browser `localStorage` key `sidec_token` | HttpOnly cookie (`__Host-sidec_session`, Secure, SameSite=Lax), read only by the Astro server | Backend table `aegis_sessions`; the Luxel host holds it in memory per session |
| What the browser holds | The JWT itself, readable by any script on the page | The JWT, not readable by page scripts | An opaque random session id (`__Host-luxel_session`, HttpOnly, Secure, SameSite=Strict) |
| How requests are authenticated | `Authorization: Bearer` added by page JavaScript to `/api/*` calls | The server reads the cookie and calls the backend with `Authorization: Bearer` | The host resolves the session id and calls the backend's delegated API with the server-held token |
| Logout | Token deleted in the browser; the JWT stays valid until it expires | Cookie deleted; the JWT stays valid until it expires | Session revoked on the backend |
| Expiry | Backend JWT expiry (720 min); detected on a 401 | The cookie lifetime equals the JWT expiry; a 401 clears the cookie | 8 h session, checked on every request |
| CSRF | No cookies, so not applicable; XSS can steal the token | Astro `checkOrigin` on form posts + SameSite=Lax | Origin + CSRF header + SameSite=Strict |

`scripts/security/token.mjs` verifies the "what the browser holds" row on the live sites.
