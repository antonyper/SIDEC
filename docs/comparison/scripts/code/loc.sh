#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
out=${1:?Usage: bash code/loc.sh output-directory}
mkdir -p -- "$out"
out=$(cd -- "$out" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

count_frontend() {
  local name=$1 ref=$2 source=$3
  local dir="$scratch/$name"
  mkdir -p "$dir"
  git -C "$root" archive "$ref" "$source" | tar -x -C "$dir"
  GIT_INDEX_FILE="$dir/tracked.index" git -C "$root" read-tree "$ref"
  {
    printf 'Frontend %s\nCommit %s\n' "$name" "$(git -C "$root" rev-parse "$ref")"
    cd "$dir"
    local files=() vendor=() item
    while IFS= read -r -d '' item; do
      case "$item" in
        */node_modules/*|*/.next/*|*/.luxel/*|*/dist/*|*/assets/*|*/manifests/*|*/package-lock.json|*/pnpm-lock.yaml|*/yarn.lock|*/bun.lock*|*/tsconfig.tsbuildinfo) continue ;;
        frontend/pages/*) [[ "$name" == luxel ]] && continue ;;
      esac
      case "$item" in
        */e2e/*|*/test/*|*/tests/*|*.spec.*|*.test.*|*.md|*.png|*.ico|*.jpg|*.webp|*.svg) continue ;;
      esac
      if [[ "$name:$item" == 'astro:frontend-astro/src/styles/sidec.css' || "$item" == */vendor/*.css ]]; then
        vendor+=("$item")
      elif [[ "$item" == *.ts || "$item" == *.tsx || "$item" == *.astro || "$item" == *.js || "$item" == *.mjs || "$item" == *.cjs || "$item" == *.css || "$item" == *.json ]]; then
        files+=("$item")
      fi
    done < <(GIT_INDEX_FILE="$dir/tracked.index" git -C "$root" ls-files -z -- "$source")
    if (( ${#files[@]} == 0 )); then
      printf 'No application sources were found.\n'
      exit 1
    fi
    if command -v scc >/dev/null; then
      scc --version
      scc "${files[@]}"
    elif command -v cloc >/dev/null; then
      cloc --version
      cloc "${files[@]}"
    else
      printf 'Physical lines (includes comments and blank lines)\n'
      printf '%s\0' "${files[@]}" | xargs -0 wc -l
    fi
    printf '\nVendored CSS (physical lines)\n'
    if (( ${#vendor[@]} )); then printf '%s\0' "${vendor[@]}" | xargs -0 wc -l; else printf '0\n'; fi
  } > "$out/$name.loc.txt"
}

astro_ref=${SIDEC_ASTRO_REF:-HEAD}
status=0
for name in luxel next astro; do
  case "$name" in
    luxel) ref=HEAD; source=frontend ;;
    next) ref=9a4dfc1; source=frontend ;;
    astro) ref=$astro_ref; source=frontend-astro ;;
  esac
  if [[ -n "$(git -C "$root" ls-tree "$ref" "$source")" ]]; then
    ( count_frontend "$name" "$ref" "$source" ) || status=1
  else
    printf 'Unavailable at %s. Set SIDEC_ASTRO_REF to the comparison branch when Astro is absent at HEAD.\n' "$ref" > "$out/$name.loc.txt"
    status=1
  fi
done
exit "$status"
