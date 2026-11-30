#!/usr/bin/env bash
# Manual review only: disposable build, new offline vault and a separate Obsidian profile.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
MODE="${1:---open}"
[[ "$MODE" = '--open' || "$MODE" = '--prepare-only' ]] || { echo 'Usage: open-v2-preview.sh [--open|--prepare-only]' >&2; exit 1; }
BIN="${OBSIDIAN_BIN:-/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian}"
[ -x "$BIN" ] || { echo 'Set OBSIDIAN_BIN to an executable Obsidian runtime' >&2; exit 1; }
if [ "$MODE" = '--open' ] && [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
	echo 'Run this manual preview from a desktop terminal, or use --prepare-only' >&2
	exit 1
fi
WORK="$(mktemp -d /tmp/obsidian-v2-review.XXXXXX)"
bash "$ROOT/tests/e2e/prepare-v2-preview.sh" "$WORK/review"
echo "Review vault/profile: $WORK/review"
echo 'Enable community plugins only in this isolated vault. Open Diagnostics Demo.base for deliberately stale bindings and the Diagnostics panel; V2 Review.base keeps the healthy views.'
if [ "$MODE" = '--prepare-only' ]; then exit 0; fi
exec env XDG_CONFIG_HOME="$WORK/review/config" "$BIN" --no-sandbox --disable-gpu --disable-dev-shm-usage --user-data-dir="$WORK/review/userdata" >> "$WORK/review/obsidian.log" 2>&1
