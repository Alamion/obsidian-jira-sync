# Archived Kanban skill — before current-documentation reconciliation

Historical snapshot, retained as evidence and decision context. Not the current
implementation guide. Current owners/contracts:
`.opencode/skills/jira-sync/references/kanban.md`.
Content is preserved; relative guide links are adjusted for this archive location.

Start with [the development owner map](../../../.opencode/skills/jira-sync/references/development.md) for current code placement.
For how the whole board works and its manual refresh/import pipeline, use
[current Kanban architecture](../../../.opencode/skills/jira-sync/references/kanban-architecture.md).
This reference also retains chronological implementation/evidence snapshots:
dated “current”, “pending” and installation claims describe their checkpoint,
not the current release state. Read only the affected section. Current gates:
`specs/004-kanban-sync-automation/release-preparation.md` and
`specs/004-kanban-sync-automation/maintainability-review.md`.

## Manual refresh preparation and JQL (006; verified and installed)

- `src/kanban/StatusRefreshModal.ts` owns collapsed-by-default reference help,
  visible mode controls and saved Only changed choice. Preference owner:
  `src/kanban/refreshPreferences.ts`, optional opaque `kanbanRefreshPreferences`;
  serialized save including Cancel, false when absent. Mode/JQL use exact saved
  Base path/ctime/view name; existing vault listeners maintain verified renames/
  deletions. Old vault mode is fallback only. Future/malformed
  data is not overwritten; failed save shows native Notice.
- `src/kanban/JqlAdditionEditor.ts` reuses native Setting controls, account presets
  and existing `JQLPreview`. Enable/rows persist per table with non-secret account
  proof; changed accounts require explicit reselection. Explicit accessible names
  label the toggle/native input, connection, preset and JQL textarea. No global
  account change. `src/sync/jqlAddition.ts` bounds search, deduplicates query overlap
  and reuses `importBoardIssue` through `V2BoardSurface.refreshStatuses`.
  Persisted shape/bounds live in `src/sync/jqlAdditionConfig.ts`, not the network
  execution module. Table preferences no longer expose a vault-global mode writer;
  the old vault value is compatibility fallback only.
- JQL does not restrict updates of existing notes. Existing confirmed notes
  anywhere in the vault are not copied/moved. New notes use effective board
  creation settings and exact binding/stamp verification. Partial notes persist,
  with an explicit Open note recovery action; no automatic opening or rollback.
- Manual JQL requires a Jira board grouped by its configured Jira status.
  Empty-board/two-account/overlap, paginated oversize and real delayed-search
  cancellation checks pass on both actual hosts. Folder JQL continuation:
  [automation reference](../../../.opencode/skills/jira-sync/references/automation.md). Native keyboard toggle and explicit names
  also pass on both actual hosts.
- Native journey: `tests/e2e/board/v2-jql-addition.mjs`; current evidence/checkpoint:
  `specs/006-jql-assisted-refresh/plan.md`. Verified final artifacts are installed
  in closed dev/r-vision; only main/CSS changed, all notes/settings retained:
  `tmp/006-jql-refresh-install-20261204T155759Z/installation.json`.

## Unbound indicators and missing status mapping (004 / US2 accepted)

- `src/kanban/boardModel.ts:snapshotResultsV2` derives
  `CardSnapshot.unboundJiraWarning` only in Jira mode for a nonempty key and
  non-resolved membership (including ordinary-with-key). It does not infer a
  connection or change issueRef/readOnlyReason/permissions.
- `BoardConfigV2.showUnboundJiraIndicator` is optional, view-local and default-on
  by absence. Owner/validation: `src/kanban/config/boardCodec.ts`; false survives
  `createBoardDraft`/save/readback and host restart. It is not a global presentation
  default. `src/kanban/settings/BoardSettingsModal.ts` uses a native Setting toggle.
  The toggle and Unlisted notes are inside Board appearance, composed through the
  view-only `SettingsEditor.renderViewAppearance` slot. Keep them on the existing
  view draft (not inside global presentation defaults), and honor the slot's
  active-owner predicate across appearance rerenders.
  Disabling it hides the new broken-link badge, not existing diagnostic controls.
- Existing snapshot/context wiring through `src/kanban/V2BoardSurface.ts` passes
  the derived flag to `src/kanban/cardRenderer.ts:KanbanCard`. The native icon
  button uses the supported `unlink` icon, warning token, aria-label/title and
  Notice on click/Enter/Space. It is in the existing heading flex flow, not an
  overlay; rules belong to `src/styles/kanban/cards.css`. The badge is below the
  note-menu button in `.jira-kanban-card-actions`; diagnostics remain a separate
  header sibling. Insert diagnostics before that direct-child rail, never before
  its nested menu button. The inert Card layout preview supplies a no-op menu
  callback to show the same card chrome, without enabling real note actions.
- `src/kanban/boardDrag.ts:onStart` makes only the fallback clone inert and
  aria-hidden, with copied controls removed from tab order. Do not disable the
  source card or duplicate ghost rendering/styling.
- `src/kanban/moves/statusRouting.ts` returns `unbound-target` when no canonical
  status binding exists for the represented values/current connection. Preserve
  existing no-op/already-current, invalid/stale, routing and ambiguity priorities;
  mapped destinations without an offer still return `transition-unavailable`.
  The new reason is allowlisted by `moveService.ts` and `moveMessages.ts`.
  `routingReason` shares the missing-binding wording between draft editors and
  real moves; the single translation owner is `move-reasons.unbound-target`.
- Regression tests: `tests/__tests__/kanban/unboundIndicator.test.ts`,
  `statusRoutingV2.test.ts`, `boardDrag.test.ts` in the same directory; preflight/
  origin tests retain their no-mutation guards with the corrected classification.
  Native: `bash tests/e2e/run-board.sh --suite v2-unbound-indicator,v2-routing-editor`.
  Evidence/checkpoint: `docs/testing/kanban-sync-automation-20261201.md`,
  `specs/004-kanban-sync-automation/discovery.md`.
- Verification: 1146 offline tests; native 1.15.1/Minimal 15/15 in
  `tmp/004-unbound-1151-04` plus nested/RU extension 9/9 in
  `tmp/004-unbound-1151-05`; 1.10.3/default 16/16 in
  `tmp/004-unbound-1103-01`, including physical local-drag regressions.
  Board, settings, ghost and EN/RU move-feedback screenshots personally inspected.
  The byte-identical tested candidate is installed into closed dev for review:
  only `main.js`/`styles.css` changed, all other 153 vault files unchanged.
  Record/private backup: `tmp/004-us2-dev-install-20261201T102614Z/installation.json`.
  No r-vision update, app launch or live Jira mutation; US2 awaits manual feedback.
- Review refinements verified: 1147 offline tests; native 1.15.1/Minimal 22/22
  (`tmp/004-us2-review-1151-02`), 1.10.3/default 17/17
  (`tmp/004-us2-review-1103-02`). Fresh board/settings/layout-preview screenshots
  inspected at normal/narrow widths. Responsive Setting rules in
  `src/styles/kanban/settings.css` also cover direct Board appearance rows:
  moving a long select inside a section must not restore horizontal overflow.
  Latest closed-dev install:
  `tmp/004-us2-review-dev-install-20261201T104312Z/installation.json`;
  only `main.js`/`styles.css` changed, other 153 files unchanged.
  The maintainer accepted this scenario and its refinements and authorized US3.

## Unified creation/import candidate (004; first scenario accepted)

The 004 additions remain unpublished despite the verified dev installations below.
Current bilingual usage and limitations: `docs/kanban_en.md` / `docs/kanban_ru.md`.
Final cross-story engineering/manual-review status:
`docs/testing/kanban-sync-automation-20261201.md`.

- The maintainer explicitly accepted T014 after repeating the dev import.
  This accepts only the first scenario, not the remaining US1 fault matrix,
  indicators or automation. Follow-up: builtin `parent_key` now reads the parent
  key or an empty string, targets Jira `parent` and has `toJira=null`.
  Existing saved overrides remain authoritative; adding the mapping does not
  insert the property into every note or alter templates/settings automatically.
  Owner: `src/default/obsidianJiraFieldsMapping.ts`; verification includes
  `tests/__tests__/kanban/userMappings.test.ts` (v2/v3/null/missing/editor
  serialization) and `tests/__tests__/kanban/compiledMappings.test.ts` (override).
  Keep its builtin converter a self-contained expression: ES2018 downleveling
  optional chaining/nullish coalescing can introduce a statement block with
  temporary variables that the current settings validator rejects after
  serialization. Its explicit guarded ternary survives minified Load Defaults
  → persist → reload; test the production bundle, not only authored TS.
  Final checks: 1133 offline tests, 7/7 native in `tmp/004-parent-default-1151-04`,
  including persisted converters after reload; mapping row screenshot inspected.
  Installed only tested `main.js` into closed dev; all other 154 files unchanged:
  `tmp/004-parent-default-dev-install-20261201T095705Z/installation.json`.

- At the maintainer's request, installed the byte-verified candidate into closed
  dev for hands-on T014 review: only `main.js`/`styles.css` changed, all other 153
  vault files unchanged. Record/private backup pointer:
  `tmp/004-dev-install-20261201T085714Z/installation.json`. No r-vision deployment,
  live Jira testing or working-app launch at that initial installation; the
  maintainer subsequently accepted the first scenario as recorded above.
- This initial import slice was unpublished; later indicator/automation work is
  documented in their current sections/references, not excluded by this history.
  Acceptance checkpoint: `specs/004-kanban-sync-automation/discovery.md`;
  evidence/limits: `docs/testing/kanban-sync-automation-20261201.md`.
- `src/kanban/creation/LocalCardModal.ts` owns the native mode select and retained
  local/import panels; `JiraCardForm.ts` is its lazy child Component for the existing
  Jira create/unknown/recovery flow. `JiraCardModal.ts` is retired. Do not reopen a
  nested modal or duplicate the metadata form. Wiring: `src/kanban/V2BoardSurface.ts`
  and `src/kanban/creation/boardJiraCreation.ts`.
- `src/kanban/creation/importPreferences.ts` owns optional validated import memory:
  first available connection, then last valid submitted import, never select-only
  changes; preserve future opaque payloads. Ordinary/global/Jira-create connection
  choices must not change this preference.
- `src/kanban/creation/boardIssueImport.ts` captures account and source guards,
  reserves before lookup/GET and holds through stamp/binding/partial. Existing
  canonical notes anywhere in the vault are returned without overwrite.
  `src/file_operations/getIssue.ts:materializeImportedIssue` creates a complete
  strict mapped note with canonical self before stamp; no automatic workspace open.
  Keep actual Jira status, not the Add-card column's initial-status policy.
- US1 hardening is verified and installed in dev (2026-12-02).
  `materializeImportedIssue` publishes the created file/content immediately through
  an operation-local callback, before receipt readback. A subsequent read failure
  is a partial result, never a wholly blocked operation hiding the created note.
  Compare the exact TFile/path/ctime/content at readback and before stamp/binding;
  preserve edited/replaced files without rollback. Recheck template bytes before
  create, and validate both canonical `key` and any aliased board key after mapping.
  Do not "repair" a converter that changes identity.
- The modal's lifetime generation invalidates pending import results on close/
  reopen and guards awaited open-note callbacks. Reuse the captured dispatch
  predicate through auth and physical GET; do not add another request queue.
  After releasing the issue lease, `V2BoardSurface` observes confirmed membership
  and visibility for at most one second. Hidden results retain binding/status
  and use localized Notice plus the existing explicit open-note action; only
  actionable partial recovery stays inline.
- Native matrix owner: `tests/e2e/board/issue-import-matrix.mjs`, called by default
  `v2-issue-import`. Inject binding-save failures at `saveHost.setRaw`, not
  `vault.process`; use `setRaw/verify` to change live fixture config. CDP capture
  of native object handles must return null rather than serialize a Modal.
  Wait for native workspace layoutReady/rootSplit/leaf parent before navigating
  after reload: plugin readiness alone does not mean host layout is restored.
  Before a subsequent physical menu click, wait for transient native Notices to
  expire, as `ordinary-review.mjs`/`v2-issue-import.mjs` do. A Notice can animate
  over a valid hit-tested card button before dispatch. `v2-local-menu.mjs`
  retains bounded open/dismiss/event diagnostics on failure; do not retry clicks
  or bypass native overlays. Observe the actual Refresh promise as well:
  the uncertain marker clears before the handler's final board update.
  Final verification: 1374/1374 offline; native expanded import 27/27 and
  ordinary/local/Jira-create/recovery 25/25 per actual 1.15.1/1.10.3.
  Reports: `tmp/004-us1-complete-1151-05`, `tmp/004-us1-final-1151-02`,
  `tmp/004-us1-final-real-1103-03`; EN/RU normal/narrow light/dark form,
  partial and hidden-state captures personally inspected. Exact runtime installed
  into closed dev; only `main.js` changed, all other 306 files unchanged:
  `tmp/004-us1-dev-install-20261202T145609Z/installation.json`.
  No live Jira call or dataset/history change. Checkpoint:
  `specs/004-kanban-sync-automation/discovery.md`.
- `src/file_operations/issueImportCoordinator.ts` supplies an opaque scoped lease
  over the existing non-reentrant coordinator. Ordinary/batch writer participates
  before lookup; helpers reuse the lease, never reacquire it. Mapper completion
  observers are explicitly deferred until writer release because diagnostic
  reconciliation itself enters the same coordinator.
- `src/kanban/creation/noteJiraBinding.ts` owns shared exact-note draft/save/readback.
  `src/main.ts:setFilePathForIssueKey` optionally receives an expected TFile for
  board import; recheck it in the serialized persistence updater.
- UI feedback reuses native Notice; only validation/actionable partial recovery is
  inline. Native selectors must target the active form: retained hidden panels
  also have role=status. Use `[data-jira-create-message]` for Jira outcome assertions.
- Strict full-note conversion failures carry only `JiraFieldMappingError.field`
  through the import result to the localized native Notice. Do not expose cause
  or silently fall back to a partial ordinary write. Saved custom converters
  override null-safe builtins: e.g. `issue.fields.assignee.displayName` fails for
  unassigned issues; `issue.fields.assignee?.displayName ?? ''` handles that input
  while preserving display-name semantics. Do not rewrite user mappings without
  permission. Regression: native `v2-issue-import` now covers error-field feedback,
  correction and delete/reimport; 1.15.1/Minimal 6/6 in `tmp/004-mapping-1151-01`.
  Same affected suite passes 6/6 on 1.10.3/default in `tmp/004-mapping-1103-02`.
  After explicit approval, installed the follow-up diagnostics into closed dev
  and changed only the saved `assignee`/`parent_key` fromJira expressions to
  null-safe equivalents. Other mapping semantics, settings, notes and runtime
  files are preserved. Record:
  `tmp/004-mapping-dev-install-20261201T094111Z/installation.json`.
  Builtin assignee/reporter/creator were already null-safe; `parent_key` was
  custom-only at that point (now builtin as described above). `tests/__tests__/kanban/userMappings.test.ts` now also checks
  null/missing users on both API versions and after editor save/recompilation.
- In short Jira-create windows the shared mode row adds height: controls have
  `40dvh` max-height/native scroll, preserving usable dynamic-field space and the
  whole final Priority row. Keep this with `src/styles/kanban/creation.css`, not a
  global inspector override. Final 1.15.1/Minimal import + creation/recovery: 12/12,
  inspected normal import/narrow import/520×540 Priority screenshots in
  `tmp/004-first-import-1151-02`; unit suite 1128/1128.
- Final 1.10.3/default import + Jira creation/recovery also passes 12/12:
  `tmp/004-first-import-1103-03`; inspected normal/narrow import and short Priority.
  Isolated 1.15.1 review creation passes 3/3:
  `tmp/004-isolated-v2-review-creation-1151-02`.
