#!/usr/bin/env bash
# Fresh vault/profile, private display and loopback services. Artifacts survive cleanup.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
for tool in node yarn Xvfb ss setsid curl ps; do
	command -v "$tool" >/dev/null || { echo "Required tool missing: $tool" >&2; exit 1; }
done
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)' || { echo 'Node 22+ is required' >&2; exit 1; }

# Lifecycle acceptance must unload while a genuinely dispatched sample GET is pending.
case "$*" in
	'--suite v2-mapping-drafts'|'--suite=v2-mapping-drafts')
		export JIRA_LATENCY_MS="${JIRA_LATENCY_MS:-1000}"
		;;
esac

# Default/all must not let destructive fixture settings or retained journals from
# one scenario become another scenario's starting state. Explicit comma matrices
# still share one host when a suite author intentionally needs that integration.
case "$*" in
	''|'--suite all'|'--suite=all')
		ALL_DIR="${E2E_WORKDIR:-$ROOT/tmp/native-all-$(date +%s)-$$}"
		[[ "$ALL_DIR" = /* && ! -e "$ALL_DIR" ]] || { echo 'E2E_WORKDIR must be a new absolute directory' >&2; exit 1; }
		mkdir -m 700 -p "$ALL_DIR"
		node --input-type=module - "$ROOT" "$ALL_DIR" <<'JS'
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
const { boardSuites } = await import(pathToFileURL(`${process.argv[2]}/tests/e2e/cdp-board.mjs`));
await writeFile(`${process.argv[3]}/suites.txt`, (await boardSuites()).join('\n') + '\n');
JS
		if [ "${SKIP_BUILD:-0}" != 1 ]; then
			case "$ROOT/" in */.obsidian/plugins/*) echo 'Build requires an independent checkout' >&2; exit 1 ;; esac
			(cd "$ROOT" && yarn run build > "$ALL_DIR/build.log" 2>&1)
		fi
		ALL_CHILD=''
		trap 'if [ -n "$ALL_CHILD" ]; then kill -TERM "$ALL_CHILD" 2>/dev/null || true; wait "$ALL_CHILD" 2>/dev/null || true; fi' EXIT
		trap 'exit 130' INT
		trap 'exit 143' TERM
		while IFS= read -r suite; do
			# The real-minute UI progress sampler refreshes once per second.
			# Keep that suite's real HTTP request visible; retain ordinary suite latency.
			latency="${JIRA_LATENCY_MS:-300}"
			if [[ "$suite" = 'v2-folder-automation' && -z "${JIRA_LATENCY_MS+x}" ]]; then latency=2000; fi
			# Import's stale-intent cases must act while its physical GET is pending.
			if [[ "$suite" = 'v2-issue-import' && -z "${JIRA_LATENCY_MS+x}" ]]; then latency=1000; fi
			if [[ "$suite" = 'v2-mapping-drafts' && -z "${JIRA_LATENCY_MS+x}" ]]; then latency=1000; fi
			SKIP_BUILD=1 JIRA_LATENCY_MS="$latency" E2E_WORKDIR="$ALL_DIR/$suite" bash "$ROOT/tests/e2e/run-board.sh" --suite "$suite" > "$ALL_DIR/$suite.log" 2>&1 &
			ALL_CHILD=$!
			status=0
			wait "$ALL_CHILD" || status=$?
			ALL_CHILD=''
			echo "$status" > "$ALL_DIR/$suite.exit"
			echo "$suite: exit $status"
		done < "$ALL_DIR/suites.txt"
		node --input-type=module - "$ALL_DIR" <<'JS'
import { readFile, writeFile } from 'node:fs/promises';
const root = process.argv[2], names = (await readFile(`${root}/suites.txt`, 'utf8')).trim().split('\n');
const suites = [];
for (const name of names) {
	try { suites.push({ name, ...JSON.parse(await readFile(`${root}/${name}/e2e-report.json`, 'utf8')),
		exitCode: Number(await readFile(`${root}/${name}.exit`, 'utf8')) }); }
	catch (error) { suites.push({ name, passed: false, error: error.message, checks: [] }); }
}
const report = { passed: suites.every(s => s.exitCode === 0 && s.passed === true && s.checks?.length > 0 && s.checks.every(c => c.ok === true)),
	suites, checks: suites.flatMap(s => s.checks ?? []), expectedSuites: names };
await writeFile(`${root}/e2e-report.json`, JSON.stringify(report, null, 2));
console.log(`${report.checks.filter(c => c.ok).length}/${report.checks.length} assertions; ${suites.filter(s => s.passed).length}/${names.length} suites; ${root}/e2e-report.json`);
if (!report.passed) process.exitCode = 1;
JS
		exit $?
		;;
esac

WORKDIR="${E2E_WORKDIR:-}"
if [ -n "$WORKDIR" ]; then
	[[ "$WORKDIR" = /* && ! -e "$WORKDIR" ]] || { echo 'E2E_WORKDIR must be a new absolute directory' >&2; exit 1; }
	mkdir -m 700 "$WORKDIR"
else
	WORKDIR="$(mktemp -d /tmp/obsidian-board-e2e.XXXXXX)"
fi
VAULT="$WORKDIR/vault"
USERDATA="$WORKDIR/userdata"
CONFIG="$WORKDIR/config"
export E2E_VAULT="$VAULT" E2E_RESTART_DIR="$WORKDIR" REPORT_PATH="$WORKDIR/e2e-report.json" SHOT_PATH="$WORKDIR/e2e-final.png"
echo "workdir: $WORKDIR"
echo '[]' > "$WORKDIR/request-ledger.json"

XVFB_PID=''
FAKE_PID=''
OBS_PID=''
RUNNER_PID=''
stop_group() {
	local owned_pid="${1:-}"
	[ -n "$owned_pid" ] || return 0
	kill -TERM -- "-$owned_pid" 2>/dev/null || true
	for _ in $(seq 1 30); do
		kill -0 -- "-$owned_pid" 2>/dev/null || break
		sleep 0.1
	done
	kill -KILL -- "-$owned_pid" 2>/dev/null || true
	wait "$owned_pid" 2>/dev/null || true
}
cleanup() {
	local run_status=$?
	stop_group "$RUNNER_PID"
	stop_group "$OBS_PID"
	stop_group "$FAKE_PID"
	stop_group "$XVFB_PID"
	if [ ! -f "$REPORT_PATH" ]; then
		node --input-type=module - "$REPORT_PATH" "$run_status" <<'JS'
import { writeFile } from 'node:fs/promises';
await writeFile(process.argv[2], JSON.stringify({ passed: false, phase: 'harness-startup', exitCode: Number(process.argv[3]), screenshot: null }, null, 2));
JS
	fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

free_port() {
	local listeners
	[[ "$1" =~ ^[0-9]+$ ]] && [ "$1" -ge 1024 ] && [ "$1" -le 65535 ] || return 1
	listeners="$(ss -H -ltn "sport = :$1")" || return 1
	[ -z "$listeners" ]
}
choose_port() {
	local requested="$1" first="$2" last="$3" candidate
	if [ -n "$requested" ]; then
		free_port "$requested" || { echo "Port unavailable or invalid: $requested" >&2; return 1; }
		echo "$requested"
		return
	fi
	for candidate in $(seq "$first" "$last"); do
		if free_port "$candidate"; then echo "$candidate"; return; fi
	done
	return 1
}
free_display() {
	local listeners socket_pattern
	[[ "$1" =~ ^[0-9]+$ ]] && [ "$1" -ge 99 ] && [ "$1" -le 65535 ] || return 1
	[ ! -e "/tmp/.X11-unix/X$1" ] && [ ! -e "/tmp/.X$1-lock" ] || return 1
	listeners="$(ss -H -lx)" || return 1
	socket_pattern="@?/tmp/\\.X11-unix/X$1([[:space:]]|$)"
	[[ ! "$listeners" =~ $socket_pattern ]]
}
DISPLAY_NUM="${E2E_DISPLAY:-}"
if [ -n "$DISPLAY_NUM" ]; then
	free_display "$DISPLAY_NUM" || { echo 'Requested private display is busy or invalid (minimum 99)' >&2; exit 1; }
else
	for candidate in $(seq 99 120); do
		if free_display "$candidate"; then DISPLAY_NUM="$candidate"; break; fi
	done
	[ -n "$DISPLAY_NUM" ] || { echo 'No free private display' >&2; exit 1; }
fi
CDP_PORT="$(choose_port "${CDP_PORT:-}" 9223 9240)"
JIRA_PORT="$(choose_port "${JIRA_PORT:-}" 19090 19110)"
[ "$CDP_PORT" != "$JIRA_PORT" ] || { echo 'CDP and Jira ports must differ' >&2; exit 1; }
export CDP_PORT
export E2E_VIEWPORT_WIDTH="${E2E_VIEWPORT_WIDTH:-1920}" E2E_VIEWPORT_HEIGHT="${E2E_VIEWPORT_HEIGHT:-1080}"
for dimension in "$E2E_VIEWPORT_WIDTH" "$E2E_VIEWPORT_HEIGHT"; do
	[[ "$dimension" =~ ^[0-9]+$ ]] && [ "$dimension" -ge 320 ] && [ "$dimension" -le 4096 ] || { echo 'Invalid viewport (320–4096)' >&2; exit 1; }
done
JIRA_ORIGIN="http://127.0.0.1:$JIRA_PORT"
# Validate URL overrides before any service is launched; only this run's Jira is usable.
JIRA_URL="${JIRA_URL:-$JIRA_ORIGIN}" E2E_JIRA_URL="${E2E_JIRA_URL:-$JIRA_ORIGIN}" node --input-type=module - "$ROOT" "$JIRA_ORIGIN" <<'JS'
import { pathToFileURL } from 'node:url';
const { assertLoopbackUrl } = await import(pathToFileURL(`${process.argv[2]}/tests/e2e/fake-jira.mjs`));
for (const value of [process.env.JIRA_URL, process.env.E2E_JIRA_URL]) {
	const url = assertLoopbackUrl(value);
	if (url.origin !== process.argv[3] || url.pathname !== '/') throw new Error('Jira override must select this run\'s fake Jira origin');
}
JS
export E2E_JIRA_URL="$JIRA_ORIGIN"

if [ "${SKIP_BUILD:-0}" != '1' ]; then
	case "$ROOT/" in */.obsidian/plugins/*) echo 'Build requires an independent checkout outside .obsidian/plugins' >&2; exit 1 ;; esac
	(cd "$ROOT" && yarn run build > "$WORKDIR/build.log" 2>&1)
fi
for artifact in main.js manifest.json styles.css; do
	[ -f "$ROOT/$artifact" ] || { echo "Missing plugin artifact: $artifact" >&2; exit 1; }
done
if [ -z "${OBSIDIAN_BIN:-}" ]; then
	FLATPAK_LOC="$(flatpak info --show-location md.obsidian.Obsidian 2>/dev/null || true)"
	if [ -n "$FLATPAK_LOC" ] && [ -x "$FLATPAK_LOC/files/obsidian" ]; then OBSIDIAN_BIN="$FLATPAK_LOC/files/obsidian"; fi
fi
[ -n "${OBSIDIAN_BIN:-}" ] && [ -x "$OBSIDIAN_BIN" ] || { echo 'Set OBSIDIAN_BIN to an executable Obsidian binary' >&2; exit 1; }
mkdir -p "$USERDATA" "$CONFIG/obsidian"
if [ -n "${E2E_APP_ASAR:-}" ]; then
	[ -f "$E2E_APP_ASAR" ] && [[ "${E2E_APP_ASAR##*/}" =~ ^obsidian-[0-9]+\.[0-9]+\.[0-9]+\.asar$ ]] || {
		echo 'E2E_APP_ASAR must point to an obsidian-x.y.z.asar app package' >&2; exit 1;
	}
	cp "$E2E_APP_ASAR" "$USERDATA/${E2E_APP_ASAR##*/}"
	ASAR_VERSION="${E2E_APP_ASAR##*/}"
	ASAR_VERSION="${ASAR_VERSION#obsidian-}"
	export OBSIDIAN_EXPECTED_VERSION="${OBSIDIAN_EXPECTED_VERSION:-${ASAR_VERSION%.asar}}"
