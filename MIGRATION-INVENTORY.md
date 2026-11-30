# SIDEC view map: Next.js and Aegis

Checked against the pinned Next.js source at commit `9a4dfc1` and the Aegis pilot source on 30 November 2026. The comparison sites share the same SIDEC backend and PostgreSQL database.

| Site | Framework | Source of views |
|---|---|---|
| `https://sidecnext.tyc-iasolutions.com` | Next.js comparison UI | `frontend/app/**/page.tsx` in the separate pinned comparison commit (18 page files) |
| `https://sidec.tyc-iasolutions.com` | Aegis pilot | `frontend/src/views/*.view.tsx` (22 compiled views) |

The local untracked `aegis/` directory is an older prototype. The deployed Aegis application is `frontend/`; its `package.json` contains no Next.js dependency. The Next.js comparison source stays outside that directory.

## Current pilot coverage

The Aegis pilot includes the agency, product, and collection actions from the feature parity work. Agency and product editing start with saved values. A shared server-rendered detail view now shows guide lines, liquidation lines, and inventory movements with paging and object scope checks. The runtime restores server supplied input values when resuming a view.

The Aegis screens use the pinned Next.js palette, typography, white sidebar, top bar, cards, and responsive list treatment. The sidebar's name and role come from the signed-in session. The Aegis page still serves server-rendered data and sends actions through the gateway; this visual alignment adds no Next.js or React dependency.

## Comparison checks for this change

Local browser checks covered sign-in, desktop and mobile layout, navigation through all six modules, agency and product edit prefill, and opening a guide, liquidation, and inventory detail. The details were read from the same local backend and database as the lists. Backend integration tests covered the operator's agency scope for guide and liquidation details. No comparison check wrote to the production database.

For the 21-view rollout, the Aegis compiler and policy check passed; 13 backend tests passed on disposable PostgreSQL 16; and the gateway HTTP smoke passed for API isolation, session cookie attributes, unauthenticated access, origin, CSRF, and payload limits. The new User and manual movement screens were not exercised in a browser because the connected browser could not attach to the local test server. They were covered through backend integration tests and compiled view checks.

For a functional comparison, use Agencies and Products for create/edit/status flows, Collections for payments, Guides and Liquidations for scoped reading, and Inventory for admin movement registration. User administration, operator assignment, and guide creation are deployed. Guide edit/state actions, liquidation writes, PDF delivery, and reports remain absent in Aegis. The redesigned CSS also exceeds Aegis's 4 KB critical CSS inline threshold on several views, so repeat transfer and paint measurements with the current build rather than reusing the earlier benchmark numbers.

| Area | Available in Aegis | Still pending |
|---|---|---|
| Agencies | Search, status filter, contact table, prefilled create/edit form, deactivate, reactivate, and soft delete with scoped writes, resource versions, and idempotency | Shareable detail URLs |
| Products | Table, status filter, detail, prefilled create/edit form, deactivate/reactivate, and soft delete with resource versions and idempotency | Shareable detail URLs |
| Collections | Partial payment form with amount validation, scope and version checks; amount, paid, and outstanding columns in the list; the input is the cumulative amount paid, as in Next.js | Shareable detail URLs and a collection-to-liquidation link |

The Aegis runtime restores server supplied input values on resume while preserving any text the user typed before resume completed. This applies to agency and product edit forms.

## Screen and workflow coverage

