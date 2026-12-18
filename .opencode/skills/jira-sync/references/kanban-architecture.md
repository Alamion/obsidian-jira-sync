# Jira Kanban — current architecture

Use before changing how the existing board works. This is the current
implementation map, not a feature specification or release history.
Cross-cutting owners/checks: [development](development.md);
scheduled refresh: [automation](automation.md#current-scheduled-refresh-and-jql-flow);
Detailed contracts and pitfalls: [Kanban reference](kanban.md).

## What the board is

Jira Kanban is the custom **`jira-kanban` view of Obsidian Bases**. It renders
Markdown notes returned by the host's Base query; it is not a separate issue
database, a downloaded Jira board or a replacement for the native table view.
A Base can show the same notes in native table and Jira Kanban views. JQL controls
below belong to Jira Kanban's refresh dialog, not the native table toolbar.

## Host → model → surface

1. `src/main.ts` initializes `KanbanRuntime` and capability-gated registration.
   `src/kanban/registerKanbanView.ts` checks actual host `BasesView` /
   `registerBasesView` support before defining/registering the custom view.
2. `src/kanban/JiraKanbanView.ts` receives native query updates/entries.
   It decodes the view's `jiraKanban` configuration and delegates the current
   format to `V2BoardSurface`; legacy handling remains a distinct path.
3. `src/kanban/V2BoardSurface.ts:update` resolves effective configuration,
   native grouping, property values and source membership.
4. `src/kanban/boardModel.ts:snapshotResultsV2` produces exact note snapshots and
   Jira membership; `buildBoardV2` applies columns, placement, hierarchy,
   search/filter and hidden-note behavior. A Jira-looking key alone is not binding.
5. `src/kanban/cardRenderer.ts` renders cards/actions;
   `src/kanban/ProgressiveCardColumn.ts` bounds rendered cards for large boards.
   Complete model/source membership must not depend on which cards are in the DOM.

The surface composes interactions, not transport or another sync engine.
`src/kanban/kanbanRuntime.ts` owns shared services, exact saved origins, recovery,
activity and cross-view state. Closing a view invalidates its UI intents without
silently switching an operation to another view/account.

## State and persistence boundaries

| State                                                       | Owner / location                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown fields and Jira-marked content                     | Vault notes, through existing file-operation/projector owners                                                                        |
| Native query/filter/grouping/property values                | Host Base/query APIs; adapter retains source identity                                                                                |
| Board columns, presentation, placement, Jira roles/bindings | Namespaced `jiraKanban` JSON string in the saved `.base` view configuration                                                          |
| Config codec / draft / exact save-readback                  | `src/kanban/config/boardCodec.ts`, `src/kanban/config/boardDraft.ts`, `src/kanban/config/savedOrigin.ts`                             |
| Effective global/view defaults                              | `src/kanban/config/resolveSettings.ts`, `src/kanban/config/defaultsStore.ts`; explicit view overrides are not flattened into globals |
| Refresh mode and JQL enable/rows                            | `src/kanban/refreshPreferences.ts`, plugin setting `kanbanRefreshPreferences`, keyed by Base path + ctime + view name                |
| Folder schedule/JQL/cursor/result/account pause             | `src/automation/automationStore.ts`, plugin setting `jiraAutomation`; independent of open boards                                     |
| Pending/uncertain operations and baseline proof             | Existing journals, `src/kanban/pendingSyncStore.ts`, `src/kanban/creation/creationJournal.ts`, `src/kanban/refreshBaselines.ts`      |

Unknown/future configuration fails closed rather than being rewritten.
Saved-origin checks include exact Base identity, view, raw config and source
revision. Board-only placement, native note-property edits and Jira mutations are
different intents: do not infer one from a visual column change.

## Drag, Jira actions and creation

- `src/kanban/boardDrag.ts` captures drag intent. The surface composes
  `src/kanban/moves/moveCoordinator.ts`, `src/kanban/moves/viewPlacementQueue.ts`
  and existing local/Jira move services according to the actual intent.
- `src/kanban/moves/statusRouting.ts` and permission/metadata owners determine
  offered Jira actions. A bound key or target column is not permission to POST.
  Use the exact Jira destination names in column values by default. Explicit
  connection-scoped status bindings and rules override automatic matching.
  Shared coordination, uncertainty journals and property ownership guard commits.
- `src/kanban/creation/LocalCardModal.ts` owns the one Add dialog and retained
  local/import/create panels. `src/kanban/creation/JiraCardForm.ts` supplies the
  existing Jira form. `src/kanban/creation/boardIssueImport.ts` materializes an
  existing Jira issue; `src/kanban/creation/noteJiraBinding.ts` confirms its binding.
- `src/kanban/creation/boardJiraCreation.ts` and board import share
  `src/tools/mapObsidianJiraFields.ts:projectBoardNote`. Only creation after a
  successful POST permits partial mapping results. Follow the [creation and
  recovery contracts](kanban.md) before changing templates or retry behavior.
- Reuse these adapters and native UI/style owners; do not make a parallel board,
  field mapper, importer, modal framework or issue queue.

## Current manual refresh and JQL-addition flow

```text
Toolbar Refresh
  → V2BoardSurface.refreshStatuses
  → StatusRefreshModal
  → existing-note StatusRefreshService
  → optional runJqlAddition
  → importBoardIssue → shared materializer → exact stamp/binding readback
```

1. Capture the board's note targets and exact saved origin. Prepare the modal
   with remembered Only changed/JQL values. Mode and query edits save per table
   even on Cancel/restart; verified Base rename preserves them.
2. `src/kanban/statusRefresh.ts` refreshes existing notes independently of JQL.
   Changed-only preparation can avoid unnecessary full GETs using compatible
   remote/local baseline evidence. Active related properties always require
   rereading dependencies; see [refresh rules](kanban.md).
3. `src/kanban/JqlAdditionEditor.ts` provides opt-in explicit connection/query rows,
   saved presets and scoped `src/settings/components/JQLPreview.ts`. Do not change
   the global account to preview/import a row.
4. `src/sync/jqlAdditionConfig.ts` validates persisted shape/bounds;
   `src/sync/jqlAddition.ts:captureJqlAddition` validates executable queries/current
   account proof, then `runJqlAddition` performs bounded search and scope/key dedup.
5. Missing notes use effective board creation folder/template and source checks.
   Imports reuse `src/file_operations/issueImportCoordinator.ts`, persisted
   vault-wide lookup/materialization in `src/file_operations/getIssue.ts`, exact
   file/bytes/stamp and saved binding checks. Each import reads the latest saved
   origin so earlier own bindings are retained.
6. Results distinguish created notes, existing-note outcomes and failures. Partial
   created notes remain available for explicit inspection; no rollback or automatic
   moving/copying of existing verified notes anywhere in the vault.

JQL controls require a Jira-mode board grouped by its configured Jira status,
including an empty board. Up to 10 sources and 1000 matches per source; oversize
fails before importing a silently truncated subset. Closing/cancelling or changed
account/source/config intent blocks subsequent dispatch/commit. This flow reads
Jira and creates/updates local notes; it does not create Jira issues.

Folder rules have a different entry, persistence and authorization policy:
follow [the scheduled flow](automation.md#current-scheduled-refresh-and-jql-flow),
not the board save/binding adapter. Targeted checks are in the development map.
