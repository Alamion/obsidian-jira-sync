# Ordinary synchronization, JQL and worklogs

Use for command imports, batch JQL, transport errors, mapping receipts, worklogs
and statistics. Cross-area placement: [development](development.md).
Board/recovery contracts: [Kanban](kanban.md); background policy:
[automation](automation.md). Dated acceptance/install records belong in specs.

## Captured request and identity

- Keep converter exceptions and authored code out of notices and diagnostics.
  `src/tools/mapObsidianJiraFields.ts` uses a bounded localized reason for
  non-strict failures. Strict dependency failures abort projection; command
  callers own feedback. Batch logs only the failed count, never raw errors.

- `src/commands/createIssue.ts` captures active related intent before prompts.
  `src/file_operations/createUpdateIssue.ts` guards the draft and routes the one
  primary POST through `src/api/issues.ts` → `postScopedIssueCreation` without
  replay or transport fallback. Persist the returned key before enrichment;
  `CreatedIssueIncomplete` carries the key for a bounded Notice. Recover with
  an existing-issue pull, never another POST. Legacy creation stays independent.

- `src/commands/getIssue.ts` captures context before GET;
  `src/commands/batchFetchIssues.ts` captures once before search. Both pass it to
  `src/file_operations/getIssue.ts`; never recapture global selection after await.
  Account/base/API/credential changes invalidate the old context.
- `src/tools/jiraIssueIdentity.ts` is the shared URL parser/response validator.
  REST v2/v3 self can contain a key or numeric ID. Numeric response IDs must match
  structured string `issue.id`; browse URLs must match the key.
  Exact normalized origin/context path, HTTP(S), no credentials/query/fragment/
  extra resource segments are required for responses. Missing self is compatible;
  malformed or contradictory present self is not ignored.
- The note resolver allows legacy URL query/fragment decorations while matching
  exact base/key. Numeric REST IDs prove server identity, not a textual key.
  Requested-key comparison is case-insensitive; persisted stamp/key checks are exact.
  Never replace canonical provenance with a display link or sole-account inference.
- `src/tools/kanbanConnection.ts` owns account capture/resolution;
  `src/tools/cacheUtils.ts` owns canonical evidence; writer/import/refresh callers
  validate response identity before any file/folder write.

## Cache ownership

- `src/main.ts` publishes cache entries after serialized settings save;
  `src/tools/cacheUtils.ts` owns scope/provenance/rebuild and
  `src/file_operations/getIssue.ts` owns persisted lookup/write checks.
- Check `isLocalCard` before inferring identity from copied keys/URLs. Local
  origins and unfinished board creations are excluded from automatic matching.
  The global template is not an import candidate; board lookup also excludes
  its effective template. See [Kanban](kanban.md) for explicit binding and repair.
- Scoped keys encode connection/base/account/API/key. Values include exact
  `{path,ctime}`. Old string entries are hints, not write/recovery authority.
- Rename/delete updates all matching scopes and folder descendants. Rebuild clears
  derived strings but preserves stamps, including unavailable/changed accounts.
- Stamped ownership overrides inference. Reused files, changed keys/accounts,
  conflicting canonical self and multiple canonical notes block.
- Recovery uses exact pending/outdated account/path/ctime evidence; cache lookup
  never grants permission to clear recovery.

## Import, projection and receipts

- `src/file_operations/issueImportCoordinator.ts` supplies the shared scoped lease
  before vault-wide persisted lookup through stamp save. Do not reacquire its
  non-reentrant lock: pass the opaque lease to the materializer.
  Multiple same-account canonical notes are ambiguous, regardless of folder.
- `src/file_operations/getIssue.ts` owns ordinary writer and create-only
  materialization. Imports capture exact create bytes before readback, recheck
  canonical/alias keys, template/file/stamp and bind under the same lease.
  Visibility/completion observers run after release because they may acquire it.
- `src/tools/mappingContract.ts` owns mapping selection/fingerprints and pull
  contract calculations; `src/tools/mapObsidianJiraFields.ts` owns projection,
  commits and receipts; `src/sync/pullEvidence.ts` owns verified publication.
  Compatibility re-exports reference one implementation. Preserve contract order,
  version salts, authored-function identity and exact readback.
