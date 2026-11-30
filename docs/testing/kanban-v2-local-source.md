# Native local-source adapter and coordinator checkpoint

## Reuse decision

Extend the existing `V2BoardSurface` native query owner rather than inventing a saved-source
filter evaluator or using Jira `IssueRef` capture. Reuse the local worker, ownership coordinator
and `boardRevisionsV2`. Extract the duplicate saved-base fingerprint from `kanbanRuntime.ts`
and `noteActions.ts` into `src/kanban/config/savedOrigin.ts`; keep one implementation for
the native source fingerprint and persisted-origin verification.

## Implemented boundary

- `src/kanban/moves/nativeLocalSource.ts` captures tagged frontmatter only when it agrees with
  the native grouping value. Missing/null/empty-string remain distinct; mismatched cache/native
  scalars, multi-value, formula and file groupings cannot grant a local source.
- `src/kanban/V2BoardSurface.ts` records this expected value at native update time. Its current-source
  adapter checks exact TFile/path/ctime, active readable config, current native membership and a
  unique saved origin. Source identity contains native filters/grouping/view/file identity, not an
  account or Jira issue key. CAS still compares the originally captured value, never a newer
  persisted value silently adopted at command execution.
- `src/kanban/moves/moveCoordinator.ts` captures isolated immutable intent data and uses the worker
  only for explicitly captured local mode. Mode/source changes fail closed. Jira mode remains
  `v2-moves-not-ready`; unconfigured mode cannot dispatch. Ordinary-note placement in Jira mode
  is not implemented by this checkpoint.
- The saved base is reread before the write. Exact base creation stamp, unique view, raw config
  and source fingerprint must match. A cache/native source alone cannot authorize a changed disk
  origin. The local worker retains its in-transaction identity/source/ownership/CAS checks.
- Coordinator `refresh` remains a local read-only observation. It requires no live source/account
  and cannot replay an uncertain operation. Production UI/event wiring is still pending.

The source token identifies the native scope and exact file, not the current grouping value:
the worker's separate tagged CAS protects the value, while its own property write may trigger a
native regroup without changing authorization. If the write removes the note from a native filter
before verification, conservative `local-unconfirmed` is allowed; read-only observation can resolve
it without reacquiring write authority.

## Verification

- Full offline units: **660/660**, including 21 new source/coordinator/origin cases.
- TypeScript and scoped ESLint passed.
- Native Obsidian **1.10.3** suites `v2-local-source,v2-local-worker,v2-note-actions,v2-origin,v2-ownership`
  passed **30/30** assertions. The six production-source cases cover independent same-key notes,
  ordinary missing-value notes, stale captured values, persisted source drift, view disposal,
  lost acknowledgement/local refresh and physical restart. This is real Bases membership, not
  the earlier fixture source adapter.
- Shared-origin extraction also passed the actual-host note-action and V2 origin/recovery regressions.
- Evidence: `tmp/kanban-v2/local-source-evidence/e2e-report.json` and
  `tmp/kanban-v2/local-source-evidence/unit-report.json` (local gitignored artifacts).
  No UI controls/styles changed; no new gesture or visual acceptance is claimed.

## Follow-up and remaining boundaries

The follow-up `docs/testing/kanban-v2-local-menu.md` adds current-view reservation/release with
explicit plugin-wide scope confirmation, note-menu moves and local-unconfirmed Refresh/event
feedback. This source checkpoint's original native cases did not exercise that UI.
T063 still needs non-local dispatch/placement; T066 still needs card gestures/Jira integration.
Jira outbound moves remain disabled.
Real-stand testing remains deferred by the maintainer. No working-vault deployment or release.
