# Ordinary synchronization, JQL and worklogs

Use for ordinary command imports, batch JQL, HTTP errors, manual worklogs and
Timekeep statistics settings. Cache identity owners/contracts are in
`.opencode/skills/jira-sync/SKILL.md`; board status mutation/recovery remains in
`.opencode/skills/jira-sync/references/kanban.md`.

## Request / import flow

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

Current evidence/deployment status:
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
