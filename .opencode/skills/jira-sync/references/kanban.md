# Kanban/Bases — current contracts and reuse

Start with [architecture](kanban-architecture.md) for the complete board/manual
refresh flow, [development](development.md) for cross-area owners, and
[automation](automation.md) for scheduled pulls/JQL. This reference describes
current behavior and constraints; task/acceptance history belongs in specs.

## UI reuse owners

| Need                              | Existing owner                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Global/view appearance forms      | `src/kanban/settings/SettingsEditor.ts`, `src/kanban/config/settingsDraft.ts`                                             |
| Columns, values, width and colors | `src/kanban/settings/ColumnEditor.ts`, `ColumnAppearanceEditor.ts`, `widthControl.ts` in the same directory               |
| Card rows/cells and preview       | `src/kanban/settings/CardLayoutEditor.ts`, `src/kanban/cardLayout.ts`                                                     |
| Grips/insertion/keyboard reorder  | `src/kanban/settings/editorDrag.ts`                                                                                       |
| Bounded inspector and note rows   | `src/kanban/inspectorLayout.ts`, `src/kanban/inspectorNoteRow.ts`                                                         |
| Native note menu/mutations        | `src/kanban/noteActions.ts`, `src/file_operations/kanbanNoteActions.ts`                                                   |
| Sections and controls             | `src/settings/CollapsibleSection.ts`, native `Setting`, `Modal`, `Menu`, `Notice`                                         |
| Styles                            | `src/styles/README.md` → authored component CSS, bundled root `styles.css`                                                |
| Permission/dispatch               | `src/kanban/movePermissions.ts`, `src/kanban/moveService.ts`                                                              |
| Scoped routing                    | `src/kanban/moves/statusRouting.ts`, `src/kanban/settings/RoutingEditor.ts`, `routingDraft.ts` in that settings directory |

Global appearance defaults are the last settings section, after statistics.
`src/settings/components/KanbanSettingsComponent.ts` and board settings compose
the same editor. Sparse display overrides inherit independently; layouts/color
maps replace atomically. Membership/columns/placements/collapse stay view-local.
Settings and previews never grant Jira authority or execute mutations.

`src/kanban/settings/CardLayoutEditor.ts` has focusable row and preview regions.
`src/styles/kanban/card-layout-editor.css` bounds them only under
`.jira-kanban-global-settings`; title/add/new-row and layout Apply/Discard are
outside. Board settings keep their native modal scroll owner rather than a second
nested row scroller. Reuse `sortableEditor` and the existing draft/commit path;
do not cap data, truncate saved rows or change the eight-row add guard to solve
overflow. Scale/native readback: `tests/e2e/board/v2-settings-layout-scale.mjs`;
existing drag/persistence regression: `v2-us7`.
Global defaults recovery initially hides its Refresh Setting with both `hidden`
and inline `display: none` for host compatibility. When persistence becomes
uncertain, clear `hidden` and use native `HTMLElement.show()` to restore display;
changing `hidden` alone leaves recovery inaccessible. Do not assign a static
inline display value: the pinned scanner rejects that; retain its severity.
The existing `v2-us7` lost-ack/readback fixture owns this regression.
Board-local recovery in `src/kanban/settings/BoardSettingsModal.ts` follows the
same native hide/show rule alongside its `hidden` flag. Initial Refresh must not
render; after uncertain verification it must be reachable and confirm via fresh
readback, never replay the write. `v2-us6` covers initial visibility and a real
native setter with one injected failed verification, then successful Refresh.
`editorDrag.ts:dragImage` temporarily locks modal height; cleanup restores the
previous inline declaration and priority (or absence), not an unconditional clear.

V2 column count styling belongs to `src/styles/kanban/board.css`: the direct
header count inherits the configured title color, like its chevron, in expanded
and collapsed columns. Do not rely on the shared muted count rule or add inline
static colors. Existing `v2-us6` verifies actual computed colors and contrast
settings; V1's separate muted style is unchanged.

