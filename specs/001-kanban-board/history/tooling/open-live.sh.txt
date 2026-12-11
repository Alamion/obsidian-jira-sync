#!/usr/bin/env bash
# Run manually to inspect the dedicated vault; never attach to a personal profile.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
LIVE="$ROOT/tmp/kanban-v2/live"
BIN="${OBSIDIAN_BIN:-/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian}"
[ -x "$BIN" ] && [ -f "$LIVE/vault/Live Jira.base" ] && [ -f "$LIVE/provisioning.json" ] || { echo 'Prepared live vault/runtime missing' >&2; exit 1; }
node --input-type=module - "$LIVE/provisioning.json" <<'JS'
import { readFile } from 'node:fs/promises';
const ledger = JSON.parse(await readFile(process.argv[2], 'utf8'));
if (ledger.phase !== 'prepared-not-launched' || ledger.issues.length !== 2 || ledger.issues.some(i => i.phase !== 'created' || !i.key)) throw new Error('Provisioning is incomplete; do not retry issue creation');
JS
exec env XDG_CONFIG_HOME="$LIVE/config" "$BIN" --no-sandbox --disable-gpu --disable-dev-shm-usage --user-data-dir="$LIVE/userdata"
