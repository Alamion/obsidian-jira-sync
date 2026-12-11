# Defect: additive JQL fails on Jira Server key-only pages

Date: 2026-12-10
Area: `src/api/issues.ts` search validation; manual "Refresh board from Jira"
and scheduled folder JQL share `src/sync/jqlAddition.ts`.

## Reported symptom

- In `r-vision`, the JQL preview ("Check JQL" / inline table) listed matching
  issues, but after the note-refresh phase the modal showed
  "JQL additions could not finish. Check the query and connection; confirmed
  notes were preserved." and no missing notes (for example `REN-7744`) were
  imported.
- Existing-note synchronization itself completed; only additive imports failed.
- Folder rules use the same additive runner, so an opted-in folder JQL hit the
  same failure (reported there as `jql-import-blocked`).

## Root cause

Additive discovery calls:

```ts
fetchIssuesByJQL(plugin, jql, 1000 + 1, ['key'], context)
```

Jira Server (verified on 8.20.9) omits the whole `fields` property from each
returned issue when the request asks for no real issue field — asking only for
the pseudo-field `key` produces issues like:

```json
{ "id": "123", "key": "REN-1", "self": "..." }
```

(no `fields` key). The old page validation required `isRecord(issue.fields)` for
every issue and threw `invalid-search-page`, which the modal only surfaces as
the generic `v2.jql-addition.failed` message. The preview passed because it
requests real fields (`summary`, `status`, …), so Jira includes `fields`.

`fields: []` is different: this server still returns a `fields` object, so the
omission is specific to real-field-free, non-empty requests such as `["key"]`.

## Fix

`fetchIssuesByJQL` now normalizes an absent `fields` object to `{}` only when
the caller requested no real field (`fields` is non-empty and every entry is
`key`). A page missing `fields` for requested real fields still fails as
malformed. Fake Jira mirrors the Jira Server omission for key-only POST search
so both additive suites exercise the real shape.

## Evidence

- Live Jira Server 8.20.9 test instance (read-only search): `fields: ["key"]`
  returns 200 with issues lacking `fields`; `["summary"]`, `["key","summary"]`,
  `["updated"]`, `[]` and omitted `fields` all include `fields`.
- One-off live API check with the fixed `fetchIssuesByJQL` against that server
  returned the requested keys and normalized `{}` fields (temporary script, not
  committed).
- Regression unit checks in `tests/__tests__/kanban/ordinaryApiReview.test.ts`:
  key-only page accepted, real-fields page omission still rejected.
- Full offline suite: 125 files, 1539/1539 passed.
- Native `v2-jql-addition,v2-jql-folder`: 12/12 with the fake omitting `fields`
  for key-only search (`tmp/006-key-only-fix-1796908723`).
- `yarn build`, `yarn lint` (0 errors) pass.

## Not changed / follow-ups

- `r-vision` still runs published 1.9.0; this source fix was not deployed from
  the mapping-authoring working tree. A clean verified candidate is required.
- Folder automation still skips pre-existing notes without durable scope proof
  (`note-scope-unproven`) by policy; that is independent of this search defect.
