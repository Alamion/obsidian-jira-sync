# Development and maintenance map

Use for feature placement, cross-cutting changes and maintainability reviews.
Read this map first, then inspect current callers and only the relevant area
reference. Do not load chronological test history as the default implementation guide.
For the whole Base/view/model/render/interaction chain and manual refresh pipeline,
read [current Kanban architecture](kanban-architecture.md). For scheduled updates
and JQL discovery, read [the current automation flow](automation.md#current-scheduled-refresh-and-jql-flow).

## Owners and call direction

| Concern                                             | Existing owner and callers                                                                                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host lifecycle / persistence                        | `src/main.ts`; registered feature runtimes; `saveSettings(update)` serializes patches                                                                                     |
| Captured account / response identity                | `src/tools/kanbanConnection.ts`, `src/tools/jiraIssueIdentity.ts`; request/import/pull callers                                                                            |
| HTTP / auth / Retry-After                           | `src/api/base.ts`, `src/api/auth.ts`, `src/api/retryAfter.ts`; physical dispatch guards run through login/retry                                                           |
| Shared issue reservation                            | `src/file_operations/issueImportCoordinator.ts` over existing `src/kanban/moveService.ts` coordinator                                                                     |
| Persisted note lookup / create-only materialization | `src/file_operations/getIssue.ts`; ordinary writer, board import and background import                                                                                    |
| Mapping selection / fingerprints / pull contracts   | `src/tools/mappingContract.ts`; projector and receipt publisher consume it independently                                                                                  |
| Projection / atomic and ordinary writes             | `src/tools/mapObsidianJiraFields.ts`; strict `projectJiraNote`, guarded `updateJiraToLocal`                                                                               |
| Verified receipt / baseline persistence             | `src/sync/pullEvidence.ts`, `src/kanban/refreshBaselines.ts`; no late-snapshot fallback                                                                                   |
| Background pull policy                              | `src/sync/pullService.ts`; folder runner uses it, explicit board refresh keeps its own adapter                                                                            |
| Additive JQL data                                   | `src/sync/jqlAdditionConfig.ts`; schema/bounds only, imported by automation store and table preferences                                                                   |
| Additive JQL execution                              | `src/sync/jqlAddition.ts`; captured scope, bounded search, overlap dedup, injected import callback                                                                        |
| Board / folder import intent                        | `src/kanban/creation/boardIssueImport.ts` and `src/sync/folderIssueImport.ts`; shared lease/materializer, distinct policy/results                                         |
| Board configuration / defaults                      | `src/kanban/config/boardCodec.ts`, `src/kanban/config/boardDraft.ts`, `src/kanban/config/defaultsStore.ts`; native view draft/apply                                       |
| Manual refresh / table preferences                  | `src/kanban/StatusRefreshModal.ts`, `src/kanban/V2BoardSurface.ts`, `src/kanban/refreshPreferences.ts`; exact Base path/ctime/view scope                                  |
| Creation UI / binding                               | `src/kanban/creation/LocalCardModal.ts`, `src/kanban/creation/JiraCardForm.ts`, `src/kanban/creation/noteJiraBinding.ts`; one modal, retained panels                      |
| JQL UI / preview                                    | `src/kanban/JqlAdditionEditor.ts`, `src/settings/components/JQLPreview.ts`; explicit context, generation guard, existing presets                                          |
| Rule persistence / claims / cooldowns               | `src/automation/automationStore.ts`; opaque optional payload, revisions, root account pauses                                                                              |
| Calendar / schedule controls                        | `src/automation/cronSchedule.ts`, `src/automation/scheduleEditor.ts`; cron is the only persisted schedule                                                                 |
| Heartbeat / serial runner                           | `src/automation/scheduler.ts`, `src/automation/folderRefresh.ts`; runtime owns events/interval, not a board view                                                          |
| Settings UI                                         | `src/settings/JiraSettingTab.ts`, `src/settings/CollapsibleSection.ts`, `src/settings/components/AutomationSettingsComponent.ts`, `src/automation/AutomationRuleModal.ts` |
| Styles                                              | `src/styles/README.md`, ordered imports in `src/styles/index.css`; native tokens and component modules                                                                    |

## Repeatable implementation decisions

### Documentation and repository housekeeping

- `README.md` is the product overview: retain the basic workflow GIF and Jira ↔
  Obsidian field-comparison image, not only specialist editor screenshots.
- `docs/` owns current user guides, examples, public media and reusable testing
  instructions; `docs/README.md` is its index. Dated acceptance/research/release
  reports and approved design references belong to the owning feature in `specs/`.
- Search callers before moving/deleting files. Historical commands may retain
  original paths with an explicit relocation index; current links/imports and
  runners must use current paths. Preserve pinned prototype bytes and verify
  its hash manifest after relocation. Never retire tests because they look old.
- Kanban's pinned reference lives in `specs/001-kanban-board/prototype/`;
  `tests/e2e/prototype/kanban-v2.mjs` and the prototype/layout/status-color unit
  suites import it. Verify with
  `sha256sum --check specs/001-kanban-board/prototype/approved.sha256` and
  `bash tests/e2e/run-prototype-review.sh`; this is reference verification, not
  production acceptance.
- Delete only verified redundant/unneeded assets. Do not clear ignored scratch,
  user changes, dependency trees, private configs or evidence as incidental cleanup.

### Extend behavior at the narrowest owner

- New Jira read: use existing scoped API/auth transport. Never implement direct
  fetch/auth/retry in a modal or folder runner.
- New mapped field: extend the existing mapping configuration/projector and
  null-safe builtins as appropriate, not a second projection in the caller.
- New import entry: compose the lease, persisted lookup and materializer, then
  keep caller-specific intent and result handling in its adapter.
- New preference: reuse serialized settings patches, validate opaque optional
  data before writes and test save failures; do not introduce a generic store framework.
- New schedule option: extend the single calendar adapter and exact editor
  projection. Never persist both cron and a competing interval schedule.
- New UI state: reuse the existing component/layout/style owner; update supported
  controls rather than copying markup or adding a notification strip.

Good: a new JQL discovery caller supplies its import callback and dispatch guard.
Bad: a second search paginator, import queue, scheduler or account-selection switch.

### Keep data, contracts, effects and presentation distinct

- Structural JQL validation intentionally accepts incomplete manual drafts.
  `captureJqlAddition` checks executable queries/current account proof; automation
  store validation applies the stronger saved-rule contract.
- Projectors calculate bytes; intent adapters authorize operations; materializer/
  writer commit; receipt publisher verifies and checkpoints; UI translates results.
- Mapping contract helpers must not import the projector or evidence publisher.
  Compatibility re-exports retain old callers without duplicating implementation.
- Baseline keys, contract array order, signature algorithms and version salts are
  persisted compatibility contracts, not formatting cleanup opportunities.
- Do not merge manual/background import adapters into a mode-flag factory:
  saved board origins/bindings and journal/editor/cooldown policies differ.
- Small pure validators in separate bounded payload owners do not justify a
  schema-validation dependency or a universal persistence abstraction.

### Keep changes easy to verify

- `tests/e2e/run-isolated.sh --check <command...>` runs non-native checks in the
  same disposable checkout as native suites. Archive exclusions remove `.env*`,
  `.npmrc`, `.netrc`, `*.local.json` and plugin `data.json` before copying.
  `--check` initializes an empty Git repository without templates in the copy:
  Git-aware scanner checks must resolve the copy's `.gitignore`, not the
  enclosing checkout's ignored `tmp/`. Run the scanner Git candidate contract
  directly in the real checkout too before delivery.
  The child environment is an explicit runner-option allowlist with
  `RUN_INTEGRATION_TESTS=false`; do not forward arbitrary `JIRA_*`/`E2E_*`.
  `tests/e2e/isolated-checkout.test.mjs` verifies synthetic secrets, stdin/args,
  failure exit codes and cleanup without opening real private configuration.
  Native evidence remains in the selected `E2E_WORKDIR`, outside the copy.

- Start with one representative real entry point and observable readback.
- Preserve ordinary frontmatter/body phases and completion-observer timing.
  Board strict writes are intentionally different; observers defer past the lease.
- Preserve old optional schemas, account/path/ctime stamps and unknown recovery
  data. Only an explicit compatible write publishes a new settings snapshot.
- Extend tests at the owner; do not add another fixture server/test runner.
- The seven parent/child cases in `tests/e2e/fixtures/board/hierarchy/` feed
  `tests/e2e/fixtures/board/generate.mjs`, `tests/e2e/setup-self-check.mjs`
  and `tests/e2e/cdp-board.mjs`. Keep dataset and generated paths aligned.
  For offline diagnostics reuse `tests/e2e/run-isolated.sh --check` to build
  with the current scripts and styles; `bash tests/e2e/open-v2-preview.sh --prepare-only`
  creates a disposable review vault without opening Obsidian.

## Host compatibility owners

- `src/settings/JiraSettingTab.ts` keeps its manual/native renderer for older-host
  compatibility. Modern settings-search definitions are deferred: do not add a
  nonempty `getSettingDefinitions()` tree as metadata only, since it replaces the
  manual display path. A future migration must preserve custom controls and the
  supported older-host fallback without silently raising the minimum version.

- `src/tools/filesUtils.ts:isVaultConfigPath` owns config-root/descendant exclusion
  using the live `Vault.configDir`, case-conservative and segment-aware. Folder
  syntax validation is separate from permission to write/run in the current vault.
- `src/localization/translator.ts` uses public `getLanguage()` (since 1.8.7).
  Preserve legacy list-valued translations used by Worklog; do not make a
  string-only cleanup that turns month arrays into missing keys.
  `BoardActivityModal.ts` and `cardRenderer.ts` use the host language for dates.
- Native settings/preset rejection feedback uses `Notice` with
  `src/localization/source/{en,ru}/settings/common.yaml`; these new rejection
  handlers do not log raw response/error payloads.
- UI frames/deadlines belong to the owning element/modal window. Mapping
  `preview/client.ts` accepts a captured window for paired set/clear deadlines;
  modal and temporary rows supply it. Sample controller/activity clocks are
  session/plugin-owned. Node transport deadlines and CLI watchers are not UI timers.
- A Bases container can be adopted by a popout after construction:
  `JiraKanbanView.ts` resolves the current document at scheduling time and remembers
  the frame's window for cancellation. `ProgressiveCardColumn.ts` also transfers a
  pending frame and resize subscription when its body changes documents.
- `tests/e2e/board/v2-platform-compatibility.mjs` verifies an owned real Obsidian
  popout and failed preset feedback. Native fixtures select `E2E_LOCALE=en|ru`
  before host reload; changing localStorage between modal opens does not change
  cached public language. Popout test opt-in delegates only native `about:blank`
  bootstrap; external opens stay captured.

## Mapping details

For related sources, read
[the related authoring owner map](mapping-authoring.md#related-issue-mapping).
Reuse `src/tools/relatedRelations.ts` for immediate link/parent/subtask discovery
and `src/sync/relatedIssueResolver.ts` for shared scoped reads/budgets. The existing
`MappingAuthoringModal.ts` owns the draft and main/related inspector selection;
`RelatedSourcesEditor.ts`, `completions.ts` and `temporaryTests.ts` extend it.
Do not introduce a second viewer, request cache, scheduler or related runtime root.
The native `v2-related-mapping` suite continues through
`tests/e2e/board/related-authoring-scenario.mjs` and
`tests/e2e/board/related-refresh-scenario.mjs` for production authoring, folder,
board and create flows. Both CI workflows run the offline isolation and
`tests/e2e/related-mapping-parity.test.mjs` guest/reference contracts.

- `src/default/obsidianJiraFieldsMapping.ts` owns builtins; saved custom expressions
  retain precedence. `parent_key` is read-only and does not add fields to every note.
- `src/tools/convertFunctionString.ts` validates expressions with acorn and tracks
  authored identity. Never fingerprint a compiled function's `toString()`.
- `scripts/builtin-mapping-provenance.mjs` captures authored builtin/helper revision
  before minification. Builtin expressions must survive ES2018 downleveling,
  serialization, selective catalog copy, save and reload.
- Saved expressions run as trusted JavaScript during sync. Editor previews use
  a bounded QuickJS guest in a disposable Worker, with no host fallback. See
  [mapping authoring](mapping-authoring.md) for target checks and helper parity.
- Note markers are owned by `src/tools/sectionTools.ts` and postprocessing:
  `` `jira-sync-section-*` ``, `` `jira-sync-line-*` ``,
  `` `jira-sync-inline-*` `` through `` `jira-sync-end` ``.

## Verification routing

| Changed area                         | Targeted checks / native suites                                                                                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Import / identity / stamping         | `tests/__tests__/file_operations/{scopedImport,boardImportMaterialization,importConcurrency}.test.ts`, `tests/__tests__/kanban/boardIssueImport.test.ts`; native `ordinary-import,v2-issue-import` |
| Mapping / receipts                   | `tests/__tests__/file_operations/{jiraNoteProjection,ordinaryPullEvidence}.test.ts`, `tests/__tests__/kanban/compiledMappings.test.ts`, `tests/__tests__/automation/pullService.test.ts`           |
| JQL config / execution / preferences | `tests/__tests__/kanban/{jqlAdditionConfig,jqlAddition,refreshPreferences}.test.ts`, `tests/__tests__/automation/folderJqlAddition.test.ts`; native `v2-jql-addition,v2-jql-folder`                |
| Scheduling / background safety       | `tests/__tests__/automation/`; native `v2-schedule-editor,v2-folder-automation,v2-automation-safety`                                                                                               |
| Board refresh / routing / recovery   | relevant `tests/__tests__/kanban/` suite; native `v2-status-refresh,v2-routing-editor` and affected recovery suite                                                                                 |
| UI composition / styles              | `tests/__tests__/kanban/{settingsCompositionV2,collapsibleSettingsV2,styleIsolation}.test.ts`; actual-host flow and inspected screenshots                                                          |
| New/retired module boundary          | `tests/__tests__/kanban/sourceLayout.test.ts`; emitted-code, reachability and dependency-boundary guards                                                                                           |

Native entry: `bash tests/e2e/run-board.sh --suite <name>`, fresh `E2E_WORKDIR`.
Default/all isolates each suite; explicit comma lists intentionally share a host.
Avoid fixture state leakage. Workload, DST and real-minute checks are separate
modes described in the automation reference; virtual time is not OS sleep proof.

Preserve actual-host version checks, Notice-expiry waits before physical menu
clicks and async CDP predicate handling. Native hidden measuring selects are not
accessible options. Large boards use bounded rendered cards but complete model membership.