- Checks: `yarn test tests/__tests__/kanban/boardIssueImport.test.ts
tests/__tests__/kanban/importPreferences.test.ts
tests/__tests__/kanban/noteJiraBinding.test.ts
tests/__tests__/file_operations/boardImportMaterialization.test.ts
tests/__tests__/file_operations/importConcurrency.test.ts` (single command).
  Native: `bash tests/e2e/run-board.sh --suite v2-issue-import,v2-jira-creation,v2-creation`.
  Full fault/restart/account-prefill coverage T015–T019 is now verified as above.

## Published 1.8.0

Maintainer accepted the final changed-only behavior and authorized publication.
Release: https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.8.0
Tag commit 4495fdd merges testing into **master**. Verify plugin run 46431883761 and
Release run 46431883591 succeeded; all three downloaded CI runtime hashes match the
accepted 1.8.0 payload. Release notes include the fictional running-timer Kanban
screenshot, also attached as an asset. Exact 1.10.1/physical mobile limits remain.
After the initial open-app blocker cleared, installed only manifest.json into
closed dev/r-vision; other 156/1038 vault files unchanged. Evidence/private backups:
`tmp/release-1.8.0-20261130/installation.json`; publication verification:
`publication-verification.json` in the same directory. No live Jira or app restart.
Earlier candidate-only/not-published/pending-install entries below are historical.

## Refresh result discovery (2026-11-30; verified and installed)

- Reopened 106-bound/326-unbound case: changed-only results now omit **all current
  outcomes** and `note-not-jira-bound` skips, not only baseline fast-path markers.
  Full mode remains unchanged; failures and other bound-note skips remain visible.
  This supersedes the earlier keep-full-fetch-current guidance below.
- Builtin mapping identity must not use minified function strings. Reuse
  `mappingFunctionIdentity` → `builtinMappingIdentity` in the default mapping module.
  `scripts/builtin-mapping-provenance.mjs` is an esbuild onLoad plugin that hashes
  authored `obsidianJiraFieldsMapping.ts`, `markdownHtml.ts`, `markdownToAdf.ts` and
  injects the revision before minification; watches cover helper edits too.
  Per-field/direction provenance is registered without wrapping functions. Saved
  expression provenance retains precedence; unknown/unbundled functions use raw
  source conservatively. No guessed legacy baseline or journal re-signing: one
  compatibility full recheck can occur, not repeated unrelated-build invalidations.
  `node --test tests/e2e/builtin-mapping-provenance.test.mjs` verifies minified/
  unminified identity equality and mapping/helper revision sensitivity.
- Reopened fix tested/installed: 1105 offline, 2 Node regressions, 15/15 native each
  on 1.10.3/default and 1.15.1/Minimal. The exact 106-current/326-unbound fixture has
  zero changed-only rows; real service cases still validate requests and writes.
  Final EN/dark normal, RU/light narrow empty states inspected. Only `main.js`
  installed into closed dev/r-vision; other 156/1038 vault files unchanged.
  Latest record/hashes: `tmp/changed-only-reopened-20261130/installation.json` /
  `runtime-manifest.json`. No live Jira or working-app restart; do not promise the
  compatibility baseline recheck itself makes zero full GETs.
- Changed-only follow-up: the shared modal first runs read-only planning with
  `prepareOnly` through the existing guarded `StatusRefreshService.refresh`. Only
  `requiresRefresh` candidates enter the full-fetch loop; its progress total is the
  required subset, not the source size. Planning failures/skips remain results.
  `unchangedInJira` and planning-only placeholders are not Activity events.
  Local identity/content checks are still necessary; do not claim zero source scan.
  Missing baselines, local drift, changed contracts and diagnostics still require
  full guarded fetches. `IncrementalRefreshRun.contractHash` caches identical input
  promises within one invocation only, never across mapping changes or runs.
- Separator spacing belongs to `src/styles/kanban/dialogs.css`: add padding on the
  bounded controls/list containers, not only first Setting rows (host rules reset
  those). Scoped first-visible-row border suppression must outrank newer native
  `.modal:not(.mod-settings) .setting-item:not(.setting-item-heading):where(...)`
  specificity. The sibling rule restores separators after the first visible row,
  including when earlier rows are hidden by result filters.
- Follow-up verification/deployment: 1104 tests, 15/15 affected native per host
  (1.10.3/default, 1.15.1/Minimal). Final padding/first-visible borders, preparation
  and two-required progress screenshots personally inspected in EN/RU normal/narrow,
  light/dark. Exact tested `main.js` + `styles.css` installed automatically into
  closed dev/r-vision; all other 155/1037 vault files unchanged. Current hashes and
  private backup paths: `tmp/refresh-planning-20261130/installation.json`.
  `runtime-manifest.json` there identifies the byte-identical builds on both hosts.
  No live Jira or working-app restart. Earlier only-main records below are historical.
- `StatusRefreshModal.ts` serves toolbar full/changed-only refresh and diagnostics'
  status-only action. The maintainer explicitly retained that active diagnostic path;
  do not remove it as dead code or restore a second general refresh menu item.
- Both result modes have native search/outcome filters in `inspectorLayout` controls.
  Search path/captured key/localized and raw reason as a literal case-insensitive
  substring, intersect with one outcome. Counts remain global; shown/total reflects
  the intersection. Live results respect filters; no source/target/request changes.
  Reuse existing dialogs CSS/hidden rows/scroll anchoring and native components.
  Update the native dropdown with `setValue` after count label changes so newer
  host measuring controls don't clip labels.
- `StatusRefreshResult.unchangedInJira?: true` marks only a verified baseline/search
  fast path. Changed-only UI excludes it from rows and outcome totals, not progress.
  Current results are now suppressed in changed-only mode even after a full fetch;
  failures and bound-note problem skips remain visible.
  The service's identity/baseline/request/journal behavior is otherwise unchanged.
- Activity already owns search/outcome filters; diagnostics search/cause and hidden
  notes search. No generic sync-status controls belong in unrelated creation forms.
- Verification: 1096 tests; native affected 15/15 each on 1.10.3/default and
  1.15.1/default, keyboard follow-up 3/3 each; inspected EN/dark normal, RU/light narrow.
  500 rows are controlled UI callbacks; separate native production-service suite
  proves actual loopback requests and note writes. Evidence/reproduction:
  `docs/testing/kanban-refresh-result-filters-20261130.md`.
  Installed the exact tested candidate into closed dev/r-vision: only `main.js`
  changed, all other 156/1038 vault files byte-identical. Private backups and hashes:
  `tmp/publication-docs-20261130/filter-installation.json`. No working-app restart
  or diagnosis of the user's live failures. Standing authorization requires
  automatic verified updates; do not defer installation merely for lack of a new request.
- Showcase follow-up: `tests/e2e/docs/kanban-showcase.mjs` starts ATLAS-248 with the
  actual native timer control, verifies saved running state and waits for a nonzero
  elapsed tick before capturing. Images in `docs/images/` now show this real state.

## Entry points and safety

- **Path-by-path cleanup:** decisions/retained callers:
  `specs/001-kanban-board/legacy-path-cleanup.md`; acceptance:
  `docs/testing/legacy-path-cleanup-20261129.md`. Spike/cancelled migration writers,
  obsolete probes and CSS monoliths are retired, not renamed. Existing V1
  reading/settings/recovery and opaque backup data remain supported.
  `boardConfig.ts:resetLegacyGroupOrder` handles both old option data and modern
  native `groupOrder` / `setGroupOrder` to restore complete source membership.
  Full native coverage: 42 suites / 483 assertions per host on 1.10.3/default and
  1.15.1/Minimal, including affected-suite rechecks. 1060 unit tests pass.
  The final reproduced candidate is installed into closed dev/r-vision: only
  `main.js` and `styles.css` changed; all other 155/1037 vault files are unchanged.
  Current main SHA-256:
  `0d028bb6089267e7444e10dc359486dfaa1f8e948a49834f3b13498dcb651cd1`.
  Evidence/backups: `tmp/legacy-path-cleanup-20261129/installation.json`;
  source/reproduction: `final-manifest.json` / `final-reproduction-result.json` there.
  Native 1.15.1 dropdowns also create an `aria-hidden` measuring select: scope
  tests to accessible controls, do not “fix” phantom duplicate options in product.
  CDP waits must coerce the resolved predicate inside the renderer; Boolean(Promise)
  silently accepts false, while returning large native objects can fail serialization.
  `tests/e2e/cdp-client.test.mjs` covers both cases.

- Pre-release audit (2026-11-29): `docs/testing/pre-release-audit-20261129.md`.
  Autonomous remediation is now authorized; ordered plan/current checkpoint:
  `specs/001-kanban-board/pre-release-hardening.md`. Intermediate review is waived;
  stop at the fully verified review candidate or a genuine authorization blocker.
  The report describes the pre-fix source. Current review source now has actual
  expression/direction provenance in `src/tools/convertFunctionString.ts`; the
  shared `mappingFunctionIdentity` is used by guarded mapping signatures and
  `full-refresh-v2` baseline contracts. Wrappers compile once and propagate errors;
  `null` still means intentional skip. Historical pending/uncertain signatures are
  not rewritten or replayed. Old optimization contracts simply require a new full pull.
  Default user mappings distinguish API v2 name / API v3 accountId; saved custom
  mappings, even saved old defaults, are not replaced. Timekeep local-copy validation
  reuses `validTimerData` in `src/kanban/integrations/timekeepFormat.ts`, including
  `subEntries:null`; Simple Time Tracker keeps its separate schema.
  Styles now come from ordered `src/styles/index.css` imports, lowered/bundled by
  existing esbuild into one root `styles.css`. Current component owners/callers:
  `src/styles/README.md`; the old style string and subsequent catch-all CSS modules
  are retired. Adaptations stay with their component. Never restore
  per-view/global-settings `<style>` injection. Portals/modals need the distributed
  CSS even without an open Board. New generic states/keyframes must be namespaced.
  Final acceptance/deployment evidence is recorded in the hardening checkpoint,
  not inferred from the old installed hash in the historical entries below.
  Review report: `docs/testing/pre-release-hardening-20261129.md`. Full offline:
  1070/1070 tests; native final: 48/48 each on 1.15.1/Minimal and 1.10.3/default.
  Fresh normal/narrow, EN/RU, light/dark screenshots were personally inspected,
  including independent modals, settings, drag portals and two-board Timekeep panes.
  Installed exact tested `main.js` + `styles.css` into closed dev/r-vision; all other
  155/1037 files remain byte-identical. Current main SHA-256:
  `256ce9f6a4d26361b0b7b1d161e5928c081a12bd8c481fa84f9cf70b1505b7d7`.
  Record/backups: `tmp/pre-release-hardening-20261129/installation.json`.
  No working-host restart, live Jira, commit/push/tag/release. Exact 1.10.1,
  physical mobile and deadline-limited JS preview remain unverified/not implemented.
- Refresh owners: `src/kanban/StatusRefreshModal.ts` / `inspectorLayout.ts` prepend
  native Setting rows in actual reading order, keep live results at the top and
  preserve an older-result scroll anchor. Both status/full modes share this.
  Working-vault review found the toolbar and global `… → Refresh statuses from Jira`
  looked nearly identical and hid the changed-only option's discoverability. They
  use one modal/service with distinct write scopes, not copied dialogs.
  The installed correction removes that global entry in
  `V2BoardSurface.ts:openMenu`, retaining the toolbar full/incremental refresh and
  explicitly scoped diagnostic repair. No new component/style/service or change to
  requests/writers. The only callers of `refreshStatuses` are now the toolbar (`all`)
  and diagnostics (`status`); do not add a second general refresh back to the menu.
  Final follow-up: 94 affected tests, 1050 full tests and 12/12 native assertions per
  host pass. EN normal/dark and RU narrow/dark menus plus RU narrow/light switch
  confirmation were inspected: no blank item/gap, menu fits and first-row switch/
  explanation/footer stay usable. Native keyboard and light/dark matrix also pass.
  Installed only `main.js` into closed dev/r-vision; other 154/1038 vault files remain
  byte-identical, no working-app restart, live Jira requests or publication.
  Evidence/backups: `tmp/kanban-v2/refresh-entrypoint-20261127/dev-and-r-vision-installation.json`;
  current installed SHA-256:
  `636a232b3b6276c390067f36907bc0702357dec6badae27cbd0dc9f74f5e9ab9`.
  Native status fixtures now seed authentic diagnostics with the GET-only V1
  preflight; their evidence Base must group by `status` even when testing a later
  independent local-stage V2 grouping.
  The mandatory whole-delta code/CSS/performance/cleanup gate before release is
  tracked in `specs/001-kanban-board/interaction-review-20261124.md`'s current checklist.
- The approved **Only changed in Jira** option extends that full-refresh confirmation
  using an Obsidian native toggle (default off, per invocation), not a settings page
  or parallel dialog. It has explicit switch label/checked semantics in addition to
  native keyboard handling and is first in the list so it is visible at narrow width.
  `src/kanban/V2BoardSurface.ts:refreshStatuses` captures
  targets and creates one `IncrementalRefreshRun`; status-only repair is unchanged.
- `src/kanban/incrementalRefresh.ts` owns read-only, captured-account GET searches
  (40 keys and 1600 key-list characters per batch). Standard atlassian.net Cloud
  uses `/search/jql` with opaque tokens; other Jira deployments use `/search` with
  startAt/total. Custom-domain Cloud enhanced endpoint detection is not implemented;
  unsupported searches fail safely and explicit full refresh stays usable.
  Pages/keys are validated and bounded; omissions/missing dates force a full GET.
  Search failure/429 stops that account for this invocation without fan-out or
  automatic retries/backoff (existing session reauthentication behavior remains).
  No global active-account JQL wrapper, POST mutation transport, metadata cache,
  date cursor, polling or increased concurrency is used.
- `src/kanban/statusRefresh.ts` reuses the exact-note coordinator/capture and normal
  guarded full GET/mapper for changed, dirty, unverified and diagnostic-bearing notes.
  Baseline equality never bypasses pending/identity/mapping/lifecycle checks. Search
  results are never mapped directly; single-issue payload/expand semantics stay intact.
- `src/kanban/refreshBaselines.ts` owns optional `kanbanRefreshBaselines` private
  settings, schema 1, at most 10000 entries. Identity includes captured connection/
  base/account/API, exact path/ctime and key; content and mapping-contract hashes are
  SHA-256. Contract also includes expand options and reserved local-property keys.
  Any local byte drift, role/mapping/expand/ownership change or missing baseline forces a full
  pull. Full attempts first forget previous evidence, then seed only after guarded
  write/readback/diagnostic success with valid remote `updated`; the mapper returns
  the actual committed guarded content, so a later user edit cannot be blessed.
  Serialized `saveSettings(update)` preserves unrelated settings/journals. Corrupt/
  future payloads are left unchanged and disable optimization. Missing Web Crypto
  disables skipping. Unchanged runs index the existing immutable payload once.
- The review build batches this optional cache only: `createBaselineBatch` captures
  exact target keys, pre-invalidates them through the serialized settings queue,
  keeps invocation-local snapshots only for verified unchanged checks, checkpoints
  every 40 successful entries and flushes at modal completion. Close/cancellation
  drops the uncommitted cache; restart may perform extra reads. Active overlapping
  batches invalidate each other's stale snapshots/staged entries. Standalone service
  calls retain immediate forget/put persistence. Future/corrupt stores are preserved.
  Pending/creation journals are not batched; their pre-dispatch durability is unchanged.
  See `tests/__tests__/kanban/refreshBaselines.test.ts` (1000 initial/repeat entries:
  26 settings saves each, not 1000/2000) and `compiledMappings.test.ts`.
- Limitations: search indexes can lag; related metadata, time-dependent/custom
  converters and data changes that do not bump `updated` need explicit full refresh.
  No claim of an instantaneous or complete remote reconciliation in changed-only mode.
