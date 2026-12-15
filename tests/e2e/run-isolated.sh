#!/usr/bin/env bash
# Runs an e2e script from a throwaway copy of the working tree so that `yarn build`
# never rewrites main.js or compiled locales of the checkout loaded by a real Obsidian.
# usage: bash tests/e2e/run-isolated.sh [run-board.sh args...] | --check command args...
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
mkdir -p "$SRC/tmp"
# Keep native evidence outside the throwaway checkout, including default/all.
export E2E_WORKDIR="${E2E_WORKDIR:-$SRC/tmp/native-isolated-$(date +%s)-$$}"
COPY="$(mktemp -d "$SRC/tmp/isolated-checkout.XXXXXX")"
trap 'rm -rf "$COPY"' EXIT

# Archive explicit entries: sandbox-owned directories can be recreated during a tool call,
# changing the root directory's timestamp even though no project source changed.
shopt -s dotglob nullglob
SOURCE_ENTRIES=()
for source_path in "$SRC"/*; do
	case "${source_path##*/}" in
		node_modules|.git|.agents|.codex|.aws|.ssh|tmp|main.js) continue ;;
	esac
	SOURCE_ENTRIES+=("${source_path##*/}")
done
tar -C "$SRC" --exclude='node_modules' --exclude='.env*' --exclude='.npmrc' \
	--exclude='.netrc' --exclude='test-config.local.json' --exclude='*.local.json' \
	--exclude='data.json' --exclude='.aws' --exclude='.ssh' \
	-cf - -- "${SOURCE_ENTRIES[@]}" | tar -C "$COPY" -xf -
ln -s "$SRC/node_modules" "$COPY/node_modules"

SAFE_ENV=()
for name in PATH HOME LANG LC_ALL LC_CTYPE \
	OBSIDIAN_BIN OBSIDIAN_EXPECTED_VERSION E2E_APP_ASAR E2E_LOCALE E2E_WORKDIR \
	E2E_DESIGN_PROBE E2E_THEME_CSS E2E_DISPLAY E2E_SEED E2E_VIEWPORT_WIDTH E2E_VIEWPORT_HEIGHT \
	E2E_JIRA_NUMERIC_SELF E2E_AUTOMATION_DST E2E_AUTOMATION_LOAD \
	CDP_PORT JIRA_PORT JIRA_LATENCY_MS SKIP_BUILD; do
	if [[ -v "$name" ]]; then SAFE_ENV+=("$name=${!name}"); fi
done
SAFE_ENV+=("RUN_INTEGRATION_TESTS=false" "TMPDIR=$SRC/tmp")
cd "$COPY"
if [[ "${1:-}" = --check ]]; then
	shift
	[[ $# -gt 0 ]] || { echo '--check requires a command' >&2; exit 2; }
	# Keep Git-aware checks inside this sanitized tree. Otherwise ls-files
	# walks up to the parent repository, which ignores the entire tmp/ copy.
	env -i "${SAFE_ENV[@]}" git init -q --template= .
	env -i "${SAFE_ENV[@]}" "$@"
else
	env -i "${SAFE_ENV[@]}" bash tests/e2e/run-board.sh "$@"
fi
