# Archived ordinary-sync skill — before current-documentation reconciliation

Historical snapshot, not the current implementation guide.
Use `.opencode/skills/jira-sync/references/ordinary-sync.md` for current behavior.
Content is preserved; relative guide links are adjusted for this archive location.

Use for ordinary command imports, batch JQL, HTTP errors, manual worklogs and
Timekeep statistics settings. Cache identity owners/contracts are below; cross-area
placement is in [the development map](../../../.opencode/skills/jira-sync/references/development.md). Board status mutation/recovery remains in
`.opencode/skills/jira-sync/references/kanban.md`.

Final 004 engineering regression matrix: **1374/1374 offline** and **51/51 native
suites, 562/562 assertions per actual 1.15.1/1.10.3**, including ordinary import,
review/worklogs and automation receipt safety. Reports and preserved limitations:
`docs/testing/kanban-sync-automation-20261201.md`. Manual T045 was accepted on
2026-12-06; current 1.9.0/review gates are in `specs/004-kanban-sync-automation/`.
Successful loopback checks do not relabel the retained pre-fix live attempt.

## Numeric REST identity (2026-12-02; source fix, real-server recheck pending)

The maintainer-authorized 150-task dev check found that the ordinary JQL command
rejects real Server responses whose `issue.self` ends in a numeric issue ID.
`src/file_operations/getIssue.ts:writeOrdinaryIssueNote` passes raw response self
to `resolveKanbanConnection`, but its note-evidence parser accepts only the issue
key in that path. The response origin/API prefix match the configured account;
all 150 writes were blocked before note creation. Do not remove the scope guard,
rewrite server payloads or introduce sole-account inference as a workaround.
The actual board-import UI materialized and bound all 150 requested notes.
The actual scheduler then skipped all 150 with `conflicting-provenance`: the
same key-only resolver rejects their mapped numeric self despite captured stamps.
This is a blocked identity interpretation, not a 150-note throughput result; see
`specs/004-kanban-sync-automation/discovery.md` and the private
`tmp/004-live-large-20261202/` checkpoint. Existing fake key-URL regressions do not
establish support for this real numeric-URL case. This describes the pre-fix live
run; it remains retained and must not be relabelled as successful after a source fix.

## Request / import flow

### Cache ownership

- `src/main.ts` publishes cache entries after serialized settings save;
  `src/tools/cacheUtils.ts` owns scope/provenance/rebuild and
  `src/file_operations/getIssue.ts` owns persisted lookup/write checks.
- Scoped keys encode connection/base/account/API/key. New values include exact
  `{path,ctime}`. Old strings are hints, not authority to write or repair journals.
- Rename/delete updates all matching scopes and folder descendants. Rebuild clears
  derived strings but preserves stamps, including unavailable/changed accounts.
- Stamped ownership overrides new inference. Reused files, changed keys/accounts,
  conflicting canonical self and multiple canonical notes block. Display links
  never override conflicting REST provenance; no sole-account automatic fallback.
- Explicit recovery uses exact pending/outdated account/path/ctime evidence,
  not cache contents as permission to clear recovery metadata.

### Mapping / receipt ownership

`src/tools/mappingContract.ts` owns `kanbanMappings`, `kanbanMappingSignature` and
pull contract/policy/signature calculation. `mapObsidianJiraFields.ts` owns projection,
commit and receipt production; `src/sync/pullEvidence.ts` owns verified publication.
Old helper import paths re-export the same functions, not copied implementations.
Preserve serialized contract order, version salts and exact readback policy.

The shared `src/settings/components/JQLPreview.ts:loadPreview` accepts an optional
explicit captured context + current predicate for embedded 006 board queries.
Legacy callers still use the captured active connection. The preview's links use
that same context; generation checks suppress old/closed results. Search APIs and
`postScopedSearch` carry an optional dispatch guard through auth/physical search.
Do not switch the global account to preview a different connection.

### Numeric REST identity refactor

Reuse decision: keep connection/account capture in `kanbanConnection.ts`, cache
stamps in `cacheUtils.ts`, and import leases/receipts unchanged. Extract one URL
identity parser shared by note evidence and response validation. REST numeric IDs
prove a server/base, not a textual key; responses additionally compare their
structured key/ID, while notes retain frontmatter key and scoped ownership checks.
Replace the separate board-import URL parser rather than maintaining a second
interpretation. No display-link fallback over a conflicting canonical self.

