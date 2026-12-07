# SIDEC functional parity: pinned Next.js vs Luxel (baseline for the Astro build and for the measurements)

Status: owner decisions applied 2026-12-07 10:40Z (D2 = b, focused on the selected flows below; D1, D3-D16 and D-VIS a accepted). Sources: the full feature inventories in `inventory/next-9a4dfc1.md` and
`inventory/luxel-main.md` (every claim has a file:line citation there), Luxel screens captured from a local
stack, and live checks on that stack.

| | Next.js | Luxel |
|---|---|---|
| Source | IntiOps/SIDEC commit `9a4dfc1`, `frontend/` (18 pages). Image `sidec-frontend-next:9a4dfc1`. **Unchanged.** | IntiOps/SIDEC `main` `frontend/` (22 views), upgraded to 0.2.0-beta.2 in PR #24 (no feature change; it fixes opening details) |
| API | Plain REST, JWT Bearer (`/api/*` rewrite to sidec-backend) | Delegated `/aegis/v1` read models and events on the same backend and database |
| Session | JWT in `localStorage` (`sidec_token`) | Opaque `__Host-luxel_session` cookie (HttpOnly, Secure, SameSite=Strict); JWT held server-side only |

Legend: ✅ present · ➖ absent · ≈ present with a difference (see the D-id). **Shared** = both have it. Astro builds the
shared rows now. Rows with a D-id wait for the owner's decision (Astro's provisional choice is given).
**Rows that belong to a selected flow (section 4: guide edit/annul/reactivate, liquidación nueva/annul, collection
dashboard, guide and liquidación PDFs) are now built in Luxel and Astro; section 4 overrides their "not built".**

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
| D2 | Next-only features: liquidación nueva/por agencia/anular, guide edit/annul/reactivate, PDFs, reports | a) leave out; b) build in Astro and Luxel | **Owner: b, focused.** Only the selected flows (section 4) are built in Luxel and Astro. Other Next-only features stay Next-only and are not timed. |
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

## 3. Shared basic flows (secondary measurements)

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

## 4. The ten heavy flows (owner, COORD 16:55Z)

These ten flows are the parity set, the measurement set and the external review's flow list. They run the same steps on
Luxel, Next.js and Astro, and all three pass them (local builds, 2026-12-07). They replace the earlier selected flows S1–S6
and the secondary flows B1–B10 for measurement; section 3 stays as the record of the shared basic features.

| ID | Flow | Steps (ADMIN, Spanish UI; created values tagged `cmp-<run>`) | Why it is heavy |
|---|---|---|---|
| F1 | S5 Dashboard de cobranza | Reportes → the dashboard. Check the 4 KPIs ("Estimado 50% total", "Deuda por cobrar", "Guías vencidas (30 días)", "Estimado 50% guías vencidas"), the bars "Estimado 50% por mes" and "Estimado por estado de guía" (amount and %), the table "Estimado por agencia", at most 10 bars in "Top 10 agencias con más deuda", and the pager (months and agencies, 20 per page). OPERADOR: no dashboard data. | Heaviest read: two report endpoints, aggregation by month, state, agency and debtor, four charts and a table |
| F2 | S1a Nueva guía | Guías → "Nueva guía": the suggested number is editable and the date is today in Lima. Agencia Miraflores. Line 1 El Comercio (price prefilled 3.50) qty 10, % 20; "+ Añadir producto"; line 2 Gestión (4.00) qty 5, % 30. Line totals 7.00 and 6.00, total 13.00. "Crear guía" → detail, "En venta", two lines. | Longest form: repeatable lines, server-prefilled prices, live totals, server validation |
| F3 | S1b Editar guía | On the F2-style guide: "Editar" → line 1 qty 8, add Perú21 qty 2, % 25 → "Guardar cambios" → three lines, line 1 at 8. The kardex shows the reconciliation (Devolución 10, Salida guía 8, "Ajuste por edición de guía"). Then a duplicate number (G000011) is refused with the backend message and the draft is kept. | Line reconciliation by `detalle_guia_id`, stock adjustments, server error round-trip keeping the draft |
| F4 | S1c Anular + reactivar guía | Guide detail → "Anular" → confirmation → "Anular guía": "Anulada", no "Editar", the kardex shows the return of 10 ("Guía anulada"). Then "Reactivar" → "Reactivar guía": "En venta", the kardex shows a new dispatch of 10 ("Guía reactivada"). | Two state transitions, each moving stock, with confirmation screens |
| F5 | S2a Nueva liquidación | From the "En venta" guide → "Liquidar": returns 3 and 0; line 2 % cobro 30 → 35 (precio a liquidar 1.40); total S/ 11.90; observación; pago a cuenta 1.00 → "Crear liquidación" → detail "Liquidado" with a "Pendiente" collection; the kardex shows Devolución 3. | Per-line money math (returns, sold, % cobro, price), implicit collection, guide state recalculated, stock effect |
| F6 | S2b Liquidación: detalle + anular | Liquidaciones → search the guide number → "Abrir": the Cobranza block shows Monto total S/ 11.90, A cuenta S/ 1.00, Saldo pendiente S/ 10.90. "Anular" → confirmation → "Anular liquidación" → "Anulada" (its collection too). | Detail joining liquidation, guide and collection; annulment cascading to collection, guide state and stock |
| F7 | S3 Cobranza parcial hasta COBRADO | Cobranzas → Estado "Pendiente", "Agencia o guía" = the guide → "Aplicar filtros" → "Abrir" → "Registrar pago". Refused in the form status: above the total and negative ("El importe pagado debe estar entre cero y el total de la cobranza."), 3 decimals ("Usa como máximo dos decimales."). Total paid = previous + 10.00 → still "Pendiente"; then the full amount → "Cobrado". | Money validation (range, decimals) with exact messages, cumulative amount, state change |
| F8 | S4a Kardex del producto | Inventario → El Comercio → "Abrir": the kardex lists the guide dispatch (Salida guía 10) and the liquidation return (Devolución 3), and the Inventario stock equals the stock before the fixtures − 10 + 3. | Derived stock (never stored), long paged movement list with localized kinds |
| F9 | S4b Movimiento manual ADMIN: crear + editar | Kardex → "Registrar movimiento manual": Tipo "Stock recibido" (INGRESO), Cantidad 50, Notas tag → "Guardar movimiento": stock +50. "Editar" on that movement → 40 → stock = before + 40. OPERADOR: no create or edit control. | Role rule (ADMIN only), edit of an existing movement, stock recomputed |
| F10 | Login → guías con búsqueda → detalle | /login → Usuario, Contraseña → "Iniciar sesión" → shell. Guías → "Buscar por código o nombre" = G000011 → "Buscar" → "Abrir" → "Guía G000011" with its lines. | Session creation plus a list with a server search and a detail: the path every user takes first |

S6 PDF is excluded by the owner's decision (all three offer "Descargar PDF"; it is not timed).
Fixtures: F3, F4 and F5 start from a tagged two-line guide created as in F2; F6, F7 and F8 also from its liquidation created as in F5.
The driver is `scripts/flows/luxel.mjs` (`flows.F1`–`flows.F10`); `next.mjs` and `astro.mjs` export the same functions.
