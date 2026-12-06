# JQL-assisted refresh — acceptance evidence

Status: **representative manual UI accepted; continuation verified and installed**.
Contract/remaining tasks: `specs/006-jql-assisted-refresh/plan.md`.
Installed into closed dev/r-vision. No live Jira call, commit, push or publication.

Subsequent 1.9.0 maintainability pass, refreshed exact-payload native matrix and
installation: `specs/004-kanban-sync-automation/maintainability-review.md`.
The 006 counts/artifacts below retain their original feature-checkpoint meaning.

## Accepted representative (historical run-local slice)

- Vault-local Only changed preference saves on toggle, including Cancel, and
  survives a physical host restart. Missing preference starts false. Invalid/
  future optional settings are preserved; save failure has native feedback.
- Preparation reference text, including the longer incremental explanation, lives
  in one native disclosure, initially closed on each open. Short count and mode
  switches remain visible.
- Explicit opt-in manual JQL sources reuse existing presets/native controls and
  shared JQL preview. The selected account is captured without changing global
  selection; preview links use that same context. Closing/changing a row
  invalidates late preview output and pending dispatch.
- Existing-note refresh runs independently of JQL. Missing results use the actual
  board importer, effective creation settings, scoped duplicate check, operation
  lease, exact content/stamp and saved binding/readback. Confirmed creations have
  their own result kind/filter/count; existing notes are skipped, not falsely
  labelled synchronized. Partial notes remain with explicit Open note recovery.
- Each import decodes the latest saved board origin (not potentially stale
  rendered configuration), retaining earlier confirmed bindings. Only binding-list
  changes are excluded from the run's semantic contract; other source/config/
  creation/default drift blocks import. No Jira issue mutation.

## Evidence

- Full offline **1384/1384, 113 files**:
  `tmp/006-first-unit-final.log`. Build/typecheck and locale parity pass.
  Full lint: **0 errors, 121 existing warnings** (`tmp/006-first-lint.log`).
- Existing full/incremental/status native regression **12/12**:
  `tmp/006-preparation-1151-02`. Unchanged code evidence reused after the final
  JQL-only summary line-break refinement.
- Native representative journey **3/3** on actual 1.15.1/Minimal:
  `tmp/006-jql-first-1151-04`. It checks Cancel + physical restart preference,
  explicit inactive-account preset/preview link/import/exact binding and preserved
  local work, then repeats the query without creating a duplicate or mutating Jira.
- Older actual 1.10.3/default final representative rerun:
  **3/3**, `tmp/006-jql-first-real-1103-03`.
  Both actual host versions and byte-identical tested root artifacts verified:
  `tmp/006-first-verification.json`.
- Personally inspected modern normal EN/dark and narrow RU/light preparation and
  query previews; bounded scroll area/table horizontal scroll preserve the footer.
  Final result labels were corrected to separate existing-note statistics from
  created-and-bound count, without implying existing outside-scope notes were
  synchronized. Personally inspected final modern compact RU/light/520,
  EN/dark JQL preview and RU/light results, plus final older RU/light results.
  Review originals are under the two final native run paths above.

## Continuation after maintainer acceptance

- Both mode and JQL enable/connection/query rows now persist per exact saved
  Base path/ctime/view name, including Cancel and restart. Verified Base renames
  carry preferences; replacement files cannot inherit them. Old vault mode is only
  a compatibility fallback; table edits do not change another table's defaults.
- Empty-board/two-account/overlap and binding-retention native checks pass **5/5**
  on actual modern host in `tmp/006-combined-1151-01`; the same five pass on actual
  older host in `tmp/006-combined-real-1103-01` (that combined run's subsequent
  folder fixture failed due to passing an object instead of a settings updater).
- Folder-rule JQL is Apply-only, new rules still disabled, no opt-in preserves
  existing-only behavior. The shared materializer accepts an exact live folder
  without creating/recreating it. Background import shares issue reservation,
  journal gates, full GET, exact readback and scoped stamp; no board/open/Notice/
  rollback side effects. Optional created counts preserve old result payloads.
- Real-minute creation and duplicate-free next minute pass **3/3** on actual
  modern host in `tmp/006-folder-jql-1151-02`. Normal/narrow EN/dark and RU/light
  editor/schedule captures personally inspected; folder suggestions were dismissed
  before final captures so they do not obscure controls.
- Full offline **1396/1396, 114 files** with two workers:
  `tmp/006-final-unit.log`. The earlier maximally concurrent run hit the
  unchanged workload 30s deadline with 1391 passing; isolated workload passed 6/6
  in 17.1s. No test deadline or assertion was weakened.
- Full native matrix passed **53/53 suites, 573/573 assertions per actual host**:
  `tmp/006-all-1151-01` and `tmp/006-all-real-1103-01`. This includes real delayed
  search cancellation, paginated oversize rejection, inactive-account scheduled
  creation/repeat and search-429 partial history/cooldown persistence.
  Final helper follow-up regression passes **38/38 per host**:
  `tmp/006-final-v2-{jql-addition,jql-folder,issue-import}-{1151,real-1103}-01`.
  Final accessibility-label/native keyboard/manual/scheduled reruns pass
  **11/11 per host** with exact current artifacts:
  `tmp/006-a11y-v2-{jql-addition,jql-folder}-{1151,real-1103}-01`.
  These later deltas were not in the full matrix's runtime; unchanged broad
  regression evidence is reused, with affected checks repeated after each delta.
  Search bounds remain 10 rows and 1000 matches per row.
- Final screenshots personally inspected after the last UI edit: modern/older
  EN/dark normal and RU/light narrow editor, schedule scroll/footer and manual
  created/multiple-account results. Earlier full-matrix captures cover the other
  EN/RU/theme/width combinations; the last UI edit added accessible names only.
  Build/typecheck/locales pass; full lint has 0 errors and 121 existing warnings.
  All 106 full-matrix hosts/artifacts and six helper/four final profiles verified
  in `tmp/006-final-verification.json`.
- Safe installation record:
  `tmp/006-jql-refresh-install-20261204T155759Z/installation.json`.
  Only plugin main/CSS changed. Other **305 dev / 1038 r-vision files** remained
  byte-identical; settings, notes and prior automatic-run history were retained.
  Private backups preserved. No app launch or working-Jira operation.
- Physical mobile, live server JQL compatibility and exact Obsidian 1.10.1 are not
  certified. 004's broad all-suite evidence is for its earlier runtime, not this
  changed candidate.
