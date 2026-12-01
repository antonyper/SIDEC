# SIDEC Luxel frontend

- This directory is the only deployed frontend. It runs Luxel on port 3000.
- Keep generated files (`assets/`, `manifests/`, `pages/`, `.luxel/`, `luxel.config.json`) out of version control. Run `npm run build` to regenerate them.
- The vendored Luxel packages under `vendor/luxel/` are pinned to the commit in `vendor/luxel/REVISION`. Update them together and rerun the build and browser smoke checks.
- Keep backend business authorization and object scope checks in place. Luxel contract policies describe the UI events; the hand-written bindings still call the SIDEC backend for those checks.
- The PostgreSQL database belongs to the backend. Frontend changes must not reset or recreate it.
