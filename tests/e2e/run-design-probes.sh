#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
[ "$#" = 2 ] && [ "$1" = '--suite' ] || { echo 'Usage: run-design-probes.sh --suite prototype|native|timekeep|preview' >&2; exit 1; }
case "$2" in prototype|native|timekeep|preview) ;; *) echo 'Unknown probe' >&2; exit 1 ;; esac
export E2E_DESIGN_PROBE="$2"
bash "$ROOT/tests/e2e/run-isolated.sh" --suite "$2"