| Next.js screen | Next.js actions | Aegis view and current coverage | Remaining migration |
|---|---|---|---|
| `/login` | Sign in | `/dom/login`: sign in; a brief warehouse shutter transition runs automatically over `/dom/dashboard`; sign out from the main navigation | Durable shared sessions and recovery after host restart |
| `/` | Navigation cards for the main modules | `/dom/dashboard`: navigation plus scoped agency, guide, collection, and balance totals; signed-in name and role in the sidebar | Role-aware navigation for future admin-only views and deeper dashboard links |
| `/agencias` | Search, create, edit, deactivate, reactivate, delete | `/dom/agencies`: search, status filter, contact table and paging; detail, prefilled create/edit form, confirmation and lifecycle actions | Shareable detail URL |
| `/productos` | Search, create, edit, deactivate, reactivate, delete | `/dom/products`: search, status filter and paging; detail, prefilled create/edit form, confirmation and lifecycle actions | Shareable detail URL |
| `/guias` | List/filter, PDF download/print, open detail | `/dom/guides`: search, status filter, and paging, scoped by agency; Open leads to `/dom/catalog-detail` with guide fields and paged line items; New guide opens `/dom/guide-form` | PDF actions |
| `/guias/nueva` | Create guide with agency and product lines | `/dom/guide-form`: scoped agency, searchable product choices, repeatable lines, local draft totals, validation, and transactional guide plus stock movement creation | Compare the complete creation flow with Next.js; edit and PDF remain separate work |
| `/guias/[id]` | View/edit guide, annul/reactivate, PDF actions; line quantities, prices, agency percentages and totals | Scoped read-only detail with quantity, price, collection percentage, and line value in `/dom/catalog-detail` | Shareable detail URL, line reconciliation, state actions, PDF actions, and a full financial table |
| `/liquidaciones` | List, open detail, PDF actions | `/dom/liquidations`: search and paging, scoped by agency; Open leads to `/dom/catalog-detail` with liquidation fields and paged line items | PDF actions |
| `/liquidaciones/nueva` | Create liquidation for a guide, returns/prices/percentages and payment on account | No Aegis view | Eligible guide/details, server-calculated form, create transaction |
| `/liquidaciones/por-agencia` | Select agency, liquidate multiple eligible guides | No Aegis view | Agency/guide selection, per-guide form state, transactional result handling |
| `/liquidaciones/[id]` | Detail, linked guide and collection, amount/paid/pending summary, annul, PDF actions; detailed price/quantity/percentage columns | Scoped read-only detail with price, collection percentage, line total, amount/paid/pending summary, and scoped links to its guide and collection | Shareable detail URL, annulment with guide/stock effects, PDF actions, and a full financial table |
| `/cobranzas` | List, filter, register a partial or full payment by entering the cumulative amount paid; linked liquidation and amount/paid/pending columns | `/dom/collections`: search, status/sort filters, amount/paid/pending columns and paging; `/dom/collection-detail`: selected collection and `/dom/collection-payment`: partial or full payment | Shareable detail URL and linked liquidation |
| `/inventario` | Stock list; admin can add a manual movement | `/dom/inventory`: stock list with search and paging; Open leads to `/dom/catalog-detail`, where admins can register a movement | Shareable detail URL |
| `/inventario/[id]` | Movement history and edit allowed manual movements | Paged movement history and admin-only edit of manual movements with version checks | Shareable detail URL |
| `/usuarios` | Admin list, create/edit (including password and role), deactivate/reactivate | `/dom/users`, `/dom/user-form`, and `/dom/user-detail`: admin-only user create/edit, status changes, and explicit operator agency assignments | Shareable detail URL; username remains immutable after creation |
| `/reportes` | Report index | No Aegis view | Admin-only report navigation |
| `/reportes/dashboard-cobranza` | Collection dashboard | Aegis dashboard only has operational totals | Debt, aging, and guide trend aggregates/charts |
| `/reportes/[reporte]` | Fifteen report variants, filters, tables, charts, PDF downloads | No Aegis report view | Bounded server queries and fixed views for each variant; server PDF links |

The fifteen report variants in the dynamic Next.js route are: `cobranzas-por-periodo`, `guias-pendientes`, `guias-pendientes-liquidacion`, `resumen-guias`, `desempeno-agencias`, `deuda-pendiente`, `por-producto`, `agencias`, `resumen-periodo`, `kardex-inventario`, `ranking-agencias-venta`, `guias-por-vencer`, `distribucion`, `detalle-por-agencia`, and `top-agencias-productos`. The route includes date ranges, searches, agency status, a Kardex product selector, distribution product multiselection, tables/charts, and PDF export on selected variants. The collection dashboard also computes debt aging, overdue guides, monthly trends, and top debtors.

## Parity corrections and access risk

- The Aegis repository filters agency, guide, liquidation, and collection reads by `aegis_agency_access` for operators. The new additive migration backfills existing operators only when they have no assignments; it preserves deliberate subsets. New operators start with no agency access until an administrator assigns agencies in `/dom/user-detail`. Existing business records are unchanged.
- Payment history is absent from both versions. `cobranzas` stores cumulative paid and pending amounts; the Next.js form and Aegis form both set the cumulative amount paid. A payment ledger is a new product feature requiring its own model and migration, not a Next.js parity item.
- The Aegis generic record detail still compresses line values into one text field. It now shows more financial values and related guide and collection navigation, but a full table and PDF remain outstanding.
- Aegis sessions currently live in one host process's memory. A restart or a request sent to a different replica can lose the session, so a shared durable store is needed for a reliable multi-replica deployment.
- The Aegis frontend now compiles all 22 views in Spanish and English, defaults to Spanish, and keeps the selected language across navigation and guide drafts. The shared runtime serves both languages. Known server labels, statuses, and validation messages are localized; free-form business data stays verbatim. PDF entry points are still pending.
- Aegis compiles translated manifests for hand-written adapters but does not register aliases for those adapters in the host. SIDEC registers each `-es` view with the same server handler to avoid a login redirect loop. Aegis should register translated aliases automatically in a future sprint.

## Why some work takes longer in Aegis

