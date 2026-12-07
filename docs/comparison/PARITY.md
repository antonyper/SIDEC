# SIDEC functional parity: pinned Next.js vs Luxel (baseline for the Astro build and for the measurements)

Status: draft for the owner, 2026-12-07. Sources: the full feature inventories in `inventory/next-9a4dfc1.md` and
`inventory/luxel-main.md` (every claim has a file:line citation there), Luxel screens captured from a local
stack, and live checks on that stack.

| | Next.js | Luxel |
|---|---|---|
| Source | IntiOps/SIDEC commit `9a4dfc1`, `frontend/` (18 pages). Image `sidec-frontend-next:9a4dfc1`. **Unchanged.** | IntiOps/SIDEC `main` `frontend/` (22 views), upgraded to 0.2.0-beta.2 in PR #24 (no feature change; it fixes opening details) |
| API | Plain REST, JWT Bearer (`/api/*` rewrite to sidec-backend) | Delegated `/aegis/v1` read models and events on the same backend and database |
| Session | JWT in `localStorage` (`sidec_token`) | Opaque `__Host-luxel_session` cookie (HttpOnly, Secure, SameSite=Strict); JWT held server-side only |

Legend: ✅ present · ➖ absent · ≈ present with a difference (see the D-id). **Shared** = both have it. Astro builds the
shared rows now. Rows with a D-id wait for the owner's decision (Astro's provisional choice is given).

## 1. Matrix

### Shell, session, cross-cutting

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| Login: username + password, error, an authenticated user is sent to home | ✅ | ✅ | ✅ | ✅ built |
| Login error text | backend message or "No se pudo iniciar sesión." | "No se pudo iniciar sesión. Revisa tus credenciales." | ≈ D9 | Luxel text |
| Logout | client-only (token dropped) | revokes the server session | ≈ | clears the HttpOnly cookie (JWT stays valid until expiry, as in Next.js) |
| Sidebar: home, Agencias, Cobranzas, Productos, Guías, Liquidaciones, Inventario | ✅ (order: Inicio, Guías, Liquidaciones, Cobranzas, Inventario, Agencias, Productos) | ✅ (order: Resumen, Agencias, Cobranzas, Productos, Guías, Liquidaciones, Inventario) | ≈ D1 | Luxel order |
| Usuarios in the nav for ADMIN only | ✅ (every page) | ≈ (only inside the user views; reached from the dashboard link) | ≈ D1 | always shown to ADMIN |
| Reportes in the nav (ADMIN) | ✅ | ➖ | ➖ D2 | not built |
| Language switch es/en | ➖ (Spanish only) | ✅ | ➖ D3 | Spanish only |
| Name + role in the sidebar | ✅ | ✅ | ✅ | ✅ built |
| Mobile: logout reachable | ➖ (hidden < 900px) | ✅ | ≈ | Luxel |
| Session expiry: 401 sends to login | ✅ (event `sidec:auth-expired`) | ✅ | ✅ | ✅ built |
| Money format | `S/ 1234.50` (toFixed, no grouping) | `S/ 1,234.50` (Intl es-PE) | ≈ D10 | Luxel |
| Dates | raw ISO `YYYY-MM-DD` | raw ISO | ✅ | ISO |
| Server page guard for ADMIN-only pages | ➖ (OPERADOR can open `/usuarios`, `/reportes`; only the API refuses) | ✅ | ≈ | ✅ server-side 403 |
| Operator agency scope (operators see only assigned agencies) | ➖ (REST API not scoped) | ✅ (`aegis_agency_access`) | ➖ D4 | follows its API (REST): not scoped |
| Stale-write refusal (versions) | ➖ | ✅ (STATE_CONFLICT) | ➖ D5 | not built (the REST API has no versions) |
| Idempotent writes by event id | ➖ | ✅ | ➖ D5 | not built |

### Dashboard (home)

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| Home content | 7 navigation cards, no data | KPIs: balance to collect, pending collections, agencies, guides, collections; flow cards; admin "Gestionar usuarios" | ≈ D6 | pending D6 (placeholder heading) |
| Entry "shutter" animation after login | ➖ | ✅ | ➖ D6 | not built |

### Agencias

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| List: código, nombre, propietario, agente, teléfono, estado | ✅ table | ✅ table, cards < 57rem | ✅ | build |
| Search by name (server) | ✅ name | ✅ name, code, owner, agent | ≈ D7 | Luxel fields |
| Status filter (todos / activo / inactivo) | ✅ | ✅ | ✅ | build |
| Pagination | ➖ (all rows) | ✅ 20 per page | ≈ D8 | Luxel (20) |
| Detail page with facts and the agency's collections | ➖ | ✅ | ➖ D11 | build detail facts (needed for actions in Luxel's layout); collections list pending D11 |
| Create | ✅ | ✅ | ✅ | build |
| Edit (prefilled) | ✅ (bug: address always sent empty) | ✅ | ✅ (Next bug noted, not fixed) | build (correct prefill) |
| Deactivate / reactivate with confirmation | ✅ dialog | ✅ confirm view | ✅ | build (confirm page) |
| Delete (soft) with confirmation | ✅ | ✅ (refused with active guides) | ✅ | build |
| "Ver reporte" link | ✅ ADMIN | ➖ | ➖ D2 | not built |