fi
node "$ROOT/tests/e2e/fixtures/board/generate.mjs" "$VAULT" --seed "${E2E_SEED:-20261110}" --jira-url "$JIRA_ORIGIN"
if [ -n "${E2E_THEME_CSS:-}" ]; then
	[ -f "$E2E_THEME_CSS" ] || { echo 'E2E_THEME_CSS must point to a theme CSS file' >&2; exit 1; }
	mkdir -p "$VAULT/.obsidian/themes/Review theme"
	cp "$E2E_THEME_CSS" "$VAULT/.obsidian/themes/Review theme/theme.css"
	node --input-type=module - "$VAULT" <<'JS'
import { readFile, writeFile } from 'node:fs/promises';
const path = `${process.argv[2]}/.obsidian/appearance.json`;
let appearance = {};
try { appearance = JSON.parse(await readFile(path, 'utf8')); } catch (error) {
	if (error.code !== 'ENOENT') throw error;
}
await writeFile(path, JSON.stringify({ ...appearance, cssTheme: 'Review theme' }));
await writeFile(`${process.argv[2]}/.obsidian/themes/Review theme/manifest.json`, JSON.stringify({
	name: 'Review theme', version: '1.0.0', minAppVersion: '1.10.1', author: 'Isolated UI verification',
}));
JS
fi
cp "$ROOT/main.js" "$ROOT/manifest.json" "$ROOT/styles.css" "$VAULT/.obsidian/plugins/jira-sync/"
node --input-type=module - "$VAULT" "$USERDATA" "$CONFIG" <<'JS'
import { writeFile } from 'node:fs/promises';
const [vault, userdata, config] = process.argv.slice(2);
const settings = JSON.stringify({
	updateDisabled: true,
	disableGpu: true,
	vaults: { e2e: { path: vault, ts: Date.now(), open: true } },
});
await writeFile(`${userdata}/obsidian.json`, settings);
await writeFile(`${config}/obsidian/obsidian.json`, settings);
JS

