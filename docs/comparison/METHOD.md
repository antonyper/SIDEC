# SIDEC three-frontend comparison: method

Draft 2026-12-07. This file goes into `docs/comparison/METHOD.md` in IntiOps/SIDEC and will be published with the results.
It contains no secrets and no internal hosts. The only targets are the three public URLs.

## 1. What is compared

One application (SIDEC: distribution and consignment of publications) with one FastAPI backend and one PostgreSQL
database (the demo seed), and three frontends:

| Label | URL | Framework | Source |
|---|---|---|---|
| Luxel | https://sidec.tyc-iasolutions.com | Luxel 0.2.0-beta.2 | IntiOps/SIDEC `frontend/` at the commit recorded in each result |
| Next.js | https://sidecnext.tyc-iasolutions.com | Next.js 16 (pinned) | IntiOps/SIDEC commit `9a4dfc1`, `frontend/`; image `sidec-frontend-next:9a4dfc1` |
| Astro | https://sidecastro.tyc-iasolutions.com | Astro 7.4 (SSR, Node adapter) | IntiOps/SIDEC `frontend-astro/` at the commit recorded in each result |

The three frontends share the backend Service, the database, the Cloudflare tunnel, the Envoy gateway and the same
container limits (CPU request 50m, limit 500m; memory request 128Mi, limit 512Mi; one replica).

