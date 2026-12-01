# SIDEC Luxel Sprint 11 migration

SIDEC's frontend vendors Luxel commit `a8cebec08366f3655a2814f0ac6bd941b6e08422` and follows
`docs/migration-aegis-to-luxel.md` in that framework repository. The frontend build, runtime, and
host come from the same commit. The VSA wire protocol is 0.9.0.

## Preserved backend contract

FastAPI still serves `/aegis/v1`. The frontend binds to that exact route for views, events, login,
and the delegated session store. The backend's `AEGIS_SESSION_DELEGATE_SECRET`, database tables, and
Alembic revisions retain their names. The frontend uses `LUXEL_SESSION_DELEGATE_SECRET` with the
same value. The Bifrost ExternalSecret maps the existing Vault property to the new frontend key.

VSA 0.9 omits event IDs from read requests. SIDEC's FastAPI event schema still requires one. The
frontend server generates a UUID for each read event it forwards to FastAPI when the incoming read
has no ID. Write events continue to forward the client event ID unchanged for replay protection.

## Deployment contract

Production images are built with the `LUXEL_SIGNING_KEY` GitHub Actions secret mounted as a BuildKit
secret. The private key is absent from the image. The Bifrost frontend values pass the matching
public key as `LUXEL_PROVENANCE_KEYS` and add the `LUXEL_*` host environment alongside the old
`AEGIS_*` variables during the rollout. This lets the current host keep running while the values
change reaches ArgoCD before the new image. A production
host refuses an unsigned or modified build. The existing stable view key and delegated session
secret remain in Vault; the ExternalSecret presents them with Luxel environment names.

The framework's cookie and `/_luxel/*` endpoints change on deployment. People with a page from the
previous build must reload, and existing browser sessions must sign in again. The FastAPI route
remains `/aegis/v1` throughout.

## Framework gap

The previously vendored Aegis commit `a7b9405` supplied an inline searchable `Select` and a
`Select` change event. That commit is not an ancestor of Luxel `a8cebec`; these select features are
absent from the requested Luxel commit. The guide form therefore uses the existing **Find products**
filter and an explicit **Update agency rates** action. Product line collection changes still update
in place. Restoring searchable selects and automatic agency selection requires a later Luxel update.

The compiler also warns that several views exceed its 4 KiB critical CSS target. The build and
policy check pass; this is a performance follow-up, not a deployment failure.
