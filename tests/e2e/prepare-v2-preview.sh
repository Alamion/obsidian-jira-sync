#!/usr/bin/env bash
# Build outside the loaded plugin and prepare a fresh offline review vault; do not launch an app.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
DEST="${1:-$ROOT/tmp/kanban-v2/native-preview}"
[ ! -e "$DEST" ] || { echo 'Preview destination already exists; choose a new destination instead of overwriting it' >&2; exit 1; }
BUILD="$(mktemp -d /tmp/obsidian-v2-build.XXXXXX)"
trap 'rm -rf "$BUILD"' EXIT
tar -C "$ROOT" -cf - -- package.json manifest.json styles.css tsconfig.json esbuild.config.mjs src | tar -C "$BUILD" -xf -
ln -s "$ROOT/node_modules" "$BUILD/node_modules"
(cd "$BUILD" && yarn build > "$BUILD/build.log" 2>&1)
node "$ROOT/tests/e2e/prepare-v2-preview.mjs" "$DEST" "$BUILD"
cp "$BUILD/build.log" "$DEST/build.log"