setsid node "$ROOT/tests/e2e/fake-jira.mjs" --port "$JIRA_PORT" --latency "${JIRA_LATENCY_MS:-300}" \
	--fixtures "$VAULT/fake-jira-fixtures.json" --ledger "$WORKDIR/request-ledger.json" --ready "$WORKDIR/jira-ready.json" > "$WORKDIR/fake-jira.log" 2>&1 &
FAKE_PID=$!
for _ in $(seq 1 80); do
	[ -f "$WORKDIR/jira-ready.json" ] && break
	kill -0 "$FAKE_PID" 2>/dev/null || { echo 'Fake Jira failed to start' >&2; exit 1; }
	sleep 0.1
done
[ -f "$WORKDIR/jira-ready.json" ] || { echo 'Fake Jira startup timed out' >&2; exit 1; }
free_display "$DISPLAY_NUM" || { echo 'Display became busy before launch' >&2; exit 1; }
setsid Xvfb ":$DISPLAY_NUM" -screen 0 "${E2E_VIEWPORT_WIDTH}x${E2E_VIEWPORT_HEIGHT}x24" -nolisten tcp > "$WORKDIR/xvfb.log" 2>&1 &
XVFB_PID=$!
DISPLAY_READY=0
for _ in $(seq 1 40); do
	kill -0 "$XVFB_PID" 2>/dev/null || { echo 'Private Xvfb exited' >&2; exit 1; }
	if [ -e "/tmp/.X11-unix/X$DISPLAY_NUM" ] && [ -f "/tmp/.X$DISPLAY_NUM-lock" ] && \
		[ "$(tr -d '[:space:]' < "/tmp/.X$DISPLAY_NUM-lock")" = "$XVFB_PID" ]; then
		DISPLAY_READY=1
		break
	fi
	sleep 0.25
