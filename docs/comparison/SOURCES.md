# Sources of each frontend

All three are in IntiOps/SIDEC. Each result records the exact commit and image tag it measured.

## Luxel
`frontend/`, deployed by `.github/workflows/deploy.yml` as image `sidec-frontend:<short-sha>`. Packages
`@luxel-framework/*` 0.2.0-beta.2 from npm.

## Next.js
Commit `9a4dfc1a486f133e130ac3367e1a6df714464eaa`, `frontend/` (UI from `d6aefda` with patched dependencies). Built by
`.github/workflows/next-comparison.yml` as the immutable image `sidec-frontend-next:9a4dfc1`. Never changed for this
comparison.

## Astro
`frontend-astro/`, built by `.github/workflows/astro-comparison.yml` as image `sidec-frontend-astro:<short-sha>`.
Design choices to challenge: `frontend-astro/DECISIONS.md`.

## Backend and data
`backend/` (FastAPI), one deployment shared by the three; demo seed from `backend/app/services/seed_service.py`.
