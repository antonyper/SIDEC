# SIDEC comparison scripts

The pack drives the Spanish UI specified by PARITY §3–4. Use a disposable database loaded with the SIDEC demo seed and an ADMIN tester. The default origins are `https://sidec.tyc-iasolutions.com`, `https://sidecnext.tyc-iasolutions.com`, and `https://sidecastro.tyc-iasolutions.com`. Set `SIDEC_URL_LUXEL`, `SIDEC_URL_NEXT`, or `SIDEC_URL_ASTRO` to override an origin.

Set `SIDEC_TESTER_USER` and `SIDEC_TESTER_PASSWORD` in the environment before starting. Keep the values out of shell history, command arguments, configuration files, and artifacts. Measurement commands write to `results/<UTC>-<runner>/` unless you pass `--out`. Browser tests leave tagged demo records in the database. S1–S4 use `cmp-<runId>` in notes or observations. B8 in Luxel updates the seeded pending collection for G000008 by S/ 0.01, once per attempt. Payments update the cumulative amount on the existing record. Reset the demo database between campaigns.

## Prerequisites

- Node.js 22 or newer and npm.
- Chromium installed using the pinned Playwright package. Lighthouse controls the same Chromium tab through Puppeteer.
- k6 for load, curl for headers and Docker with Compose, OpenSSL, Git, and GNU command-line tools for local and build measurements. scc or cloc is optional.
- Read access to the pinned sources and the frontend images for code and local mode. Use `SIDEC_ASTRO_REF=feat/astro-comparison` when Astro lives on that ref and `frontend-astro/` is absent from HEAD.

Install from this directory.

```sh
npm install --no-package-lock
npx playwright install chromium
```

The package pins direct dependencies. The checkout excludes the npm lockfile, so use the install command above for METHOD §4. Use `npx playwright install --with-deps chromium` on Linux if host libraries are missing.

## Commands and outputs

Pass `--runner`, `--frameworks luxel,next,astro`, `--flows S1,S2,B1`, `--profiles mobile,desktop`, `--runs 15`, or `--out <directory>` as applicable. Set `SIDEC_RUNNER_REGION`, `SIDEC_RUNNER_NETWORK`, `SIDEC_LIMITS`, `SIDEC_COMMIT_LUXEL`, `SIDEC_COMMIT_ASTRO`, and the three `SIDEC_IMAGE_<FRAMEWORK>` values to match the actual deployment when publishing. The fallback commit lookup is the local source checkout and the Next pin. The per-suite status reports show failed invocations and the raw records show failed or unavailable samples.

| METHOD | Command | Typical duration and output |
|---|---|---|
| §1–2 Configuration and flows | `flows/{luxel,next,astro}.mjs` and `common.mjs` | Each flow drives the rendered UI. Primary flows are S1–S6 and secondary flows are B1–B10, in PARITY order. |
| §3.1 Lab | `npm run lab -- --runs 15` | Full matrix has up to 2,880 cold/warm attempts and can take several hours. Writes one `*.flow.json` and one `*.metrics.json` per attempted measurement with available data, plus `lab/summary.json` and `lab/RESULTS.md`. |
| §3.2 Load | `npm run load` | Up to about 47 minutes plus HAR recording. Writes `load/*.har`, `*.replay.json`, `verify-har.json`, `*.k6.json`, and status JSON. |
| §3.3 Axe and keyboard | `npm run a11y` | Allow tens of minutes for the full matrix. Writes `a11y/*.axe.json`, `axe-summary.json`, and `keyboard.json`. |
| §3.3 Headers and tokens | `npm run security` | Usually under two minutes. Writes `security/headers.json` and `security/token.json`. |
| §3.4 Lines, builds and assets | `npm run code` | Depends on Docker and image caches. Writes per-framework LOC/build text, `code/machine.txt` and `code/client-assets.json`. |
| §4 Reproduce | `npm run all -- --runs 15` | Runs the suites in the order above and writes `status-all.json`. |
| §5 Claims | `node lab/summarize.mjs --out <campaign>` | Rebuilds the claims table and summary from saved metrics only. |
| §6 Source access | `SIDEC_ASTRO_REF=feat/astro-comparison npm run code` | Uses local source refs. Set image metadata to the deployed versions for published results. |

`npm run selftest` exercises all dependency-free Node imports, the flow registry, quartiles and IQR overlap, a claims fixture, and HAR template/path checks. k6 entry points run in the k6 runtime.

### Lab

The runner alternates Luxel, Next.js and Astro for each flow, profile and repetition. A fresh browser profile covers each cold/warm pair. It authenticates via the UI, provisions two separate write fixtures where needed, clears the HTTP browser cache before cold navigation and leaves it intact for warm navigation. B1 is the login measurement. Its navigation is the login page and its timed click runs to the authenticated shell. That pair signs in twice, after resetting auth before the warm pass. A cold navigation can still hit the CDN cache.

Navigation metrics come from Lighthouse audits and its network request details. The extracted JSON gives TTFB, FCP, LCP, CLS, JavaScript transfer and decoded bytes, total transfer, and request count for the entry navigation. INP is the Lighthouse timespan result for the named click when Lighthouse supplies it. Requests from the entry and timed interaction carry the Cloudflare POP and cache status observed via CDP. Missing values are `null`. B2, B4, B10 and S5 can supply navigation-only metrics when the framework has a direct route. Times are stored as integer milliseconds. Quartiles use linear interpolation and retain any resulting fraction. The claims table uses the lower median as the winner where its IQR does not overlap another. Every pairwise outcome and median ratio is kept in JSON.

