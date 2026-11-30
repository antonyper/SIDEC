# SIDEC Aegis frontend

This is the deployed SIDEC frontend at `https://sidec.tyc-iasolutions.com`. It serves Aegis on port 3000; there is no Next.js runtime or Next.js dependency here. The Aegis framework packages are vendored under `vendor/aegis/` at the commit recorded in `vendor/aegis/REVISION`, so the existing frontend-only Docker build context can build the image without a sibling checkout or private registry access.

The former Next.js UI is available for comparison at `https://sidecnext.tyc-iasolutions.com`. Its image is built by `.github/workflows/next-comparison.yml` from the separate pinned commit `9a4dfc1` (the last Next.js UI with patched dependencies). It shares the existing SIDEC backend and database; there is no second data copy or Next.js code in this frontend directory.

## Available now

| Route | Current flow |
|---|---|
| `/login` | Redirects to `/dom/login`; the existing Bifrost probes still work. |
| `/dom/login` | Staff sign-in. The backend returns a JWT held only in the host's server-side session. |
| `/dom/dashboard` | First page after sign-in. Server-calculated agency, guide, collection, and outstanding-balance totals within the user's agency scope. Pilot navigation and sign-out. |
| `/dom/agencies` | Agency list, search, and paging. |
| `/dom/collections` | Global collection list with search, status, sort, paging, and outstanding total. |
| `/dom/products` | Read-only product catalog with search and paging. |
| `/dom/guides` | Read-only scoped guide list with search and paging. |
| `/dom/liquidations` | Read-only scoped liquidation list with search and paging. |
| `/dom/inventory` | Read-only stock list with search and paging. |
| `/dom/agency-detail` | Agency details and collections for the selected agency. |
| `/dom/collection-detail` | Collection details and paying the remaining balance. |
| `/api/*` | In Bifrost, Envoy sends this directly to FastAPI. The frontend also proxies it for the local Caddy setup. |

The existing FastAPI endpoints and PostgreSQL records remain available. Other former UI workflows are still being migrated.

## Pending migration

| Area | Work still needed |
|---|---|
| Access | Durable shared sessions, operator agency assignments, and host restart recovery. Current sessions live in one process; sign-out is available. |
| Agencies | Create, edit, status changes, delete, status filtering, and shareable detail URLs. |
| Collections | The Aegis global list now uses the scoped, paged backend view. Partial payments and payment history remain pending. The current data model stores aggregate paid and pending amounts, not payment events. |
| Products | Create, edit, status changes, and delete. Read-only listing is live. |
| Guides | Create, detail, edit, and state actions with the existing detail reconciliation rules. Read-only listing is live. |
| Liquidations | Create, per-agency flow, detail, and annulment with the existing stock effects. Read-only listing is live. |
| Inventory | Movement history and admin-only manual movements. Read-only stock listing is live. |
| Users | Admin-only user management and operator agency assignments. |
| Reports and PDFs | Report index, detailed collection dashboard, report variants, and server-generated PDF downloads. The new overview only shows current operational totals. |

Do not implement calculations or authorization only in the browser. Reuse SIDEC's backend services and preserve their business rules. The Aegis pilot backend migration is additive: it adds resource-version columns, agency access and event-claim tables, and update triggers. It does not drop SIDEC business tables or reset the database volume.

See the [Next.js and Aegis view map](../MIGRATION-INVENTORY.md) for every screen and pending form, and [the backend data readiness map](../backend/AEGIS-DATA-READINESS.md) for read models and permissions.

## Build and run

```bash
cd frontend
npm ci
npm run lint
npm run build
SIDEC_AEGIS_BACKEND_URL=http://127.0.0.1:8000 PORT=3000 npm start
```

Open `http://127.0.0.1:3000/login`. The backend must be running with its normal `SECRET_KEY`, database settings, and an applied Alembic head. The frontend generates a random Aegis view-signing key at startup when `AEGIS_VIEW_KEYS` is absent; that is suitable for the current single-replica deployment, but restart invalidates active sessions. A shared session store and stable key provisioning are pending before multiple replicas.

The existing CI runs `npm ci`, `npm run lint`, and `npm run build` here. The frontend Dockerfile keeps port 3000 and accepts the existing `BACKEND_URL` build argument. In Bifrost it points to `http://sidec-backend:8000`; Docker Compose points to `http://backend:8000`. No database volume or infrastructure file is changed by this frontend replacement. Do not use `docker compose down -v` during migration.
