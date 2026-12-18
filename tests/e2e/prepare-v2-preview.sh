#!/usr/bin/env bash
# Build outside the loaded plugin and prepare a fresh offline review vault; do not launch an app.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
DEST="${1:-$ROOT/tmp/kanban-v2/native-preview}"
[ ! -e "$DEST" ] || { echo 'Preview destination already exists; choose a new destination instead of overwriting it' >&2; exit 1; }
[[ "$DEST" = /* ]] || DEST="$PWD/$DEST"
bash "$ROOT/tests/e2e/run-isolated.sh" --check bash -ec '
	yarn build > build.log 2>&1 || { cat build.log >&2; exit 1; }
	node tests/e2e/prepare-v2-preview.mjs "$1" "$PWD"
	cp build.log "$1/build.log"
' preview "$DEST"