### Productos

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| List: código, nombre, categoría, precio, estado | ✅ | ✅ | ✅ | build |
| Search (server) | ✅ name or category | ✅ code, name, category | ≈ D7 | Luxel fields |
| Status filter | ✅ | ✅ | ✅ | build |
| Pagination | ➖ | ✅ 20 | ≈ D8 | Luxel |
| Detail page | ➖ | ✅ | ≈ D11 | build |
| Create / edit (name, category, price) | ✅ | ✅ | ✅ | build |
| Deactivate / reactivate / delete with confirmation | ✅ | ✅ | ✅ | build |

### Guías

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| List: número, fecha, agencia, estado (+ number of lines in Next) | ✅ | ✅ | ✅ | build |
| Search number/agency | ✅ client-side as you type | ✅ server, on submit | ≈ D12 | server GET |
| Status filter (5 states) | ✅ | ✅ | ✅ | build |
| Pagination | ➖ | ✅ 20 | ≈ D8 | Luxel |
| Open detail: fields + lines (product, qty, price, % cobro, value) | ✅ | ✅ (lines compressed into one text line) | ≈ D13 | build (Luxel layout) |
| "Liquidado en" links per line | ✅ | ➖ | ➖ | not built |
| Edit guide / annul / reactivate | ✅ | ➖ | ➖ D2 | not built |
| Guide PDF download / print | ✅ | ➖ | ➖ D2 | not built |
| **Nueva guía**: suggested number (editable), date today, agency, lines (product, qty, price prefilled from product, % cobro), line totals, total, notes, create, then detail | ✅ | ✅ | ✅ | build |
| Agency picker | searchable combobox (active agencies) | native select (active, scoped, max 512) + "Actualizar tasas" | ≈ D14 | native select (no JS needed) |
| Product picker | searchable combobox | select + "Buscar productos" server filter (120 shown) | ≈ D14 | select + server filter (Luxel) |
| Default % cobro | empty (required) | 20 % + suggested rates per agency | ≈ D14 | Luxel |
| Max lines | unlimited | 30 | ≈ D14 | 30 |
| Live totals while typing | ✅ (React) | ✅ (forms runtime) | ✅ | small script; no-JS fallback recalculates on submit |

### Liquidaciones

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| List: fecha, guía, estado | ✅ (guía shown as id, plus observación) | ✅ (guía number, agency) | ≈ | Luxel columns |
| Search | ➖ | ✅ | ≈ D12 | Luxel |
| Detail: fields, amount/paid/pending, lines, links to guide and collection | ✅ (full table) | ✅ (compressed lines) | ≈ D13 | Luxel layout |
| **Nueva liquidación** (returns, % cobro, price, pago a cuenta) | ✅ | ➖ | ➖ D2 | not built |
| Liquidar por agencia (batch) | ✅ | ➖ | ➖ D2 | not built |
| Annul liquidation | ✅ | ➖ | ➖ D2 | not built |
| Liquidation PDF / print | ✅ | ➖ | ➖ D2 | not built |

