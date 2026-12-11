# Aggregated Jira service: T064

## T064 completion reuse decision (2026-11-19)

Extend the existing `MoveService.target`/`validate`/`latest`/journal sequence for V2, rather than
adding a second dispatcher. V2 status targets retain their multi-value definition and explicit
bindings/rules; operational revision is checked at every existing latest-source guard. Reuse
`resolveStatusCandidates` for fresh action selection and canonical already-current repair.
Add paired destination/action choice to `MoveRequest` without changing strict pending schema.
Singleton non-status V2 targets reuse the existing one-field validator; aggregates remain read-only.

Service-level V2 dispatch is authorized by the maintainer's request to finish T064. The V2
coordinator and UI remain gated until T065/T066; no real Jira/working-vault deployment is authorized.
Share the verified V2 request fixture between preflight and dispatch tests. Extend the native origin
suite with fake-Jira execution/fault/recovery checks; do not prove runtime behavior through mocks alone.

## Reuse decision

Extend `MoveService.preflight` in `src/kanban/moveService.ts`, reusing
`src/kanban/moves/statusRouting.ts` as the sole V2 candidate/rule evaluator, the scoped issue
coordinator, current saved-source identity checks, `fetchIssueFields`/`fetchDetailedTransitions`
and `TargetPermission`. Do not flatten multi-value columns through the V1 compatibility facade.

Existing entry points: `MoveService.preflight` currently blocks every V2 source; `moveLocked`
has its own independent V2 dispatch gate. `MoveCoordinatorV2` also rejects non-local movement,
and `V2BoardSurface` only installs local drag. Keep those dispatch/UI gates intact.

This checkpoint enables explicit **GET-only service preflight** for exactly bound V2 status
sources, not transitions, menu choices or ranking. Same-column local membership requires no remote
metadata. Other columns resolve explicit connection-scoped status IDs and fresh offers, narrowing
by exact issue-type rules before general rules. Multiple candidates remain blocked with
`action-choice-required` and named candidate descriptors; no UI is authorized to choose silently.
Non-status V2 targets stay gated.

Capture operational configuration, generation and local value before awaits, and recheck them
before publishing permission. Presentation-only edits do not become write authority. Account,
membership, mapping, ownership and pending guards reuse existing owners. No property leases
are held across network calls; this is not dispatch permission.

## Initial preflight-only boundary (superseded by T064 implementation below)

`MoveService.preflightV2Status` now reads the exact persisted note through the existing capture/
identity guards, snapshots operational configuration and generation, and obtains one fresh scoped
status/issue-type request plus one transition request for all non-current targets. It calls
`resolveStatusCandidates` without introducing a second rule evaluator. Current-column scalar
membership and invalid/fallback-only target sets require no remote metadata.

`TargetPermission.candidates` adds named canonical descriptors without introducing a new state
into legacy UI consumers. Ambiguity remains `blocked`/`action-choice-required`; singleton offers
may be displayed as `allowed`, but `MoveService.moveLocked` independently rejects all V2 dispatch.
No journal/transition payload, status PUT, local property write, card ranking or menu activation is
introduced. The existing V1 dispatch/recovery path is unchanged.

The new unit suite checks the public preflight entry point, shared reads, local no-op, canonical
choices, exact issue-type rules, connection isolation, required/unknown input, generation/routing/
local-value/ownership/account drift, safe presentation changes, binding creation stamps, all mode
gates and the still-blocked V2 mutation entry point. Native origin acceptance additionally uses
the real persisted-source runtime and local fake Jira, not the permissive unit source adapter.

## Accepted checkpoint (2026-11-19)

- **22** new public-service preflight tests; full offline suite **713/713**.
- TypeScript, scoped production ESLint and `git diff --check` pass.
- Isolated Obsidian **1.10.3**: **31/31** assertions across
  `v2-origin,v2-routing-editor,v2-local-drag,v2-ownership`. The native origin suite verifies
  canonical choices/rule narrowing and zero-request same-column preflight, while a subsequent
  actual V2 move request remains blocked before any dispatch/journal.
- Run: `/tmp/obsidian-board-e2e.VnnKWu`; retained native/unit reports:
  `tmp/kanban-v2/jira-preflight-evidence/`.
- No UI composition/styling changed; no new visual acceptance is claimed. Loaded bundle,
  compiled locales, manifests/package/version files and `data.json` have no diff.

At this initial checkpoint T064 remained partial: dispatch/journal outcomes and final selected-offer
validation were not yet connected. It did not enable V2 Jira moves or authorize working-vault
deployment, real Jira access, commits or releases.