## Configuration and rendering

- `src/kanban/JiraKanbanView.ts` adapts native Base query results;
  `src/kanban/V2BoardSurface.ts` composes the current view.
  `src/kanban/boardModel.ts` retains complete source membership independently of DOM.
- `src/kanban/config/boardCodec.ts` preserves unknown/future payloads read-only.
  V1 reading/settings/recovery remain supported; don't rewrite opaque backups.
  `src/kanban/boardConfig.ts:resetLegacyGroupOrder` resets both legacy options and
  native groupOrder to restore full source membership.
- `src/kanban/config/savedOrigin.ts` verifies exact Base path/ctime, unique view,
  raw config and native source fingerprint. Cached acknowledgement/focus is not
  authority. Operational and presentation revisions differ.
- Current membership requires confirmed exact path/ctime/key/connection bindings.
  Keys, links and sole configured account do not auto-bind a note.
  `src/kanban/config/jiraMembership.ts` owns classification.
- `src/kanban/ProgressiveCardColumn.ts` incrementally mounts sibling prefixes
  (40 new cards/frame/column, shared across nested lists), not constant-memory
  virtualization: visited cards may stay mounted. Collapsed columns start empty.
  Complete model owns counts/search/hierarchy/refresh/rank scope. Appends pause
  during gestures, preserve focus/scroll and resolve current native Values
  synchronously; lazy queues never retain native query entries.
- `src/kanban/settings/connectionSuggestion.ts` recognizes whole canonical web/
  Markdown links, not arbitrary prose. `src/kanban/settings/bindingReview.ts`
  plans bulk suggestions across the entire source, not a filtered page.
  Accept all rechecks original hints, exact file/account and symmetric duplicates;
  it only edits the existing draft. Hints never grant membership automatically.
  Avoid per-card full-origin reads/metadata fan-out.
- `src/kanban/fieldPresentation.ts`, `src/kanban/cardLayout.ts` and
  `src/kanban/cardRenderer.ts` own formatting and field-level actions. Preserve
  zero/false, missing values, safe URL/wiki links, title/formula fallback and
  independent drag/body/control activation.
- Shared distributed CSS must style portals/modals without an open board.
  Never inject per-view/global `<style>` or restore monolithic style strings.

## Creation, import and unbound-note feedback

- `src/kanban/creation/LocalCardModal.ts` owns one Add dialog and retained
  local/create/import panels; `src/kanban/creation/JiraCardForm.ts` supplies the
  Jira form. Mode switches preserve drafts. `importPreferences.ts` in that
  directory remembers import connection separately from creation preferences.
- `src/kanban/creation/boardIssueImport.ts` validates captured account/source/
  template/filename intent, full issue response and duplicate lookup. It composes
  `src/file_operations/issueImportCoordinator.ts` / `src/file_operations/getIssue.ts`,
  then `src/kanban/creation/noteJiraBinding.ts` verifies exact saved binding.
  Existing verified notes anywhere prevent duplicate creation.
- Preserve partial created files for inspection; do not rollback, auto-move an
  existing note or report success before exact readback/stamp/binding.
  `src/default/obsidianJiraFieldsMapping.ts` supplies read-only `parent_key`;
  custom mappings retain precedence.
- Optional unbound warnings explain a Jira-key note without valid unambiguous
  membership; no suggested link/key becomes authorization.
  Distinguish an unavailable Jira action from an unmatched column value;
  never require manual IDs for ordinary name matching.
- `src/kanban/config/creationSettings.ts` resolves per-setting view → Kanban global
  → main template/folder defaults. Explicit blank means blank template/vault root;
  do not replace the global folder with a Base source folder. Source constraints
  must admit the configured destination.
