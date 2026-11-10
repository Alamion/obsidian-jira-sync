#!/usr/bin/env bash
#
# Fully autonomous Kanban spike check.
#
# - builds the plugin (unless SKIP_BUILD=1)
# - creates a throwaway vault with the spike fixtures
# - starts Obsidian on a private Xvfb display and a separate user-data-dir
# - enables community plugins without the "Trust author" modal
# - runs the CDP assertions
#
# It never touches the user's display, focus, clipboard, or Obsidian profile.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKDIR="${E2E_WORKDIR:-$(mktemp -d /tmp/opencode/obsidian-spike-e2e.XXXXXX)}"
VAULT="$WORKDIR/vault"
USERDATA="$WORKDIR/userdata"
CONFIG="$WORKDIR/config"
REPORT="$WORKDIR/e2e-report.json"
SHOT="$WORKDIR/e2e-final.png"

echo "workdir: $WORKDIR"

if [ "${SKIP_BUILD:-0}" != "1" ]; then
	echo "building plugin..."
	(cd "$ROOT" && yarn run build >/dev/null)
fi

if [ ! -f "$ROOT/main.js" ]; then
	echo "main.js not found in $ROOT; run yarn run build first" >&2
	exit 1
fi

mkdir -p "$VAULT/.obsidian/plugins/jira-sync" "$VAULT/spike-cards" "$USERDATA" "$CONFIG/obsidian"

cat > "$VAULT/.obsidian/app.json" <<'JSON'
{}
JSON
cat > "$VAULT/.obsidian/core-plugins.json" <<'JSON'
{
  "file-explorer": true,
  "global-search": true,
  "switcher": true,
  "command-palette": true,
  "bases": true
}
JSON
cat > "$VAULT/.obsidian/community-plugins.json" <<'JSON'
["jira-sync"]
JSON
echo '{}' > "$VAULT/.obsidian/plugins/jira-sync/data.json"

cp "$ROOT/main.js" "$ROOT/manifest.json" "$ROOT/styles.css" "$VAULT/.obsidian/plugins/jira-sync/"
cp -a "$ROOT/tests/e2e/fixtures/." "$VAULT/"

NOW="$(date +%s000)"
cat > "$USERDATA/obsidian.json" <<JSON
{"vaults":{"e2e":{"path":"$VAULT","ts":$NOW,"open":true}}}
JSON
cp "$USERDATA/obsidian.json" "$CONFIG/obsidian/obsidian.json"

if [ -z "${OBSIDIAN_BIN:-}" ]; then
	FLATPAK_LOC="$(flatpak info --show-location md.obsidian.Obsidian 2>/dev/null || true)"
	if [ -n "$FLATPAK_LOC" ] && [ -x "$FLATPAK_LOC/files/obsidian" ]; then
		OBSIDIAN_BIN="$FLATPAK_LOC/files/obsidian"
	fi
fi
if [ -z "${OBSIDIAN_BIN:-}" ] || [ ! -x "$OBSIDIAN_BIN" ]; then
	echo "Obsidian binary not found. Set OBSIDIAN_BIN=/path/to/obsidian." >&2
	exit 1
fi

DISPLAY_NUM="${E2E_DISPLAY:-}"
if [ -z "$DISPLAY_NUM" ]; then
	for n in $(seq 99 120); do
		if [ ! -e "/tmp/.X11-unix/X$n" ]; then
			DISPLAY_NUM="$n"
			break
		fi
	done
fi
if [ -z "$DISPLAY_NUM" ]; then
	echo "No free X display found." >&2
	exit 1
fi
DISPLAY=":$DISPLAY_NUM"

PORT="${CDP_PORT:-}"
if [ -z "$PORT" ]; then
	for p in $(seq 9223 9240); do
		if ! ss -ltn 2>/dev/null | grep -q ":$p "; then
			PORT="$p"
			break
		fi
	done
fi
if [ -z "$PORT" ]; then
	echo "No free CDP port found." >&2
	exit 1
fi

XVFB_PID=""
OBS_PID=""
cleanup() {
	set +e
	# Kill only this run's Obsidian: every process in the tree carries the
	# unique --user-data-dir. This avoids touching the user's own instance.
	if [ -n "${USERDATA:-}" ]; then
		pkill -f -- "--user-data-dir=$USERDATA" 2>/dev/null
	fi
	if [ -n "${DISPLAY_NUM:-}" ]; then
		pkill -f -- "Xvfb :$DISPLAY_NUM " 2>/dev/null
	fi
	if [ -n "$OBS_PID" ]; then
		kill -- -"$OBS_PID" 2>/dev/null
	fi
	if [ -n "$XVFB_PID" ]; then
		kill -- -"$XVFB_PID" 2>/dev/null
	fi
}
trap cleanup EXIT

echo "display: $DISPLAY, cdp port: $PORT"
setsid Xvfb "$DISPLAY" -screen 0 1920x1200x24 -nolisten tcp > "$WORKDIR/xvfb.log" 2>&1 &
XVFB_PID=$!
for _ in $(seq 1 40); do
	[ -e "/tmp/.X11-unix/X$DISPLAY_NUM" ] && break
	sleep 0.25
done

setsid env DISPLAY="$DISPLAY" "$OBSIDIAN_BIN" \
	--no-sandbox --disable-gpu --disable-dev-shm-usage \
	--remote-debugging-port="$PORT" \
	--user-data-dir="$USERDATA" > "$WORKDIR/obsidian.log" 2>&1 &
OBS_PID=$!

echo "waiting for CDP..."
for _ in $(seq 1 80); do
	if curl -sf "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
		break
	fi
	sleep 0.5
done

echo "enabling community plugins..."
CDP_PORT="$PORT" node "$ROOT/tests/e2e/enable-plugins.mjs"

echo "running spike checks..."
CDP_PORT="$PORT" \
	SPIKE_BUILD="${SPIKE_BUILD:-v5}" \
	REPORT_PATH="$REPORT" \
	SHOT_PATH="$SHOT" \
	node "$ROOT/tests/e2e/cdp-spike.mjs"

echo "report: $REPORT"
echo "screenshot: $SHOT"
