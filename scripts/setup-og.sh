#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
args=()

# Workers Builds starts from a minimal Ubuntu image on each run. A cached
# browser download does not supply Chromium's OS libraries. The build user
# cannot use sudo, so extract signed distro packages into the user cache.
if [[ "${WORKERS_CI:-}" == "1" ]]; then
    args+=(--user-deps)
fi

exec "$ROOT_DIR/.daybook/bin/daybook" setup-og "${args[@]}" "$@"
