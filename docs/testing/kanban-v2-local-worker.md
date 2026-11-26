# Local-move worker checkpoint (T057/T061)

## Reuse and scope

Reuse the existing `getPropertyOwnership` coordinator and its sorted property leases,
durable local-stage reservations and mapping/pending-repair checks. Reuse `noteProperty`,
`readKanbanFrontmatter` and `boardRevisionsV2`; local moves must not use Jira capture,
account lookup, issue-key locks, executable mappings or pending journals.

No existing exact-file/property local-move worker was found. The new split is:

- `src/file_operations/localKanbanMove.ts`: tagged missing/null/empty-string/scalar
  comparisons, exact file/path/ctime and one-property atomic host writer/readback.
- `src/kanban/moves/localMoveService.ts`: saved-column target resolution, local-mode/source/
  operational/origin guards, ownership lease through readback, no-op and unconfirmed barriers.
- `src/main.ts`: plugin-scoped `localMoves` initialized with the existing service lifecycle.
  No command, board gesture or menu dispatch is enabled by this checkpoint.
- `readKanbanFrontmatter(..., true)` supports ordinary notes without a YAML header;
  default callers retain the existing strict behavior. A malformed header remains an error.

## Safety contract

- The coordinator supplies `LocalMoveEnvironment.current` from current native source membership,
  plus `verifyOrigin` from exact persisted base/view verification. These are trusted adapters,
  not arbitrary-filter evaluators or caller-supplied permission flags.
- Requests carry exact file/path/ctime, tagged expected value, normalized note property,
  source token, saved origin and operational revision. Resolve a single scalar from the saved
  column ID. Formula/file/multiple-value/No value/ambiguous destinations are read-only.
- Recheck source, exact file, ownership and source value inside `processFrontMatter` before
  assignment. No conversion, body marker changes, note-key lookup or Jira dependency.
- Before-assignment failure is blocked. Any possible assignment followed by failure returns
  `local-unconfirmed`, including commit acknowledgement loss and failed/mismatched readback.
- The plugin-scoped worker blocks repeated writes for that exact file/ctime/property. It keeps
  at most 256 active/unconfirmed slots; capacity exhaustion blocks new work rather than evicting
  an uncertain operation. No timer or automatic retry is introduced.
- `refresh` coalesces read-only persisted observations and reports source/target/external value.
  It does not call a successful external value “our move”, replay, rollback, or create a Jira journal.
  Read errors and missing/reused targets retain the barrier. Restart reads current data afresh.

## Verification

- Full offline units: **639/639**, including **33 local-move cases**.
- TypeScript and scoped ESLint passed for both new owners, the shared reader and plugin entry.
- Isolated Obsidian **1.10.3** suites `v2-local-worker,v2-ownership,v2-status-refresh`:
  **17/17** assertions passed. The worker uses real `processFrontMatter`, persisted reads,
  injected lost acknowledgement, external local edits and a physical restart. Its current-source
  adapter is deliberately a fixture; production native-source integration is not claimed.
- The ownership regression verifies real regular-sync preservation of the reserved local property;
  status-only refresh and its independent-stage preservation also pass unchanged.
- Evidence: `tmp/kanban-v2/local-worker-evidence/e2e-report.json` and
  `tmp/kanban-v2/local-worker-evidence/unit-report.json` (local gitignored artifacts).
  No UI was changed by this checkpoint; no new visual acceptance claim is made.

## Remaining boundaries

The production native-source/origin adapter and local-mode coordinator are now verified in
`docs/testing/kanban-v2-local-source.md`; that follow-up completes the T061 service boundary.
The menu/confirmation/state/Refresh follow-up is recorded separately in
`docs/testing/kanban-v2-local-menu.md`. T063/T066 still need non-local dispatch/placement and
gesture integration. Worker tests alone do not prove completed board interaction or physical mobile support.
Outbound V2 moves remain gated. Real-stand testing is deferred by the maintainer; no deployment,
real Jira requests, commits or release are authorized by this checkpoint.
