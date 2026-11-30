# Captured recovery across V2 configuration changes (T059/T067)

## Reuse decision and boundary

Extend `src/kanban/pendingSyncStore.ts` and `src/kanban/kanbanRuntime.ts`, not a new recovery
dispatcher. Reuse `captureKanbanNote`/`writeKanbanProperties` for exact identity, mapping and
ownership checks, `withRecovery` for a durable-record-only temporary scope, and existing independent
pending/outdated stores. No new UI, outbound V2 dispatch or real-stand experimentation.

Existing coverage: `tests/__tests__/kanban/originV2.test.ts`, `pendingSync.test.ts`,
`closedSource.test.ts`, and `tests/e2e/board/v2-origin.mjs`. Add the cross-product of V2 modes,
captured affected/status ownership, interrupted cleanup and strict hydrated-store identity in
`tests/__tests__/kanban/recoveryV2.test.ts`; extend the existing native origin suite for the real
persisted ownership/recovery boundary. Do not infer host acceptance from mocked vault tests.

Recovery is GET-only remotely; eligible repair can write only captured local properties.
Blocked or unreadable ownership must preserve notes and journals. Once safely restored, the first
eligible refresh observes current remote state without replaying a transition or old local target.

## Implementation and offline checks

The new recovery suite has **18 cases**, using the production runtime/closed-source resolver and
captured crash records. It covers all three V2 modes with no new binding, conflicts in affected and
status properties before/after GET, opaque policy, unsupported filters, missing source, key/account/
mapping drift, interrupted pending cleanup, independent diagnostic cleanup and forged scope teardown.

One red test found duplicate operation IDs accepted in hydrated records for distinct scoped issues.
`readPendingKanbanEntries` now rejects those IDs; pending add/update/remove/rename callbacks share
that validated reader. Existing unique connection/issue checks remain. Both refresh and direct
cleanup reject the ambiguous journal without modifying either record.

Full offline suite: **691/691**. Focused recovery/pending/closed-source suite: **79/79**.
TypeScript and scoped production ESLint pass. No UI source changed in this increment, so no new
visual acceptance is claimed or required; the prior warning/drag visual checkpoint remains separate.

Native verification uses `v2-origin,v2-ownership,us3-pending,us3-restart` in isolated Obsidian 1.10.3.
The origin suite persists unreadable ownership before physical restart, checks reservation blocking,
restores policy, rejects duplicate hydrated IDs, then requires first-refresh GET-only repair.
Fault policy injection is isolated fixture setup, not an exposed registry-repair feature.

## Final native checkpoint (2026-11-18)

Isolated Obsidian **1.10.3** passed **164/164** assertions across `v2-origin,v2-ownership,
us3-pending,us3-restart`, including the two new native policy/journal checks. The run verifies
physical restart, opaque policy preservation, first-eligible repair after restoration, independent
pending/outdated cleanup failures, exact-file/account evidence, non-status affected-field repair
and zero recovery replay/rollback. Original explicit mutations use the local fake Jira fixture only.

Run: `/tmp/obsidian-board-e2e.o8ok0K`; retained reports:
`tmp/kanban-v2/recovery-evidence/e2e-report.json` and
`tmp/kanban-v2/recovery-evidence/unit-report.json`.

T059/T067 are accepted for captured recovery. This does not complete outbound V2 Jira moves,
ranking/placement, migration UI, global ownership repair or physical-mobile/minimum-host acceptance.
No loaded checkout bundle/compiled locales, working-vault deployment, real Jira requests, commits,
version bump or release.