- `src/kanban/creation/localCard.ts` uses existing source/name/template/ownership
  helpers. Supported folder/Markdown conjunctions are not arbitrary formula/OR
  filters. Ordinary creation never overwrites; local mode requires reservation.
  Reuse `src/tools/filesUtils.ts:ensureVaultFolder` only for explicit creation,
  not background imports. Validate source/template/filename before remote POST.
  Board templates preserve identity properties and both tracker formats; use
  `src/tools/sectionTools.ts` tracker protection for marker reads and writes.
  Folder automation retains its sanitizing policy; duplicates use `localNoteCopy`.
  `src/main.ts` reserves identity-bearing local paths before creation, persists
  exact ctime and tracks rename/delete. `src/tools/cacheUtils.ts:isLocalCard`
  excludes them and pending creations from inference, cache and import lookup.
  Only confirmed explicit binding releases a local origin via `KanbanRuntime`.
  `src/file_operations/getIssue.ts:findFileByIssueKey` skips the global template
  and the operation's effective template even when they contain a matching key.
- `src/tools/mapObsidianJiraFields.ts:projectBoardNote` shares board import and
  creation projection (template, marker, role and custom targets, one related
  read budget). Import is strict. Only post-create projection isolates field
  errors. Never publish a partial receipt. Retry `note-created` from current
  bytes under the issue lease and `vault.process`, with current mapped status,
  exact file and user confirmation. Test `v2-creation`, `v2-jira-creation`,
  `v2-issue-import` and `v2-timekeep-card` via `tests/e2e/run-isolated.sh`.
- `src/kanban/creation/createMetadata.ts` / `createFields.ts` in that directory
  own scoped paginated metadata/options/user identities. Reporter is Jira-managed:
  omit it and reject overrides, without disabling editable Assignee.
  Unsupported required fields block, optional unsupported fields explain.
- `src/kanban/creation/createService.ts`, `creationJournal.ts` and
  `boardJiraCreation.ts` in that directory own one POST and distinct durable
  `pendingKanbanCreation`. Persist journal before send; retain known key then
  exact note stamp before binding. Uncertain POST/local/readback outcomes block
  repeats, never replay/rollback/delete. Settings serialization awaits hydration
  and blocks on uncertain journal persistence.
- Jira picks initial status; canonical readback places the note in its actual
  configured status column. Initiality policy is a readback guard, not an override
  or automatic transition. Import also retains actual Jira status.
  New issue creation retains recovery when its status cannot be represented.
  Import can bind an issue whose actual status is hidden by the view.
  Lost-key recovery needs explicit association, GET-only project/type/status checks
  and exact saved source/stamp. No inferred replacement note identity.
- `src/api/base.ts:postScopedIssueCreation` alone retains successful POST body for
  the new key; ordinary moves/updates still discard it and use canonical GET.
  Keep the main creation template fixture and explicit unsupported-template errors;
  simplified marker-free templates cannot prove real template compatibility.

## Manual refresh, optimization and results

- Toolbar refresh is full mapped-note pull with optional changed-only/JQL.
  Diagnostics invoke the same modal/service with explicit status-only scope.
  Do not add a second general menu refresh or copy the service/modal.
  Additive discovery searches only `key`; Jira Server then omits `fields`, which
  `fetchIssuesByJQL` accepts for key-only pages (see ordinary-sync search rules).
- `src/kanban/refreshPreferences.ts` remembers mode/JQL per Base path/ctime/view,
  including Cancel/restart and verified rename. Legacy vault preference is only
  a read-only fallback. Replaced identities cannot inherit preferences.
- `src/kanban/StatusRefreshModal.ts` / `src/kanban/inspectorLayout.ts` own initially
  collapsed help, preparation/progress/results, stop/close and preserved scroll
  anchor and local result-filter/search semantics.
  Changed-only omits already-current and unbound results, not real updates/errors.
- `src/kanban/incrementalRefresh.ts` batches read-only remote `updated` checks
  (40 keys, 1600 key-list characters). Standard Cloud uses enhanced tokens; other
  Jira uses offset search. Custom-domain enhanced detection is unsupported.
  Omissions/missing dates force full GET. Search failure/429 stops that account
  for the invocation without fan-out/retry; full refresh remains available.