- Verification: 92/92 affected checks, 1050/1050 full offline tests and 11/11 native
  assertions per host (1.15.1/Minimal, 1.10.3/default). Both accounts/same-key fixtures
  survive full bootstrap and persisted plugin restart. For 12 unchanged notes the
  server deliberately caps pages at 3: 5 metadata pages, zero full GETs/note edits;
  one remote change plus one dirty note adds exactly 2 full GETs. Explicit full pull
  still makes 12 full GETs. Build/locales/scoped lint/format/diff checks pass (existing
  mapper `any` warnings). Native keyboard, checked state, reverse DOM order, older-row
  anchor, status-only guards and pending-journal preservation are covered.
- Final English/dark normal and Russian/light 420px screenshots were inspected on
  both hosts. First-row switch/description and fixed footer remain readable/reachable;
  partial rows at scroller edges are expected. Default-host switch knob position was
  visually ambiguous in the static frame; native checked-state/keyboard assertions
  establish the state. Exact 1.10.1 and physical mobile are not verified.
- Previous incremental-only installation (superseded by the entry-point correction
  above) used closed dev/r-vision, replacing **only `main.js`**;
  other 154/1038 files are byte-identical. No working-vault launch, settings/note
  edits, live Jira testing, publication or commits. Evidence and private-backup paths:
  `tmp/kanban-v2/refresh-incremental-20261127/dev-and-r-vision-installation.json`;
  tested/installed SHA-256:
  `83bb305efa67dcc3d23de30c0ecfeb97c5c12252c96d44f84eb78c0f18158c1e`.
  Current task/backlog/review point: `specs/001-kanban-board/interaction-review-20261124.md`.
- Checks: `yarn test tests/__tests__/kanban/{statusRefresh,incrementalRefresh,refreshBaselines,fakeJira}.test.ts --maxWorkers=2`;
  native: `SKIP_BUILD=1 ... bash tests/e2e/run-board.sh --suite v2-status-refresh`.
  Fixture evidence must whitelist `updated` in `tests/e2e/fake-jira.mjs`'s sanitized
  `requestedFields`; otherwise real searches succeed but the ledger hides their field.

### Installed scenario — progressive lazy cards and bulk URL recommendations

- Maintainer accepted the installed title/timer scenario and authorized the next
  increment, including Jira bindings `Accept all`.
- `src/kanban/ProgressiveCardColumn.ts` owns only sibling-prefix materialization:
  40 new cards per initial column/frame, sharing that budget across nested lists;
  viewport proximity/scroll/resize extends prefixes, and a native load-more button
  supports keyboard use. Automatic loading leaves a focused button alone; explicit
  activation focuses the first added title. This is progressive lazy creation,
  **not constant-memory window virtualization**; visited cards may remain mounted.
- `V2BoardSurface.ts` keeps the complete snapshot/model for counts/search/hierarchy,
  refresh/diagnostics and `capturePosition` rank scopes. It updates only existing
  card components on query updates, materializes new ones through the sole
  `KanbanCard` renderer, remembers loaded prefixes/column scroll and restores the
  focused card control after a data refresh. Collapsed columns initially create
  no card components. Lazy queues contain only paths/DOM, never query entries.
  Remembered short prefixes are not a cap: remount restores at least the normal
  initial batch, still sharing the new-card budget across nested lists. Otherwise
  small off-screen columns could remain under-rendered after a multi-note refresh.
- `JiraKanbanView.ts` replaces its native-entry index on every query generation.
  Its synchronous `readValues` callback gives the surface only current Values at
  the instant of card rendering; the surface does not retain that map. Existing
  `cardRenderer.ts` still consumes Values synchronously.
- Lazy appends pause during captured gestures, preserve existing DOM/focus, then
  update normal operation state and reinstall `BoardDrag` only while idle. The
  complete model, not the visible prefix, owns move-to-bottom/manual-order scopes.
  Collapsed first-position drops remain with `BoardDrag`/the placement coordinator.
- `V2BoardSurface.nativeDataStamp` also suppresses redundant full processing of an
  unchanged native result (common while unrelated notes are created). Its identity
  includes grouping/property order, configured Jira/layout/title/completion values
  and native types, file/metadata state, global defaults and connection bases.
  The current view entry index is still refreshed first; deferred cards resolve
  that newest generation even when the primitive model can be reused. Recovery/
  operation state still updates through the normal owner.
- `settings/connectionSuggestion.ts` recognizes whole web URLs or whole Markdown
  links in string/custom/list-valued frontmatter fields, not arbitrary prose.
  Exact configured origin/context and browse issue key (or supported REST issue URL)
  are required; conflicting accounts/URLs and multiple accounts at one base yield no
  recommendation. No key-only or single-account fallback is introduced.
- `settings/bindingReview.ts:suggestedReviewBindings` plans all source rows, not the
  filtered page. Bulk confirmation adds only unbound, valid stamped files on one
  uniquely configured suggested account. It rejects all symmetric duplicate issue
  proposals and any occupied issue scope, preserves existing bindings and manual
  dropdown choices, and edits the modal draft atomically through the existing
  single-binding guard. The existing Apply/Cancel flow owns persistence.
- `JiraBindingsEditor.ts` composes native `Setting`/Button/Notice only. Bulk click
  rechecks the original URL recommendation against current metadata/source identity
  through `BoardSettingsContextV2.currentConnectionSuggestions`; a changed
  recommendation requires reopening settings, never silently accepting another
  account. No Jira request or note write is part of bulk acceptance.
- Verified through `progressiveCardColumn.test.ts`, `bindingReviewV2.test.ts`,
  `cardRenderer.test.ts` and `tests/e2e/board/v2-lazy-bindings.mjs`. The native scenario
  uses 300 notes, a 200-root scope, a separate 60-note hierarchy and 40 collapsed
  notes. Both final host pipelines pass 7/7 with lazy Timekeep performance and
  collapsed local/ordinary/Jira drop regressions; bulk tests include stale URL
  edits after opening settings, paging/filter scope, Apply/Cancel and no Jira
  traffic/note writes. Full offline suite 1000/1000 and final affected checks 63/63
  pass; production build, locales and scoped lint/format pass.
- Final normal dark/default-host, 520px light/Russian, bulk help/footer and keyboard
  load-more screenshots inspected. Native controls/feedback reuse is intact; full
  help wraps, focus is visible, Apply remains the primary action, and there is no
  new row/control overlap. Standard narrow select/placeholder truncation and partial
  scroll-edge rows are unchanged native behavior. Evidence:
  `tmp/kanban-v2/lazy-bindings-20261127/`.
- The 120-note × 32-period timer fixture now initially constructs/reads only 40
  cards in 362–384ms; three warm remounts take 233–411ms and cause no further reads.
  Scrolling then reaches all 120 notes exactly once. These are isolated fixture
  timings, not working-vault measurements. Fixture setup is outside that budget.
  Setup RPCs must start long native I/O asynchronously and wait on actual ready/
  failed status; the CDP 15s per-call limit is not a board performance criterion.
  `v2-timekeep-proof.mjs` and the load fixture follow that pattern; never pass an
  async predicate to Boolean-wrapping `h.waitFor`. Locale changes need a reload
  when restoring the next suite's translator.
- Final timer/native-store/title/two-view/restart plus hierarchy drag/separate/
  regroup regression passed 8/8 on the modern host. All final native runtime copies
  match production SHA-256
  `3af8e4bd4e2e0deddcd813e40e652693b879bdc91106540a4872b5efbd41be07`.
  Installed into closed dev/r-vision by replacing only `main.js`; every other
  154/1038 file remained byte-identical. No working runtime was launched/restarted.
  Installation/backups:
  `tmp/kanban-v2/lazy-bindings-20261127/dev-and-r-vision-installation.json`.
  Maintainer review now covers this complete scenario before any broader renderer
  catalog or constant-memory eviction work. Automatic board refresh stays deferred.

- Current active/planned/installed follow-ups are tracked in the checklist at the top
  of `specs/001-kanban-board/interaction-review-20261124.md`. Keep it current alongside
  this implementation map; the previous large-column rendering task remains open.
- Timekeep reference/reuse (2026-11-27): the actual installed original Kanban runtime
  uses `time-tracker-total/current`, compact h/m/s, current active period in parentheses,
  `--text-normal`/`--text-muted`, Play `--text-success`, Stop `--text-error`, transparent
  4px-padded buttons with .7 opacity (1 on hover). Reuse these theme tokens in
  `src/styles/kanban/timekeep.css`, but retain this plugin's stricter selected-fence writer.
  Visual acceptance refined the source reference to match the user's image:
  totals use normal weight, and stopped Play uses `--text-muted`, not the old
  runtime's green `--text-success`; running Stop keeps `--text-error`.
  `timekeep.ts` now coalesces per-file `cachedRead` calls and retains up to 128 inactive
  normal file states across remounts (busy/uncertain state is never evicted to meet
  that limit). Modify events invalidate reads; obsolete in-flight results are retried
  once stable, not published. Successful transactions publish their returned content.
  All trackers have separate rows; absent blocks produce no UI or creation action.
  `cardRenderer.ts` omits the whole provider cell/row/group when absent, even if labeled.
  Error/uncertain recovery has an accessible icon-only Refresh using a fresh disk read.
  No automatic recovery retries a write.
  Modified title opens reuse `noteActions.ts`'s native `'tab'` navigation pattern.
- Follow-up verification: `tests/e2e/board/v2-timekeep-card.mjs` passes 5/5 on
  1.15.1/Minimal/Timekeep 4.0.4 and 1.10.3/default/Timekeep 1.16.0, covering physical
  Ctrl-click (original board leaf survives), already-open native tracker interop,
  all/identical/nested/absent trackers, keyboard activation, two boards and restart.
  `v2-timekeep-jira` and `v2-timekeep-performance` each pass on both pairs without
  live Jira traffic. The performance fixture has 120 notes × 32 periods: one cached
  read per note, zero reads on three warm presentation remounts. This is not a
  measurement of the working vaults. Evidence is under
  `tmp/kanban-v2/timekeep-followup-20261127/`. The host may reuse an empty tab for
  native `'tab'` navigation, so assert exact target and surviving board identity,
  not a mandatory total leaf-count increment. Wait for ordinary-note metadata in
  `v2-us3.mjs` before asserting its captured local intent.
  The final card suites also check computed normal total weight and muted Play color.
  Final candidate hash: `89be8b4d97953e6c6f2e7fee4ceb668f31d2ef45a06f20675da0992a0510a783`.
  Preserve source behavior tests for stale-read discard, in-flight remount, zero-read
  warm remount, bounded inactive state, read-error recovery and absent labeled layout.
  Final screenshots inspected for modern/minimum dark, modern 520px light/Russian,
  and scrolled multiple rows with keyboard focus. They confirm ordinary totals,
  muted current period/Play, outlined pink/red Stop, absent omission, separate rows
  and readable wrapping without timer text overlaps. Partial lower cards reflect
  the intended column scrolling viewport; the full source model remains present.
  Final offline suite: 991/991; production build, locale validation and scoped
  lint/formatting pass. Installed the byte-identical tested `main.js` into closed
  dev/r-vision, with private plugin backups and all other 154/1038 files unchanged.
  Installation record:
  `tmp/kanban-v2/timekeep-followup-20261127/dev-and-r-vision-installation.json`.
  Neither working vault was launched/restarted. Maintainer accepted this previous
  title/timer gate and authorized the installed progressive lazy/bulk scenario
  documented above; automatic board refresh remains deferred.

### Standing working-vault deployment authorization (2026-11-27)