done
[ "$DISPLAY_READY" = 1 ] || { echo 'Owned Xvfb startup timed out' >&2; exit 1; }

owns_cdp_listener() {
	local socket_info socket_pid process_group owner_count=0
	socket_info="$(ss -H -ltnp "sport = :$CDP_PORT")" || return 1
	for socket_pid in $(sed -nE 's/.*pid=([0-9]+).*/\1/p' <<< "$socket_info"); do
		process_group="$(ps -o pgid= -p "$socket_pid")" || return 1
		[ "${process_group//[[:space:]]/}" = "$OBS_PID" ] || return 1
		owner_count=$((owner_count + 1))
	done
	[ "$owner_count" -gt 0 ]
}

start_app() {
	free_port "$CDP_PORT" || { echo 'CDP port became busy before launch' >&2; return 1; }
	setsid env DISPLAY=":$DISPLAY_NUM" XDG_CONFIG_HOME="$CONFIG" "$OBSIDIAN_BIN" \
		--no-sandbox --ozone-platform=x11 --disable-gpu --disable-dev-shm-usage --remote-debugging-address=127.0.0.1 \
		--disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling \
		--remote-debugging-port="$CDP_PORT" --user-data-dir="$USERDATA" >> "$WORKDIR/obsidian.log" 2>&1 &
	OBS_PID=$!
	local ready=0
	for _ in $(seq 1 80); do
		kill -0 "$OBS_PID" 2>/dev/null || { echo 'Isolated Obsidian exited' >&2; return 1; }
		if owns_cdp_listener && curl -sf "http://127.0.0.1:$CDP_PORT/json/version" >/dev/null; then ready=1; break; fi
		sleep 0.5
	done
	[ "$ready" = 1 ] || { echo 'CDP startup timed out' >&2; return 1; }
	node "$ROOT/tests/e2e/enable-plugins.mjs" >> "$WORKDIR/enable-plugins.log" 2>&1
}
start_app
setsid node "$ROOT/tests/e2e/cdp-board.mjs" "$@" > "$WORKDIR/runner.log" 2>&1 &
RUNNER_PID=$!
while kill -0 "$RUNNER_PID" 2>/dev/null; do
	if [ -f "$WORKDIR/restart.request" ]; then
		stop_group "$OBS_PID"
		OBS_PID=''
		start_app
		mv "$WORKDIR/restart.request" "$WORKDIR/restart.done"
	fi
	sleep 0.2
done
result=0
wait "$RUNNER_PID" || result=$?
RUNNER_PID=''
cat "$WORKDIR/runner.log"
echo "Artifacts: $WORKDIR"
exit "$result"
