# Jira choice/coordinator/UI increment (T063/T065/T066)

## Reuse decision

Extend `KanbanMoveModal`'s existing compact note-picker variant, `inspectorLayout`,
`inspectorActionRow`, native footer buttons and theme styles. Named canonical destination/action
choices use the T064 `TargetPermission.candidates`, not a second permission evaluator.
Refresh offers before accepting a choice; disappearing actions return updated explanation/options,
never an alternative. Close/cancel or a changed native source invalidates callbacks.

Extend `MoveCoordinatorV2` with an optional exact-Jira host bound to `KanbanRuntime.run(view,ref)`.
Keep captured tagged local value, operational revision, saved origin, file identity and native
generation; never recapture the CAS expectation at drop. Reuse `MoveService` for all Jira work,
`BoardDrag` for provisional DOM restoration and the existing card/outcome/Refresh containers.

Ordinary-note placement, precise insertion and manual ranking require their own persisted
placement owner and remain open, rather than being silently routed to Jira or a local property write.
Verification uses the isolated fake Jira/Obsidian runner only; no working-vault deployment/release.

## Implemented boundary

- The compact picker adds named canonical choices using `TargetPermission.candidates`. A choice
  freezes connection/status/action IDs; revalidation cannot replace a disappearing action.
  Cancel/native close remains effective during a pending GET. Blocked required-input targets
  keep the safe configured-account Jira link. The native inspector layout owns scrolling,
  whole-row keyboard activation, theme tokens and the compact footer's 44px link hit area.
- `JiraMoveHostV2` pins `runtime.run(sourceView, ref)` and keeps the original frozen
  `captureRequestContext` object (not a structured clone). Its in-memory credential guard must
  remain attached: account/URL/API/token changes invalidate the original intent before another
  read or dispatch. No secret is serialized into the intent/context/journal.
- `MoveCoordinatorV2` compares exact file/ctime, native generation, tagged source value, source
  token, operational revision, saved origin and scoped Jira identity before/after asynchronous
  boundaries. Explicit local requests still use only the local worker. A Jira-mode ordinary or
  broken binding is not captured as a Jira intent or downgraded into a property write.
- `V2BoardSurface` connects the native note menu and `BoardDrag` to this coordinator. A singleton
  fresh drop can execute; an ambiguous drop opens the named chooser without writing. Sortable
  remains provisional and restores DOM before dispatch. Desktop capability/pending/busy guards
  disable Jira affordances without affecting local-mode transport-independent moves.
- Existing `runtime.report`/`runtime.consume` own retained outcomes and native-paint confirmation;
  compact card diagnostics expose GET-only pending Refresh in the existing inspector, distinct
  from local-unconfirmed. Consume on native
  state updates prevents an already displayed result from leaving a false busy confirmation.

## Verification scope

`tests/__tests__/kanban/jiraMoveModalV2.test.ts` covers exact choice/revalidation, cancellation
while waiting and required-input links. Its native Modal/Setting/element shims are only semantic
test scaffolding, not product evidence. `jiraCoordinatorV2.test.ts` covers native value/generation/
mode/origin/lifetime/account/URL/credential drift and no ordinary-note authorization.

`tests/e2e/board/v2-us3.mjs` drives actual native menus, keyboard selection, pointer drag,
workflow/account changes, required input and pending Refresh against isolated fake Jira.
It captures EN dark and RU light narrow modal/blocked/drag/pending states for personal inspection.
Wait for stable resized host geometry and completed prior issue work, not arbitrary gesture retries.

## Offline and broad host checkpoint

- Full offline suite **757/757**; TypeScript and scoped production ESLint pass.
  Source EN/RU parity: **469** keys with matching placeholders.
- Broad isolated Obsidian 1.10.3 run `/tmp/obsidian-board-e2e.RLlYT9`: **59/59** assertions across
  `v2-us3,v2-local-menu,v2-local-drag,v2-origin,us3-transport,v2-preview-diagnostics`.
  This predates only consolidating the identical safe Jira link markup into its existing helper.
- The fault test waits for a finalized `local-sync-failed` journal and released issue lock before
  testing explicit Refresh; the earlier pre-send `dispatching` marker is not a finished failure.
  V2 intentionally uses the compact diagnostics inspector, not the legacy paragraph/Refresh card.
- The read-only 429-note preview exposed unnecessary Jira-origin/Sortable work. Rejecting ordinary/
  broken bindings before capture and avoiding adapters without eligible grips restored its native
  metadata/diagnostics acceptance. No source expansion or automatic remote lookup was introduced.

## Final review checkpoint (2026-11-19)

- Final-source isolated Obsidian **1.10.3** `v2-us3`: **8/8** assertions;
  `/tmp/obsidian-board-e2e.Bbj1wz`, after the shared-link and native-close title-spacing edits.
  An additional physical ambiguous drop is verified to open a chooser without writing on Cancel.
- Personally inspected fresh EN dark target/Checking, focused named choice, stale workflow,
  required-input, ambiguous-drop chooser and compact pending inspector screenshots, plus the
  RU light **520px** named chooser. Checked hierarchy, exact metadata, focus/keyboard behavior,
  title clearance from native close, wrapping, footer priority/44px link, clipping and scroll regions.
- The long Russian title initially approached the native close hit area. Extend the existing
  property-modal title padding rule to the named Jira variant; the final screenshot confirms
  clean wrapping and close clearance. No parallel heading style was added.
- Retained **9** screenshots and reports: `tmp/kanban-v2/jira-ui-evidence/`
  (`unit-report.json`, `broad-native-report.json`, `final-native-report.json`).
- `git diff --check`, source locale parity and protected-output checks pass. Loaded `main.js`,
  compiled locales, manifests/package/version files and `data.json` have no diff.

T065 is accepted for this increment and ready for maintainer review. T063/T066 gain the confirmed
Jira note menu/drag path, but remain open for ordinary-note view-local placement, precise insertion/
manual ranking and physical mobile/minimum-host acceptance. T068–T071 are not claimed complete
by this checkpoint. No working-vault deployment, real Jira experiment, commit or release.
