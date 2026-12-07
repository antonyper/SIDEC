# SIDEC three-frontend comparison pack

One application, one backend, one database, three frontends: Luxel, Next.js and Astro. This pack lets an external
reviewer check our comparison, or replace it with their own.

| Frontend | URL | Source |
|---|---|---|
| Luxel 0.2.0-beta.2 | https://sidec.tyc-iasolutions.com | [SOURCES.md](SOURCES.md#luxel) |
| Next.js 16 (pinned) | https://sidecnext.tyc-iasolutions.com | [SOURCES.md](SOURCES.md#nextjs) |
| Astro 7.4 | https://sidecastro.tyc-iasolutions.com | [SOURCES.md](SOURCES.md#astro) |

- [PARITY.md](PARITY.md): which features each frontend has. Only the shared flows are measured.
- [METHOD.md](METHOD.md): what is measured, how, and under which conditions.
- [ACCESS.md](ACCESS.md): how a tester gets an account.
- [TOKENS.md](TOKENS.md): how each frontend handles the session token.
- [EXTERNAL-REVIEW-PROMPT.md](EXTERNAL-REVIEW-PROMPT.md): the brief for the external analyst (English and Spanish; draft for owner review).
- `scripts/`: the reproducible measurement scripts. `results/`: raw data and summaries, one folder per campaign.

Our own measured run is included as a **baseline for the reviewer to verify, with its conditions**. It is not the
verdict. Until the external review is done, every number is "measured by us, external validation pending".
