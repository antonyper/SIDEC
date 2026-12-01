# SIDEC Luxel frontend

This is the deployed SIDEC frontend at `https://sidec.tyc-iasolutions.com`. It serves Luxel on port 3000; there is no Next.js runtime or Next.js dependency here. The Luxel framework packages are vendored under `vendor/luxel/` at the commit recorded in `vendor/luxel/REVISION`, so the existing frontend-only Docker build context can build the image without a sibling checkout or private registry access.

The former Next.js UI is available for comparison at `https://sidecnext.tyc-iasolutions.com`. Its image is built by `.github/workflows/next-comparison.yml` from the separate pinned commit `9a4dfc1` (the last Next.js UI with patched dependencies). It shares the existing SIDEC backend and database; there is no second data copy or Next.js code in this frontend directory.

## Available now

| Route | Current flow |
|---|---|
| `/login` | Redirects to `/dom/login`; the existing Bifrost probes still work. |
| `/dom/login` | Staff sign-in. FastAPI keeps the JWT in its delegated session store; Luxel sends only an opaque `__Host-` cookie to the browser. |
| `/dom/dashboard` after sign-in | A brief warehouse shutter transition runs automatically over the dashboard after a fresh sign-in. Reduced-motion users see the dashboard immediately. |
| `/dom/dashboard` | First page after sign-in. Server-calculated agency, guide, collection, and outstanding-balance totals within the user's agency scope. Pilot navigation and sign-out. |
| `/dom/agencies` | Agency list, search, and paging. |
| `/dom/collections` | Global collection list with search, status, sort, paging, and outstanding total. |
| `/dom/products` | Product catalog with search, paging, create/edit, and lifecycle actions. |
| `/dom/guides` | Scoped guide list with search, status filter, and paging. |
| `/dom/guide-form` | Create a guide with scoped agency choices, an explicit product filter, repeatable lines, live draft totals, and server-validated stock movements. |
| `/dom/liquidations` | Read-only scoped liquidation list with search and paging. |
| `/dom/inventory` | Stock list with search and paging; admin users can register and edit manual movements. |
| `/dom/agency-detail` | Agency details and collections for the selected agency. |
| `/dom/collection-detail` | Collection details and paying the remaining balance. |
| `/dom/users`, `/dom/user-form`, `/dom/user-detail` | Admin-only user management and explicit operator agency assignments. |
| `/api/*` | The Luxel frontend returns 404. The backend remains an internal Service; the pinned Next.js comparison UI has its own internal API rewrite. |

The existing FastAPI endpoints and PostgreSQL records remain available. Other former UI workflows are still being migrated.

## Pending migration

| Area | Work still needed |
|---|---|
| Access | The Sprint 9 branch implements delegated sessions and stable view-key configuration. Production secrets still need provisioning before rollout. Shareable detail URLs remain pending. |
| Agencies | Shareable detail URLs. |
| Collections | Linked liquidation and shareable detail URL. Payment history is a separate new feature; the current model stores aggregate paid and pending amounts. |
| Products | Shareable detail URLs. |
| Guides | Edit, state actions, PDF download and print, and full financial tables. Scoped list, detail, and creation are deployed. |
| Liquidations | Create, per-agency flow, detail, and annulment with the existing stock effects. Read-only listing is live. |
| Inventory | Shareable detail URL. Admin-only manual movement create/edit is implemented. |
| Users | Shareable detail URL. New operators require an administrator to assign agencies explicitly. |
| Reports and PDFs | Report index, detailed collection dashboard, report variants, and server-generated PDF downloads. The new overview only shows current operational totals. |

The guide form calculates presentation-only totals in Luxel's optional forms runtime without a request for each keystroke. The Sprint 11 Luxel select has no inline search or automatic change event: use **Find products** to filter the server-provided product choices, and **Update agency rates** after choosing an agency. Product line changes still project in place. The backend validates agency access, active products, numeric bounds, and uniqueness and writes the guide, detail lines, and inventory movements in one transaction. The initial choices cover 120 products; use the explicit catalog search for more. No application JavaScript is shipped to the browser. The Luxel pilot backend migration is additive: it adds resource-version columns, agency access and event-claim tables, and update triggers. It does not drop SIDEC business tables or reset the database volume.

See the [Next.js and Luxel view map](../MIGRATION-INVENTORY.md) for every screen and pending form, and [the backend data readiness map](../backend/LUXEL-DATA-READINESS.md) for read models and permissions.

## Build and run

```bash
cd frontend
npm ci
npm run lint
npm run build
LUXEL_SESSION_DELEGATE_SECRET=<same-local-secret-as-backend> \
SIDEC_LUXEL_BACKEND_URL=http://127.0.0.1:8000 PORT=3000 npm start
```

Open `http://127.0.0.1:3000/login`. The backend must be running with its normal `SECRET_KEY`, database settings, `AEGIS_SESSION_DELEGATE_SECRET` set to the same value as the frontend's `LUXEL_SESSION_DELEGATE_SECRET`, and an applied Alembic head. The delegated FastAPI API remains at `/aegis/v1`. The frontend generates a random view-signing key only in local development. Production requires stable `LUXEL_VIEW_KEYS` and a signed build whose public key is in `LUXEL_PROVENANCE_KEYS`. The delegated session survives a host restart; selection and draft UI state still lives in one host process, so the staged production configuration keeps one replica.

With the local host running, check the public route and gateway controls using `node scripts/security-smoke.mjs`. Set `SIDEC_TEST_URL` when the host runs on a different port. The check covers API rejection, the session cookie attributes, unauthenticated view denial, origin and CSRF rejection, and the event size limit. It does not replace a manual penetration test or a browser comparison.

The existing CI runs `npm ci`, `npm run lint`, `npm run build`, and `npm test` here. The frontend Dockerfile signs the build with the `luxel_signing_key` BuildKit secret from the `LUXEL_SIGNING_KEY` GitHub Actions secret; the private key stays out of the image. The Bifrost Helm values pass its public key as `LUXEL_PROVENANCE_KEYS`, while the existing Vault properties supply the stable view key and delegated session secret under Luxel environment names. The old Aegis keys stay available during the rollout so the current image remains healthy until replacement. The Dockerfile keeps port 3000 and accepts the existing `BACKEND_URL` build argument. In Bifrost it points to `http://sidec-backend:8000`; Docker Compose points to `http://backend:8000`. The backend Alembic migrations are additive and must preserve the database volume. Do not use `docker compose down -v` during migration.
