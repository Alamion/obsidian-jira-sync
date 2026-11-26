# Maintainer follow-up: ordering, activity, responsive moves and creation

Historical increment; its deployment/status and several UX decisions were superseded.
Current handoff and acceptance point: `specs/001-kanban-board/interaction-review-20261124.md`
(«Передача в новую сессию»). Do not use this older status to infer the currently installed/loaded build.
Existing whole-card drag acceptance remains in `docs/testing/kanban-v2-whole-card-drag.md`.

## Requested scope

1. Drag cards to precise positions within the same column without changing status.
2. Replace the text stream above Search notes with a board-menu activity-history modal:
   severity, timestamps, filtering, search and useful action details.
3. Remove avoidable interaction delays after moves, including view-local ordinary placement.
4. Size columns to content up to the available viewport; retain bounded body scrolling.
5. Add an Add a card footer to columns, supporting local-note creation and creation of a new,
   explicitly bound Jira issue through a required/optional-field form.
6. Separate the card-creation template from the existing inbound Jira template; support global
   defaults and per-board inheritance/overrides.

## Verified reuse map

| Concern                   | Existing owner/callers                                                                                                                         | Decision                                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drag and click ownership  | `src/kanban/boardDrag.ts`, `src/kanban/cardRenderer.ts`, `src/kanban/V2BoardSurface.ts`                                                        | Extend the same adapter; keep linked titles and isolated controls.                                                                                    |
| Persisted order           | `src/interfaces/kanban.ts`, `src/kanban/config/boardCodec.ts`, `src/kanban/boardModel.ts`                                                      | Reuse `cardPlacement[property].manualOrder[columnId]` and exact path/ctime identities; no parallel rank format.                                       |
| Guarded view saves        | `src/kanban/config/boardDraft.ts`, `src/kanban/config/savedOrigin.ts`, `src/kanban/moves/moveCoordinator.ts`                                   | Preserve raw-origin CAS and introduce an explicit owner for queued own placement changes; do not bypass conflict guards.                              |
| Operation outcomes        | `src/kanban/kanbanRuntime.ts`, `src/kanban/JiraKanbanView.ts:updateMoveState`, `src/kanban/V2BoardSurface.ts`                                  | Stop rendering V2 outcome history in the legacy notice stream. Record structured activity independently of safety journals.                           |
| Inspector UI              | `src/kanban/BoardDiagnosticsModal.ts`, `src/kanban/inspectorLayout.ts`, `src/kanban/inspectorNoteRow.ts`                                       | Compose native controls and the shared fixed-controls/scrolling-results/footer layout.                                                                |
| Appearance/inheritance    | `src/kanban/settings/SettingsEditor.ts`, `src/kanban/settings/BoardSettingsModal.ts`, `src/kanban/config/resolveSettings.ts`                   | Reuse common global/local editors; creation settings are not display-only presentation.                                                               |
| Template picker/rendering | `src/settings/components/TemplateSuggest.ts`, `src/file_operations/getIssue.ts`, `src/tools/sectionTools.ts`, `src/default/defaultTemplate.ts` | Inspect/extract the existing template/marker pipeline for parameterized use; do not change `global.templatePath` to select a creation template.       |
| Existing Jira creation    | `src/commands/createIssue.ts`, `src/file_operations/createUpdateIssue.ts`, `src/api/projects.ts`                                               | Reuse field conversion and API semantics, not the active-account command flow. It asks only project/type/summary and is not a complete creation form. |
| Scoped remote writes      | `src/api/nodeMutationTransport.ts`, `src/api/nodeMutationRequest.ts`, `src/kanban/moveService.ts`, `src/kanban/moves/statusRouting.ts`         | Pin account/API/URL/credentials; never let a newly created issue borrow arbitrary board-source authority.                                             |
| Column bounds             | `src/kanban/V2BoardSurface.ts`, `src/kanban/columnCollapse.ts`, `src/kanban/cardLayoutStyles.ts`, `styles.css`                                 | Remove forced stretching; cap height by the host view, with only the card body scrolling and an accessible Add a card footer.                         |

## Ordering contract

- Same-column ordering is presentation-only for ordinary and Jira-bound cards: zero Jira GET/POST,
  zero frontmatter writes, no transition chooser and no Jira pending journal.
- Capture exact file identity, source membership, property, displayed column and sibling/parent
  scope. Capture an exact before/after anchor; never infer a different anchor after an async wait.
- Preserve unrelated/filtered-out ordering records; stale/replaced files and changed scopes fail
  closed. Native sort is the fallback for unranked entries and explicit reset.
