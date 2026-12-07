#!/usr/bin/env bash
set -euo pipefail
out=${1:?Usage: bash load/docker-stats.sh output.csv [container ...]}
shift
if (( $# == 0 )); then
  : "${SIDEC_BENCH_PROJECT:?Run in bench-up.sh or specify containers}"
  mapfile -t containers < <(docker ps --filter "label=com.docker.compose.project=$SIDEC_BENCH_PROJECT" --format '{{.Names}}')
  set -- "${containers[@]}"
fi
if (( $# == 0 )); then
  printf 'No matching containers.\n' >&2
  exit 1
fi
umask 077
printf 'utc,container,cpu_percent,memory_usage,memory_percent\n' > "$out"
# Docker produces a continuous stream with roughly one update per second per container.
docker stats --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}' "$@" |
while IFS='|' read -r container cpu memory memory_percent; do
  printf '%s,%s,%s,%s,%s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)" "$container" "$cpu" "$memory" "$memory_percent"
done >> "$out"
