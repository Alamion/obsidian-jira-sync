# JQL-assisted refresh — working contract

## Final status — 2026-12-06

Completed, maintainer-accepted and published with 004 in **1.9.0**.
Final source/native/CI/artifact/publication checkpoint:
`specs/004-kanban-sync-automation/release-preparation.md`.
The implementation sequence and earlier authorization boundaries below are
historical; they do not reopen completed work or grant future publication rights.
Current backlog routing: `specs/backlog-reconciliation.md`.

## Post-release defect checkpoint — 2026-12-10

Jira Server (8.20.9 verified) omits `fields` from issues when a search requests
only the pseudo-field `key`; additive discovery's `['key']` request therefore hit
`invalid-search-page` and surfaced only the generic failed row. Fixed in
`src/api/issues.ts` (key-only pages normalize to `{}`; real-field pages stay
strict). Regression coverage: `tests/__tests__/kanban/ordinaryApiReview.test.ts`
plus the key-only response shape in `tests/e2e/fake-jira.mjs`, exercised by the
current `v2-jql-addition` and `v2-jql-folder` suites (12/12 native, 1539/1539
offline). Root cause/evidence: `defect-2026-12-10-key-only-search.md`.
No new release or r-vision installation was performed from the mapping-authoring
working tree.


## Authorization and decisions (2026-12-04)

The maintainer accepted the representative manual UI/scenario and authorized
continuation. Clarification: JQL settings must persist for the individual table,
like Only changed. Both preferences are therefore table-scoped, not vault-wide.
Reuse the optional preference owner with exact saved Base identity/view scope;
preserve the prior vault default as a compatibility fallback, never change it
when editing a table. Persist connection-account proof with query rows; changed
accounts must not silently inherit scheduled creation permission.

The maintainer accepted moving Add folder rule inside expanded settings.
Additional authorized scope:

1. Remember Only changed in Jira across reopening/restart.
2. Keep preparation reference text inside one initially collapsed disclosure.
3. Optionally add missing notes from JQL during manual board refresh and scheduled
   folder rules. Existing notes are still refreshed independently of JQL.

Confirmed through questions: a list of explicit connection + JQL pairs; reuse
connection-scoped saved presets. New notes use the board's effective creation
folder/template or the rule's folder/current import defaults. An existing verified
note anywhere in the vault prevents a duplicate; never move it automatically.
No Jira mutation. Background creation is explicitly authorized for opted-in JQL
rules, superseding 004's update-existing-only invariant only in this mode.

## Verified reuse map

- `src/kanban/StatusRefreshModal.ts`: preparation, incremental mode, results/stop.
  `src/kanban/V2BoardSurface.ts:refreshStatuses`: captured board lifecycle.
- `src/kanban/creation/importPreferences.ts`: opaque optional settings preference,
  serialized `saveSettings(update)`; reuse its pattern, not an unrelated store.
- `src/modals/JQLSearchModal.ts` / `src/settings/components/JQLPreview.ts`:
  native preset/query/preview controls. Preview currently reads active connection;
  extract an explicit captured-context variant rather than switching global account.
- `src/kanban/creation/boardIssueImport.ts`, shared issue coordinator and
  `materializeImportedIssue`: scope/duplicate/full-projection/create/readback safety.
  Reuse owners; background does not get board binding/UI callbacks.
- `src/automation/AutomationRuleModal.ts`, `automationStore.ts`, `folderRefresh.ts`:
  draft/store revision/claim/cooldown/cancellation. Add optional explicit JQL data;
  no query configured means exactly the old existing-note-only behavior.
- `src/settings/default.ts`: optional opaque preference, no mass migration/default
  rewrite. Existing `.base` configuration and creation settings remain authoritative.

## Delivery and review points

- [x] Preparation: persisted per-table Only changed choice (including Cancel),
      with the former vault-local choice retained only as a read-only legacy fallback;
      absent preference defaults false; status-only legacy modal unaffected.
      Disclosure initially closed on each open, short count and action controls visible.
      Invalid/future preferences preserved; failed saves notify without false success.
- [x] Manual JQL representative scenario: explicit account/query, real native
      preview and one missing issue imported into effective board folder, exact stamp/
      binding/readback; repeat produces no duplicate. Existing refresh remains intact.
      **Show this working scenario for maintainer acceptance before extending to
      scheduled creation/multiple-query catalog and wider edge-case matrix.**
- [x] Maintainer acceptance of the representative manual scenario and UI.
      Continuation authorized; JQL and Only changed must both be table-local.