- Extend the existing model's sorting of top-level cards and displayed children. A rank change
  never re-parents a child or changes its real status.
- Show an actual insertion marker. Preserve keyboard/menu alternatives through the same owner.
- Cross-column placement records are committed only after a confirmed underlying local/Jira
  move, unless the operation is genuine ordinary view-only placement.

## Responsive interaction contract

- Measure press/drop, local save, Base persistence/read acknowledgement, scoped preflight,
  remote mutation/readback and next accepted gesture separately.
- The existing 500ms release-click guard suppresses synthetic clicks; do not equate it with a
  necessary drag cooldown or remove it blindly.
- Current ordinary placement uses `saveBoardDraftV2`; while its Base raw config is being saved,
  `captureBoardOrigin` can be unavailable for all cards. This is a verified design bottleneck,
  not evidence that every observed delay has the same cause.
- Introduce a bounded optimistic view-placement projection and a serialized/coalescing owner
  for the view's own saves. Subsequent gestures use current projected order while retaining the
  original exact note/property expectations for actual writes.
- External raw-config/source/identity changes must not be mistaken for acknowledgement of an
  own save. Conflicts/uncertainty stop persistence and remain inspectable; never overwrite or
  silently roll back a newer user edit.
- Other cards stay interactive while one Jira issue is awaiting confirmation. Concurrent
  conflicting transitions of that same issue must remain serialized/blocked; a pending
  projection is not remote confirmation.
- The activity-history persistence path is best-effort and off the critical path. It cannot
  replace or weaken required pre-send safety journalling.

## Activity history contract

- Add a board-menu entry beside settings/status refresh, not a permanent text panel.
- Store bounded structured events with severity, timestamp, operation ID/type, exact board
  identity, note/issue/account identifiers, normalized outcome/reason and useful duration data.
- Scope filters to the originating board; offer severity/type/time/search filters and bounded
  rendering with empty/error states. Dates use the user's locale.
- Reuse native icons/theme tokens and shared inspector layout; do not create a second
  notification system. Durable pending/outdated/local-unconfirmed states retain existing
  badges/diagnostics and recovery actions.
- Do not record credentials, headers, raw API bodies, template contents, full form values or
  arbitrary exception strings. Clearing activity must never clear safety journals.
- Retention/persistence policy is a product choice, separate from recovery durability.

## Creation and template contract

- An Add a card action captures the originating saved view, column/property, allowed scalar
  choices, source and independent creation-template settings. Aggregates require an explicit
  represented-value choice.
- Resolve a writable folder inside the current source. Infer only a unique supported folder
  constraint; otherwise require an explicit destination and validate it. Never broaden a Base
  filter to make a new note visible.
- The creation template has its own global default and per-board override/reset. Inbound
  `global.templatePath` remains unchanged. Preserve the existing marker/interpolation semantics
  where applicable; no arbitrary template-code execution is introduced.
- Local creation has no Jira calls, implicit binding or fake identity inherited from a template.
  In local mode, the grouping-property ownership contract still applies. In Jira mode, genuine
  ordinary creation uses view-local placement rather than forging canonical Jira status.
- Jira creation explicitly selects a configured connection, project and issue type. Load all
  pages of current create metadata for that scope; stale responses cannot replace a newer
  form. Required and optional fields are visible/searchable; types/options/defaults are validated.
- An unsupported required field blocks submission with a useful explanation/Open in Jira.
  Never silently omit required data or pass a guessed default.
- Server/Cloud user identities and rich-text formats differ; reuse existing conversion helpers
  only with the captured account/API, not `getCurrentConnection()` at send time.
- A create intent must be durable before the one POST. A lost response must never trigger an
  automatic second creation. Creation needs its own journal schema because an issue key may
  not exist yet; do not overload `pendingKanbanSync`.
- After confirmed creation/readback, materialize the note with a safe web issue link and save
  its explicit path/ctime/key/account binding only under verified source/view ownership.
- Maintainer decision (2026-11-20): Jira creation is allowed **only in the workflow's initial
  status**. Other columns offer local creation, not a create-then-transition remote operation.
  No automatic transition follows creation. Arbitrary `fields.status` in a create payload is
  not a valid general solution.
- Initial-status capability is scoped to connection/project/type and must have explicit,
  current evidence or reviewed configuration. Never infer it from a translated name, status
  category, list position or the globally selected account. Verify canonical status after POST;
  a mismatch is reported as a real creation outcome, never repaired by an unrequested transition.
- If a remote issue exists but local note/binding/target transition fails, expose the real
  partial outcome and link to that exact issue. Never automatically delete it, claim it was
  created in the requested status, or offer a blind retry of POST.

