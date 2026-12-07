#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
out=${1:?Usage: bash code/build-size.sh output-directory}
mkdir -p -- "$out"
out=$(cd -- "$out" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

{
  printf 'UTC %s\n' "$(date -u +%FT%TZ)"
  uname -smr
  docker version --format 'Docker client {{.Client.Version}} server {{.Server.Version}}'
  docker info --format 'Docker OS {{.OperatingSystem}} architecture {{.Architecture}} CPUs {{.NCPU}} memory bytes {{.MemTotal}}'
  if command -v lscpu >/dev/null; then lscpu; fi
} > "$out/machine.txt"

inspect_image() {
  local image=$1 name=$2
  printf 'Image uncompressed bytes '
  docker image inspect "$image" --format '{{.Size}}'
  printf 'Image export gzip bytes '
  docker image save "$image" | gzip -n -c | wc -c
  docker run --rm -i --network none --entrypoint sh "$image" -s "$name" <<'CONTAINER'
set -eu
cd /app
bytes() {
  for tree do
    if [ -e "$tree" ]; then
      find "$tree" -type f -exec wc -c {} + | awk '$NF != "total" { sum += $1 } END { printf "%.0f\n", sum }'
    fi
  done | awk '{ sum += $1 } END { printf "%.0f\n", sum }'
}
case "$1" in
  luxel) client='assets manifests pages'; server='server luxel.config.json' ;;
  next) client='.next/static public'; server='.next/server server.js' ;;
  astro) client='dist/client'; server='dist/server' ;;
esac
printf 'Client asset bytes '
# Intentional splitting of the fixed path lists above.
bytes $client
printf 'Server bundle bytes (application files) '
bytes $server
printf 'Installed dependency bytes (separate from server bundle) '
bytes node_modules
CONTAINER
}

status=0
astro_ref=${SIDEC_ASTRO_REF:-HEAD}
for name in luxel next astro; do
  case "$name" in
    luxel) ref=HEAD; source=frontend; image=${IMAGE_LUXEL:-} ;;
    next) ref=9a4dfc1; source=frontend; image=${IMAGE_NEXT:-} ;;
    astro) ref=$astro_ref; source=frontend-astro; image=${IMAGE_ASTRO:-} ;;
  esac
  if [[ -z "$(git -C "$root" ls-tree "$ref" "$source")" ]]; then
    printf 'Source %s unavailable at %s\n' "$source" "$ref" > "$out/$name.build.txt"
    status=1
    continue
  fi
  dir="$scratch/$name"
  mkdir -p "$dir"
  git -C "$root" archive "$ref" "$source" | tar -x -C "$dir"
  build_image="sidec-comparison-build-$name:$(git -C "$root" rev-parse --short "$ref")"
  printf 'Source %s\nCommit %s\n' "$source" "$(git -C "$root" rev-parse "$ref")" > "$out/$name.build.txt"
  start=$(date +%s%N)
  if ! docker build --platform linux/amd64 --no-cache --tag "$build_image" "$dir/$source" >/dev/null 2>&1; then
    printf 'Docker build failed\n' >> "$out/$name.build.txt"
    status=1
    continue
  fi
  end=$(date +%s%N)
  printf 'Uncached build wall time ns %s\n' "$((end - start))" >> "$out/$name.build.txt"
  if ! inspect_image "${image:-$build_image}" "$name" >> "$out/$name.build.txt"; then status=1; fi
done
exit "$status"
