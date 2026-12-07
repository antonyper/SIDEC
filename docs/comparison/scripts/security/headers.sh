#!/usr/bin/env bash
set -euo pipefail
# token.mjs feeds a Netscape cookie jar directly to curl's stdin.
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
exec node "$script_dir/token.mjs" --headers "$@"
