# Retired one-off prototype tooling

These are source snapshots, **not runnable/current maintenance commands**.
Their bytes preserve the original experiment; `.txt` suffixes and non-executable
permissions distinguish them from supported harnesses.

| Original path | Snapshot | Why retired |
| --- | --- | --- |
| `scripts/kanban-v2-baseline.mjs` | `kanban-v2-baseline.mjs.txt` | One-time pre-prototype loaded-checkout baseline; only historical report callers remain. |
| `tests/e2e/prototype/prepare-live.mjs` | `prepare-live.mjs.txt` | Old, fixed-project Jira provisioning for the V1 live experiment. Not a current permission or production transport test. |
| `tests/e2e/prototype/check-live.mjs` | `check-live.mjs.txt` | Fixed-port/display smoke of that exact prepared two-note V1 vault. |
| `tests/e2e/prototype/open-live.sh` | `open-live.sh.txt` | Machine-specific 1.10.3 launcher for the old vault, not current deployment. |

No active runner, package script or test imports these files. Historical commands
in adjacent reports quote the original paths; do not make those commands runnable
by copying a snapshot back. For current isolated checks use
`tests/e2e/run-isolated.sh`, `tests/e2e/run-prototype-review.sh` and
`docs/testing/device-and-live-jira.md`, with separately agreed live-Jira scope.
