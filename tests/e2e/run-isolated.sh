#!/usr/bin/env bash
# Runs an e2e script from a throwaway copy of the working tree so that `yarn build`
# never rewrites main.js or compiled locales of the checkout loaded by a real Obsidian.
# usage: bash tests/e2e/run-isolated.sh [run-board.sh args...]
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
mkdir -p "$SRC/tmp"
# Keep native evidence outside the throwaway checkout, including default/all.
export E2E_WORKDIR="${E2E_WORKDIR:-$SRC/tmp/native-isolated-$(date +%s)-$$}"
COPY="$(mktemp -d /tmp/obsidian-board-checkout.XXXXXX)"
trap 'rm -rf "$COPY"' EXIT

# Archive explicit entries: sandbox-owned directories can be recreated during a tool call,
# changing the root directory's timestamp even though no project source changed.
shopt -s dotglob nullglob
SOURCE_ENTRIES=()
for source_path in "$SRC"/*; do
	case "${source_path##*/}" in
		node_modules|.git|.agents|.codex|.aws|tmp|main.js) continue ;;
	esac
	SOURCE_ENTRIES+=("${source_path##*/}")
done
tar -C "$SRC" -cf - -- "${SOURCE_ENTRIES[@]}" | tar -C "$COPY" -xf -
ln -s "$SRC/node_modules" "$COPY/node_modules"

cd "$COPY"
bash tests/e2e/run-board.sh "$@"