- The new guide form uses repeatable product rows, searchable selectors, dependent prices and rate suggestions, and local draft totals. It keeps the 30-item collection and 16 KiB payload bounds. The backend validates all values again and creates the guide, detail lines, and inventory movements in one transaction. Liquidation forms still need their own business rules and stock effects.
- The current Aegis app allows `Text`, `Value`, `Field`, `Select`, `Action`, `Status`, and `Collection` components. The Next.js reports use richer tables, product multiselection, and charts. Aegis can present server aggregates, but report interactions and charts need view designs or additional configured components before parity can be claimed.
- The SIDEC backend already generates guide, liquidation, and selected report PDFs. The remaining Aegis work is an authenticated, object-scoped download/print path through its gateway and browser navigation. It does not require replacing the PDF templates.

## Security and measurement status

The deployed guide form is not yet a production benchmark. Typing quantity, price, or percentage updates a presentation-only total without a gateway request. Product search filters server-provided choices locally in a styled, keyboard-accessible list; selecting a product requests its server-provided price. Agency and rate selectors use styled popups when the browser supports `appearance: base-select`, with native picker fallback. Changing an agency refreshes permitted suggestions. The first 120 active products are offered initially, with an explicit server search for larger catalogs. Aegis protocol 0.7.1 is unchanged. Its optional forms runtime now performs integer-cent arithmetic, so the earlier Aegis no-client-computation claim no longer describes this build. The guide form downloads about 10.9 KiB of Brotli JavaScript, within the declared 11 KiB budget; `AEGIS-W003` still flags oversized linked CSS. Repeat the Next.js comparison using the same creation task and device.

The deployed backend disables FastAPI `/docs`, `/redoc`, and `/openapi.json` by default. The Aegis frontend returns 404 for `/api` and `/api/*`. Helm disables the backend's public HTTPRoute while retaining its internal Service for Aegis and the pinned Next.js comparison UI. On 30 November 2026, unauthenticated checks returned 404 for `/api/docs` and `/api/openapi.json` on both hostnames, 404 for `/api/agencias` on Aegis, and the expected 401 for `/api/agencias` on Next.js. Both Argo CD applications were `Synced` and `Healthy` on image tag `654037d`.

The Aegis host keeps the backend JWT in an HttpOnly session flow, but session state is still held in one process, and view signing keys are generated at startup. Multi-replica durability, a stable signing key from a managed secret, a real gateway authorization test suite, and an authenticated PDF download path remain open. The pinned Next.js comparison build still stores its JWT in `localStorage`; its risk remains while that site is in use. Disabling the public FastAPI route removes one route to the backend, but the Next.js comparison app still proxies its API, so closing docs in the backend itself is necessary.

The guide draft now rejects agency and product keys outside the server-provided choices, invented line keys, invalid draft dates and numeric values, and stale or future draft versions before mutating session state. A revoked agency falls back to the unselected form rather than leaving the view in an error state. These are SIDEC adapter checks; `guide.save` still rechecks agency scope, active products, dates, quantities, prices, and rates in the backend transaction. The public price is intentionally editable in both the guide form and the existing guide data model; enforcing the current catalog price would change that business rule and remains a product decision. Save events already have a 24-hour database replay claim; read-only draft events do not create claims, but their exact draft-version check rejects a stale repeat. The gateway already has an in-memory token bucket (30 requests burst, 10 per second), so 50 requests over ten seconds do not establish that rate limiting is absent. Agency and guide IDs remain sequential and must always be checked against object scope. The backend returns 404 for the `users` view under an operator account. HSTS is still 30 days, and role-specific gateway view denial, multi-replica rate-limit storage, and origin-bypass testing remain open.

The earlier performance figures were single warm-cache samples of unequal functionality. Repeat mobile cold-cache tests with matched pages and operations on the current build; record TTFB, first paint, data readiness, request count, compressed bytes, and server timings. The Aegis compiler still reports `AEGIS-W003` for first-paint CSS above 4 KiB on most views. Do not treat the earlier numbers as current measurements.

## Implementation order

1. Operator assignment management and a cautious backfill are deployed. Add durable shared sessions and shareable validated detail IDs. Keep the existing backend object checks for every new action.
2. Guide status filtering, collection totals, liquidation financial context, and related links are deployed. Add full financial tables and authenticated PDF download/print.
3. Guide creation is deployed. Add guide edit/annul/reactivate and liquidation creation/per-agency/annul flows using the existing SIDEC business rules and stock effects.
4. Admin-only inventory movement creation/editing and user management are deployed. Add the report index, collection dashboard, fifteen report variants, filters, charts, and PDF downloads.

Payment history can be planned separately after parity; neither comparison frontend offers it.

Each new write flow needs authorization, an object scope check, a version check, and one transaction for the business update and event result. No pending row in this map is implemented by the Aegis dashboard alone.