### Cobranzas

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| List: (liquidación / guía), agencia, monto, pagado, pendiente, estado | ✅ (liquidación link) | ✅ (guía number) | ≈ | Luxel columns |
| Status filter | ✅ client-side | ✅ server | ✅ | build |
| Search, sort, pagination | ➖ | ✅ | ≈ D8/D12 | Luxel |
| Total KPI | "Deuda pendiente total": all non-annulled rows, ignores the filter | "Pendiente en resultados": PENDIENTE rows of the filtered set | ≈ D15 | pending D15 |
| Register payment (cumulative amount paid, 0..monto) | ✅ modal | ✅ page | ✅ | build (page) |
| Mark as collected (one click) | ➖ | ✅ | ➖ D16 | not built |
| Collection detail page | ➖ | ✅ | ≈ D11 | build (needed for the payment page in Luxel's layout) |

### Inventario

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| Stock list (código, producto, stock) + search | ✅ (client-side, name only) | ✅ (server, code/name, + category, status) | ≈ D12 | Luxel |
| Movement history per product | ✅ table | ✅ entries, paged 20 | ✅ | build |
| ADMIN: register manual movement (INGRESO / STOCK_INICIAL, qty, date, notes) | ✅ (button shown to every role; API refuses OPERADOR) | ✅ (ADMIN only) | ✅ | build (ADMIN only) |
| ADMIN: edit a manual movement | ✅ | ✅ | ✅ | build |

### Usuarios (ADMIN)

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| List: nombre, usuario, rol, estado | ✅ | ✅ (+ search, pagination) | ✅ | build |
| Create (nombre, usuario, contraseña, rol) | ✅ | ✅ | ✅ | build |
| Edit (username fixed; password optional) | ✅ | ✅ | ✅ | build |
| Activate / deactivate | ✅ with confirmation | ✅ immediate | ≈ | Luxel (immediate) |
| Operator agency assignment | ➖ | ✅ | ➖ D4 | not built |

### Reports and PDFs

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| Report index, collection dashboard, 15 report variants, charts | ✅ | ➖ | ➖ D2 | not built |
| Report PDFs (4) | ✅ | ➖ | ➖ D2 | not built |

### Error and empty states

| Feature | Next.js | Luxel | Shared | Astro |
|---|---|---|---|---|
| Backend business errors shown in Spanish | ✅ (raw backend message) | ✅ (translated catalogue) | ≈ | backend message |
| Validation errors per field | ≈ banner | ✅ per field | ≈ | per field (Astro Actions) |
| Empty-list message | ✅ | ➖ (empty table) | ≈ | Luxel (empty table) |
| Network or backend down | ✅ fallback text | ✅ generic error | ✅ | generic error |

## 2. Differences for the owner (Next.js is never changed)

| ID | Difference | Options | Recommendation |
|---|---|---|---|
| D1 | Nav order and where Usuarios appears | a) Luxel order, b) Next order | **a**. The visual reference is Luxel. Order does not affect measurements. |
| D2 | Next-only features: liquidación nueva/por agencia/anular, guide edit/annul/reactivate, PDFs, reports | a) leave out of Astro and out of the measurements; b) build in Astro and Luxel first | **a** for this comparison. They are not in Luxel, so a three-way measurement is impossible. Listed as "Next.js only" in the pack. |
| D3 | Luxel language switch (es/en) | a) Spanish only in Astro; b) add es/en to Astro | **a**. Next is Spanish only. Measurements use Spanish. |
| D4 | Operator agency scope + assignment UI (Luxel only, via its API) | a) measure as ADMIN only; b) add scope to the REST API | **a**. Data visibility for OPERADOR differs by API. All measured flows run as ADMIN; the pack states the difference. |
| D5 | Stale-write refusal and idempotency (Luxel only) | a) record as a Luxel feature (security/robustness column), not as a functional flow | **a** |
| D6 | Home: Next nav cards vs Luxel KPIs and shutter | a) Astro = Luxel KPIs (from REST: sums over `/cobranzas`, `/agencias`, `/guias`); b) Astro = Next cards; c) exclude home from measurements | **a + c**. Same look as Luxel; home is not a measured flow because Next shows different content. |
| D7 | Search fields differ slightly | Astro follows its API (REST `nombre` / `buscar`) | Accept. Searches are not measured with differing terms. |
| D8 | Pagination: Luxel 20 per page, Next all rows | a) Astro 20 per page; b) all rows | **a**. With the demo seed (6 agencies, 6 products, 12 guides) both show everything on one page, so measured payloads are equal. State it in METHOD. |
| D9, D10 | Login error text; money grouping | Luxel text and Intl es-PE | Accept (Luxel is the reference). |
| D11 | Detail pages (agency, product, collection) exist only in Luxel | Astro builds them to keep Luxel's layout and flow | Accept. Measured flows start from lists, which all three have. |
| D12 | Client-side vs server-side search | Astro server-side GET | Accept. Not a measured interaction. |
| D13 | Guide/liquidation detail lines: Next full table, Luxel one text line per entry | Astro = Luxel | Accept. |
| D14 | Guide form pickers, default rate, 30-line cap | Astro = Luxel | Accept. The measured guide-create flow uses 1 agency + 2 lines; all three can do it. |
| D15 | Collections total KPI computes different things | a) Astro = Luxel definition; b) Next definition | **a**. KPI not measured. Recorded as a functional difference. |
| D16 | "Mark as collected" one-click (Luxel only) | a) leave out of Astro | **a**. Payment via the cumulative-amount form is shared and measured. |
| D-VIS | **Visual design cannot be identical across the three**: the pinned Next.js has its own layout (tables, 18px Arial, green palette) and Luxel restyled the screens (cards, panels) with the same palette | a) Astro = Luxel design (brief); state in the pack that Next differs visually; b) Astro = Next design | **a**, and every timing claim names the design difference as a condition. "Keep the visual design identical" holds for Luxel and Astro only, unless Next changes, which the owner has ruled out. |

## 3. Flows that all three do identically (the only ones measured)

All as ADMIN, on the demo seed, in Spanish:

1. Login → home rendered (home content differs, D6: time to the authenticated shell, not to the content).
2. Agencies list (6 rows, one page).
3. Agency create → back in the list or detail (no-op difference: Next returns to the list, Luxel and Astro to the detail).
4. Products list.
5. Guides list → open one guide detail.
6. Guide create (1 agency, 2 lines) → guide detail.
7. Liquidations list → open one liquidation detail.
8. Collections list → register a payment (cumulative amount).
9. Inventory list → one product's movements.
10. Users list (ADMIN).

Excluded from three-way measurement: everything marked ➖ in the Shared column. Next-only and Luxel-only features are
reported as feature counts, not timings.
