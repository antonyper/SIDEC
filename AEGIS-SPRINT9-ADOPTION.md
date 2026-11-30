# Aegis Sprint 9 adoption (staged, not deployed)

## Code and wire version

- `frontend/vendor/aegis/REVISION` pins `789cf35aa3a61a01f1b9b670f523dda9eb654d0e`. The vendored `@aegis/runtime` and `@aegis/gateway` dist files were regenerated from that same detached source tree. The frontend build regenerated its own manifests and SlotMaps; those output files were not edited.
- Sprint 9 changes the wire protocol to VSA 0.8. The Aegis and Next.js sites must not share frontend runtime assets.

## Delegated session contract

FastAPI implements `POST /aegis/v1/sessions/{open,validate,revoke,revoke-user,purge}`. The table `aegis_sessions` is additive and stores only Aegis's hashed session key, user ID, server JWT, and creation/expiry timestamps. FastAPI verifies the shared `AEGIS_SESSION_DELEGATE_SECRET` on every operation. `validate` checks expiry, the signed JWT, the current user role, and whether the user remains active. Revocation is visible across hosts. Aegis rotates the opaque cookie on login. The login endpoint now requires the existing gateway credential or the delegate secret, so an unauthenticated browser cannot request a JWT directly. The JWT stays in server-to-server traffic and process memory.

The host uses Aegis `createDelegatedSessionStore` and `storeSessions`. SIDEC supplies a small HTTP delegate because Aegis's `httpSessionDelegate` intentionally strips additional fields from `validate`; SIDEC needs the backend JWT for its existing server-to-server view API calls. The delegate never sends the JWT to the browser. An hourly purge removes expired backend rows and local cached state.

## Production settings staged in Helm

`charts/bifrost-app-chart/values-sidec-frontend.yaml` and `values-sidec-backend.yaml` are changed in a separate Helm worktree at `/private/tmp/helm-sidec-sprint9`, branch `codex/sidec-aegis-sprint9-production`. They have not been merged or applied. The frontend sets `AEGIS_ENV=production`, `AEGIS_NODES=1`, a 5-second drain delay, a 55-second request grace period, and a 70-second pod termination grace period. Readiness and liveness probe `/healthz`; readiness checks every 2 seconds and needs two failures. The proxy forwards `/healthz` to aegis-host and stays open while the host drains.

Before a future rollout, provision two Vault properties at `clients-prod/sidec`: `AEGIS_VIEW_KEYS` (stable `kid:base64secret`, at least 32 random bytes) and `AEGIS_SESSION_DELEGATE_SECRET` (at least 32 random characters, the same value in frontend and backend). Confirm ExternalSecrets synchronization. Back up the real database and rehearse the additive Alembic migration on a restored copy before changing production. Do not merge either staged branch until those checks and the planned rollout are approved.

## Verification

- Aegis source: `npm ci`, `npm run typecheck`, runtime bundle.
- SIDEC frontend: `npm ci`, lint, build, `aegis-host --check`, `aegis check`, and two frontend tests passed. The compiler reported existing first-paint CSS size warnings; the policy check passed.
- FastAPI: the new Alembic head applied to a fresh disposable PostgreSQL 17 container. The delegated lifecycle and existing Aegis pilot tests passed (10 tests total). No real database was contacted.
- Local browser: login, agencies, and sign-out passed. A session created on one host process loaded agencies on a second process; signing out there invalidated the first. Browser storage contained only the Aegis cookie; the JWT was absent from page HTML and local storage.
- A local SIGTERM probe observed `/healthz` change from 200 to 503 during the drain delay; the host then exited cleanly.
- Streamed agencies, agency detail, and collection detail each returned their compiled generic error state after an injected data-load failure. As specified by Aegis, a failure after the first byte has HTTP status 200; monitors must inspect the error state or the `aegis.page.stream` log.
- Both staged Helm values passed `helm lint`; the rendered frontend has the expected secret references, `/healthz` probes, and termination grace period.

## Remaining gaps

- Aegis's HTTP delegate helper cannot pass SIDEC's server JWT through `validate`; the application needs the custom delegate described above. A typed, server-only metadata hook could remove this glue in a later Aegis sprint.
- The delegated store preserves authentication, but SIDEC still keeps selected detail IDs, filters, and guide drafts in a host-local map. A restart loses that UI state, and multiple frontend replicas could show inconsistent detail selections. Keep one replica until the app state is moved to shared storage or routes carry checked record IDs.
- View details still lack addressable route parameters, as listed in Aegis `docs/sidec-gaps.md`.
- The compiler warns that first-paint CSS on several views exceeds 4 KiB. This is a SIDEC styling issue, not a blocker for the protocol migration.
