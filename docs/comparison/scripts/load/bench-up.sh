#!/usr/bin/env bash
set +x
set -euo pipefail
if (( $# == 0 )); then
  printf 'Usage: bash load/bench-up.sh command [arguments...]\n' >&2
  exit 2
fi
: "${IMAGE_LUXEL:?Set IMAGE_LUXEL}"
: "${IMAGE_NEXT:?Set IMAGE_NEXT}"
: "${IMAGE_ASTRO:?Set IMAGE_ASTRO}"
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
export SIDEC_BENCH_PROJECT="sidecbench-$(openssl rand -hex 6)"
export SIDEC_BENCH_DB_PASSWORD
SIDEC_BENCH_DB_PASSWORD=$(openssl rand -hex 32)
export SIDEC_BENCH_JWT_KEY
SIDEC_BENCH_JWT_KEY=$(openssl rand -hex 32)
export SIDEC_BENCH_DELEGATE_KEY
SIDEC_BENCH_DELEGATE_KEY=$(openssl rand -hex 32)
export SIDEC_BENCH_VIEW_KEYS
SIDEC_BENCH_VIEW_KEYS="bench:$(openssl rand -base64 32)"
export SIDEC_TESTER_USER
SIDEC_TESTER_USER="cmp-$(openssl rand -hex 8)"
export SIDEC_TESTER_PASSWORD
SIDEC_TESTER_PASSWORD=$(openssl rand -hex 24)
export SIDEC_URL_LUXEL="http://localhost:${SIDEC_BENCH_PORT_LUXEL:-3301}"
export SIDEC_URL_NEXT="http://localhost:${SIDEC_BENCH_PORT_NEXT:-3302}"
export SIDEC_URL_ASTRO="http://localhost:${SIDEC_BENCH_PORT_ASTRO:-3303}"
export SIDEC_LIMITS='Local Compose, 0.5 CPU and 512m per frontend, one replica'
compose=(docker compose --env-file /dev/null -p "$SIDEC_BENCH_PROJECT" -f "$script_dir/compose.bench.yml")
cleanup() { "${compose[@]}" down --volumes; }
trap cleanup EXIT
"${compose[@]}" up --build --wait
"$@"