- `src/tools/jiraIssueIdentity.ts` is the shared URL parser/response validator.
  REST v2/v3 URLs may contain the textual key or a numeric ID. In responses a
  numeric ID must match structured string `issue.id`; browse URLs must match
  their key. Exact normalized origin/context path, HTTP(S), no credentials,
  query/fragment or extra resource segments remain required for responses. The
  note resolver preserves legacy URL query/fragment decorations while still
  matching the exact base/key. A missing `self`
  remains compatible; malformed/present contradictory `self` is not ignored.
  Requested-key comparison preserves Jira's case-insensitive lookup and HTTP
  schemes remain case-insensitive; persisted note/stamp key checks stay exact.
- `getIssue.ts` (writer and custom/current-key command), `boardIssueImport.ts`,
  `statusRefresh.ts` and `sync/pullService.ts` use response validation. Command,
  board and refresh callers supply the requested key; the ordinary writer also
  validates search/direct-writer responses before any file/folder write.
- Note URL evidence in `kanbanConnection.ts` treats numeric REST identity as
  base evidence, not a key comparison. Frontmatter key, exact file stamps,
  changed-account/path-reuse guards and multi-account ambiguity remain owned by
  the existing resolver/cache. Automatic key-only/sole-account fallback remains
  forbidden. `cacheUtils.ts` reuses the parser for canonical REST recognition.
- Regression owners: `jiraIssueIdentity.test.ts` under
  `tests/__tests__/kanban/`, ordinary `scopedImport.test.ts`, board import and
  `tests/__tests__/automation/pullService.test.ts`. Native fixtures can opt into
  realistic numeric GET/search self via `E2E_JIRA_NUMERIC_SELF=1`; default fixture
  behavior is unchanged.

- `src/commands/getIssue.ts` captures context before its GET.
  `src/commands/batchFetchIssues.ts` captures it once before JQL search. Both pass
  it to `src/file_operations/getIssue.ts`; never recapture the global selection
  after an await. Changed account/base/credentials fail validation.
- `src/api/base.ts:postScopedSearch` uses the existing scoped auth/validation owner
  with a narrowly allowlisted read-only POST mode (`/search`, `/search/jql`,
  `/search/approximate-count`). Search uses host requestUrl and returns JSON.
  This does not allow issue writes on the host transport or alter isolated
  mutation response/readback semantics.
- `src/api/issues.ts:fetchIssuesByJQL` follows Cloud tokens until terminal response,
  not approximate counts. Approximate count remains a preview/progress aid only.
  Server offset pages use current `startAt`/`total`, stop on reached/shrinking total,
  and fail on an empty page below total. Malformed/duplicate issues, repeated
  cursors and non-progress fail rather than publishing partial success.
  Limits are nonnegative safe integers; zero performs no request. Unlimited import
  is still bounded to 10000 pages. Explicit limit is a caller-chosen partial result.
- `src/settings/components/JQLPreview.ts` captures one context for its page/count;
  no change to existing preview rendering/component styling.
- `createOrUpdateIssueNote` rejects on validation/write/cache-save errors.
  Batch increments success only after the whole call succeeds, suppresses per-note
  success toasts and owns its summary/errors. Current-note command uses the existing
  command failure handler; custom-key modal callback catches errors with a Notice.
  Do not reintroduce a swallowed writer error or duplicate writer-error toast.
- In the unpublished 004 candidate, the writer holds the shared scoped import
  lease (`src/file_operations/issueImportCoordinator.ts`) before vault-wide
  persisted lookup through stamp save. Do not nest acquisition: board materializer
  receives the opaque lease. Multiple same-account canonical notes anywhere in the
  vault are ambiguous, not a reason to choose the one in the global import folder.
  Mapper completion observers run after release because diagnostic reconciliation
  itself acquires that coordinator. Native ordinary/JQL regression: 5/5 in
  `tmp/004-isolated-ordinary-import-1151-02` (1.15.1/Minimal).
