# V2 ordering, history, responsive placement and creation

## Scope and ownership

Current implementation/reuse map:
`.opencode/skills/jira-sync/references/kanban.md`.
Requirements and safety decisions:
`specs/001-kanban-board/review-followup-20261120.md`.

- Same-column card-body ordering and note-menu up/down/top/bottom; board-menu reset.
  No Jira requests or frontmatter changes for rank edits.
- Immediate placement projection with serialized/coalesced exact-origin persistence.
  Repeated gestures do not wait for the previous own acknowledgement. External edits and
  uncertain saves still fail closed; original mutation CAS/context references are retained.
- Board-menu history replaces the V2 text stream. Severity/action/date/search, timestamps,
  durations, pagination and exact-note opening reuse the native inspector. Live unresolved
  recovery remains available even when native filters exclude its note.
- Content-height columns, capped internally scrolling bodies and separate Add a card footers.
- Independent global/view creation templates and destination folders, including reset/inherit.
  Local creation uses the reserved scalar property or ordinary board-only placement.
- Scoped Server/Cloud metadata, required/optional field search, validated current defaults,
  user identities/options, API-specific descriptions and explicit reviewed initial-status policy.
  Unsupported required field types block submission; optional unsupported fields are explained.
- Creation has a distinct durable unknown-key journal, one POST, canonical readback and exact
  note stamp before explicit binding. No create-then-transition, automatic replay or remote delete.
  Lost-key repair requires explicit user association and performs GET-only checks/local work.

## Verification

- Latest completed offline checks: **841/841** in 70 files; TypeScript and scoped ESLint passed.
- Final broad actual-host regression: **60/60** on Obsidian 1.10.3, report
  `/tmp/obsidian-board-e2e.Ly8BJO/e2e-report.json`. Fresh EN dark and RU light screenshots at
  normal, 520px narrow and 540px short viewports were personally inspected after the last UI edit.
  Checks include physical rank/move gestures, held-save repeated gestures, keyboard note opening,
  history persistence, native settings, creation, lost-response restart/recovery, out-of-source
  recovery visibility, diagnostics and status-only refresh.
- Retained report, sanitized live summary and inspected screenshots:
  `tmp/kanban-v2/followup-evidence/`. The accepted artifact package is
  `tmp/kanban-v2/dev-rollout/followup-package.json`; the working dev plugin is not overwritten
  by the build. Manual activation uses the guarded updater
  `tmp/kanban-v2/dev-rollout/apply-followup-update.js`.
- The updater itself passed a real Obsidian hot-reload smoke test in a separate vault named
  `dev`, upgrading a copy of the currently installed older plugin. Settings stayed byte-identical,
  backup creation and the new runtime were verified. Evidence:
  `tmp/kanban-v2/followup-evidence/updater-smoke.json`. This was not the user's working vault.
- Broad runs caught stale test expectations for the deliberately removed notice stream and the
  added sixth settings section. Assertions were updated to verify recovery through history,
  not removed. Language/viewport cleanup was corrected between independent native suites.

## Real Jira smoke evidence

Authorized native-host run in an isolated private vault/profile created:

| Jira                 | New issue   | Canonical initial status |
| -------------------- | ----------- | ------------------------ |
| Server v2 / TEAMTEST | TEAMTEST-13 | To Do                    |
| Cloud v3 / KBSMOKE   | KBSMOKE-6   | Backlog                  |

The real production transport observed **two create POSTs, zero transitions**. Both notes used
the independent template, canonical status, safe exact issue link and verified path/ctime binding.
Journals were cleared only after confirmed binding. Earlier dedicated Task creation evidence
provided the reviewed initial-status policy; names/categories/list positions were not used to
infer initiality. No shared schema/workflow or unrelated issue was modified.

Private evidence:
`/home/JRCD/.cache/obsidian-jira-sync/native-create-0710392e-b2d0-41d9-89b3-5a20669b0840/`.
Settings/credentials remain private; publish only sanitized reports/screenshots.
The live run preceded the final exact-result-link, hidden-field and definite-rejection refinements;
those refinements passed the final offline/native acceptance without extra real issue creation.

## Pitfalls and limits

- `DataAdapter.rename` cannot publish over existing history. Use atomic `process` and compare
  the last saved raw; do not remove history before replacing it.
- Generic scoped POSTs intentionally discard response bodies. Only `postScopedIssueCreation`
  retains the new key; its response still is not canonical status confirmation.
- Settings serialization must await journal reload hydration and reject uncertain/disposed
  writers. Otherwise an unrelated save can erase a record after a lost persistence acknowledgement.
- Local creation supports conjunctions of native Markdown/folder constraints, not arbitrary
  expressions or OR sources. It never broadens filters, overwrites paths or creates missing folders.
- Only supported scalar/text/date/user/current-option metadata can be submitted. Attachments,
  complex/third-party fields and unsupported cascading structures require Jira's own UI.
- Same-column ordering is supported; precise cross-column rank insertion, physical-mobile,
  minimum-host and other-plugin interoperability remain separate acceptance gates.
- No commit, push, release or version bump is part of this increment.