- `src/kanban/statusRefresh.ts` performs guarded full GET/mapping for dirty,
  unverified, changed or diagnostic-bearing notes. `activeRelatedConfigs`
  bypasses the timestamp shortcut for notes with related properties: a source
  change need not update the main issue. Search data is never mapped
  directly; optimization never bypasses pending/identity/ownership/mapping checks.
- `src/kanban/refreshBaselines.ts` owns optional schema-1 evidence, max 10000.
  Identity includes captured connection/base/account/API/key and exact path/ctime;
  SHA-256 covers content and mapping contract including expand/reserved properties.
  Full pulls invalidate prior evidence and seed only exact verified readback with
  valid remote updated. Preserve corrupt/future stores; missing Web Crypto
  disables skipping. Authored converter identity, not minified names, drives hashes.
- `createBaselineBatch` pre-invalidates target evidence, checkpoints every 40
  successes and flushes on completion. Cancellation drops uncommitted optimization;
  overlapping batches invalidate stale snapshots/staged entries. Standalone calls
  persist immediately. Never batch pre-dispatch creation/pending journals.
- For timestamp-eligible notes, use an explicit full pull for search lag,
  time-dependent converters and changes that do not bump `updated`.
- Status-only repair maps one configured frontmatter field with atomic compare;
  unrelated text/local-stage properties remain unchanged. Safe bindings required.
  `src/kanban/pendingSyncStore.ts` owns durable warning clearance.
- `src/kanban/boardDiagnostics.ts`, `diagnosticMessages.ts` and
  `BoardDiagnosticsModal.ts` in that directory own grouped causes, exact rows,
  search/filter and pagination. Hidden-note inspection uses `HiddenNotesModal.ts`.
  New native generations close stale inspectors. Full filter matches, not a page,
  define refresh scope; policy-hidden notes remain diagnosable.

## Movement and uncertainty

- `src/kanban/moves/moveCoordinator.ts` keeps ordinary placement, local-property
  changes and Jira mutations separate. Menu and `src/kanban/boardDrag.ts` share
  captured intent; never recapture expected source value at drop.
- Ordinary placement/rank uses `src/kanban/moves/viewPlacementQueue.ts`,
  `src/kanban/moves/manualOrder.ts` and exact saved config. No note-property,
  Jira or pending-journal write. Revalidate source/membership/config/file identity.
- Local mode uses `src/kanban/moves/nativeLocalSource.ts`,
  `src/kanban/moves/localMoveService.ts` and
  `src/file_operations/localKanbanMove.ts`. Tagged persisted source values must
  agree with native grouping. Missing/null/empty remain distinct. Formula/file,
  ambiguous/multivalue/no-value-clear targets are read-only.
  Property lease + exact-file atomic one-property CAS/readback are mandatory.
- `src/kanban/moves/propertyOwnership.ts` and
  `src/kanban/config/localStageRegistry.ts` own plugin-wide reservation, even
  after view closure. `src/kanban/settings/LocalPropertyModal.ts` confirms exact
  owner sets and distinct reserve/shared-release/last-owner effects.
  No implicit reservation. Stale/failed saves publish no permission.
- Local-unconfirmed blocks repeats until coalesced read-only observation sees
  current source/target/external value. `src/kanban/localMoveFeedback.ts` owns
  card/retained warning and Refresh. No replay/rollback/Jira pending journal.
  Rename/duplicate/trash are blocked during exact-file active/uncertain local work.
- `src/kanban/moves/statusRouting.ts` matches unbound string values by exact
  destination name, never column label/action name. `src/kanban/moveService.ts`
  passes current ID and name for hints and dispatch (including repair without offers).
  Scoped explicit IDs take precedence and cannot be borrowed by another value.
  Keep the existing collapsed `routing` section in `BoardSettingsModal.ts` for
  advanced exceptions. Never persist inferred IDs. Exact-type-over-general rules
  still constrain fresh offers. Multiple candidates require
  named choice; required input/unknown actions block. Descriptors are not authority.
  Canonical same-column membership is zero-network no-op.
