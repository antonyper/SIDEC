# SIDEC view map: Next.js and Aegis

Checked against the pinned Next.js source at commit `9a4dfc1` and the Aegis pilot source on 30 November 2026. The comparison sites share the same SIDEC backend and PostgreSQL database.

| Site | Framework | Source of views |
|---|---|---|
| `https://sidecnext.tyc-iasolutions.com` | Next.js comparison UI | `frontend/app/**/page.tsx` in the separate pinned comparison commit (18 page files) |
| `https://sidec.tyc-iasolutions.com` | Aegis pilot | `frontend/src/views/*.view.tsx` on SIDEC `main` (16 compiled views) |

The local untracked `aegis/` directory is an older prototype. The deployed Aegis application is `frontend/`; its `package.json` contains no Next.js dependency. The Next.js comparison source stays outside that directory.

## Current pilot coverage

The Aegis pilot includes six additional views and backend actions from the feature parity work. Agency editing now starts with the saved values in the form; the runtime restores server supplied input values when resuming a view.

| Area | Available in Aegis | Still pending |
|---|---|---|
| Agencies | Search, status filter, contact table, prefilled create/edit form, deactivate, reactivate, and soft delete with scoped writes, resource versions, and idempotency | Shareable detail URLs |
| Products | Table, status filter, detail, prefilled create/edit form, deactivate/reactivate, and soft delete with resource versions and idempotency | Shareable detail URLs |
| Collections | Partial payment form with amount validation, scope and version checks | Payment history and shareable detail URLs |

The Aegis runtime restores server supplied input values on resume while preserving any text the user typed before resume completed. This applies to agency and product edit forms.

## Screen and workflow coverage

| Next.js screen | Next.js actions | Aegis view and current coverage | Remaining migration |
|---|---|---|---|
| `/login` | Sign in | `/dom/login`: sign in; sign out from the main navigation | Durable shared sessions and recovery after host restart |
| `/` | Navigation cards for the main modules | `/dom/dashboard`: navigation plus scoped agency, guide, collection, and balance totals | Role-aware navigation and deeper dashboard links |
| `/agencias` | Search, create, edit, deactivate, reactivate, delete | `/dom/agencies`: search, status filter, contact table and paging; detail, prefilled create/edit form, confirmation and lifecycle actions | Shareable detail URL |
| `/productos` | Search, create, edit, deactivate, reactivate, delete | `/dom/products`: search, status filter and paging; detail, prefilled create/edit form, confirmation and lifecycle actions | Shareable detail URL |
| `/guias` | List/filter, PDF download/print, open detail | `/dom/guides`: read-only search and paging, scoped by agency | Status filter, detail selection, PDF actions |
| `/guias/nueva` | Create guide with agency and product lines | No Aegis view | Server-provided options, line-item form, totals, create transaction |
| `/guias/[id]` | View/edit guide, annul/reactivate, PDF actions | No Aegis detail view | Scoped detail, line reconciliation, state actions, PDF actions |
| `/liquidaciones` | List, open detail, PDF actions | `/dom/liquidations`: read-only search and paging, scoped by agency | Detail selection, PDF actions |
| `/liquidaciones/nueva` | Create liquidation for a guide, returns/prices/percentages and payment on account | No Aegis view | Eligible guide/details, server-calculated form, create transaction |
| `/liquidaciones/por-agencia` | Select agency, liquidate multiple eligible guides | No Aegis view | Agency/guide selection, per-guide form state, transactional result handling |
| `/liquidaciones/[id]` | Detail, associated collection, annul, PDF actions | No Aegis detail view | Scoped detail, annulment with guide/stock effects, PDF actions |
| `/cobranzas` | List, filter, register a partial or full payment | `/dom/collections`: search, status/sort filters and paging; `/dom/collection-detail`: selected collection and `/dom/collection-payment`: partial or full payment | Payment history, shareable detail URL |
| `/inventario` | Stock list; admin can add a manual movement | `/dom/inventory`: read-only stock list with search and paging | Admin movement form and product detail selection |
| `/inventario/[id]` | Movement history and edit allowed manual movements | No Aegis detail view | Bounded movement history, scoped movement edits |
| `/usuarios` | Admin list, create/edit, deactivate/reactivate | No Aegis view | Admin-only user CRUD and operator agency assignments |
| `/reportes` | Report index | No Aegis view | Admin-only report navigation |
| `/reportes/dashboard-cobranza` | Collection dashboard | Aegis dashboard only has operational totals | Debt, aging, and guide trend aggregates/charts |
| `/reportes/[reporte]` | Fifteen report variants, filters, tables, charts, PDF downloads | No Aegis report view | Bounded server queries and fixed views for each variant; server PDF links |

The fifteen report variants in the dynamic Next.js route are: `cobranzas-por-periodo`, `guias-pendientes`, `guias-pendientes-liquidacion`, `resumen-guias`, `desempeno-agencias`, `deuda-pendiente`, `por-producto`, `agencias`, `resumen-periodo`, `kardex-inventario`, `ranking-agencias-venta`, `guias-por-vencer`, `distribucion`, `detalle-por-agencia`, and `top-agencias-productos`.

## Implementation order

1. Add durable sessions, shareable validated detail IDs, and operator agency assignment management. Keep the existing backend object checks for every new action.
2. Add payment history. The current table stores aggregate paid and pending amounts, so history needs an explicit data model.
3. Add guide creation/detail/edit and liquidation creation/detail/per-agency flows using the existing SIDEC business rules and stock effects.
4. Add inventory movement history and admin-only manual movement actions, then user management and report views/PDF downloads.

Each new write flow needs authorization, an object scope check, a version check, and one transaction for the business update and event result. No pending row in this map is implemented by the Aegis dashboard alone.
