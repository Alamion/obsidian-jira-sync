#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
[ "$#" = 0 ] || { echo 'Usage: run-prototype-review.sh' >&2; exit 1; }
export E2E_DESIGN_PROBE=prototype
bash "$ROOT/tests/e2e/run-isolated.sh" --suite prototype