- `src/kanban/moveService.ts` revalidates exact source/account/mapping/ownership/
  pending state and fresh chosen destination/action before journal-before-send.
  Status uses transition POST; supported non-status writes one field.
  Non-status aggregates are read-only. No silent action substitute.
  Canonical already-current permits journalled local repair, not another transition.
- Pin originating view with `runtime.run(view, ...)`; never choose the first
  matching view. Preserve frozen RequestContext object reference: cloning loses
  its WeakMap credential guard. Presentation changes don't redirect operations.
- `src/modals/kanbanMove.ts` supplies native scalar/named-action variants with the
  existing inspector/footer. Cancel remains effective during GET.
  Broken Jira binding never downgrades to ordinary placement.
- `PendingSyncStore` / `KanbanRuntime.withRecovery` use exact durable operation
  identity, not fresh membership. Validate unique issue scopes AND operation IDs.
  Duplicate IDs preserve opaque journals. Ownership failure retains recovery;
  restoration permits read-only observation/repair, never operation replay.
  Failed independent diagnostic cleanup does not resurrect cleared pending state.
- `src/kanban/noteActions.ts` honors configured trash mode. Native false plus
  verified unchanged bytes/identity is refusal; exceptions/inconsistent state are
  uncertain. Never fall back to deletion or change vault preferences.

## Timekeep and verification

- `src/kanban/integrations/timekeep.ts` and
  `src/kanban/integrations/timekeepFormat.ts` own tracker semantics; cards reuse
  existing note blocks, never create/clone running trackers. Don't use the legacy
  reporting parser in `src/tools/timeTracker.ts` as a safe mutation boundary.
- `analyzeTimerData` classifies valid/warning/malformed with the same structural
  depth/count/date bounds. Only completed leaf intervals with end before start
  are warnings, with index paths and excluded count. `timerBlocks` retains their
  data; `timerState` omits those leaves from totals without rewriting them.
  `validTimerData` remains strict for `kanbanNoteActions.ts` copy cleanup.
  Do not pass tolerant classification to the copy caller or admit arbitrary
  malformed data. Future-active Stop still conflicts.
- Warning rows retain the ordinary duration and warning icon/count, not explanatory
  paragraphs, incomplete-total text suffixes or a Close action. Use one native
  Obsidian tooltip: public `setTooltip` for hover and `displayTooltip` (since
  1.8.7) for focus/click/touch activation. The same localized text explains the
  excluded intervals/incomplete total and supplies the accessible name. Never add
  a browser `title` as a second tooltip or a custom overlay. Keep the tooltip out
  of card flow: inline help can move nearby
  timer controls during pointer activation. Help remains available when separate
  plugin/uncertain/file guards block writes. Styling belongs to native tooltips;
  icon presentation stays in `kanban/timekeep.css`.
- `KanbanRuntime.getTimekeepCards()` lazily owns one child service, clock and
  per-file locks/cache. All tracker fences have separate controls; absent blocks
  omit the entire cell/row, malformed blocks remain explained/non-writing.
  Editor preview never receives a writer.
- Match selected fence ordinal + expected raw + count under `vault.process`;
  preserve unknown JSON/surrounding Markdown/CRLF and reject YAML/comments/examples
  or unterminated regions. Nullable recursive entries/transient IDs aren't stable
  mutation identity. Stale state invalidates actions; uncertain save offers
  read-only Refresh, never automatic retry.
- Coalesce cachedRead per file; retain up to 128 inactive normal states across
  remounts without evicting busy/uncertain state. Modify invalidates reads; discard
  obsolete in-flight results and publish actual transaction bytes. Clock repaints
  running/capability-changed mounts, not the native query/model.
