# SIDEC Aegis frontend

- This directory is the only deployed frontend. It runs Aegis on port 3000.
- Keep generated files (`assets/`, `manifests/`, `pages/`, `.aegis/`, `aegis.config.json`) out of version control. Run `npm run build` to regenerate them.
- The vendored Aegis packages under `vendor/aegis/` are pinned to the commit in `vendor/aegis/REVISION`. Update them together and rerun the build and browser smoke checks.
- Keep backend business authorization and object scope checks in place. Aegis contract policies describe the UI events; the hand-written bindings still call the SIDEC backend for those checks.
- The PostgreSQL database belongs to the backend. Frontend changes must not reset or recreate it.