## Read-only live discovery

On 2026-11-20, both reviewed project/type metadata endpoints returned HTTP 200:

- Server v2 TEAMTEST / Task: 17 fields, including required project, issue type, summary and
  reporter; user lookup, custom text/number/option and additional optional fields are present.
- Cloud v3 KBSMOKE / Task: 18 fields, including required project, issue type and summary;
  date/team/custom fields and user lookup differ from Server.
- Sanitized schema evidence is in `tmp/kanban-v2/dev-rollout/create-metadata-discovery.json`.
  No Jira creation/update was performed for this discovery.

## Delivery and verification order

1. Exact-anchor/manual-order model tests, guarded position writer and insertion UI.
2. Queued view-placement persistence and measured repeated-drag responsiveness; unrelated-card
   interactivity while preserving same-issue safety.
3. Structured bounded activity owner/modal; remove legacy V2 notice stream without losing
   unresolved-state access.
4. Content-height columns and Add a card local flow, including separate inheritable template
   and creation-folder source checks.
5. Scoped Server/Cloud metadata forms, creation journal, one-POST flow, canonical readback and
   explicit binding, with Jira creation restricted to the initial status.
6. Fresh normal/narrow, light/dark, EN/RU real-host screenshots after the last UI edit;
   physical drag/keyboard, rapid successive operations, source/config conflicts, failed save,
   required fields, partial/unknown creation and restart tests.

## Implementation checkpoint

- Follow-up reuse decision: creation settings will be optional `creation` records on defaults and
  the saved view, outside display-only `presentation`. A shared native Setting/CollapsibleSection
  editor will compose into the existing global and board editors. Empty template means the
  built-in blank card, never `global.templatePath`; individual reset restores inheritance.
- Local creation will reuse `sourceAllowsNotePath`, `noteActionPath`, `localNoteCopy` and the
  property-ownership lease. The supported source subset is conjunctions of folder/Markdown
  constraints; unsupported filters fail closed before creating a file. Do not silently infer
  arbitrary filters or fall back to a folder outside the source.
- Actual-host history check found that `DataAdapter.rename` cannot publish over an existing
  history file. Use public `DataAdapter.process` for atomic existing-file updates with a raw
  comparison; preserve externally changed/malformed history rather than remove-and-rename.
- Current composition includes the placement queue/rank UI, activity modal, content-height
  columns, independent inherited creation settings and local/Jira creation forms. Jira creation
  has its own unknown-key journal, explicit initial-status review/save, one POST, canonical GET,
  exact note creation and journalled path/ctime before binding.
- Added explicit creation recovery: a user may associate the original issue key after checking
  it in Jira. Recovery performs GET-only project/type/initial-status checks, reuses exact recorded
  note identity when present and finishes local binding; it never repeats creation. Foreign
  scopes, replaced notes and conflicting bindings fail closed. Unknown records remain inspectable
  through history and an account-verified Jira search link.
- `CreationJournal` serializes writes and reload hydration through the vault adapter owner.
  Late disposed-owner writes are rejected; global settings saves await journal hydration so an
  old in-flight journal cannot disappear behind a freshly loaded settings snapshot.
- Final checks: **841/841** offline units, TypeScript/scoped ESLint and **60/60** broad native
  Obsidian 1.10.3 assertions passed. Fresh EN dark/RU light normal/narrow/short screenshots were
  personally inspected after the last UI edit. Real isolated-host forms created TEAMTEST-13 and
  KBSMOKE-6 in initial status, with two POSTs and no transitions. Final exact-link/hidden-field/
  rejected-request refinements passed offline/native acceptance without extra remote issues.
  Evidence: `docs/testing/kanban-v2-followup.md`. Dev activation remains a manual guarded reload.
  The updater itself passed a real isolated-host hot reload, preserving settings bytes and
  creating its backup; the working dev vault has not been reloaded by the agent.

- `src/kanban/moves/manualOrder.ts` now implements the pure exact-source/anchor rank edit using
  the existing placement format. It preserves hidden rank records and ordinary assignments,
  rejects stale/foreign/duplicate identities and leaves operational/presentation revisions alone.
- `tests/__tests__/kanban/manualOrderV2.test.ts`: 12 cases passed after the initial red import
  failure; full offline suite passed **777/777** in 64 files. TypeScript and scoped ESLint passed.
- The 777-test pure-model checkpoint is historical; later composition is described above.
  No new follow-up bundle has been deployed to dev.

Keep the current dev plugin unchanged while developing/testing these increments; deploy a verified
increment with backup/reload, not an in-place build.