- US3 candidate adds optional pull evidence without changing the ordinary
  frontmatter/body lifecycle or feedback. `updateJiraToLocal` emits an
  operation-local receipt only for a proven full-fields response, complete
  mapping, expected intermediate bytes and exact commit/readback. A swallowed
  mapping error or intervening edit makes it unavailable. `getIssue.ts` publishes
  only verified evidence after scope stamping, through
  `src/sync/pullEvidence.ts:publishPullReceipt`, never by taking a late snapshot.
  Partial-field responses, batch-search results without response provenance and
  unverifiable host serialization do not seed; read-only no-op bootstrap is a
  separate operation. Strict board import captures its actual create bytes.
  Regression: `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`.
  The background policy is stricter than manual pull: full-content baseline and
  mapping contract must still match, or only an equal-projection read-only bootstrap
  is allowed. `hasActiveEditor` checks every Markdown leaf, not just active focus.
  Partial/future journal state never grants permission to refresh.

Current 004 integration evidence: import materialization captures file/content
before receipt readback, rechecks canonical and aliased keys, template and exact
file/bytes, then stamps/binds under one lease. Visibility observation runs after
release. Both ordinary/JQL race orders and busy failure counts pass actual native
tests on 1.15.1/1.10.3: `tmp/004-us1-final-1151-02` (27 import checks),
`tmp/004-us1-complete-1151-05` (50 combined) and
`tmp/004-us1-final-real-1103-03` (52 combined).
Final-pass status: `docs/testing/kanban-sync-automation-20261201.md`.

## Worklogs and statistics

- `src/modals/IssueWorkLogModal.ts` parses the displayed locale month and explicit
  12-hour AM/PM date at validation/submit. It converts that local instant to
  `YYYY-MM-DDTHH:mm:ss.000+0000`; modal opening time is not a submitted substitute.
  Invalid calendar rollover/hour/minute/DST-gap values block the existing form.
  Successful revalidation removes its existing `invalid` class; no parallel UI.
- `src/api/issues.ts:addWorkLog` reuses adjacent `addComment`'s `markdownToAdf`
  converter for v3 comments, keeps v2 strings, and omits empty comments.
- `src/settings/components/TimekeepSettingsComponent.ts` invokes the shared
  `SettingsComponentProps.onSettingsChange` callback (fallback `saveSettings`) for
  comment mode, period type, item limit and both date inputs, before data refresh.
  `src/settings/JiraSettingTab.ts` remains the normal persistence owner.
- Ordinary HTTP failures carry status-only errors, never request body or arbitrary
  server response text. Transport errors and legacy session-auth notices are also
  generic. Do not attach a raw exception/cause/payload. Method/status-only debug
  logging remains unchanged. Other mapping/debug diagnostics are not all redacted.

## Checks / scope

Actual function regressions:
`tests/__tests__/file_operations/scopedImport.test.ts`,
`tests/__tests__/kanban/ordinaryApiReview.test.ts`,
`tests/__tests__/kanban/worklogDateReview.test.ts`,
`tests/__tests__/kanban/timekeepSettingsReview.test.ts`.

Native offline suites: `ordinary-import` (real key/JQL commands, two same-key
servers, rename/rebuild/restart) and `ordinary-review` (entered date, invalid form,
statistics persisted before restart). Worklog callback is intercepted in the
disposable host: no real Jira worklog is created. API v2/v3 payloads are tested
through production functions separately. Fake search accepts fixture key equality
only; it is not a general Jira query implementation.

Historical 1.8.0 ordinary review/deployment status (004 status is above):
`specs/001-kanban-board/review-remediation-20261129.md`.
Acceptance: 1090 offline tests / 90 files; affected native matrix 177/177 per host
on 1.10.3/default and 1.15.1/Minimal. EN/RU calendar regressions and actual native
normal/dark plus narrow/light worklog/settings were checked. No new styling system.
The candidate is installed in **dev/r-vision** after the maintainer closed working
Obsidian. Rechecked process absence, layout and hashes; private plugin backups made.
Only `main.js` changed; all other 156/1038 vault files remain byte-identical.
Exact reproducible main SHA-256:
`80eb15d48690c975cf7b44ec52fe94f87ec98672dc6a026f0a12e103a731a282`.
Artifact/deployment status: `tmp/review-remediation-20261129/final-manifest.json` /
`tmp/review-remediation-20261129/installation.json`. No working-app restart or live
Jira operations. The initial blocked attempt did not modify any vault files.
Do not claim live Jira, exact 1.10.1 or physical-mobile acceptance.
