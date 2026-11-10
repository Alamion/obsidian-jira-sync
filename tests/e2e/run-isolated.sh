#!/usr/bin/env bash
# Runs an e2e script from a throwaway copy of the working tree so that `yarn build`
# never rewrites main.js or compiled locales of the checkout loaded by a real Obsidian.
# usage: bash tests/e2e/run-isolated.sh [run-board.sh args...]
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
COPY="$(mktemp -d /tmp/obsidian-board-checkout.XXXXXX)"
trap 'rm -rf "$COPY"' EXIT

tar -C "$SRC" --exclude=./node_modules --exclude=./.git --exclude=./tmp --exclude=./main.js -cf - . | tar -C "$COPY" -xf -
ln -s "$SRC/node_modules" "$COPY/node_modules"

cd "$COPY"
bash tests/e2e/run-board.sh "$@"