The paragraph above records the earlier preflight-only checkpoint, superseded for the service
boundary by the T064 completion below. The coordinator/UI still remain gated.

## T064 implementation

- V2 status targets retain the represented-value set, connection-scoped bindings/rules and
  operational revision. They are never flattened to a legacy scalar or inferred from status names.
- Explicit choices carry both canonical destination and transition ID. Execution reads fresh
  status/type/offers and rejects missing/changed/required-input actions without a substitute.
  Exact type rules precede general rules. Same-column actual membership is a zero-network no-op.
- Canonical Jira already in the bound requested destination is a read-only repair case. It uses
  a durable journal and guarded local readback/write, but sends no transition/PUT. Unresolved
  action-only rules cannot establish that destination.
- Existing scoped issue locks, desktop capability, ownership/latest-source/mapping guards,
  journal-before-send, single POST/one-field PUT, canonical readback and independent diagnostics/
  pending cleanup are reused. Failure outcomes/recovery schema are unchanged.
- Singleton non-status V2 columns reuse supported field metadata/conversion; aggregated non-status
  destinations remain read-only. No-op/blocked/rejected/pending/success outcomes leave saved
  placement/ranking untouched, including pre-existing manual order.
- Shared `tests/__tests__/kanban/jiraMoveFixturesV2.ts` drives preflight and dispatch tests.
  Native `v2-origin` now submits two explicit service moves to fake Jira, verifies canonical
  status/body preservation and journalled readback failure followed by GET-only repair after
  a mode change. This is service acceptance, not gesture/menu transition acceptance.

### Offline verification after dispatch edits

Full offline suite: **742/742**, including **23** service-dispatch cases and **42** pure routing
cases. TypeScript/scoped production ESLint pass. Shared V1 move/transport/recovery tests remain
unchanged in meaning. Service tests cover named choices, removed-action rejection, required input,
exact-type precedence, no-op, canonical already-current repair/failure, identity/config/ownership
drift, rejection/lost acknowledgement/readback/write/journal/cleanup faults and one-field priority.
Pre-existing manual order is conserved across success/rejection/pending outcomes.

The first native run passed the V2 canonical transition and legacy transport/recovery suites, but
its return-transition fixture incorrectly assigned `Done` to two columns. Strict config decoding
correctly blocked that fixture before dispatch. The fixture now replaces the old current column
instead of creating duplicate membership; final native acceptance is recorded after that correction.

Final source audit also closed an existing unpinned-origin gap in `KanbanRuntime.resolveSource`.
V1 may historically share identical field roles; V2 routing is view-local and may not choose the
first of several eligible saved views just because roles match. Multiple candidates including V2
now require an explicit/pinned origin. `runtime.run(view, ...)` and captured recovery keep their
verified exact origin; no alternate view is borrowed. Unit/native tests cover distinct view IDs,
explicit reads and a zero-request rejection of an unpinned service move.

## T064 final acceptance (2026-11-19)

- Full offline units **742/742** after the final origin guard; TypeScript, scoped production
  ESLint, Prettier checks and `git diff --check` pass.
- Broad isolated Obsidian **1.10.3** regression: **187/187** across `v2-origin,v2-local-drag,
v2-ownership,us3-transport,us3-pending`; `/tmp/obsidian-board-e2e.da0rvY`. This run predates only
  the final unpinned-origin guard.
- Final-source native regression after that guard: **26/26** across `v2-origin,v2-local-drag,
v2-ownership`; `/tmp/obsidian-board-e2e.zAAvnd`. The origin suite includes **11** assertions and
  proves selected V2 execution, journalled failure/repair after mode change, exact identity and
  zero-request rejection of ambiguous unpinned routing.
- Retained reports: `tmp/kanban-v2/jira-dispatch-evidence/` (`unit-report.json`,
  `broad-native-report.json`, `final-native-report.json`).
- No UI/style source was changed, and no new visual/menu/gesture transition acceptance is claimed.
  Loaded bundle/compiled locales, manifests/package/version files and `data.json` have no diff.

T064's guarded **service** boundary is accepted. T063/T065/T066 remain separate:
the V2 coordinator/UI still rejects Jira movement; named choice interaction, ordinary-note
placement, manual ranking and precise gesture placement are unfinished. Only fake Jira was used;
no working-vault deployment, real Jira mutation, commit, version bump or release.

Subsequent T065/coordinator UI work is documented in `docs/testing/kanban-v2-jira-ui.md`.
It supersedes the UI gate described at this earlier T064 checkpoint for explicitly confirmed
Jira-bound notes only; ordinary-note placement and ranking remain separate.