**Functional parity.** Only flows that all three implement identically are measured. The feature matrix is
[PARITY.md](PARITY.md). Features that exist in only one or two frontends (for example Next.js reports and PDFs, or
Luxel's stale-write protection) are listed as features and never timed.

**Known differences that are conditions of every number:**
- Visual design: Luxel and Astro share one stylesheet and markup. The pinned Next.js keeps its own design (same palette,
  table layout). Page weight and paint times include that difference.
- API: Next.js and Astro call the backend's REST API. Luxel calls the backend's delegated `/aegis/v1` read models on the
  same database.
- Token handling: Next.js keeps the JWT in `localStorage` and calls `/api` from the browser. Astro keeps the JWT in an
  HttpOnly cookie and renders on the server. Luxel keeps an opaque HttpOnly session cookie and the JWT stays server-side.
- Data volume: the demo seed fits on one page in all three (pagination at 20 does not trigger).

## 2. Flows (all as an ADMIN tester, Spanish UI)

The ten heavy flows F1–F10 in [PARITY.md](PARITY.md) §4 (owner, COORD 16:55Z), the same ten on all three frontends:
F1 collection dashboard; F2 new guide; F3 edit guide; F4 annul and reactivate a guide; F5 new liquidation; F6 liquidation
detail and annulment; F7 partial collection payment up to COBRADO; F8 product kardex; F9 ADMIN manual movement create and
edit; F10 login, guide search and guide detail. S6 PDF is excluded. Nothing else is timed.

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

The steps are one implementation in `scripts/flows/luxel.mjs`, shared by `next.mjs` and `astro.mjs`, driving the real UI of each frontend.

## 3. Measurements

Every result row records: date and time (UTC), runner location and network, Cloudflare POP (`cf-ray` suffix),
browser and version, device profile, throttling, cold or warm, number of runs, the frontend source commit and image tag,
and the raw-data path. The reported statistic is the **median with the interquartile range**, plus min and max. No
outlier is removed unless the raw file shows the run failed. A failed run is reported as failed and not retried away.

### 3.1 Page load and interaction (lab)
- Tool: Lighthouse user flows (navigation + timespan) driven by Puppeteer, `scripts/lab/run-lighthouse.mjs`.
- Profiles: Lighthouse mobile (simulated throttling: 150 ms RTT, 1.6 Mbps, 4x CPU) and desktop. Both reported.
- Cold: new browser profile and empty cache per run. Warm: the same navigation repeated in the same profile.
- Metrics: TTFB, FCP, LCP, CLS, INP (timespan on a defined interaction per flow), JavaScript bytes (transfer and
  decoded, from the network log), total transfer bytes, request count.
- Runs: 15 per framework × flow × profile × cache state, interleaved in rotation (L, N, A, L, N, A…) so that
  network and backend drift hit all three equally.
- Synthetic lab numbers are not field data. They are labelled as lab.

### 3.2 Server load (k6)
- Tool: k6, `scripts/load/k6-<framework>.js`. Each script replays the HTTP requests that a real browser makes for
  F2, F5 and F1 in that framework, recorded from a HAR and checked against it (`scripts/load/verify-har.mjs`).
- Load profile: ramp 0→20 virtual users over 2 min, hold 5 min, ramp down. One framework at a time, never in parallel
  (the backend is shared). Ten minutes of rest between frameworks.
- Metrics: request latency p50/p95/p99, error rate, throughput. Container CPU and memory come from the cluster
  metrics for our own run only. External reviewers see latency and errors only, unless they run the local mode.
- Local mode (equal limits, no Cloudflare): `scripts/load/compose.bench.yml` runs the three images with
  `--cpus 0.5 --memory 512m` plus the backend and a seeded database, and samples `docker stats` every second. It needs the
  three images, which require access to the sources (see §6).

### 3.3 Accessibility, keyboard, security, token handling
- axe-core 4.x via Playwright on every screen of F1–F10 (`scripts/a11y/axe.mjs`). Reports the count of violations by
  impact and rule. No manual triage is hidden.
- Keyboard: `scripts/a11y/keyboard.mjs` checks that each flow can be finished with the keyboard alone (Tab, Shift+Tab,
  Enter, Space), that the focus is always visible, and the order of the main controls.
- Security headers: `scripts/security/headers.sh` (curl). CSP, HSTS, X-Frame-Options or frame-ancestors, nosniff,
  Referrer-Policy, Permissions-Policy, and session cookie attributes after login.
- Token handling: `scripts/security/token.mjs` logs in with Playwright and reports whether the JWT is readable from page
  JavaScript (`localStorage`, `sessionStorage`, `document.cookie`), and which cookies are HttpOnly, Secure and SameSite.

### 3.4 Code and build
- Lines of code: `scc` over each frontend source at its recorded commit, application code only (lockfiles, generated
  files and vendored CSS listed separately), `scripts/code/loc.sh`.
- Build size: image size (compressed and uncompressed), client assets shipped (sum and per page), server bundle size,
  build time on a stated machine, `scripts/code/build-size.sh`.
- Time to change a screen: a fixed change (add the "Dirección" column to the agencies list and to its detail) done
  in each framework from a clean checkout by the same person or agent, timed from first edit to passing checks, with
  the diff kept. Our timings are a baseline with n=1 per framework. That is not statistically meaningful, and we say so.

## 4. How to reproduce
1. Get a tester account (see [ACCESS.md](ACCESS.md)). The password is never in this repository.
2. `cd docs/comparison/scripts && npm ci`.
3. `SIDEC_TESTER_USER=… SIDEC_TESTER_PASSWORD=… npm run all -- --runs 15`. Results go to `results/<UTC-date>-<runner>/`
   as raw JSON plus a generated summary.
4. Compare with our baseline in `results/`. If your numbers differ, publish them with your conditions.

Writes: F2–F9 and their fixtures create guides, liquidations, payments and movements in the shared demo database. Every write uses a unique
suffix `cmp-<run-id>`. The data is reset to the demo seed between measurement campaigns, never during one.

## 5. Claims policy
- Every published number links to its raw data, script and conditions.
- Ties and losses are published with the same prominence as wins.
- Differences within the IQR overlap of the compared frameworks are reported as ties.
- No rounding in favour of any framework: values keep the precision of the tool (ms as integers, bytes exact). Ratios
  are computed from medians and shown with two significant digits.
- Until the external reviewer signs off, every number is marked "measured by us, external validation pending".

## 6. Open points (owner)
- The SIDEC repository is private. Anyone can rerun the public-URL measurements (§3.1, §3.3) with a tester account.
  The code and build measurements and the local load mode (§3.2 local, §3.4) need the sources: publish a mirror of the
  three frontends or give the reviewer read access.
- Cloudflare in front of all three adds the same edge, but cache rules for static assets may differ by response headers.
  The raw data records `cf-cache-status` for every request.