S2 uses a fresh two-line tagged guide to exercise the exact quantities. S3 uses a separate collection created by the S2 form, with annulment omitted during setup so the collection is still pending. Fixture setup and login are outside the measured step except B1. The stable seed guide numbers in PARITY checks assume the documented demo seed. S5 dashboard totals change with the database, so compare the displayed numbers across frameworks using the same frozen data.

### Load and local equal-limits mode

Record, compile and verify without starting k6.

```sh
node load/record-har.mjs --out results/review
node load/verify-har.mjs --compile --out results/review
node load/verify-har.mjs --out results/review
```

The capture is HAR 1.2 built from Playwright request and response events in memory. It keeps first-party requests, timing and response metadata. It redacts Authorization, Cookie, Set-Cookie and CSRF headers before serialization, omits response bodies and records login body fields as environment placeholders. POST bodies use allowlisted fields and encodings. The verifier compares recorded and replayed method/path sets per flow and per framework. It exits nonzero when a trace is incomplete. A native browser request that was canceled remains in the replay and expects a successful or redirect response.

Each k6 iteration replays the login, fixture provisioning and flow requests for S1, S2 and S5. Login uses the recorded UI request sequence and an isolated cookie jar. Luxel refreshes CSRF from view responses, Next reads the Bearer token from `POST /api/auth/login`, and Astro uses the session cookie set by the native login form action. The runner inserts new guide numbers, tags and live record IDs. It verifies a response’s status before consuming bindings. Each run ramps for two minutes, holds 20 VUs for five minutes, and ramps down for two minutes. Frameworks run serially with ten minutes of rest between them. k6 reports p50/p95/p99, errors, throughput and replay protocol errors. Thresholds are disabled.

Start the local stack with the three prebuilt images. Next’s image must have the Compose backend service URL baked into its build. The stack binds frontend ports to loopback and gives each frontend 0.5 CPU and 512 MiB. It generates credentials and service keys in the environment. `bench-up.sh` removes its uniquely named local stack and benchmark database when the supplied command ends.

```sh
export IMAGE_LUXEL=sidec-luxel:comparison
export IMAGE_NEXT=sidec-next:9a4dfc1
export IMAGE_ASTRO=sidec-astro:comparison
bash load/bench-up.sh bash -c '
  mkdir -p results/local/load
  bash load/docker-stats.sh results/local/load/docker-stats.csv &
  stats_pid=$!
  trap "kill $stats_pid 2>/dev/null || true" EXIT
  npm run load -- --out results/local
'
```

A Secure cookie may require HTTPS with some HTTP clients. If the local client refuses a session because of that attribute, use an HTTPS local origin with a trusted cert and set the frontend URL overrides. Keep the session settings from the images for comparability.

### Accessibility and security

Axe runs on each visited screen and modal after it renders. It reports violations by rule and impact and keeps the full results structure with sensitive markup redacted. Keyboard runs each S1–S3 interaction after fixture setup using Tab, Enter and native select keys. The report records focus order, computed outline or shadow, and where the flow stopped. Next’s pinned search picker emits non-focusable options. A keyboard failure there is a result.

The header script pipes a browser-derived cookie jar directly into curl. It publishes only the selected header names and values. For Next, curl sees the protected route’s document shell. The browser handles Next’s application authentication with the JWT in localStorage. Token inspection returns booleans and cookie names and attributes only.

### Code and build

The LOC script archives the chosen commits. It excludes lockfiles, tests and generated output from application code. Astro’s imported Luxel stylesheet and CSS under vendor directories are listed separately. The `wc -l` fallback is the archived-commit equivalent of `git ls-files -z | xargs -0 wc -l` after applying the same filters. It counts physical lines, including blanks and comments. Compare counts from the same tool.

Build timing uses Docker wall time with `--no-cache` on Linux/AMD64. Image sizes include Docker’s uncompressed size and the size of a gzip-compressed exported image tar. The latter is defined by the script’s export format and may differ from registry transfer sizes. The application’s server bundle, dependencies, and client asset directories are counted separately. The per-page probe reloads representative read-only pages with browser cache disabled and reports observed encoded response-body and decoded asset bytes by URL. Point it at the same images as the build report. The fixed-change timing in METHOD §3.4 is a separate exercise with a kept diff.

## Current coverage and verification

Luxel S1, S2, S5 and S6 report `not run` pending the selected-flow build. The S3 implementation requires the matching tagged S2 collection, so the default Luxel campaign reports the prerequisite as unavailable. Luxel S4 checks the tagged manual movement and stock deltas and records its S1/S2 dependency as unverified. The load runner does not start a framework while its S1/S2/S5 trace set is incomplete.

The ADMIN runs exercise the accessible UI and anonymous PDF refusal. Use a separate invocation with OPERADOR credentials in the same two variables to check the S4 and S5 restrictions. Run `npm run a11y -- --role operator --flows S4,S5` and use a separate output directory. PDF scope beyond anonymous access requires a tester with a known agency assignment and a shared test record. The two PDFs are verified for filename, PDF signature and digest. Identical output should be compared for the same record IDs on the same backend snapshot. A Next print action is checked through its PDF response.

The full data volumes can change over a campaign because the flows create records and pay collections. Keep that condition with the results. A fixture failure, selector mismatch, failed browser run or absent Lighthouse audit appears in the artifacts. The runner does not retry failed samples.

```sh
find . -type f \( -name '*.mjs' -o -name '*.js' \) -not -path './node_modules/*' -print0 | xargs -0 -n1 node --check
find . -type f -name '*.sh' -not -path './node_modules/*' -print0 | xargs -0 -n1 bash -n
npm run selftest
```