Current canonical scope and safeguards:
[release workflow — standing deployment](../../../.opencode/skills/jira-sync/references/release.md#standing-working-vault-deployment-authorization).
The standing authorization remains in force; historical narrower installation
permissions below do not require asking again within that scope.

### Active follow-up — Timekeep compatibility, large columns and inbound board refresh (2026-11-27)

- Maintainer accepted overdue-prefix and collapsed-drop behavior. Timekeep remained
  blocked in production because dev has 1.16.0 but r-vision has 4.0.4. The former exact
  version equality in `src/kanban/integrations/timekeep.ts:available` was the cause;
  installed 4.0.4 runtime inspection confirms the same entries/name/startTime/endTime/
  subEntries fenced format, but changed native controller/DOM implementation.
  First working scenario: isolated 4.0.4 native/card interop and compact native
  play/stop styling, then 1.16.0 regression. Do not update neighboring plugins.
- Reuse `timekeepFormat.ts`'s strict transactional format/identity/expected-state guards,
  the single runtime-owned provider and `src/styles/kanban/timekeep.css`. Replace exact version
  gating with enabled-integration + validated supported data, not an unconditional
  writer for unknown JSON. Native proof must exercise the real 4.0.4 tracker already
  open. Tests copy runtime artifacts only; `E2E_TIMEKEEP_DIR` selects the version.
  Use native icon controls with explicit localized names/tooltips and existing theme
  tokens; preserve readable durations, focus, disabled/uncertain/multiple-tracker UI.
- Current compatibility candidate detects an enabled Timekeep plugin without exact
  version equality. Writes still require the strict supported fenced schema and
  transactional identity/state checks. Compact native play/stop icons have localized
  accessible names/tooltips, tabular durations and theme-token running state.
  Verified real native suites: 5/5 with 4.0.4 on Obsidian 1.15.1/Minimal, 5/5 with
  1.16.0 on Obsidian 1.10.3/default, including already-open native tracker interop,
  two boards, restart and uncertain-save Refresh. Dark/narrow-light/uncertain
  screenshots were personally inspected in that run; affected provider/format
  tests passed 23/23. Evidence archived under
  `tmp/kanban-v2/timekeep-compatibility-20261127/`. Installed into `dev` and
  `r-vision` with the full-refresh candidate on 2026-11-27 under standing authorization.
  Other versions are not certified, but no longer blocked solely by their version.
- Pre-lazy baseline discovery: `V2BoardSurface.update` constructed/updated every
  `KanbanCard` before `render` appends all column/root/child DOM. Merely hiding cards
  or adding IntersectionObserver after construction would not solve eager work.
  No existing reusable card window primitive found in the pointed-to surface/styles.
  Any lazy/windowed renderer must retain the full `boardModel`/manual-order sibling
  scope, avoid retaining live Bases Values, preserve hierarchy/scroll/focus, and keep
  the existing BoardDrag/move coordinators and collapsed first-position behavior.
- Refresh clarification: maintainer chose ALL synchronized fields for already-existing
  Jira-bound notes in the current board, using current mappings, no note creation and
  no Jira mutations. Automatic mode is explicitly later, not part of this iteration.
  Reuse `StatusRefreshService`'s scoped identity/pending/busy guards and shared
  coordinator plus normal `updateJiraToLocal` inbound writer/completion observer.
  Do not call `fetchAndOpenIssue`/`createOrUpdateIssueNote`: they can open notes,
  create missing notes and update the global issue-key cache. Inspect/extend the
  exact-file writer's transaction guards before enabling bulk inbound writes.
  Preserve the unrelated scheduled-JQL concept and all pending/uncertain journals.
- Full-refresh writer decision: `updateJiraToLocal` currently uses separate native
  frontmatter and body transactions. A refreshed status can remove the note from
  the source between them. Add an explicitly guarded atomic variant to this same
  owner using the existing `yaml` document API to preserve comments and the existing
  mapping/section projection helpers; do not build another mapper or create notes.
  The callback must recheck full original content, file/connection/source/pending
  identity and all mappings inside `vault.process`; publish ordinary sync completion
  evidence only after the one write succeeds. Legacy command behavior stays unchanged.
- Build boundary: `tsconfig.json` excludes `tmp/` evidence/runtime copies and generated
  root `main.js`. With `allowJs`, globbing these archived bundles caused multi-minute
  checks unrelated to source changes. Keep evidence out of compiler inputs; do not
  delete archived artifacts or weaken source checking.
- Full-refresh candidate entry: toolbar `[data-action="refresh-board"]` in
  `src/kanban/V2BoardSurface.ts` reuses `StatusRefreshModal` with all-fields copy and
  the existing sequential/cancellable target loop. The board-menu/diagnostic
  status-only action remains unchanged. `StatusRefreshService.refresh(..., 'all')`
  forces `fetchIssue(..., ['*all'])`, preserving request expansion and exact connection
  context regardless of normal single-note field selection. Only existing native
  source notes are targets, including collapsed/board-hidden notes; ordinary,
  unbound, ambiguous, busy or pending notes are not silently bound or recovered.
  The atomic `updateJiraToLocal` guard checks original whole-note bytes, all mapping
  signatures, lifecycle, journal, exact file/source/account identity and projected
  issue key. Its guarded path rejects converter errors before either frontmatter
  or sections are saved, preserves reserved stages/YAML comments and uses one
  `vault.process`. Default command behavior is unchanged. Exact outdated diagnostics
  are verified/cleared through the existing repair owner while the issue lock is held;
  failed persistence is reported without rollback or automatic replay.
  The ordinary completion observer cannot reacquire that already-held issue lease;
  explicit repair uses the same diagnostic owner under the current lease.
  No automatic refresh or metadata-cache policy change. Lazy column rendering was
  unimplemented at that historical checkpoint; the installed scenario above supersedes it.
  Final native refresh suite passed 7/7 on Obsidian 1.15.1/Minimal and 7/7 on
  1.10.3/default: 12 exact bound notes updated (properties and marked sections),
  one ordinary note skipped, no new files or Jira mutations, and verified warnings
  cleared. Tab reaches the primary action, hover is exercised, Cancel sends no
  request, and the result list scrolls independently of its reachable Close footer.
  Fresh dark EN/narrow-light RU and bottom-result screenshots were inspected through
  ModLens; ordinary-note wording was corrected to explain absent binding rather than
  a supposedly changed connection, then both native suites were repeated.
  Final evidence and byte-matched tested artifacts:
  `tmp/kanban-v2/full-refresh-20261127/final/`.
  Final offline suite 981/981; production build, locales, affected-source lint and
  formatting passed. Existing legacy `any` lint warnings remain unchanged.
  Installed into closed `dev` and `r-vision` on 2026-11-27: only `main.js` changed;
  all other vault files remained byte-identical (156/1038 protected files), including
  notes/Bases, settings, enabled plugins, Timekeep and pending journals. All three
  artifact hashes match the native-tested build. Installation record and private
  backup locations:
  `tmp/kanban-v2/full-refresh-20261127/final/dev-and-r-vision-installation.json`.
  Working vaults were not launched; loaded-runtime acceptance awaits user startup.
  `Modal.scope` is a host-owned keyboard
  scope; use `refreshScope` for the dialog's status/all selection, never shadow it.
  Harness pitfall: `tests/e2e/fake-jira.mjs` must retain the safe `*all` selector in
  its request-ledger whitelist; otherwise an all-fields read appears as an empty
  selection even though the request and response are correct. Await fixture metadata
  before opening the Base on 1.10.3, and close the refresh modal through its own
  `[data-action="close-status-refresh"]` control rather than a host-specific X selector.

### Field presentation — installed and accepted; current follow-ups

- Maintainer accepted installed field presentation and requested an editable overdue
  prefix, including empty/color-only presentation. Extend the existing block date
  options/strict codec, native `Setting` editor and `time` renderer; absent prefix
  uses the localized current default, explicit empty string suppresses the prefix.
  Reuse renderer/editor/native suite tests. Maintainer waived the next review pause:
  after checks continue to collapsed-column drops, then Timekeep card timer; this
  does not waive native visual verification or authorize working-vault redeployment.
- Overdue prefix is implemented as `date.overduePrefix`: absent keeps the localized
  default; explicit empty renders only the date with overdue styling. Native `Setting`
  text control reuses the existing editor. Focused tests/build/scoped lint/locales
  passed; 1.15.1 native 4/4 includes custom/empty prefix and restart, with inspected
  editor/preview/card and RU narrow screenshots; 1.10.3 native also passed 4/4.
  Evidence: `tmp/kanban-v2/overdue-prefix-20261126/`.
- Collapsed-drop reuse decision: extend `boardDrag.ts`'s shared hover/release resolver
  only for whole-card/V2 gestures. Resolve the real collapsed rail, never a gap or
  overlay, and pass an explicit start insertion instead of hidden-card geometry.
  `V2BoardSurface` retains preflight/choice/move coordinators and `manualOrder.ts`.
  Ordinary membership+rank remain one existing placement transaction; property/Jira
  moves rank only after confirmed/noop outcomes, using fresh validated sibling scope.
  Preserve collapse state and legacy drag behavior; no uncertain mutation replay.
- Collapsed implementation candidate: `DropInsertion` carries `{atStart:true}` for
  the rail; ordinary moves reuse atomic membership/rank, while confirmed property/
  Jira moves use a view-owned one-shot pending rank request and fresh `capturePosition`
    - `positionNote` guards. Pending rank is not a Jira mutation/recovery journal and
      clears on unload, changed file/source/operation/property evidence. It waits for the
      native regrouping snapshot; failed/uncertain/cancelled moves never enqueue it.
      Collapsed feedback uses existing permission borders/native title rather than clipped
      inline reason text; no new style owner. Unit drag tests passed 25/25. Native local
      and ordinary rail drops plus Jira choice/Cancel/one confirmed transition/first-rank
      physical restart passed. Final native: 12/12 1.15.1/Minimal including local-drag/
      direct-choice regressions, 3/3 1.10.3/default. Fresh dark/choice/light-narrow screenshots
      personally inspected. Scoped lint and TypeScript passed; full suite 938/938 before
      the final extra source-collapse guard test, affected drag rerun 26/26 passed.
      Evidence: `tmp/kanban-v2/collapsed-drop-20261126/`. Not installed in working vaults.
- Timekeep discovery/feasibility (next authorized feature): existing
  `src/tools/timeTracker.ts` is a reporting parser, not a safe selected-tracker writer:
  regex-only parsing, logging malformed blocks and no transactional identity guards.
  Reuse its public entry shape where appropriate but not its parser as a mutation
  boundary. Installed Timekeep 1.16.0 bundle has `subEntries:null` leaves, recursive
  groups, nullable ISO times and transient IDs. Its React store subscribes to its
  own saves and listens to vault rename, so external-edit/open-native-store interop
  must be proven before enabling card writes (research R5). Isolated test copies
  only plugin runtime artifacts, never its user data/settings; no neighboring edits.
- Proposed Timekeep ownership after that proof: one optional runtime-owned integration
  service mounts into the existing `integration/timekeep` layout block, with native
  controls, per-note locks/shared cache and one lazy running clock across card mounts.
  Transactional parser/writer is separate from the legacy reporting parser; match
  exact file identity, selected fenced block and expected running state inside
  `vault.process`, preserve surrounding Markdown/unknown JSON fields, never retry
  uncertain writes. The original dropdown/explicit initialization design is superseded:
  all blocks now have independent controls, absent blocks are omitted, while
  malformed/unsupported data stays explained and non-writing.
- Timekeep candidate now uses `src/kanban/integrations/timekeepFormat.ts` for bounded
  fence/schema/recursive-duration/exact-block mutation logic and `timekeep.ts` for
  native controls, file identity, shared per-note locks/cache, lost-ack Refresh and
  one lazy service clock while mounts exist (only running/capability-changed mounts
  repaint). `KanbanRuntime.getTimekeepCards()` lazily owns it through plugin children.
  `CardRenderContext.timekeep` mounts it only in production integration blocks; the
  editor preview never receives a writer. `CardLayoutEditor` shares one append-row
  owner for property fields and the native Add Timekeep timer button.
  Multiple identical blocks are targeted by row ordinal + expected raw + count;
  unknown fields/surrounding Markdown survive writes, external changes invalidate
  stale actions and uncertain saves require read-only Refresh, not automatic retry.
  Feasibility proof passed on real 1.15.1 with an already-open Timekeep 1.16.0 React
  tracker: external start/native stop/native start preserve periods. Pure/service
  tests 20/20 passed (including live provider class/preview cleanup and Markdown
  boundary regressions). Parser excludes canonical YAML frontmatter and HTML
  comments/examples, fails closed on unterminated regions and preserves fence
  indentation/CRLF. Native repeat includes a valid fake tracker in YAML description,
  proving that only the actual body tracker is activated.
  Native card/linked-note/two-view/uncertain/restart checks passed 5/5 on both hosts;
  visual review found and fixed the renderer's unconditional unavailable class, which
  erased the live provider class. Fresh 1.10.3/default UI rerun passed 5/5 and its
  screenshots were inspected. Final combined native passed 17/17 1.15.1/Minimal and
  13/13 1.10.3/default (Timekeep, field/creation regressions, plus collapsed/direct
  choices on 1.15.1); final parser-hardening Timekeep repeat passed 5/5 on each host.
  Fresh editor/card/RU-light-narrow/uncertain-state screenshots personally inspected.
  Full offline suite passed 960/960 (79 files); production build, locale validation
  and changed-source formatting passed. Final affected lint repeat passed without
  ESLint findings (only the existing Node package module-type warning).
  Evidence/candidate: `tmp/kanban-v2/followups-20261126/`; candidate main SHA-256:
  `b0f87cf710bc6d90d08f381f4b4c4e08cf54ac63745497e16f237a9f087067d3`.
  All three final build artifacts match both final native installations byte-for-byte.
  Installed at maintainer request into confirmed-closed `dev` and `r-vision`:
  only `main.js` changed, all three artifact hashes verified. All other vault files
  remained byte-identical (152 dev / 1036 r-vision), including notes/Bases, Jira and
  Timekeep settings/runtime, and enabled-plugin lists. Private backups:
  `~/.cache/obsidian-jira-sync/dev-before-followups-tjh1rol7` and
  `~/.cache/obsidian-jira-sync/r-vision-before-followups-23lpic5n`.
  Installation record: `tmp/kanban-v2/followups-20261126/dev-and-r-vision-installation.json`.
  Await maintainer working-runtime review; agent did not launch working vaults or
  exercise their Jira operations. No commits, pushes, tags or releases. Exact 1.10.1,
  physical mobile remain unverified. The historical 1.16.0-only gate was superseded
  by the compatibility candidate documented above; 4.0.4 is now also native-verified.
  Native suites require Timekeep runtime artifacts through `E2E_TIMEKEEP_DIR`
  (default dev runtime); they never copy its `data.json`.
- Full integration regression found first native Search creation replaced File
  explorer through `getLeftLeaf(false)`. `fieldSearch.ts` now requests a new leaf
  (`true`) only when Search does not exist; existing Search is still reused with
  its settings preserved. Native field tests retain explorer leaf IDs, and folder
  menu tests reveal File explorer rather than assuming it is the active sidebar tab.
  Preservation and folder-menu regression passed on both hosts in the final combined
  native repeat; no note or operational safety changes.

- Maintainer accepted quick creation in dev/r-vision and authorized the next feature.
  Reuse `CardLayoutBlockV2`/`src/kanban/config/boardCodec.ts`,
  `src/kanban/settings/CardLayoutEditor.ts`, `src/kanban/cardRenderer.ts` and
  `src/styles/kanban/cards.css` and `src/styles/kanban/card-layout-editor.css`; do not create another field editor/style system.
- Preserve existing text/link/inert-tag layouts. Add auto/date presentation plus
  opt-in clickable native-style tags, with per-block board/vault search destination.
  Actual Obsidian tags and arbitrary label/list properties must search different
  fields; board search must match that property, not arbitrary card text.
- Reuse `V2BoardSurface`'s transient search input, model filtering and search collapse/
  highlight behavior. Native vault search uses workspace leaf/view-state APIs with
  explicit query readback, not private `internalPlugins` methods or external URI opens.
- Date rendering must compare date-only calendar days without UTC/DST drift, leave
  missing/invalid data unflagged, support configurable overdue emphasis, and never
  alter note/Jira values. Completion needs an explicitly selected boolean property,
  not English status-name guessing. Auto mode uses native Bases Value types where
  available; manual presentation remains possible when the host has no type evidence.
- First review scenario: configure a representative card through the current editor,
  exercise exact tag/list filtering and native search, render date-only overdue/today/
  future/invalid/completed values, Apply/Cancel/reopen, keyboard/drag isolation and
  dark/light narrow visuals. No working-vault deployment during implementation.
- Current implementation: `src/kanban/fieldPresentation.ts` owns primitive native type
  inference, property-specific filtering, query escaping and calendar-day formatting;
  `src/kanban/fieldSearch.ts` preserves existing Search state while setting/verifying
  its query. `CardLayoutEditor` preview receives `ReadonlyMap<string, NativeFieldKind>`,
  never live Bases Values; native empty preview values require `NullValue.value`
  (the constructor throws in real Obsidian).
- Clickable tags reuse native `a.tag` appearance and the card's delegated link event
  owner, with Enter/Space activation, disabled semantics and drag isolation. Inert
  legacy chips remain unchanged. Actual tags use `tag:#alpha` (quoted `tag:"#alpha"`
  did not return native results); unsafe tag tokens are disabled, not query operators.
  Other note properties use escaped anchored regex queries; formula/file properties
  without supported native queries remain unavailable for vault search.
- Dates support ISO/local/relative text, theme/custom overdue color and explicit
  boolean completion suppression. Invalid/missing/today values are not overdue.
  `V2BoardSurface` owns one lazy minute refresh clock and type-sensitive render
  signatures; no note/Jira writes or new persistent board search state.
- Isolated native suite: `tests/e2e/board/v2-field-presentation.mjs`; initial 4/4 on
  both 1.15.1/Minimal and 1.10.3/default. Screenshots personally inspected for editor,
  board, search and RU light 520px layout. Final review found the native property
  search assertion could accept stale prior results: strengthened it to require all
  three exact positive fixtures plus negative exclusions; both reruns passed 4/4,
  and fresh native property-search screenshots were inspected. One 1.10.3 attempt
  timed out waiting for host indexing before feature assertions; unchanged retry passed.
  Evidence: `tmp/kanban-v2/field-presentation-20261126/`.
  Final full offline suite passed 938/938 (77 files), changed source/test formatting,
  production build and locale validation passed, and lint passed (0 errors, 120
  existing warnings). Candidate artifacts in the evidence folder match both native
  test installations byte-for-byte; main SHA-256:
  `fd2cb27de93188827a13ba15632e82aa0bd99a2d86e24d64f8fa81f259d6b6a5`.
  Installed at maintainer request into closed `dev` and `r-vision`: only `main.js`
  replaced; all artifact hashes verified, notes/Bases/settings/enabled-plugin lists
  unchanged. Private backups: `~/.cache/obsidian-jira-sync/dev-before-field-presentation-n3hhd20h`
  and `~/.cache/obsidian-jira-sync/r-vision-before-field-presentation-8_8gq2q0`.
  Record: `tmp/kanban-v2/field-presentation-20261126/dev-and-r-vision-installation.json`.
  Maintainer accepted installed fields and authorized the follow-ups above; working
  runtime was not launched or tested by agent for installation. No commit, push,
  tag or release for this candidate.
  Exact 1.10.1/iOS/physical Android remain unverified.

### Quick board creation — installed, maintainer accepted (2026-11-26)

- First approved follow-up scenario: ribbon, command and folder menu create a native
  `.base` with the registered `jira-kanban` view, then open the existing settings.
  Stop for maintainer review of this scenario before expanding to field presentation,
  collapsed drops, Timekeep, scoped JQL import and mapping modernization. Migration
  is cancelled; never rewrite old boards or production notes.
- Reuse `src/kanban/registerKanbanView.ts` (`columns-3`, availability check),
  `src/commands/*.ts` registration conventions, public Obsidian file-manager/vault/
  workspace APIs, `yaml`, and `src/kanban/settings/BoardSettingsModal.ts`. No new
  stylesheet, creation form, Jira request, automatic account binding or workflow preset.
- Shared owner: `src/kanban/creation/createBoard.ts` (`KanbanBoardCreator`); registration:
  `src/commands/createKanbanBoard.ts`, initialized in `src/main.ts` after availability.
  Native command ID `create-jira-kanban`; ribbon/folder menu use `columns-3`.
  Creation validates folder identity, suffixes existing filenames without overwriting,
  rejects overlapping gestures, never retries a failed write/open, and keeps the
  created file if opening fails (Notice identifies its path). Unload clears setup
  requests and prevents an in-flight creation from opening a new tab afterwards.
- Persist `emptyBoardConfigV2`/`encodeBoardConfigV2` with a fresh `createConnectionId`
  view ID; leave mode unconfigured and all bindings empty. `V2BoardSurface` consumes
  an exact-file one-shot settings request only after saved origin/snapshot are ready;
  runtime-origin updates also retry readiness without timers or focus inference.
- Native multi-board check found that valid independent IDs still collided by view
  name in `src/kanban/kanbanRuntime.ts:relatedView`. That owner now treats two validated
  V2 configs with nonempty IDs relate by ID, not name; same-ID copies remain related
  even after rename/presentation changes. Opaque/legacy/unidentified same-name views
  retain conservative ambiguity; saved raw config/name/source revision checks stay
  mandatory. Regression owner: `tests/__tests__/kanban/originV2.test.ts`.
- Ordinary creation follows Obsidian's new-file folder setting; folder-menu creation
  scopes the source to that folder. Use a Markdown-only source and JSON-escaped folder
  expression, not string interpolation into a Bases query.
- `src/styles/kanban/settings.css` owns shared settings rows/sections. At <=600px,
  top-level non-footer modal Setting rows stack labels above controls; this fixes
  unreadable long-select labels on 1.10.3 without restyling headers or footer actions.
- Final checks: **915/915** offline, production build/scoped lint/format/locales passed;
  **22/22** native 1.15.1/Minimal (creation/direct-choice/origin/local-source), **4/4**
  1.10.3/default creation. Actual ribbon/folder right-click and keyboard palette,
  unique multi-board creation, Apply/Cancel/reopen, zero Jira requests/existing-note/
  plugin-settings writes verified. Personally inspected fresh EN dark desktop and RU
  light 520px screenshots after the last UI edit on both hosts.
- Evidence/candidate: `tmp/kanban-v2/quick-create-20261126/`, main SHA-256
  `2d74575f8bfe253a2e166a97478d2d1e0787afd158a13a67203d03a2436cb592`.
  Installed into confirmed-closed `dev` and `r-vision` at maintainer request. Only
  `main.js` differed; all three artifact hashes checked. Settings, enabled-plugin list,
  57 dev and 386 r-vision Markdown/Base files remained byte-identical. Private backups:
  `~/.cache/obsidian-jira-sync/dev-before-quick-create-JjeeJJ` and
  `~/.cache/obsidian-jira-sync/r-vision-before-quick-create-UZqEyB`.
  Installation record: `tmp/kanban-v2/quick-create-20261126/dev-and-r-vision-installation.json`.
  Not committed/pushed/released. Maintainer accepted this first scenario and requested
  the next feature; accepted implementation remains the reference for regressions.
  Exact 1.10.1/mobile remain unverified. E2E locale reload must wait `layoutReady`,
  tolerate absent side splits and restore locale/viewport in `finally`.

### Testing branch and distribution audit (2026-11-26)

- Maintainer authorizes committing accepted Kanban work and pushing `testing` only,
  not `master`, tags or releases. `origin/testing` is an ancestor of the feature
  branch; use a fast-forward integration, never force-push.
- `.github/workflows/release.yml` is the only workflow: tag pushes build on Node 20
  and create a **draft** with `main.js`, `manifest.json`, `styles.css`. Branch pushes
  do not run CI. Existing successful release runs are not Kanban test evidence.
- No test/lint jobs, explicit token permissions or explicit Yarn setup are present;
  actions use v3. Dependencies currently require at least Node 20.19/22.13
  (Node 22 is appropriate for the CDP harness). Audit only; workflow unchanged.
- Obsidian's directory maps `jira-sync` to `alamion/obsidian-jira-sync`.
  Its documented installation uses the default-branch manifest version and matching
  release tag/assets, not `testing` source commits. Keep that manifest unchanged
  until stable publication is authorized.
- Draft releases are visible only with repository push access, not to external
  testers. For external distribution use a manually shared artifact archive or,
  with separate publication approval, a prerelease/BRAT. Never assume a prerelease
  alone guarantees exclusion from every updater; keep default-branch version stable.
- Working-vault installation is authorized for `r-vision`, but only while Obsidian
  is closed. Back up existing artifacts/settings privately, preserve its `data.json`
  and notes/Base files; do not copy dev settings, credentials or pending journals.
  Installed accepted candidate from `testing` commit `164a8b8` after maintainer
  closed Obsidian: only `main.js` changed, SHA-256 `588cf4513cfa45ec4ebff502795bef52c148106a46d6b905e5c8dbf250044dea`.
  Settings, enabled-plugin list and 385 Markdown/Base files were byte-identical
  before/after. Private backup: `~/.cache/obsidian-jira-sync/r-vision-before-testing-164a8b8-cvyXMx`.
  Installation record: `tmp/kanban-v2/direct-jira-choice-20261126/r-vision-installation.json`.
  Real-workflow acceptance awaits maintainer startup and the requested 1–2 week trial;
  no production UI automation or live Jira mutations were performed for installation.
- Sources: [Obsidian submission and installation](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Releasing/Submit%20your%20plugin.md),
  [official beta guidance](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Releasing/Beta-testing%20plugins.md),
  [GitHub draft visibility](https://docs.github.com/en/rest/releases/releases#list-releases).

### Metadata hints and transition screens (2026-11-26; installed, maintainer accepted)

- Maintainer confirmed the three-minute grouped cache and, after the direct-choice
  correction, confirmed the physical-drop action chooser works in PC dev. Acceptance
  applies to this desktop nightly; it does not authorize publication or imply mobile acceptance.

- Direct-choice correction is installed: `V2BoardSurface.openJiraMove` passes an
  exact dropped column through `KanbanMoveModal.initial`. Once multiple permitted
  actions are known, the existing `chooseAction` renderer opens immediately, without
  the redundant one-column Done step. Full-menu target descriptions name all actions.
  A singleton is not auto-submitted by this UI preset; stale action/cancel guards
  remain unchanged. This correction does not change accepted cache TTL/grouping,
  routing, Base values, Jira workflow or note data.

- Current shared metadata contract: **180-second TTL** after successful response.
  `fetchStatusHints` catalogs only definitions by account/project/type/source status;
  concurrent different issues coalesce expanded metadata. Each issue supplies its own
  status and available action IDs; known definitions use lightweight transitions
  without `transitions.fields`. Unknown/changed actions fall back to full metadata.
  Never share task values/permissions. Explicit selection/dispatch read full metadata
  and the selected issue's screen values. Prefill supported values, send only user
  edits, and validate untouched required fields against fresh readback.
- Current v3 board verified in a read-only native copy: first view has the action name
  added as a represented status value, but transition 51 and 41 both target Done/10004.
  In the full menu choose Done, then its action; after a physical drop, both actions
  now appear directly. Verified for KBSMOKE-3/4; form
  prefilled the former's existing text and left the latter empty. Do not modify the
  user's Base/note data merely to expose an action; redundant represented value remains.

- Reopened caching correction is installed: the previous version forced fresh modal
  reads and cached only transition offers, not the accompanying issue GET.
  `src/api/issues.ts:fetchStatusHints` now caches the complete status/type/offer bundle.
  Local guards run on every access. Opening/reopening and cancelled drag use cached
  hints; `KanbanMoveModal` explicit action selection and dispatch request fresh reads.
  Native counts prove zero additional Jira GETs for reopen/cancel and cancelled drag
  within TTL. Scoped transition/field attempts invalidate only that issue's facts.

- Reuse decision: extend `src/kanban/creation/createMetadata.ts` for session-only
  metadata caching, `src/kanban/moves/statusRouting.ts` and `src/kanban/moveService.ts`
  for scoped transition fields, and `src/modals/kanbanMove.ts` with native `Setting`
  rows/`inspectorLayout`. Reuse `createFields.ts` validation/encoding; no second
  mutation transport or recovery journal.
- `src/kanban/metadataCache.ts`: plugin-owned session-only cache, 128 resources,
  in-flight coalescing, cloned results, context/credential guards before/after awaits,
  error eviction and unload disposal. Creation, shared definitions and per-issue facts
  use the same 180-second TTL. Out-of-band workflow changes can leave
  drag hints stale until expiry/new gesture; explicit action selection forces freshness.
- `src/kanban/transitionFields.ts`: conservative canonical screen adapter and payload
  validator. Built-in custom text/URL/textarea/number/date/datetime/enumerated fields
  and Resolution/Priority are supported. Unsupported required inputs remain blocked
  with Open in Jira; unsupported optional inputs are omitted. Existing supported
  values are issue-specific prefills, not inferred defaults; no explicit clearing,
  users/cascading/third-party widgets.
- `MoveService` dispatch always reads fresh issue/transitions and compares normalized
  screen metadata with the reviewed form before its existing durable one-shot journal.
  Transition and fields share one POST; canonical status readback updates only status
  in the note. Do not journal/log form values or replay an uncertain submission.
  Creation submission bypasses cached fields; mutation attempts invalidate only the
  affected issue facts, not shared metadata. Legacy standalone status commands are not extended.
- Current verification: complete-cache/native Server/Cloud prefill/forms 10/10 on both
  1.15.1/Minimal and 1.10.3/default; legacy move/recovery 16/16 on the same bundle.
  Additional 1/1 native direct-choice/menu-label regression plus actual current-board
  physical drops on a read-only live copy. Offline 904/904, build/scoped lint pass.
  Fresh EN-dark desktop/RU-light narrow
  screenshots personally inspected; creation's unchanged code retains previous evidence.
- Live Cloud: KBSMOKE-only transition 51, “Done with required test field”, uses screen
  10038 with existing customfield_10046 and Resolution. All original transitions/rules/
  statuses preserved. Real isolated Obsidian completed KBSMOKE-7 with both fields and
  canonical Done readback, no custom note properties/pending record. Workflow validator
  requires text, but Cloud metadata reports `required: false`; only Resolution is
  explicitly required. Never infer admin-only validator rules for ordinary users.
- Installed only `main.js` into closed PC dev with maintainer authorization.
  Settings and all 57 Markdown/Base files remained byte-identical. Live changes are
  limited to the documented KBSMOKE test transition/screen/issue. No publication or
  latest-feature Android/iOS verification.
  Evidence, supported limits and next acceptance point:
  `docs/testing/kanban-direct-jira-choice-20261126.md`; shared metadata:
  `docs/testing/kanban-shared-metadata-20261126.md`; earlier cache correction:
  `docs/testing/kanban-cache-followup-20261126.md`; original increment history:
  `docs/testing/kanban-transition-fields-20261126.md`.

- Active maintainer follow-up: ordering, activity modal, responsive
  move persistence, content-height columns and local/Jira card creation with separate templates.
  Reuse decisions and contracts: `specs/001-kanban-board/review-followup-20261120.md`.
  Current usability correction/acceptance: `specs/001-kanban-board/usability-review-20261120.md`.
  Newer interaction/defaults correction and reopened maintainer acceptance:
  `specs/001-kanban-board/interaction-review-20261124.md`.
  Existing create commands are not complete dynamic forms and use active-account state; do not
  call them unchanged from an async board dialog. The new unknown-key journal is separate from keyed move recovery.
  Jira creation policy: initial status only; no automatic post-create transitions.
  `src/kanban/moves/manualOrder.ts` is the tested pure rank-edit foundation (12 unit cases);
  it is connected to card-body drag and note-menu rank actions through `ViewPlacementQueueV2`.

### Current follow-up owners (verified increment; dev activation pending)

- `src/kanban/moves/viewPlacementQueue.ts`: immediate own placement projection, coalesced/
  serialized raw-origin saves, cross-instance lease and explicit uncertainty barrier. Only its
  acknowledged placement-only raws may reconcile an older captured intent. Idle historical raws
  confer no ownership. Preserve original CAS values and original request-context object references.
- `src/kanban/boardDrag.ts`: same-column ranking has no Jira preflight; cross-column preflight is
  lazy. Restore provisional DOM before guarded rank/move callbacks. Target hints overlay headers
  and must not shift cards while sorting. Menu up/down/top/bottom and reset reuse manualOrder.
  Ordinary cross-column eligibility uses exact current note/source and projected configured
  columns, not `waitForIdle`; Jira and property mutations retain their original waits/guards.
  `tests/e2e/board/v2-us3.mjs` holds disk acknowledgement while exercising two physical
  cross-column ordinary gestures, each projecting under 250ms, with zero note/Jira writes.
  The V2 target resolver is shared by hover and release: expanded column header/body/footer,
  cards (including targets with links), and the horizontal lane below short columns to the
  visible board bottom. Gaps, collapsed columns, overlays and outside/off-viewport release
  cancel rather than reusing Sortable's last destination. Cross-column Sortable reparenting
  is disabled; its floating ghost remains, while `is-drag-target` marks the actual target
  without resizing columns. The reopened maintainer correction below supersedes the
  original same-column Sortable placeholder behavior.
  Header hint space is permanently reserved, never added only during a drag.
- `src/kanban/boardActivity.ts`, `src/kanban/BoardActivityModal.ts`: separate bounded 500-event
  `kanban-activity.json`, severity/action/outcome/time/search filters and eight-event pages. Exact-note
  opening requires path/ctime. Only normalized reasons are retained, not exception/API/form bodies.
  `KanbanRuntime` owns disposal. V2 legacy notice stream is hidden; live pending/outdated and create
  records remain visible with GET-only pending Refresh, separate local-unconfirmed feedback and
  diagnostics. Activity failure must never turn a successful operation into failure.
- Real-host pitfall: adapter `rename` is not replace-over-existing publication, and adapter
  `process` can leave truncated JSON on abrupt desktop restart. Filesystem history now stages
  a complete sibling temporary file and uses Node atomic rename after raw comparison.
  Non-filesystem adapters retain guarded `DataAdapter.process` fallback. Preserve malformed/
  future/externally edited files and serialize reload readers/writers through the existing lease.
- `src/kanban/config/creationSettings.ts`, `src/kanban/settings/CreationSettingsEditor.ts`:
  optional `creation` on global defaults and saved views, separate from presentation.
  Inheritance is view override → Kanban global override → main plugin `global.templatePath`
  / `global.issuesFolder`. Each setting inherits/resets independently; explicit blank means blank
  template/vault root. Built-in folder follows `settings.global.issuesFolder`, falling back
  to the plugin's existing global default; do not silently replace it with a Base source folder.
  Source constraints must still admit the configured destination. Reuse native Setting,
  CollapsibleSection, `TemplateSuggest` and `FolderSuggest`.
- `src/kanban/creation/localCard.ts`, `src/kanban/creation/LocalCardModal.ts`: ordinary/local
  creation. Reuse `sourceAllowsNotePath`, `sourceCreationFolder`, `noteActionPath`, `localNoteCopy`
  and property ownership; unsupported filters fail before creation. Folder/Markdown conjunctions
  are supported, not arbitrary formula/OR filters. Existing notes are never overwritten. Local
  mode requires a reservation; aggregate initialization uses its first configured value.
  The modal asks only for a name; folder/template come from independently inherited settings.
  Both creation paths reuse `src/tools/filesUtils.ts:ensureVaultFolder` to create missing
  directories before note/remote creation, never overwrite file collisions, and recheck origin/
  settings after awaiting. The Jira modal has no destination-folder input or submission argument.
  Jira mode uses board placement,
  never Jira calls or synthetic status. Template summary/description markers are allowed only by
  the creation caller; duplicate-note safety still rejects markers by default.
  Creation now also permits the main template's comments marker. The normalized real
  template fixture is `tests/fixtures/kanban/main-creation-template.md` (empty tracker,
  description block and comments section). Keep this in creation tests: earlier simplified
  templates missed a real failure. Unsafe template errors are
  `creation-template-unsupported`, not an unexplained generic operation error.
- Jira preflight treats filename/source checks separately from folder creation. A
  Summary-derived filename keeps internal dots (e.g. `Release 1.2.md`); an invalid
  explicit filename reports the existing Markdown-name validation message, with
  no Jira POST, pending record, or frozen form.
  `boardJiraCreation.renderTemplate` preflights the same rendering before any POST; a
  missing/invalid template or existing note path must leave fields editable and no journal.
- V2 columns fit contents, cap at the host viewport and scroll only their card bodies. An Add a
  card footer stays outside body scrolling and disappears when collapsed. Local creation is compact.
- `src/kanban/creation/createMetadata.ts`, `src/kanban/creation/createFields.ts`,
  `src/kanban/creation/JiraCardModal.ts`: explicitly scoped
  Server/Cloud metadata, complete field pagination, required/optional field search, canonical
  options/user identities and API-specific text conversion. Unsupported required fields block
  submit, unsupported optional fields are explained. No active-account async fallbacks.
  Reporter is Jira-managed: omit it from form/payload even when metadata marks it required;
  reject attempted explicit reporter overrides. Do not confuse Reporter with editable Assignee
  or other user fields, which retain their scoped lookup and API-specific identities.
  Native first/last-row padding is explicitly overridden for creation forms (12px top/bottom),
  including scope selectors, final Priority and the single local-name row.
- `src/kanban/creation/creationJournal.ts`, `src/kanban/creation/createService.ts`,
  `src/kanban/creation/boardJiraCreation.ts`:
  `pendingKanbanCreation` is a distinct versioned unknown-key journal. Verify durability before
  the one POST; keep key then exact note stamp before binding. Lost/partial outcomes retain records
  and block fresh creation on that board; no replay, rollback or remote deletion. Initial-status
  mismatch is an actual partial creation, never repaired by a transition.
  Journal writes/reload hydration share a vault-adapter lease; disposed-owner settings writes are
  rejected. All settings serialization waits for journal hydration and blocks on uncertain journal
  persistence so a later unrelated setting cannot erase a possibly durable create record.
  Definite HTTP rejections may clear their pre-send record; transport/5xx/ambiguous outcomes may not.
  Known-key local failures preserve their normalized cause through create/recover. A partial
  result offers same-dialog recovery rather than keeping a frozen creation form; the POST
  button remains unavailable while scope selection and local recovery remain usable.
  Desktop Open in Jira dispatches through Electron's external opener after revalidating
  the captured account; failures use Notice, and account changes never redirect to a new host.
  Explicit lost-key recovery requires the user's association confirmation, GET-only canonical
  project/type/status checks and the current saved source/policy. Existing local notes require the
  recorded creation stamp and matching key/link; no overwrite or inferred replacement identity.
- `jira.creationInitialStatuses` preserves legacy reviewed policies; new scopes require no manual
  initial-status configuration. Cloud discovery resolves the project/type workflow and unique
  initial transition; inaccessible/unsupported/ambiguous metadata means unknown, not list-order
  inference. The form explains that Jira selects status, and canonical GET assigns the actual
  configured status column even when creation began elsewhere. Status bindings are not a
  prerequisite for creation. Known initiality is a readback guard, never a status override.
  No automatic transition follows creation. A separate note name is optional and otherwise
  derives from Summary through the existing filename sanitizer.
  Missing canonical status or unrepresentable local status retains partial-creation recovery.
  Policy staleness is detected by canonical post-create readback, not repaired with a transition.
- `src/api/base.ts:postScopedIssueCreation` alone retains a successful POST body to obtain the
  new key; ordinary scoped moves/updates still discard mutation bodies and rely on canonical GET.
- Previous increment verification (not acceptance of the newer usability correction):
  **841/841** offline units, TypeScript/scoped ESLint and **60/60** broad
  Obsidian 1.10.3 native assertions. Fresh EN dark/RU light normal/narrow/short screenshots were
  personally inspected after the last UI edit. Evidence: `docs/testing/kanban-v2-followup.md` and
  `tmp/kanban-v2/followup-evidence/`. Real Server/Cloud native forms separately created
  TEAMTEST-13 / KBSMOKE-6 in initial status with exactly two POSTs and zero transitions.
  No final-bundle dev activation, commit, version bump or release is implied.
  The guarded Console updater also passed an actual isolated-host hot reload with byte-identical
  settings; its smoke vault is distinct from the user's dev vault.

### 2026-11-20 usability correction acceptance (historical)

- That increment: **846/846** units, TypeScript/scoped ESLint, **28/28** actual-host assertions,
  then **9/9** final Jira/onboarding repeat. Fresh EN-dark/RU-light normal/narrow/short forms and
  history were personally inspected. Evidence and exact boundaries:
  `docs/testing/kanban-v2-usability.md`, `tmp/kanban-v2/usability-evidence/`.
- `tests/e2e/board/v2-onboarding.mjs` verifies blank account settings → native plugin settings →
  empty native Table Base → Kanban picker → one board settings Apply → first name-only ordinary
  card/move → first Summary-only Jira creation. No plugin board JSON, policy, status binding or
  issue binding is seeded. This is real Obsidian with mock Jira, not a new live-Jira creation.
- A ready staged dev package does not mean the working vault loaded it. Check installed hashes/
  updater state before reporting activation; no version bump or commit belongs to this increment.

### 2026-11-24 interaction/defaults correction

- **852/852** offline tests, TypeScript/scoped ESLint and **30/30** actual Obsidian 1.10.3
  assertions. Physical hover/drop tests cover header/footer, 1px-inset edges, below short columns,
  another column's Jira title, gaps, collapsed columns and outside-board cancellation.
- Fresh final EN-dark/RU-light normal/narrow/short screenshots were personally inspected,
  including final Priority scrolled to the footer and both sides of the local-name input.
- Actual isolated-host Server form created **TEAMTEST-14 / To Do** with one POST/no transitions;
  canonical GET confirmed Reporter equals creator, and the missing inherited folder was created.
- Current acceptance/limitations: `docs/testing/kanban-v2-interaction-defaults.md`.
  Retained normalized evidence: `tmp/kanban-v2/interaction-evidence-20261124/`.
- The guarded new-package updater passed actual isolated hot reload with byte-identical
  settings. A working-vault activation remains a separate action; check hashes/state.

### Reopened maintainer correction (2026-11-24; installed, working runtime review pending)

- Maintainer rejected the preceding interaction increment. After the checks below, the user
  authorized dev installation and confirmed its window was closed because hot-reload is enabled.
  Candidate state is now `installed-awaiting-runtime / runtimeVerified: false`; the preceding
  package is `superseded`. Do not reset/reapply the previous updater.
- `creation/localCard.ts:creationSourceProblem` distinguishes an incompatible folder from
  unsupported native filters. `LocalCardModal` and `JiraCardModal` show the effective folder
  read-only and block before creation. Keep inheritance and Base filters unchanged.
  The dev review Base uses `Kanban Dev Review 2026-11-20/Cards`, whereas the global Issues
  folder is `Jira Issues`; this is a real source conflict, not a missing inherited default.
- Native app package 1.15.1 has modal first/last-row CSS with specificity 0,5,0, which beat
  the previous 0,4,0 rule. `src/styles/kanban/creation.css` uses creation-scoped 0,6,0 edge selectors,
  physical padding and no form/list dividers. Jira destination text scrolls with fields
  rather than reducing the short viewport's field region. Activity filter/footer rows
  also need their scoped native-cascade override to retain the intended compact layout.
- `BoardDrag` keeps all V2 provisional card geometry stable, including same-column drags.
  Sortable still owns activation and the floating ghost; the existing target resolver owns
  a body-mounted, inert insertion line and the exact before/after release anchor. It removes
  the line on cancel/end/destroy and updates it on internal scroll.
- `moves/manualOrder.ts:placeOrdinaryCardV2` publishes ordinary column assignment and
  destination rank in one placement-queue edit. It removes that source's stale ranks in other
  columns and defaults non-positional menu moves to append, not old-rank reuse.
  `V2BoardSurface.performLocalMove` validates captured exact source and target siblings.
  Same-column ranking supports Jira/ordinary siblings without note/Jira writes.
- Precise **cross-column** insertion is currently for ordinary Jira-mode cards only:
  `position.crossColumn` explicitly gates its preview. Jira transitions and local-property
  moves retain their existing guarded dispatch; do not advertise a rank that they cannot yet
  persist. Fallback destinations and physical mobile/minimum-host acceptance remain separate.
- Native runner supports `E2E_THEME_CSS` (copy only theme CSS) and `E2E_APP_ASAR`
  (copy only `obsidian-x.y.z.asar` into the fresh profile). No user profile/settings copy.
  Version checks must use Electron's read-only `version` IPC, as the host does: the user agent
  reports the installer version, not an app-only update. Keep both in the report.
- Current source checkpoint: **862/862** offline units, TypeScript/scoped ESLint and
  **32/32** native checks plus a **16/16** final drag/Jira repeat on app **1.15.1 / Minimal**,
  and **33/33** final compatibility checks on **1.10.3 / default theme**. Fresh
  EN-dark/RU-light normal/narrow/short forms, insertion and history screenshots were inspected.
  Evidence/limits: `docs/testing/kanban-v2-maintainer-corrections.md`; separate candidate
  bundle and normalized reports: `tmp/kanban-v2/maintainer-corrections-20261124/`.
  Candidate `main.js` is installed with verified hashes, private backups and unchanged settings;
  user startup, working-runtime verification and maintainer acceptance remain pending. Do not substitute
  previous 1.10.3 screenshots or the installed bundle for this increment's acceptance.

### Global settings / stale destination rank correction (current source, review pending)

- User clarified through read-only runtime inspection that the unsupported creation dialog
  was on 01/02, whose source is an OR of exact existing file paths, not on folder-based 03.
  A correct destination cannot admit a new note into a fixed existing-file list. Keep those
  filters unchanged and explain the source limitation; do not silently expand it.
- `positionCardV2` reconciles verified visible siblings' obsolete ranks in other columns.
  Schema uniqueness is per grouping property, not per column: Jira regrouping can leave an
  old rank elsewhere, and ordinary insertion must not duplicate that sibling's path.
  Preserve hidden/out-of-scope ranks and all exact-note/source/CAS checks.
- Ordered child lists are part of `V2BoardSurface`'s rendered structure signature,
  not just the root lists and counts. Nested rank edits already saved via
  `positionCardV2`; omitting child order made the persisted change invisible.
- In nested mode, the native note menu can separate one resolved child or a
  parent's visible immediate children, then restore nesting. `separatedSubtasks`
  is sparse view-local data stored through `ViewPlacementQueueV2` with exact
  current endpoints. `boardModel.ts` suppresses presentation of the matched edge
  after resolving actual relations; the separate child stays in its own status
  column and retains its parent indicator and its own nested descendants.
  Missing/hidden/ambiguous parents and replaced endpoints do not get a new
  relation. Whole-board flat mode takes precedence. There are no note or Jira writes.
  Native `v2-hierarchy` exercises drag, one/all visible immediate children, restart
  and preserved prior order; after restart wait for `saveHost.readOrigin()` before
  opening the edit menu. Evidence: `tmp/kanban-v2/hierarchy-followup-20261125/`.
- Global settings owner: `src/settings/components/KanbanSettingsComponent.ts`, with existing
  `KanbanDefaultsStore` and plugin serialization. Appearance/creation changes autosave
  individual keys into the latest confirmed snapshot. Never serialize a live card-layout
  draft with an unrelated width/folder change. Pending writes survive the settings UI closing.
- `SettingsEditor.commitLayout` isolates a global card-layout draft; Apply/Discard live only
  in that section. Apply patches layout alone and rejects a concurrently changed saved layout.
  Discard rebuilds only the layout editor and disposes its prior owner; it does not undo
  autosaved appearance/creation. Per-board settings still use one guarded configuration draft.
- `CreationSettingsEditor.onChange` reports valid edits and resets. All product callers pass
  the main template fallback; creation lifetime guards also compare `global.templatePath`.
  Blank overrides remain intentional. Reuse native TemplateSuggest/FolderSuggest.
- RU narrow settings need full-width native Setting labels/descriptions for the title-property
  and creation rows. `CardLayoutEditor`/`CreationSettingsEditor` mark those rows; their shared
  rules in `src/styles/kanban/settings.css` stack labels above wrapping controls. Do not solve ellipsis by
  shortening meaningful labels or adding a second form implementation.
- Global layout Apply/Discard reuse a native Setting marked `.jira-kanban-layout-actions`.
  Its theme-token external top margin separates the themed action panel from Add field;
  native `v2-us7` checks the gap at normal and narrow widths. Control padding alone does
  not separate the panel background.
  Spacing correction verified 7/7 on 1.15.1 / Minimal and 1.10.3 / default with fresh
  personally inspected screenshots, then installed with explicit closed-dev approval.
- The shared `CardLayoutEditor` title wrapper (`.jira-kanban-layout-title`) owns
  the theme-token gap before the first Row; this is separate from the global
  footer gap. `v2-us7` measures both settings scopes and captures dark/760px light
  evidence. Verified 7/7 on 1.15.1 and 1.10.3; newer spacing candidate not deployed.
  Evidence: `tmp/kanban-v2/pre-release-layout-review-20261125/`.
- Dev review vault sources were explicitly migrated to `Cards/Server` and `Cards/Cloud`
  for 01/02 (including per-view creation folder); 03 still includes recursive `Cards`.
  Eight existing cards moved with contents/birthtime/mtime preserved, bindings/ranks and
  workspace paths remapped; settings stayed byte-identical. This is review-vault setup,
  not automatic plugin filter migration. New card creation still requires a matching
  supported source; never silently broaden arbitrary user Base filters. Runtime review
  of this migration remains pending; see the 20261124 interaction checkpoint.

### Startup diagnostics and latest creation softlock

- Maintainer reported TEAMTEST-15 in `created` state without a local note. A read-only
  canonical GET confirmed the key/project/type and To Do; no POST, journal deletion or
  working-vault repair has been performed by the agent for this reopened issue.
- `tests/e2e/board/v2-startup.mjs` profiles native loadSettings and plugin enable with
  the dev-shaped five mappings. Optional `E2E_PROFILE_PLUGINS` copies only other enabled
  plugin artifacts into the isolated vault (not their settings); `E2E_PROFILE_REVIEW`
  additionally copies review notes/templates/layout and physically restarts that isolated
  host. These are diagnostic comparisons, not proof of working-vault startup performance.
- `tests/e2e/enable-plugins.mjs` waits for core layout and, in trusted vaults, waits for
  plugin loading instead of forcing a renderer reload. The former artificial reload
  distorted restart wall times. Physical restart wall time also includes process shutdown
  and launch; do not present it as plugin onload time or a user startup fix.
  Before reload/restart, `helpers.mjs` cancels the core plugin-enablement debouncer,
  awaits `plugins.saveConfig()` and checks `.obsidian/community-plugins.json` readback.
  Debouncer `.run()` does not await that async writer. Without settling it, an
  abrupt fixture restart could truncate core preferences and falsely disable the plugin.
  Do not replace this with blind config rewriting, sleeps, or flushing safety journals.
- Latest full offline suite: 872 tests (71 files, four workers; no relaxed timeouts).
  Broad native creation/recovery, two-account source, settings/history/drag checks passed
  47/47 on 1.15.1 Minimal and 41/41 on 1.10.3 default. Final recovery-layout refinement
  has its own affected repeat; final evidence belongs in the 20261124 interaction checkpoint.
- Recovery action rows use `.jira-kanban-creation-recovery-actions` on the existing native
  Setting, with wrapping controls/buttons in `src/styles/kanban/dialogs.css`. Check the inspector
  list's actual scroll width, not only modal/root width: the latter missed a clipped
  secondary action in RU narrow. Recovery copy describes local repair without raw UUIDs
  or POST terminology.
- Actual dev startup was then profiled with explicit authorization: plugins finished in
  about 2s, but `vault.load` spent ~19.3s recursively watching source/dependency trees in
  `.obsidian`. Moving the three approved source checkouts outside the vault reduced this
  stage to ~0.097s and total readiness from ~21.7s to ~2.3s, with all ten plugins loaded.
  This was a working-vault measurement, not a synthetic onload-time inference.
- Current source/session root:
  `/home/JRCD/apps/public_projects/WebstormProjects/obsidian-jira-sync`.
  Actual installed target remains
  `/home/JRCD/apps/obsidian/dev/.obsidian/plugins/jira-sync`.
  Do not run historical `../jira-sync` deployment scripts from this relocated workspace.
  Other approved moved dev checkouts (`obsidian-kanban-dev-vault`,
  `obsidian-kanban-timekeep-dev-vault`) have symlinks at their old plugin paths; this
  repository has no old-path symlink. HEAD, dirty state and installed artifacts survived.
- `yarn check:vault-layout <vault-path>` is a read-only development guard mirroring
  Obsidian's real-directory-only hidden traversal. Default budget is 250 directories;
  dev now has 35. Its unit regressions cover a dependency tree inside plugins, moving it
  out, and a plugin symlink that must not be followed. Optional startup profiling runs this
  guard against its source vault too. The checker is not part of plugin startup.
- Final affected creation/recovery/source repeat: **12/12 on each host** after the last
  UI edit and the core fixture-readiness correction. Fresh normal EN dark / narrow RU
  light screenshots personally inspected on both. Candidate/evidence:
  `tmp/kanban-v2/startup-creation-review-20261124/`; final main
  `f15f8a396bc5d5981467d8cd6e3a9140fc6daaa34556c8e1796096759e9e2c95`.
  Startup relocation is applied. The final creation bundle was subsequently installed
  with explicit authorization, and actual native GET-only recovery finished TEAMTEST-15:
  `Cards/Server/sasdasd.md`, exact original view/connection binding, persisted journal
  empty. Reopening the same creation scope shows editable Summary/Create with no pending
  recovery. No new remote issue POST; working-runtime verification is complete, with
  maintainer follow-up still available. See the interaction checkpoint for backup/evidence.
- Live settings verification must never deep-assert or log full settings objects: failure
  messages can expose credentials. Compare hashes at installation and sanitized changed
  paths after runtime operations. Runtime-derived mapping cache normalization is distinct
  from authoritative mapping strings; do not restore whole pre-recovery settings after
  successful completion and reintroduce a finished journal.
- Feedback owner is native Obsidian `Notice`, as required by `AGENTS.md`. Temporary save/
  create/move/note-action results are not board/settings/dialog text. Keep inline field
  validation and durable pending/unconfirmed recovery with its actions; do not toast away
  those barriers. Global layout success must appear outside the settings section as a toast.
- User-facing strings avoid V2/display-only/implementation explanations. Testing and current
  review checkpoint are maintained in `specs/001-kanban-board/interaction-review-20261124.md`.
  Evidence/limits: `docs/testing/kanban-v2-settings-backlog-review.md`.
  Latest settings/template/rank correction: 864 offline tests; final affected native
  settings/creation checks 14/14 on both 1.15.1 / Minimal and 1.10.3 / default, with
  personally inspected fresh RU narrow and EN dark screenshots. Final candidate was
  installed into dev after explicit authorization and confirmation dev was closed;
  working-runtime/maintainer acceptance remains pending. Future installation still
  requires explicit authorization.

### Whole-card drag and ordinary moves (bounded desktop increment)

- Reuse `BoardDrag`, `cardRenderer`, `MoveCoordinatorV2`, the existing local-property worker,
  `cardPlacement[property].ordinaryColumns`, and `saveBoardDraftV2` rather than introducing a
  second drag implementation or treating unbound notes as Jira issues.
- Requested interaction: V2 card body initiates drag; the note title is an internal link, and
  buttons/links keep their own activation. Drops over top-level cards target their column,
  never establish a parent/child relationship. DOM restoration precedes guarded dispatch.
- Ordinary notes in Jira mode need view-local placement only (no note/Jira writes); independent
  property changes remain explicit local mode with a reserved property. Broken bindings do not
  downgrade. Configured-column ordinary placement is implemented; fallback destinations,
  cross-column rank insertion and physical-mobile/minimum-host acceptance remain open.
- Verified pitfalls found during review: `flushCollapse` must refresh movement eligibility after
  clearing `collapseSaving`; otherwise native save updates can leave every card disabled and no
  Sortable adapter installed. A fast drop must wait for the captured preflight's scoped busy/pin
  slot to release before fresh validation, and use the pointer's actual column when Sortable's
  dragover throttle still reports the old parent. Never solve either race by recapturing intent.
- Evidence: `docs/testing/kanban-v2-whole-card-drag.md`, 765 offline units and 50/50 isolated
  Obsidian 1.10.3 native assertions plus a final 10/10 repeat. Fresh EN dark/RU light narrow
  screenshots were personally inspected. Actual dev-host/Jira review of the updated bundle remains
  a separate maintainer step; the previous real-stand fixtures do not prove this new build.

- `src/kanban/registerKanbanView.ts` / `src/kanban/JiraKanbanView.ts`: capability-checked native
  Bases view registration and live query/Values adapter. No create-board wizard is registered.
- `src/kanban/V2BoardSurface.ts`: current V2 composition, toolbar, columns, search, owned note
  actions, diagnostic projection and native-result invalidation.
- `src/kanban/boardModel.ts` / `src/kanban/cardLayout.ts`: pure membership/hidden/nesting and
  title/row/field projection. Native filters remain authoritative; never expand the source.
- `src/kanban/config/boardCodec.ts`: strict V2 config and opaque-version preservation.
  `src/kanban/config/jiraMembership.ts` requires confirmed path/creation stamp/key/connection identity.
  Ordinary Jira-looking keys/links/sole accounts grant no authority.
- `src/kanban/kanbanRuntime.ts`: unique persisted raw origins, source pins and plugin-wide state.
  `src/kanban/moves/propertyOwnership.ts`: property leases, reserve/release and mapping/sync guards.
  Never bypass these from UI callbacks.
- **Confirmed Jira-bound V2 notes use the captured coordinator/service path** through their
  native note menu or card body on supported desktop hosts. Never dispatch directly from renderer callbacks.
  Genuine ordinary notes use the separate view-local placement path described above.
  Precise cross-column Jira/local-property placement,
  arbitrary/global reservation management, full migration UI and timer writes are not shipped.
  Ordinary configured-column insertion is described in the reopened correction above.
  Do not infer completion from an existing file, mock test or old task checkbox.

## UI reuse owners

| Need                                             | Existing implementation to extend                                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Global and per-view presentation forms           | `src/kanban/settings/SettingsEditor.ts`, `src/kanban/config/settingsDraft.ts`                                                 |
| Column/value rows, appearance and widths         | `src/kanban/settings/ColumnEditor.ts`, `src/kanban/settings/ColumnAppearanceEditor.ts`, `src/kanban/settings/widthControl.ts` |
| Configurable card rows/cells and preview         | `src/kanban/settings/CardLayoutEditor.ts`, `src/kanban/cardLayout.ts`                                                         |
| Grips, insertion gaps and keyboard reorder       | `src/kanban/settings/editorDrag.ts`                                                                                           |
| Sections and native controls                     | `src/settings/CollapsibleSection.ts`, Obsidian `Setting`, `Modal`, `Menu`                                                     |
| Shared styles/theme tokens                       | `src/styles/README.md` → component owners, generated `styles.css`; no parallel UI framework                                   |
| Bounded inspector shell                          | `src/kanban/inspectorLayout.ts`: fixed controls/footer, one flexible scrolling list                                           |
| Whole-row accessible note opening                | `src/kanban/inspectorNoteRow.ts`: title/path/key/local status, owned Enter/Space                                              |
| Note menu and guarded note mutations             | `src/kanban/noteActions.ts`, `src/file_operations/kanbanNoteActions.ts`                                                       |
| Current-offer transition permission/input guards | `src/kanban/movePermissions.ts`, `evaluateStatusTarget`                                                                       |
| Existing scoped issue locking and V1 moves       | `src/kanban/moveService.ts`, `getKanbanCoordinator`                                                                           |
| Aggregated status candidate resolution           | `src/kanban/moves/statusRouting.ts`, reuses `evaluateStatusTarget`; consumed by guarded `MoveService` preflight/dispatch      |
| View-local status bindings and routing rules     | `src/kanban/settings/RoutingEditor.ts`, `src/kanban/settings/routingDraft.ts`; composed by `BoardSettingsModal.ts`            |

Global appearance defaults are the **last** plugin settings section, after Timekeep/statistics.
`src/settings/components/KanbanSettingsComponent.ts` and `src/kanban/settings/BoardSettingsModal.ts` compose
the same editor. Sparse named overrides inherit independently; layouts/fallback color maps replace
atomically. Membership, columns, placements and collapse state stay view-local.

## Diagnostics and accepted status refresh

- `src/kanban/boardDiagnostics.ts`, `src/kanban/diagnosticMessages.ts`, `src/kanban/BoardDiagnosticsModal.ts`: grouped causes,
  independent pending/outdated evidence, exact-note opening, search/group filtering and eight-row
  pagination. Policy-hidden notes are excluded from visible accounting, not from diagnostics.
- `src/kanban/HiddenNotesModal.ts` uses native whole-row opening and search. Both inspectors close on a new
  native result generation, preventing stale row callbacks from targeting replacement data.
- `src/kanban/statusRefresh.ts` is explicit inbound **status-only** repair: scoped GET of `status`, current
  configured mapping, one frontmatter property, atomic compare against a concurrent local edit.
  It reuses exact-note capture/writer/coordinator/property ownership and verified durable warning
  clearance in `src/kanban/pendingSyncStore.ts`. No full-note synchronization or outbound Jira mutation.
- `src/kanban/StatusRefreshModal.ts` freezes all diagnostic filter/search matches (not just one page), or
  current native source notes from the board menu. It survives its own metadata updates, but
  stops on close/unload. Unsafe bindings/pending notes are skipped, never automatically rebound.
- The accepted confirmation is compact, content-sized and uses three native Setting rows:
  replacement, preservation, skipped cases; a small caution, secondary Cancel and native primary
  action. Progress removes explanatory rows; Stop becomes Close at completion.
- Bases does not poll Jira. A remote-only change may have no badge; board-menu refresh repairs
  it manually. Status grouping recomputes; independent local `stage` values remain unchanged.

## Pure routing (T058/T062)

`src/kanban/moves/statusRouting.ts` resolves type-sensitive scalar no-op, explicit connection-scoped
status membership, exact-type-over-general rules and current connection/issue/generation offers.
One safe candidate is allowed; multiple require a choice. Unknown/required transition input remains
blocked by the existing permission evaluator. Duplicate rule/binding/action scopes fail closed.
Captured choices include connection, issue, generation, destination and action; a stale choice
cannot silently select a substitute. Cancellation and no-op inspect no offers.

`tests/__tests__/kanban/statusRoutingV2.test.ts` has 37 pure cases; the full suite passed 584 tests.
See `docs/testing/kanban-v2-status-routing.md`. This pure resolver is not an authorization service;
the guarded service composition below owns source identity, fresh offers, ownership and journalling.

### Aggregated Jira service (T064)

- `MoveService.preflightV2` composes the pure resolver for exactly bound V2 Jira/status
  sources. Do not use the V1 facade's single-value column list for aggregation.
- Persisted local scalar membership in the requested column is a no-op permission with zero
  remote requests. Other targets share one scoped status/issue-type GET and one transition GET.
  Explicit status bindings and exact-type-over-general rules select canonical candidates.
- `TargetPermission.candidates` carries named connection/status/action descriptors. Multiple
  candidates remain **blocked** with `action-choice-required`, preserving existing UI semantics;
  a descriptor is not a dispatch authorization and must not be silently selected.
- Freeze operational config, generation and local value, then recheck exact source/identity,
  account, mapping, ownership and pending state before publishing. Presentation-only changes do
  not invalidate operational permissions. Singleton non-status V2 targets reuse the existing
  supported one-field validator; non-status aggregates remain read-only.
- `MoveService.target` retains the aggregated column, explicit bindings/rules and operational
  revision. `validate` resolves fresh status/issue-type/offers at execution, requiring a paired
  `chosenDestinationStatusId`/`chosenTransitionId` for explicit choices. No silent substitute.
- `resolveStatusCandidates` can return `already-current` for canonical remote membership:
  only journalled local repair is allowed, never a synthetic transition. It must respect explicit
  binding/rule/choice destination; action-only unresolved rules cannot borrow remote membership.
- The existing issue lock, transport capability, latest-source checks and journal-before-send
  sequence remain the only dispatcher. Status uses POST only; non-status updates exactly one field.
  Readback/local/cleanup failure uses existing pending recovery; the journal schema contains no target.
  No-op makes zero network calls; no service outcome changes `cardPlacement` or ranking.
- `KanbanRuntime.resolveSource` rejects unpinned requests with multiple candidates when any is V2;
  matching field roles cannot choose view-local routing. Use `runtime.run(view, ...)` for current
  view dispatch and the captured explicit origin for recovery. Do not restore first-match fallback.
- `MoveCoordinatorV2` composes this service through a verified originating-view host (next section).
  This service checkpoint did not implement ordinary placement or ranking; the current
  ordinary-placement/ranking refinements are described above.
- Tests/evidence: `tests/__tests__/kanban/jiraPreflightV2.test.ts`,
  `tests/e2e/board/v2-origin.mjs`, `docs/testing/kanban-v2-jira-preflight.md`.
- Accepted 2026-11-19: **22** new preflight cases, **713/713** full offline units,
  TypeScript/scoped ESLint and **31/31** isolated Obsidian 1.10.3 assertions.
  Native/unit reports: `tmp/kanban-v2/jira-preflight-evidence/`.
  This was the preflight-only checkpoint; T064 dispatch acceptance is recorded in the same testing doc.
- T064 service completion: **742/742** offline units, TypeScript/scoped ESLint; **187/187** broad
  Obsidian 1.10.3 assertions plus **26/26** final-source origin/local-drag/ownership assertions after
  the ambiguity guard. Reports: `tmp/kanban-v2/jira-dispatch-evidence/`. No V2 UI transition
  enablement, ranking or real-stand acceptance is implied.

### Named choices and native Jira UI (T065, bounded T063/T066)

- `src/modals/kanbanMove.ts` extends its existing compact picker with the named-Jira variant.
  Reuse `inspectorLayout`, `inspectorActionRow`, native footer buttons and shared theme styles.
  Names and separate canonical IDs distinguish actions; the configured safe Jira link has a
  44px footer hit area. Do not add a parallel modal/form design.
- Before submitting a canonical pair, re-fetch permissions through the captured coordinator intent.
  Missing/required-input actions show fresh options/explanation, never select an alternative.
  Cancel/native close stays effective during GET; revision/lifetime guards reject late responses.
- `JiraMoveHostV2` pins `runtime.run(sourceView, ref)` and the original frozen request context.
  Preserve that object reference: `captureRequestContext` keeps a private WeakMap credential guard
  that a structured clone would lose. Account/URL/API/credential changes invalidate old choices
  before reads/writes; global connection selection never redirects them.
- `V2BoardSurface` captures Jira intents only for exact, non-pending, writable, explicitly bound notes.
  Ordinary/broken bindings, unavailable ownership and unsupported desktop transport grant no Jira
  intent. Genuine ordinary notes have a separate placement intent; local mode uses its independent
  worker and requires no Jira transport.
- Menu and `BoardDrag` share coordinator dispatch. The adapter may paint an ambiguous target
  eligible only to open the chooser; it does not grant mutation permission. Drop restores
  provisional DOM before fresh preflight/choice/dispatch and never recaptures the source value.
- Consume native result values through `runtime.consume` on state updates to clear only a
  genuinely displayed outcome. Existing compact card diagnostics/inspector own pending Refresh;
  local-unconfirmed retains its separate local warning/action.
- Reject broken Jira notes before expensive native-origin capture. Eligibility batches share one
  synchronous origin read and ordinary-note eligibility does not allocate operation intents.
  Capture a fresh original intent only on gesture/menu activation. Install Sortable only when
  an eligible body exists; V2 empty child containers need no adapter. The 429-note diagnostics
  fixture covers this boundary. Reinstall after eligibility returns, including collapse-save completion.
- Tests: `tests/__tests__/kanban/jiraMoveModalV2.test.ts`,
  `tests/__tests__/kanban/jiraCoordinatorV2.test.ts`, `tests/e2e/board/v2-us3.mjs`.
  Current evidence/limits: `docs/testing/kanban-v2-jira-ui.md`.
- Review checkpoint: **757/757** offline units, TypeScript/scoped ESLint; **59/59** broad Obsidian
  1.10.3 assertions and **8/8** final-source Jira UI assertions after link/title-spacing edits.
  Fresh EN dark/RU light narrow screenshots personally inspected. Reports and 9 screenshots:
  `tmp/kanban-v2/jira-ui-evidence/`. T065 is accepted. This historical checkpoint lacked ordinary
  placement/ranking; the newer follow-up owners and their acceptance are above.

## View-local routing editor (T053)

- Reuse `src/kanban/settings/RoutingEditor.ts` inside the existing board settings draft. It uses
  native Setting/CollapsibleSection and existing theme styles, not global routing settings.
- Select the connection explicitly. Search scalar local values and saved records; never infer
  canonical Jira IDs from names. Add forms start collapsed; saved records remain visible.
- `src/kanban/settings/routingDraft.ts` owns atomic adds and Apply validation: reject duplicate
  value/account bindings, column memberships and column/account/type rule scopes, and destinations
  outside that column's canonical bindings. General and exact-type rules may coexist.
- `src/kanban/settings/ColumnEditor.ts` shortcuts focus the same editor; label/value changes refresh
  it, removal cleans only matching draft rules. No status columns means an explanation and disabled
  rule creation, not implicit column creation. Cancel/close discards; verified Apply saves one view.
- `src/kanban/V2BoardSurface.ts` offers explicit reference metadata only for an already saved,
  exactly bound current-source note in Jira mode. Reuse scoped issue/transition GET APIs and runtime
  pins; check base origin, source generation, exact file/key, account and modal lifetime around reads.
  This read must not require writer authority. Unsaved draft bindings cannot grant lookup authority.
- Metadata is a session hint, not transition permission. Account/note changes and repeated loads
  clear hints; failed/stale responses cannot restore them. Outbound V2 movement stays gated.
- Tests: `tests/__tests__/kanban/routingDraftV2.test.ts`,
  `tests/__tests__/kanban/routingEditorV2.test.ts`, `tests/e2e/board/v2-routing-editor.mjs`.
  Final checkpoint: 606 unit tests and 49 native regression assertions passed on Obsidian 1.10.3;
  fresh EN dark desktop/RU light narrow and empty-state screenshots were personally inspected.
  See `docs/testing/kanban-v2-routing-editor.md` for evidence and unverified boundaries.

## Verification and known host pitfalls

### Captured recovery and hydrated journals (T059/T067)

- `PendingSyncStore` and `KanbanRuntime.withRecovery` remain the recovery owners. A temporary
  scope requires the exact already-durable record and is removed in `finally`; it cannot grant
  fresh V2 membership. Local/Jira/unconfigured modes and presentation changes do not reclassify
  captured recovery. Unsupported closed filters, changed file/key/account/mapping stay blocked.
- `readPendingKanbanEntries` validates both unique connection/issue scope **and unique operation
  ID**. All pending mutations/rename handling reuse that reader. Duplicate IDs across distinct
  issues must preserve the opaque journal: removal by ID would otherwise erase unrelated recovery.
- Affected-property and status-repair ownership is checked before and after GET. Unreadable or
  reserved ownership retains the note and pending identity/reason. Restoring valid policy allows
  the first eligible refresh to repair current observed values; never replay the stored operation.
- Failed pending cleanup retains pending for another GET; failed independent diagnostic cleanup
  does not resurrect pending or silently discard outdated evidence.
- Tests: `tests/__tests__/kanban/recoveryV2.test.ts` plus existing `pendingSync.test.ts`,
  `closedSource.test.ts` and `originV2.test.ts`; native checkpoint extends
  `tests/e2e/board/v2-origin.mjs`. Evidence and limitations: `docs/testing/kanban-v2-recovery.md`.
- Accepted checkpoint: **18** new recovery cases, **691/691** full offline units, TypeScript/scoped
  ESLint and **164/164** isolated Obsidian 1.10.3 origin/ownership/pending/restart assertions.
  Reports: `tmp/kanban-v2/recovery-evidence/`. No new UI or outbound V2 dispatch is implied.

### Local-move worker checkpoint (T057/T061)

Reuse `getPropertyOwnership` leases/assertLocalWrite, `noteProperty` and persisted frontmatter
reading from `src/file_operations/kanbanMove.ts`, plus `boardRevisionsV2` for operational identity.
Do not reuse Jira capture, request contexts, key locks, journals or mapping converters for local moves.
`src/file_operations/localKanbanMove.ts` now owns tagged source comparison and the exact-file,
one-property atomic writer/readback. `src/kanban/moves/localMoveService.ts` owns saved-column target
resolution, guarded local-mode requests, property leases through verification and bounded
local-unconfirmed barriers; `src/main.ts` initializes the plugin-scoped `localMoves`.

The source/origin adapter uses native current membership
and verified persisted origin; no closed-source filter evaluator. Missing/null/empty-string remain
distinct expected values. No value, formula/file and ambiguous/multi-value targets are read-only.
Assignment followed by any failure blocks repeats until coalesced read-only `refresh` observes current
source/target/external value. Never replay or roll back; do not evict an uncertain slot at capacity.
Ordinary notes without frontmatter use the existing reader's explicit `allowAbsent` option;
strict Jira callers are unchanged. No request/account/key/journal lookup is needed.

The initial worker checkpoint alone did not enable user-facing movement; current menu wiring is below.
Initial verification: 639 units (33 local cases),
TypeScript/scoped ESLint and 17 real-host worker/ownership/status-refresh assertions on Obsidian
1.10.3. Native worker tests use a fixture source adapter, not product membership evidence.
See `docs/testing/kanban-v2-local-worker.md`; physical mobile and real-stand acceptance remain open.

### Production native-source/coordinator checkpoint

- `src/kanban/config/savedOrigin.ts` is the shared source fingerprint/persisted-origin owner,
  reused by `kanbanRuntime.ts`, `noteActions.ts` and the local adapter. Verify exact base creation
  stamp, unique view, raw config and native source fingerprint, not workspace focus/cached ack.
- `src/kanban/moves/nativeLocalSource.ts` accepts tagged frontmatter only when it agrees with the
  native grouping Value. `src/kanban/V2BoardSurface.ts` captures this at native update time and
  supplies current membership/config/origin through `moveCoordinator`. Do not read a newer value
  at execution time and substitute it for the originally captured CAS expectation.
  Require the displayed grouping to match the saved native grouping before capture/reservation;
  a transient controller grouping is not persisted authority.
- `src/kanban/moves/moveCoordinator.ts` captures isolated local intents and delegates only explicit
  local mode. Source tokens identify view/filter/grouping/file scope; tagged CAS guards values.
  Recheck membership at use. A disposed view cannot become a closed-source filter evaluator.
  Jira identity/account/duplicate-key reasons do not gate independent local-stage moves.
- Both explicit local and confirmed Jira mode use captured current-view intents. Ordinary-note
  placement now has its own view-local coordinator path above, never either property/Jira writer.
- Follow-up verification: 660 units (21 new coordinator/source/origin cases), TypeScript/scoped
  ESLint and **30/30** native source/worker/note-action/origin/ownership assertions on Obsidian
  1.10.3. Six native-source cases use the production adapter and physical restart.
  See `docs/testing/kanban-v2-local-source.md`; no menu/drag or mobile acceptance is implied.

### Current local reservation/menu UI

- `src/kanban/settings/LocalPropertyModal.ts` composes native Setting rows with the shared compact
  inspector/confirmation styles. The board menu reserves/releases the current saved local view's
  grouping property only. Explain plugin-wide sync protection, the last-owner release effect and
  independent other owners. Never reserve implicitly when opening, changing mode or moving a note.
  Use separate copy for reservation, last-owner release (global protection ends) and shared release
  (protection remains, this view loses local-write permission). `V2BoardSurface` freezes the reviewed
  owner set; any concurrent change requires fresh confirmation.
- `src/kanban/moves/propertyOwnership.ts` rechecks the optional confirmation scope after queued
  lease acquisition and inside settings serialization. Closed/stale queued dialogs cannot grant
  permission. Failed saves publish no new permission; release removes only the selected owner.
- `src/kanban/noteActions.ts` composes optional local items supplied by `V2BoardSurface.ts`.
  Reuse `src/modals/kanbanMove.ts` for scalar target selection/preflight. Opening/cancelling does
  not write; captured intents still undergo fresh service guards. Explicit Enter/Space activation
  matches inspector rows because native modal scopes can suppress default button activation.
  The supported local-note picker variant uses `inspectorLayout`/`inspectorActionRow`: separate
  subject/path, whole-row destinations, blocked explanations, trailing arrow/lock and native Cancel.
  Keep the legacy Jira action-choice path separate. Grid overrides must outrank the base row's
  display rule; property-modal headings leave space for the native close control.
- `src/kanban/moves/localMoveService.ts` owns active/unconfirmed state/subscriptions and coalesced
  read-only observations on later vault modify events. `src/kanban/cardRenderer.ts` projects a
  separate local badge/Refresh; never create a Jira pending entry. The surface retains a last outcome
  and read-only Refresh even if a native filter hides the card or the grouping/mode changes.
- `kanbanRuntime.ts` rejects note rename/duplicate/trash while the exact file has active/uncertain
  local work. Reading/opening remains allowed. Subscriber errors cannot change worker outcomes.
- `NoteActions` honors Obsidian's configured trash mode. A native `false` result together
  with verified unchanged identity/content is a refusal, not an uncertain write. Keep the
  note actionable and explain how to use Obsidian trash if the OS trash fails. Exceptions
  and inconsistent postconditions still trigger the uncertainty guard. No automatic retry,
  fallback deletion or change of vault settings.
- Local movement supports the note menu and cross-column card-body drag. Precise cross-column placement
  and arbitrary/global ownership management remain separate. Jira/ordinary dispatch has its own
  mode-specific coordinator path above.
  Menu evidence: `docs/testing/kanban-v2-local-menu.md`; current drag evidence is below.
- Initial menu checkpoint: **666 units**, TypeScript/scoped ESLint, **49/49 native assertions**
  on Obsidian 1.10.3. Fresh EN dark desktop/RU light narrow reserve/selection/uncertain states,
  release and failed-read screenshots were personally inspected. Source EN/RU keys/placeholders
  match (455 keys); the legacy validator reads stale checkout compiled locales, not source YAML.
- Maintainer review: **668 units**, TypeScript/scoped ESLint, **27/27** native local-menu/
  preview-diagnostics/diagnostics/origin assertions after the final UI edit. Fresh EN/RU,
  dark/light/narrow screenshots were personally inspected, including real Tab/Enter focus,
  three distinct reservation consequences and lost-ack/failed-Refresh states. Source parity is
  now 460 keys. See the review evidence in `docs/testing/kanban-v2-local-menu.md`.

### Local drag and shared uncertainty warnings

- `src/kanban/localMoveFeedback.ts` owns the card and retained-outcome warning: icon/title,
  separate exact metadata, explanation and read-only Refresh. Reuse native icons/buttons and
  theme tokens; no parallel notification state or Jira pending journal.
- `V2BoardSurface.installLocalDrag` reuses `BoardDrag` with a captured coordinator intent from
  gesture start. `performLocalMove` is shared with the menu. Never recapture CAS at drop.
  Native data/config updates invalidate the gesture; the local worker rechecks ownership.
- `cardRenderer.setLocalDrag` marks V2 body eligibility without a visible grip. The title slot
  owns flex width; the inline anchor owns only its text fragments. The title is an
  internal note link, other controls retain ownership, and the note-menu picker is the keyboard
  move path. Jira-looking keys grant no Jira authority and do not prevent independent local movement.
- Regression verification: `v2-local-drag` checks hit targets for short/wrapped titles
  and persists a physical drag from a title gap. `v2-note-actions` checks explicit
  system trash refusal and a separate, successful native vault-trash action.
  Open Bases only after fixture frontmatter has indexed; assert note-action
  preflight failures through native Notice. Both suites passed 15/15 combined
  on each supported test host; creation/recovery passed 12/12 on each.
- `BoardDrag` restores provisional DOM before dispatch. Window-level Escape handles toolbar
  focus; destroy unregisters it. A deliberate new control press clears release-click suppression,
  including after native adapter replacement, without allowing the synthetic release click.
- Mount fallback ghosts on the body to avoid host containing-block offsets. Share V2 card styling
  through `jira-kanban-drag-ghost`; destroy must remove only its own ghost because Sortable's
  eventless teardown can leave it behind. Check both pointer alignment and post-gesture absence.
- This local worker supports only scalar cross-column property moves. Separate confirmed-Jira
  and ordinary view-placement paths are above. Cross-column precise insertion and ordinary fallback
  destinations remain open; simulated touch is not physical-mobile acceptance.
- Verification and inspected screenshots: `docs/testing/kanban-v2-local-drag.md`.
- Final checkpoint: **673/673** offline units, TypeScript/scoped ESLint, **42/42** isolated
  Obsidian 1.10.3 assertions after ghost cleanup. Fresh EN dark/RU light narrow warnings and
  drag-state screenshots personally inspected; evidence: `tmp/kanban-v2/local-drag-evidence/`.
  Source EN/RU parity: 463 keys. Physical mobile/minimum-host remain unverified.

Use yarn. Never build in the checkout loaded by Obsidian: it would overwrite `main.js`/compiled
locales. Run actual-host suites from the disposable source copy:

```bash
RUN_INTEGRATION_TESTS=false yarn test
yarn tsc -noEmit -skipLibCheck
OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian \
OBSIDIAN_EXPECTED_VERSION=1.10.3 \
bash tests/e2e/run-isolated.sh --suite v2-preview-diagnostics,v2-diagnostics,v2-us1,v2-status-refresh
```

- `--suite` accepts comma-separated names, not repeated flags. Do not run competing GUI suites
  concurrently against the same display/ports. Use fresh isolated preview directories.
- Wait for imported metadata and stable query generation before opening an inspector.
- A note's `view.file` can change before `openLinkText` completes. Navigation tests must await
  the real opening promise before navigating elsewhere; do not mask this race with longer sleeps.
- CDP awaits returned promises; stash held test leases inside a wrapper returning null. Wait for
  native grouping/visible cards and stable resize/sidebar geometry before driving note menus.
  Bases can reformat folded YAML strings on native switch/restart; compare full parsed configuration
  rather than the original fixture formatting when proving no configuration change.
- Native modal keyboard scopes can suppress default Enter behavior; whole-row buttons have
  explicit owned Enter/Space handlers, verified with actual CDP key input.
- Inspect UI after the last edit: light/dark, narrow/normal and EN/RU where text length differs.
  Unit/geometry checks do not replace viewing screenshots.
- Current accepted evidence: `docs/testing/kanban-v2-diagnostics.md`,
  `docs/testing/kanban-v2-status-refresh.md`, `docs/testing/kanban-v2-us7.md`,
  `docs/testing/kanban-v2-routing-editor.md`, `docs/testing/kanban-v2-local-menu.md`,
  `docs/testing/kanban-v2-local-drag.md`, `docs/testing/kanban-v2-recovery.md`,
  `docs/testing/kanban-v2-jira-preflight.md`, `docs/testing/kanban-v2-jira-ui.md`.
  Physical mobile/minimum-host, Timekeep interoperability and executable mapping-preview isolation
  remain separate gates. No real Jira experiments, commits, releases or working-vault deployment
  without explicit authorization.