- Native Timekeep interop needs both already-open tracker and external writes/
  restart proof. `E2E_TIMEKEEP_DIR` supplies runtime artifacts only, never data.json
  or neighboring-plugin changes. Native tab opening may reuse an empty leaf:
  assert surviving board/target, not mandatory leaf-count increment.
- On Obsidian 1.15.1 the native hover tooltip for reversed history may not
  appear. Check focus/click separately; the warning count and Start/Stop
  do not rely on the tooltip. Record the actual host with the result.
- Native `v2-timekeep-card` invokes `proveHistoryWarning` and
  `inspectHistoryWarning` from `tests/e2e/board/v2-timekeep-proof.mjs` for the
  warning → Start → Stop → reopen cycle, exact old entry/other-block preservation,
  sum readback and EN/RU light/dark normal/narrow explanation checks. Standalone
  `v2-timekeep-proof` remains the native third-party interop scenario.
- Android fixtures compose `tests/e2e/prepare-device-vault.mjs` through
  `tests/e2e/prepare-android-acceptance.mjs`: new output only, explicit jira-sync/
  Timekeep runtime allowlists, no working plugin data or credentials. It also
  seeds 100 mappings, 24 layout fields/8 rows and a 260-entry stopped report.
  `tests/e2e/android-acceptance-fixture.test.mjs` covers transfer boundaries and
  overwrite refusal. `tests/e2e/cdp-android-timekeep.mjs` selects an explicit test
  vault/serial, drives real touch events and reuses `proveHistoryWarning`.
  The shared proof accepts localized Start/Stop prefixes and compares **all**
  previous entries, so repeat runs append evidence without resetting history.
  It snapshots actual post-load settings before mutations: comparing a fresh
  generated data.json with loaded settings can confuse normal migration/default
  serialization with scenario writes. Phone screenshots use explicit-serial ADB;
  CDP capture can hang after Android WebView reload even while the screen is awake.
  WebView reload is not cold app startup; observed WebView HTTP is not native-bridge
  visibility. Keep these limitations explicit in device reports.
  `tests/e2e/cdp-android-final-inventory.mjs` adapts desktop inventory/layout checks:
  idempotent disabled-rule preparation only in the explicit disposable vault,
  then a no-write baseline. A separate local-format board inherits the 24-field
  global layout; legacy `Flat.base` is not that editor.
  `tests/e2e/cdp-android-native-timekeep.mjs` checks an already-open native renderer
  against external transactional writes, then native Stop/Start/Stop. Reruns
  retain all prior intervals and select the stable visible Start control.
  `tests/e2e/cdp-device-smoke.mjs` accepts the composed offline-Android fixture,
  retains exact-manifest/hash checks and supports `--serial` for ADB screenshots.
  Flush `app.workspace.requestSaveLayout.run()` before its reload proof: reopening
  START instead of the last board is otherwise a harness save-layout race.
- `src/kanban/boardActivity.ts` / `src/kanban/BoardActivityModal.ts` own bounded
  500-event `kanban-activity.json` with normalized reasons, filters and exact-note
  path/ctime opening. Failure never changes successful operation outcome.
  Filesystem publication stages a sibling complete file and uses atomic rename
  after raw comparison; adapter rename isn't replace-over-existing. Non-filesystem
  guarded process fallback preserves malformed/future/externally edited data.
- Use [development checks](development.md#verification-routing) plus the affected
  `tests/__tests__/kanban/` suite and native board runner. Recoveries need real
  fault/readback/restart checks, not only model tests.
- Native dropdowns can include aria-hidden measuring selects: scope accessible
  controls. CDP async predicates must resolve inside renderer, not Boolean(Promise).
  Wait for Notice expiry/animations before physical clicks/screenshots.
- Minimum-host/mobile/OS-sleep/live-server gaps require explicit evidence,
  not inference from loopback fixtures or virtual-time tests.