- `updateJiraToLocal` preserves ordinary frontmatter/body phases. It emits optional
  operation-local evidence only for full-fields response provenance, complete
  mapping, expected intermediate bytes and exact committed readback.
  Mapping errors/intervening edits/unprovable serialization prevent seeding.
- Publish only verified receipts after stamping; never bless a late snapshot.
  Partial-field responses or unproven batch-search data cannot seed. Strict board
  import captures its actual create bytes. Equal-projection bootstrap is a separate
  read-only operation; background local-drift/editor/journal policy is stricter.
- `createOrUpdateIssueNote` rejects validation/write/cache-save errors. Batch counts
  success after completion and owns summary/errors, suppressing per-note success
  toasts. Current-note command uses its failure handler; custom-key modal catches
  errors with a Notice. Do not swallow writer failures or duplicate error toasts.

## Search and preview

- `src/api/base.ts:postScopedSearch` reuses scoped auth and host `requestUrl` for
  allowlisted read-only POST `/search`, `/search/jql`, `/search/approximate-count`.
  This does not permit issue writes over that transport.
- `src/api/issues.ts:fetchIssuesByJQL` follows Cloud tokens until terminal response;
  approximate count is only a preview/progress hint. Server offset paging uses
  current `startAt`/`total`; empty pages below total, malformed/duplicate issues,
  repeated cursors and non-progress fail rather than report partial success.
- Jira Server omits the entire `fields` property when a search asks for no real
  issue field (for example only the pseudo-field `key`, used by additive discovery).
  That key-only page is normalized to an empty field map; a page missing `fields`
  for any requested real field still fails as malformed. Fake Jira mirrors the
  omission so additive/folder JQL suites exercise the real response shape.
- Limits are nonnegative safe integers; zero makes no request. Unlimited import
  remains bounded to 10000 pages. Explicit limit is caller-chosen partial scope.
- `src/settings/components/JQLPreview.ts:loadPreview` accepts optional explicit
  context/current predicate. Other callers capture active context once. Links,
  count and pages use the same context; generations suppress stale/closed results.
  The dispatch predicate propagates through auth/physical search. Never switch
  global account to preview an embedded query.
- Additive discovery bounds/schema belong to `src/sync/jqlAdditionConfig.ts`;
  execution belongs to `src/sync/jqlAddition.ts`. Do not conflate ordinary batch
  import's explicit limit with all-or-fail additive query bounds.

## Worklogs and statistics

- `src/modals/IssueWorkLogModal.ts` validates the displayed locale month and
  explicit 12h AM/PM date at submit, converting that instant to
  `YYYY-MM-DDTHH:mm:ss.000+0000`, not modal-opening time.
  Invalid rollover/hour/minute/DST-gap blocks; valid revalidation removes `invalid`.
- `src/api/issues.ts:addWorkLog` uses `markdownToAdf` for v3 comments, v2 strings,
  and omits empty comments.
- `src/settings/components/TimekeepSettingsComponent.ts` invokes shared
  `onSettingsChange` (fallback `saveSettings`) for comment/period/limit/date edits
  before refresh. `src/settings/JiraSettingTab.ts` is normal persistence owner.
- HTTP/auth failures carry generic status-only messages, not bodies/raw server
  text/exception causes. Debug HTTP logs are method/status-only. Other development
  note/mapping diagnostics can still contain private data: redact before sharing.

## Checks and boundaries

- Tests: `tests/__tests__/file_operations/scopedImport.test.ts`,
  `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`,
  `tests/__tests__/kanban/jiraIssueIdentity.test.ts`,
  `tests/__tests__/kanban/ordinaryApiReview.test.ts`,
  `tests/__tests__/kanban/worklogDateReview.test.ts`,
  `tests/__tests__/kanban/timekeepSettingsReview.test.ts`.
- Native `ordinary-import` exercises actual commands/two same-key accounts/
  rename/rebuild/restart; `ordinary-review` covers entered date/invalid form/
  persisted statistics. Worklog submit is intercepted in the disposable host,
  not a live Jira write. Fake search is not a general JQL implementation.
- `E2E_JIRA_NUMERIC_SELF=1` enables realistic numeric GET/search self in fixtures.
  Loopback success does not prove a successful real-server workload rerun.
