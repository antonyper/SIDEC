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

Primary: the six selected flows S1-S6 in [PARITY.md](PARITY.md) §4, which have identical function in all three
(guide create, edit, annul and reactivate; liquidation create and annul; partial collection payment; inventory movements;
collection dashboard; guide and liquidation PDFs). Secondary: the shared basic flows in PARITY.md §3 (lists, simple CRUD).
The exact steps per framework are in `scripts/flows/<framework>.mjs`, one implementation per framework driving the real UI.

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
  S1, S2 and S5 in that framework, recorded from a HAR and checked against it (`scripts/load/verify-har.mjs`).
- Load profile: ramp 0→20 virtual users over 2 min, hold 5 min, ramp down. One framework at a time, never in parallel
  (the backend is shared). Ten minutes of rest between frameworks.
- Metrics: request latency p50/p95/p99, error rate, throughput. Container CPU and memory come from the cluster
  metrics for our own run only. External reviewers see latency and errors only, unless they run the local mode.
- Local mode (equal limits, no Cloudflare): `scripts/load/compose.bench.yml` runs the three images with
  `--cpus 0.5 --memory 512m` plus the backend and a seeded database, and samples `docker stats` every second. It needs the
  three images, which require access to the sources (see §6).

### 3.3 Accessibility, keyboard, security, token handling
- axe-core 4.x via Playwright on every screen of S1–S6 and the secondary flows (`scripts/a11y/axe.mjs`). Reports the count of violations by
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

Writes: S1, S2, S3 and S4 create guides, liquidations, payments and movements in the shared demo database. Every write uses a unique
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