- [x] Extend approved scenario to multiple connection/query rows and scheduled
      folder creation, with account cooldown, bounded pagination, no duplicate/rollback,
      revision/cancel/unload guards and truthful created/skipped/partial results.
- [x] Unit/native/visual matrix, current skills, safe approved vault deployment.

## Current checkpoint

Preparation initially used a vault-local default. It now stores mode/JQL per
exact Base path/ctime/view name, including Cancel. Verified renames carry these
preferences; replacements cannot inherit them. Old vault mode is fallback only.
Help defaults closed. Initial native
full refresh regression **12/12** (`tmp/006-preparation-1151-01`).

First manual JQL scenario implemented through the existing importer and exact-note
binding owner. `JqlAdditionEditor` reuses native Settings/preset controls and
`JQLPreview`; explicit captured preview contexts also own their links and dispatch
guards. `postScopedSearch`/search APIs carry the same optional before-dispatch
guard through authentication/physical requests. Search POST is read-only, not a
Jira mutation.

The modal runs unchanged existing-note refresh first, then optional additions.
Queries were run-local in the accepted representative slice; the continuation
persists enable/connection/account proof/query rows per table.
Up to 10 sources and 1000 matches per source; overflow fails before importing that
source rather than silently truncating. Overlap deduplicates captured scope+key.
The board import contract excludes connection-bindings so its own confirmed new
bindings do not cancel the next import; every other config/source/creation/default
change invalidates it. Each import decodes the latest exact saved origin rather
than a potentially lagging rendered model, preserving earlier own bindings.

First native journey: Cancel + physical restart preference, inactive-account
preset/check/import/exact binding, repeat without duplicate. Final modern rerun
**3/3**: `tmp/006-jql-first-1151-04`. Final older rerun:
`tmp/006-jql-first-real-1103-03`, **3/3**.
Full offline **1384/1384 (113 files)**; build/typecheck/locales/lint pass.
Existing full/incremental/status native regression **12/12**:
`tmp/006-preparation-1151-02`. Detailed evidence and review limitation:
`specs/006-jql-assisted-refresh/evidence/jql-assisted-refresh-20261204.md`.

Continuation: persistence/restart/rename/isolation plus empty-board/two-account/
overlap checks pass **5/5** in `tmp/006-combined-1151-01`.
Optional folder schema/editor/runtime are implemented and verified.
The shared materializer accepts either board source or exact live folder, never
both. `src/sync/folderIssueImport.ts` owns reservation/journals/full GET/create/
readback/stamp, without board binding, opening, Notice or rollback.
`folderRefresh.ts` reuses claim/revision/cooldowns and optional created counts;
old rules/results remain valid. Native real-minute creation and duplicate-free
next run pass **3/3** in `tmp/006-folder-jql-1151-01`.
Full offline **1396/1396 (114 files)** passes (`tmp/006-final-unit.log`).
Concurrent first full run hit the unchanged 30s workload
deadline (1391 passed); isolated workload rerun passes 6/6 in 17.1s.
Full native matrix passes **53/53 suites, 573/573 assertions per actual host**:
`tmp/006-all-1151-01`, `tmp/006-all-real-1103-01`. Real-search cancellation,
paginated oversize and scheduled 429/cooldown are included. Final helper branch
and explicit accessibility-label/keyboard follow-up were checked separately;
full matrix evidence is reused only for unchanged behavior.
The exact-folder helper follow-up passes **38/38 per actual host**:
`tmp/006-final-v2-{jql-addition,jql-folder,issue-import}-{1151,real-1103}-01`.
Final accessible names/native keyboard/manual/scheduled checks pass **11/11 per
actual host** in `tmp/006-a11y-v2-{jql-addition,jql-folder}-{1151,real-1103}-01`.
Current artifacts and all actual hosts are verified in `tmp/006-final-verification.json`.
Final screenshots were personally inspected after the last UI edit.

**Completed:** verified artifacts installed into closed dev/r-vision; only plugin
main/CSS changed, all other 305/1038 files byte-identical, private backups retained.
Record: `tmp/006-jql-refresh-install-20261204T155759Z/installation.json`.
No app launch, live Jira operation, commit or publication. Next action is maintainer
use/review of the installed functionality; no implementation blocker remains.

004 manual review was subsequently accepted on 2026-12-06; 1.9.0 preparation:
`specs/004-kanban-sync-automation/release-preparation.md`.
No publication/commit/remote-write permission.
User-owned 003 and 005 are out of scope.
