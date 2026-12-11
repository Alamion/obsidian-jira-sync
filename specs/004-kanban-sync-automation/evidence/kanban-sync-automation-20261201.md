# Kanban sync automation — engineering evidence and review

## Maintainer acceptance and release preparation — 2026-12-06

The maintainer reports the installed feature looks/works normally and requests
release preparation, selecting **1.9.0**. This closes T045's combined manual review,
not the explicitly unverified live/minimum/mobile/OS-sleep checks.
004 plus 006 are installed; current evidence:
`docs/testing/jql-assisted-refresh-20261204.md`. Preparation, security preflight,
candidate metadata and publication boundaries:
`specs/004-kanban-sync-automation/release-preparation.md`.
No commit/remote-write/tag/publication authorization is implied. Older pending
review and not-yet-deployed checkpoints below are historical.

## Post-review UI refinement — 2026-12-04 (placement accepted)

The maintainer accepted this placement and requested additional refresh work.
Subsequently verified/installed 006 candidate:
`docs/testing/jql-assisted-refresh-20261204.md`. Historical checks below remain
evidence for the placement-only candidate, not full verification of 006.

Maintainer liked the feature but requested trying Add inside expanded Folder
refresh rather than beside the always-visible description. Implemented in the
existing component: heading/description stay visible collapsed; the native button
appears first inside expanded content, before saved rules/empty state. Removed
unused description-action slot/intro-only CSS; no scheduler/store change.

- Build/typecheck and full offline **1374/1374 (111 files)** pass:
  `tmp/004-collapsed-action-unit.log`; targeted **182/182**.
- Native Details collapsed/expanded, EN/RU, dark/light, 1440/520:
  **8/8** on actual 1.15.1/Minimal (`tmp/004-collapsed-action-1151-02`),
  **8/8** on actual 1.10.3/default (`tmp/004-collapsed-action-real-1103-01`).
  Modern four matrix contact sheets and final settled EN/dark originals personally
  inspected, plus older normal/dark. Wrapping/scrolling, native button priority and
  hidden collapsed action checked. Native finite animations settle before captures.
- Modern real-minute folder behavior **3/3**:
  `tmp/004-collapsed-action-folder-1151-01`. First shared-profile attempt
  `tmp/004-collapsed-action-1151-01` passed Details **8/8** and editor **6/6**,
  but folder's empty-store assumption failed against Details' seeded rule.
  That whole composition is not green; fresh isolated folder recheck is.
- Show user real isolated-host captures:
  `tmp/004-collapsed-action-1151-02/004-details-en-dark-1440-collapsed.png`,
  `tmp/004-collapsed-action-1151-02/004-details-en-dark-1440-intro.png`.
  Work stopped at the requested visual review point. **No dev/r-vision deployment**
  of this refinement yet; installed artifacts below describe the prior candidate.
  T045/spec closure remains pending. No commit/push/live Jira operations.

## Final engineering pass — 2026-12-03 (passed; manual acceptance pending)

Authorized scope: T051, T061–T067. The maintainer will review the whole feature
after this pass; T045/manual acceptance and spec closure remain pending that
decision. This is an unpublished review build, not a 1.8.0 release update.

### Final result

- Manual-review installation, 2026-12-04: after explicit request and confirmed
  closed Obsidian, verified both vaults against the exact tested payload. Dev was
  already current: all **309 files unchanged**. Updated only `main.js` and
  `styles.css` in r-vision; all other **1037 files unchanged**, including settings,
  notes, bindings and journals. Private plugin backups and before/after hashes
  retained under `~/.cache/obsidian-jira-sync/`; installation record:
  `tmp/004-review-vault-install-20261204T131207Z/installation.json`.
  No app launch, Jira operations or change to pending manual acceptance.
- T051/T061–T067 engineering gates passed. T045 and spec closure remain pending
  the maintainer's full manual review; no publication/remote-write permission.
- Full isolated native matrix: **51/51 suites, 562/562 assertions per host**:
  actual **1.15.1/Minimal** (`tmp/004-final-all-1151-05/e2e-report.json`) and
  actual **1.10.3/default** (`tmp/004-final-all-real-1103-01/e2e-report.json`).
  Verified `environment.app.obsidian` in all 102 suite records. Fixture-only
  final changes also passed older local-menu/indicator **18/18** in
  `tmp/004-final-fixtures-real-1103-01`; no product code changed in this pass.
- Full offline **1374/1374, 111 files**; targeted **260/260, 15 files**;
  typecheck, build, locale validation, Node provenance/CDP **3/3**, formatting
  and diff checks pass. Full lint: **0 errors, 121 existing warnings**.
  Successful unchanged-code evidence below is reused, not rerun or relabelled.
- Personally inspected two-host EN/RU normal/narrow dark/light native schedule,
  rules/results, indicator/settings/preview, import/error/partial/hidden and
  Details/filter/empty matrices; original creation/drag/keyboard/short-height
  captures and corrected missing-mapping light captures also reviewed. Evidence
  and narrow older-host settings limitation are detailed below.
- Root runtime = dev = all 102 native-suite copies for main/CSS/manifest:
  `tmp/004-final-artifact-reconciliation.json`. Existing verified dev installation
  is ready for manual review; no reinstall or working-vault write was necessary.
- Requirements/security map below reconciles FR-001–039/SC-001–010 with current
  owners, tests and limitations. All four project skill entry/references describe
  the unpublished implementation and distinguish engineering from manual acceptance.
- Exact 1.10.1, physical mobile, genuine OS sleep and successful post-fix live
  150-task refresh remain **unverified**. The original real dataset and skipped
  attempt were preserved. No new working Jira operations, commits, merge, push
  or publication occurred.

### Retained final-pass sequence (superseded by the result above)

- Current full offline gate: **1374/1374, 111 files**,
  `tmp/004-final-20261203-unit.log`. Targeted automation/import/indicator/routing/
  reachability: **260/260, 15 files**. Typecheck, full ESLint and three Node
  provenance/CDP regressions pass. Lint log: `tmp/004-final-20261203-lint.log`.
- T063 reachability guard explicitly excludes the retired `JiraCardModal.ts`;
  bundle reachability retains the sole `JiraCardForm`, active legacy readers and
  recovery. Actual plugin-load/save compatibility tests retain absent/future
  automation, journals and baselines without automatic requests or cleanup.
- T062 guides now cover all three modes, memory/partial/hidden import outcomes,
  the view-local indicator, missing-binding versus no-transition, native rule
  Apply/Cancel/Enable, cron examples/reset/DST and first-pull safety.
  New behavior is labelled unreleased; no closed-app/mobile claim is introduced.
- T061 composition: `tmp/004-final-composed-1151-01` passed folder automation 3/3
  and schedule editor 6/6 in one profile, proving the fixture-count correction.
  Its extra status suite exceeded CDP's 15s call guard with globally 2s HTTP
  latency (twelve sequential preflights); the whole report is **not** accepted.
  Default/all isolates suites, with existing per-suite latency needs (folder 2s,
  import races 1s, others 300ms). Assertions/deadlines and product code are unchanged.
- Clean older composition: **9/9** on actual 1.10.3,
  `tmp/004-final-composed-real-1103-02`. Fresh schedule modal/top/bottom/list and
  automation status/counts EN/RU × dark/light × 1440/520 were personally inspected
  on both hosts. Contact sheets: `tmp/004-final-visual-review`; original captures
  remain in the composed profiles. Scroll/footer boundaries, wrapped weekdays,
  three dates/zone, saved-state separation, complex/invalid controls and progress
  remain readable/reachable; no product UI edit was needed.
- Second full 51-suite isolated `all` on actual 1.15.1:
  `tmp/004-final-all-1151-02`, **50/51 suites, 558/559 assertions**.
  Previous onboarding/defaults failures pass. Local-menu recovery passed its first
  five checks, then timed out opening the next Move locally menu after Refresh;
  its final screenshot has no open menu. Investigating in a fresh standalone
  profile, `tmp/004-final-local-menu-1151-01`; this all report is not green.
  The older full run follows sequentially.
- Fresh standalone local-menu rerun passed **9/9** with no source/fixture change:
  `tmp/004-final-local-menu-1151-01`. The all-run menu-open timeout remains an
  intermittent unresolved failure, not a proven product regression or a green
  all gate. Actual 1.10.3 full all is now running sequentially in
  `tmp/004-final-all-real-1103-01`.
- Older all completed **51/51 suites, 562/562 assertions**, actual 1.10.3/default.
  Modern all is rerunning in `tmp/004-final-all-1151-04` after fixture-only
  completion observation and corrected theme-restoration placement. Attempt
  `-03` had an invalid duplicated ASAR path and was stopped before host tests;
  it supplies no acceptance evidence.
  Final native/visual gates remain open, not inferred from these targeted checks.
- First all attempt `tmp/004-final-all-1151-01` retained **49/51 suites,
  551/553 assertions**. Onboarding counted hidden retained import inputs, and
  global-defaults expected to be the final section before automation existed.
  Updated assertions require local mode + exactly one visible input, and defaults
  directly before final automation. Both standalone reruns pass: onboarding
  **6/6** (`tmp/004-final-onboarding-1151-01`), global defaults **7/7**
  (`tmp/004-final-us7-1151-01`). No product assertions or runtime guards weakened.
- Personal screenshot review found one misleading fixture filename: a reload
  restored dark theme before `004-unbound-missing-mapping-ru-light-520`.
  The fixture now explicitly restores light before that capture. The old picture
  is dark despite its name and is not accepted as light-theme evidence.
  Inspection of the second all capture shows it is still dark: the restoration
  was attached to the preceding, no-transition reload rather than the later
  missing-mapping reload. Move that fixture-only restoration after the running
  older suite completes, then recapture and personally inspect; do not accept
  either misleading capture as light evidence.
  Restoration now follows the correct reload; fresh capture verification awaits
  the current run.
  Corrected modern capture in `tmp/004-final-all-1151-04` has now been personally
  inspected: actual light background, readable RU missing-binding explanation,
  bounded modal and accessible Cancel/Open in Jira. Older fixture rerun remains.
- Additional personal modern-host review: all 20 `all-*-1151-*` contact sheets
  under `tmp/004-final-visual-review`, from the completed first all run. These
  cover indicator cards/settings/inert preview and import/default/partial/hidden
  results plus Details intro/all/filtered/empty, each EN/RU × dark/light ×
  1440/520. Checked wrapping, warning separation, explicit Open note recovery,
  filter/empty-state clarity and scrolling. Narrow layout-preview captures are
  scrolled into the preview, not evidence that the footer is simultaneously
  visible. Header/drag and local/Jira creation originals were also inspected;
  final older-host coverage and corrected light missing-mapping capture remain.
- Personally inspected all 20 older-host `all-*-1103-*` contact sheets from the
  green full run, plus original local creation EN/dark and RU/light/520,
  Jira Server creation and RU/light/520×540 Priority, and the indicator drag ghost.
  Import partial/hidden recovery controls and text remain accessible; Details
  filter/no-match/omitted caveat remain distinct. At 520px the older host retains
  its native settings sidebar, leaving a very narrow reading column: text wraps
  heavily and requires vertical scrolling. This is not a mobile acceptance claim
  or a redesigned host settings pane. No product UI changes were made.
- Modern fourth all still **50/51, 558/559**: local-menu passed the awaited
  Refresh step but timed out opening RU Move locally after narrow/theme switch.
  This does not establish a complete fix. Retain the report; a bounded fixture
  event/open/dismiss trace is being captured in the standalone rerun
  `tmp/004-final-local-menu-1151-02` without retrying clicks or changing deadlines.
- The standalone trace reproduced the fault: the final physical click's target
  was `.notice`, not the card menu. Native Notice animation crossed the previously
  valid hit-test point. Reused the existing ordinary-review/import wait for Notice
  expiry before the next note-menu click; no retry or overlay bypass. Targeted
  modern local-menu now **9/9** (`tmp/004-final-local-menu-1151-03`); older
  local-menu + indicator **18/18** (`tmp/004-final-fixtures-real-1103-01`).
  Corrected older RU/light/520 missing-mapping capture personally inspected:
  actual light theme, readable explanation and bounded controls.
  Modern all is running in `tmp/004-final-all-1151-05`; T067 still awaits it.
  Full lint repeated after fixture edits: **0 errors, 121 existing warnings**.
- Rebuilt runtime/style/manifest already match installed dev byte-for-byte:
  `tmp/004-final-20261203-artifacts.json`. No working-vault write or reinstall was
  needed. The last verified installation remains the US1 record below.

### Requirements/security review map (T066)

| Requirements | Current owners / evidence |
| --- | --- |
| FR-001–010, SC-001–002 | `LocalCardModal`, sole `JiraCardForm`, `boardIssueImport`, shared import coordinator/materializer/binding; 27 native import + 25 ordinary/create/recovery checks per actual host in the US1 evidence below |
| FR-011–016, SC-003–004 | `boardModel`, `cardRenderer`, view codec/settings and `statusRouting`/`moveMessages`; indicator/default/persistence/keyboard/DnD and independent binding/no-offer cases |
| FR-017–022, SC-005/008 | plugin-owned `AutomationRuntime`/scheduler, folder snapshot and shared guarded pull; real minute-boundary no-op/update, closed boards and no focus/Notice/Jira mutation |
| FR-023–029, SC-006/009 | durable claim/result/revision, shared account cooldown, receipt/hash/contract gate and atomic revalidation; native safety/restart plus targeted scheduler/store/pull tests |
| FR-030–036, SC-007 | exact paused Croner adapter, simple projection/editor; five families, complex preservation/invalid blocking, accepted dates and native DST/zone evidence below |
| FR-037–039, SC-010 | EN/RU locales, native controls/Notices/theme owners, actual-host visual matrix, old/future settings compatibility and source reachability |

Review found no new product mutation or account-inference path: import and
background share the captured GET owner; background never calls the ordinary
open-note command or Jira-create transport. Account identity, full-content hash,
mapping contract, exact file and pending/active-editor guards are rechecked
before writes. A successful ordinary command is not baseline authority without
its complete operation-local receipt. Generation/revision/dispatch guards prevent
stale requests from authorizing commits; confirmed writes are never rolled back.
Rate-limit state is shared outside rule lifecycle. Runtime summaries persist
allowlisted reasons/counts, not raw credentials/headers/response bodies.
Production esbuild removes dev debug logging; dev diagnostics can still contain
private note/mapping data and must not be shared unredacted.

Limits remain explicit: exact 1.10.1, physical mobile and genuine OS sleep are
unverified; native DST uses renderer virtual time, not an OS-clock test. The
retained real 150-task attempt is still pre-fix skipped evidence, not successful
post-fix live acceptance. No reimport, new working Jira operations or changes to
that dataset/history are part of this final pass.

## Initial first-import scope (historical)

Branch `004-kanban-sync-automation`, first representative scenario only.
This is an unpublished working-tree candidate, not full US1/feature acceptance.
The maintainer explicitly accepted T014 after repeating the dev scenario with
the corrected mappings. Remaining US1/indicator/automation scope is not accepted
by that first-scenario decision.
No Jira mutation, commit, push or merge was performed. Initial verification used
only loopback fixtures; later explicitly authorized test-stand GET diagnostics
are recorded below. After the test runs, the
maintainer requested manual review in dev: the verified candidate was installed
while Obsidian was closed, replacing only `main.js` and `styles.css`. All other
153 vault files were unchanged. Private backup and exact hashes are recorded in
`tmp/004-dev-install-20261201T085714Z/installation.json`. No r-vision update or
working-app launch was performed; the maintainer subsequently accepted T014.

## Implemented scenario

The existing Add a card modal now contains a native mode selector for local note,
new Jira issue and import. The existing Jira creation form is a retained child
Component, not a second modal. Import has a prefilled editable connection, required
issue key and optional note name using the configured import filename template.
It fetches the selected captured account, maps the complete note before create,
writes to the effective board creation folder, persists an exact scoped cache stamp
and reads back the board binding. It does not transition the issue to the column
whose Add a card action opened the modal; the actual Jira status is preserved.

The board materializer does not open a note automatically. Success uses native
Notice with an explicit Open note action. Existing notes are not overwritten;
partial binding failure retains the created note. Shared reservations cover the
ordinary/batch writer too. Completion observers run after reservation release to
avoid nested non-reentrant acquisition during diagnostic reconciliation.

## Checks and evidence

- Baseline native creation: `tmp/004-before-creation-01`, 7/7 checks.
- Final offline suite: 97 files, 1128 tests, all passed.
- Added canonical `self` scope tests: 10/10 board import tests, including seven new
  cases for numeric self, API version and wrong server/key/resource/URL metadata.
- Build, ESLint (warnings only), locale validation and Node provenance/CDP checks
  passed. See the current checkpoint for final matrix results.
- Native 1.10.3/default: `tmp/004-first-import-1103-02`: import 3/3,
  ordinary local creation 7/7. Jira creation 7 checks passed before an obsolete
  generic role=status selector matched the retained local panel, not the Jira
  result. Added a narrow data selector without removing unknown-outcome assertions.
- First harness run `tmp/004-first-import-01` confirmed GET/write/stamp/binding,
  then failed navigating a workspace before restoration. The runner now saves
  layout and waits for the restored Base before reopening.
- `tmp/004-first-import-1151-01`: import 3/3, local creation 7/7 and nine
  Jira-create/recovery checks passed. Short-height Priority visibility failed:
  the added mode selector reduced the field viewport. The Jira controls region now
  uses a bounded native scroll area (`40dvh`) so it cannot starve the fields.
  Final recheck is required after this CSS edit.
- Final 1.15.1/Minimal recheck `tmp/004-first-import-1151-02`: **12/12** checks
  passed (import 3, Jira creation/recovery 9), including whole Priority-row
  visibility in the 520×540 host. Personally inspected
  `v2-jira-create-priority-ru-light-short.png`, `004-import-en-dark-1440.png`
  and `004-import-ru-light-520.png` there after the final CSS edit.
- The same multi-suite run's ordinary import and review creation did not pass.
  Its preceding local-creation suite changes settings/locale; rerun those in fresh
  isolated vaults before classifying the failures. These are not accepted evidence.
  Additionally, the ordinary test's old SHARED-1 key already has canonical notes
  in the board fixtures outside its import folder. The new vault-wide lookup
  correctly refuses duplicates rather than arbitrarily selecting one. Its fixture
  now seeds unique ORDINARY-901 on both servers, preserving every scope/rename/
  restart/batch/no-mutation assertion without bypassing the lookup.
- After the CSS edit, affected projection/creation/style/source tests: 129/129.
- Final 1.10.3/default recheck `tmp/004-first-import-1103-03`: **12/12**.
  Personally inspected normal dark/narrow light import and short Priority there.
- Final fresh isolated 1.15.1/Minimal ordinary command/JQL import:
  `tmp/004-isolated-ordinary-import-1151-02`, **5/5**. Both scopes, rename,
  rebuild, physical restart and captured-account batch all pass without mutations.
- Final fresh isolated 1.15.1/Minimal Server/Cloud review creation:
  `tmp/004-isolated-v2-review-creation-1151-02`, **3/3**, including invalid-name
  rejection and physical restart. The earlier combined-run failures are superseded
  by these checks, not accepted or ignored.

## Visual inspection

Personally inspected actual native import screenshots, not mock HTML:

Final post-CSS matrix: all eight `004-import-{en,ru}-{light,dark}-{1440,520}.png`
and success screenshot in `tmp/004-first-import-1151-02`, plus the three affected
screenshots in `tmp/004-first-import-1103-03` listed above. Earlier inspections:

- `tmp/004-first-import-1103-02/004-import-en-dark-1440.png`
- `tmp/004-first-import-1103-02/004-import-ru-light-520.png`
- `tmp/004-first-import-1151-01/004-import-en-dark-1440.png`
- `tmp/004-first-import-1151-01/004-import-ru-dark-1440.png`
- `tmp/004-first-import-1151-01/004-import-en-light-520.png`
- `tmp/004-first-import-1151-01/004-import-ru-light-520.png`

Normal view retains native two-column settings rows; narrow view stacks fields
and preserves the primary/cancel actions within the modal. No form overflow or
button-label clipping observed. The long optional-name placeholder truncates
within its native input on normal RU; it is supplementary, not the field label.
Native keyboard Tab from key to optional name is asserted. Physical mobile,
minimum 1.10.1 host, live Jira and complete failure/restart matrix are unverified.

## Remaining after review

T015–T019: full import fault/restart/account-prefill and concurrency acceptance.
T020 onward: unbound indicators, move reasons, folder automation and schedules.
Do not treat the first-scenario evidence as acceptance of those features.

## Maintainer mapping failure follow-up

The reported `TEAMTEST-10` failure was reproduced offline with the saved
custom-assignee expression shape (`issue.fields.assignee.displayName`) and an
unassigned issue. Strict projection correctly refuses to create a partially
converted note, but the original import message lost the offending field name.
The candidate now carries `JiraFieldMappingError.field` into the typed import
result and a localized native Notice. It never includes the exception cause,
expression, credentials or response body in that result/message.

After explicit read access was granted to both test stands, GET-only diagnostics
confirmed v2 returns 200 for `TEAMTEST-10` with null assignee and absent parent.
The saved `assignee` and `parent_key` expressions each throw TypeError when
evaluated on that response. The same key returns 404 on v3. No Jira mutation or
dev setting change was performed. Raw diagnostic data is private under the
user cache, not checked into the repository.

The null-safe equivalents preserve the configured nonempty values:

```js
// assignee
issue.fields.assignee?.displayName ?? ''
// parent_key
issue.fields.parent?.key ?? ''
```

Changing the maintainer's saved mappings requires their approval; improving
diagnostics alone does not make an unsafe custom converter succeed.

The maintainer subsequently approved both changes. With Obsidian closed,
installed the tested diagnostic `main.js` and changed only the two approved
`fromJira` expressions in dev `data.json`; all other 152 vault files unchanged.
Backup/hashes/readback:
`tmp/004-mapping-dev-install-20261201T094111Z/installation.json`.
Both saved expressions successfully convert the previously fetched real v2
response and retain their original semantics for populated values. No Jira
mutation, working-note edit, r-vision change or app launch was performed.
Builtin user mappings already handle empty users, so no default behavior change
was needed. Extended existing builtin/recompiled mapping assertions to both API
versions and null/missing fields; affected mapping suites pass 22/22.

Verification: 1129/1129 offline tests; build and scoped ESLint pass (warnings
only). Native 1.15.1/Minimal `tmp/004-mapping-1151-01`: 6/6, including unsafe
mapping refusal with no partial file, corrected conversion and delete/reimport
with exact replacement binding. Personally inspected normal dark EN and narrow
light RU error Notices and corrected-import success screenshots there.
1.10.3/default follow-up `tmp/004-mapping-1103-02` also passed 6/6; inspected
narrow RU/light feedback. Its runner waits for prior native Notices to expire so
the error screenshot is not obscured by four rapid test submissions. Initial
`tmp/004-mapping-1103-01` did not launch because another run claimed its display;
the successful run used a separate private display and ports, without stopping
the competing process.

## Accepted first scenario and default parent mapping

The maintainer accepted the repeated dev import and requested `parent_key` as a
builtin mapping. Added it to the existing defaults owner with Jira field alias
`parent`, null-safe inbound key/empty-string conversion and `toJira=null` (read
only). Existing custom overrides and note templates remain unchanged.

Red→green tests cover v2/v3 with populated/null/missing parent, default
serialization/recompilation and custom-override precedence. Final offline suite:
1133/1133; production build and builtin-provenance/CDP Node regressions pass.
The native suite additionally exercises the existing Load Defaults UI, confirms
the field alias and persisted expression, then reloads and executes the stored
converters. Early attempts exposed test assumptions:
`collapsedSections.fieldMappings=true` means expanded, and ES2018 bundling lowers
`?.`/`??`, so validate behavior rather than authored syntax tokens. The persisted
reload check then caught a real compatibility issue with the initial new
converter: its downleveled temporary-variable/return block was rejected by the
settings validator. The final builtin uses the equivalent guarded ternary to
remain a self-contained expression after bundling. No general compiler rewrite
or automatic settings reset was introduced.

Final native `tmp/004-parent-default-1151-04`: **7/7**, including Load Defaults
→ settings readback → host reload → executing persisted parent converters for
both API versions. Personally inspected
`004-parent-key-default-settings-en-dark.png`: existing mapping row layout,
parent alias and read-only outbound expression are visible.
Installed the byte-identical tested candidate into closed dev: only `main.js`
changed; all other 154 vault files, including saved overrides and templates,
unchanged. Record/private backup:
`tmp/004-parent-default-dev-install-20261201T095705Z/installation.json`.
No r-vision update, working-app launch or Jira mutation.

## Second scenario — unbound indicator and status mapping feedback

The maintainer authorized US2 only. The first accepted import scenario remains;
folder scheduling/automation has not started.

### Behavior and reuse

- Jira-mode cards with keys and ordinary/stale/unavailable/ambiguous membership
  show a compact broken-link warning in the existing header. Keyless local and
  resolved cards do not. The tooltip/aria explanation is available with native
  Notice via click, Enter or Space, without opening a note.
- The view-only native settings toggle defaults to on for old/new views. Explicit
  false persists in `.base` and across a physical host restart. Another view's
  config, global defaults, bindings, capabilities and note bytes remain unchanged.
  Existing diagnostic actions remain available when this new badge is hidden.
- Confirming a real exact-note binding removes the badge in the current view.
  Nested resolved children do not inherit sibling warnings; warning/menu/
  diagnostics/integration controls remain independent. Fallback drag ghosts retain
  the visual badge but all cloned controls are inert and outside the tab order.
- Missing canonical status mapping produces `unbound-target` and points to board
  settings even if Jira offers a transition. A mapped status with no transition
  retains `transition-unavailable`. Routing draft feedback uses the same localized
  message as real movement; invalid/stale/ambiguous/no-op/current guards remain.

### Verification

- Test-first: nine missing-behavior failures; after implementation, corrected two
  old missing-binding expectations from transition-unavailable to unbound-target
  in preflight/origin tests without removing any no-Jira-write checks.
- Final offline: **1146/1146**, 98 files. Build, scoped ESLint (no warnings/errors
  in affected US2 modules), locale consistency and source/style guards pass.
- 1.15.1/Minimal: `tmp/004-unbound-1151-04` — **15/15** (indicator + routing editor).
  Extended nested/RU move checks in `tmp/004-unbound-1151-05` — **9/9**.
- 1.10.3/default: `tmp/004-unbound-1103-01` — **16/16** (indicator + physical local
  drag regression). Hosts used independent private displays/profiles/ports.
- Native coverage includes all membership cases, keyboard explanation, settings
  Apply/readback/physical restart and other-view isolation, exact binding update,
  inert ghost, nested child controls, mouse/keyboard missing-binding reasons with
  an offered action, and mapped/no-offer distinction. No mutation was dispatched;
  native note bytes are checked unchanged.
- Early native failures were fixed rather than accepted: own Enter/Space handler
  plus stable-focus wait; unsupported icon name replaced with existing `unlink`;
  external fixture Base edits followed by real host reload before asserting
  changed routing. No production service was replaced with a mock.

### Personally inspected native rendering

After the final UI changes, inspected:

- `tmp/004-unbound-1151-03/004-unbound-initial-en-dark.png` (long title + all flags).
- `tmp/004-unbound-1151-03/004-unbound-ghost-en-dark.png` and
  `004-unbound-missing-mapping-keyboard-en-dark.png` in that directory.
- `tmp/004-unbound-1151-04/004-unbound-en-light-520.png`,
  `004-unbound-ru-dark-1440.png`, `004-unbound-setting-en-dark-1440.png` and
  `004-unbound-setting-ru-light-520.png` in that directory.
- `tmp/004-unbound-1103-01/004-unbound-en-dark-1440.png` and
  `004-unbound-setting-ru-light-520.png` in that directory.
- `tmp/004-unbound-1151-05/004-unbound-ru-light-520.png` (nested child),
  `004-unbound-missing-mapping-ru-light-520.png`, and EN/dark normal plus RU/light
  narrow settings in that directory.

Header controls are separate, titles wrap, warning contrast/focus uses host tokens,
and long RU explanations fit the native modal without covering footer actions.
Narrow boards intentionally use horizontal board scrolling and internal card
lists; partial edge cards in a scrolled list are not card clipping defects.
Physical mobile, exact minimum 1.10.1 and actual Timekeep integration controls with
the new badge remain unverified; integration coexistence has component regression
coverage, not a new working-vault Timekeep acceptance claim.

### Dev hand-off

Installed the candidate for hands-on US2 review while Obsidian was closed.
Vault-layout check passed; all three runtime artifact hashes match both final
native host candidates. Only `main.js` and `styles.css` changed, all other 153
vault files (including settings, notes and Bases) unchanged. Private backup and
installation record:
`tmp/004-us2-dev-install-20261201T102614Z/installation.json`.
No r-vision update, working-app launch, Jira mutation, commit, push or merge.
Engineering checks T020–T028 are complete; the maintainer's manual review is next.
The third scenario/automation remains unstarted.

### US2 review refinements

The maintainer requested: menu chrome in Card layout preview, both Unlisted notes
and Show unbound Jira notes under Board appearance, and the warning directly below
the card menu. The shared renderer now uses a vertical action rail; diagnostics
stay independent. The preview reuses that renderer with a no-op menu callback and
remains inert/non-writing. `SettingsEditor` offers one view-only appearance slot;
the modal still owns both root-level saved values, with no schema migration.

Test-first regressions cover preview menu/inertness and menu→badge DOM ordering.
Native checks additionally verify vertical button geometry, the controls' actual
appearance-section ownership, preview menu visibility, unchanged Apply/restart
behavior and hidden/unlisted policy persistence. The first minimum-host attempt
caught real horizontal overflow in the newly nested long RU select. Existing
responsive Setting rules were extended to direct Board appearance rows in
`src/styles/kanban/settings.css`, rather than introducing a second form style.
The failed run left RU active and invalidated the following English-only local
drag harness; neither failure is accepted evidence.

Final refinement checks: **1147/1147** offline tests, build, scoped ESLint and
`git diff --check` pass. Native 1.15.1/Minimal:
`tmp/004-us2-review-1151-02` — **22/22** (indicator + native settings journey);
1.10.3/default: `tmp/004-us2-review-1103-02` — **17/17** (indicator + local drag).
Personally inspected fresh screenshots after the final CSS edit: RU/light/520
settings and board plus EN/dark/1440 layout preview in the 1.10.3 directory;
RU/light/520 layout preview, EN/dark/1440 settings and RU/dark/1440 board in the
1.15.1 directory. Preview menu is visible, menu/badge are vertically aligned,
and moved settings wrap without horizontal overflow.

Installed byte-identical tested artifacts into closed `dev`: only `main.js` and
`styles.css` changed, all other 153 vault files unchanged. Layout check passed;
private backup and hashes:
`tmp/004-us2-review-dev-install-20261201T104312Z/installation.json`.
No settings/notes edits, app launch, live Jira mutations or r-vision deployment.
Ready for manual review of the three refinements; automation remains unstarted.

## Third scenario — first complete folder-automation slice

The maintainer accepted US2 including its refinements and authorized US3.
The current review point is T045, not acceptance of the full automation catalogue.

### Implemented representative flow

- Plugin-owned registered checks run independently of boards. Settings create
  disabled folder rules with one saved five-field cron, enabled/catch-up flags,
  three future local-zone dates and durable attempt/full-success/result details.
  Draft validation does not replace the saved rule.
- One folder snapshot, captured exact account/file identities, serial full GETs
  and existing strict projection/ownership writer. No note creation, Jira issue
  mutation, opening tabs, stealing focus or per-note Notice.
- A known matching full-content baseline permits a guarded update. Without one,
  only equal-projection read-only bootstrap can establish evidence; differing
  projection or any local drift skips. Open source editors, pending/outdated/
  creation records, changed roles/scope/rule and unavailable hashes block writes.
  Stateful converters are rechecked: the second evaluation cannot turn no-proof
  bootstrap into a write.
- Shared baseline key/contract and commit pipeline preserve explicit board repair
  and incremental refresh. The existing baseline store/schema remains the only
  store. Ordinary writer phases/feedback remain unchanged; optional evidence
  requires a complete operation-local receipt, expected intermediate bytes and
  exact final readback. Partial responses, swallowed converter failures and
  intervening edits never seed by using a late snapshot.
- New calendar dependency is only exact `croner@11.0.1`; package/lock diff adds
  that one dependency. Evaluators are paused/unnamed and stopped after use.
  Public grammar, DOM/DOW OR, impossible dates, gap filtering and repeated civil
  minute suppression are shared by runtime and preview.
- Claims persist before I/O, with next future slot and attempt identity. Startup/
  inactivity >=90s uses one-or-none catch-up; regular 30/45/60s checks do not lose
  due work with catch-up disabled. Interrupted attempts do not replay. Shared
  account cooldowns already fail closed, but their full fault matrix is later.

### Checks and actual native evidence

- Final full offline: **1242/1242**, **104 files**. Build and scoped new-module
  ESLint pass; shared legacy API/mapper files still have existing `any` warnings,
  not a claim of clean whole-repository lint. Locale structure/used keys pass.
- Real calendar tests: **27/27** in Europe/Berlin, America/New_York and UTC.
  Frozen lockfile install and dependency listing pass. Existing builtin-provenance/
  CDP Node regressions: **2/2**.
- Final first-slice native 1.15.1/Minimal:
  `tmp/004-auto-first-1151-04` — **3/3** aggregate assertions.
  Native 1.10.3/default: `tmp/004-auto-first-1103-03` — **3/3**.
  Both use real minute boundaries, real production GET/mapper/write/readback,
  closed Bases leaves and actual physical restart, not injected time/services.
  The first minute verifies no-op bytes + mtime and evidence; the next minute
  verifies remote summary update, unchanged local note/body/focus, no Notice or
  Jira mutation. Native section collapse/expand also uses physical Enter.
  Preview is checked to exclude an already consumed slot while settings stay open.
- Existing ordinary import/JQL and explicit status/full/incremental refresh:
  **5 + 12 passed per host** in `tmp/004-auto-regression-1151-01` and
  `tmp/004-auto-regression-1103-01`. The following import suite initially failed
  because the ordinary fixture intentionally left filename template `{summary}`.
  Its setup now explicitly restores the default template it asserts, rather than
  weakening filename assertions. Isolated import reruns:
  `tmp/004-auto-import-regression-1151-01` and
  `tmp/004-auto-import-regression-1103-01` — **7/7 each**.
- A previous combined run used 1800ms fixture latency to make progress observable;
  that exceeded the unchanged 15s CDP deadline for an unrelated 12-note refresh.
  The regression suites passed with their standard 300ms profile. Deadlines and
  assertions were not relaxed.

### Visual findings and scope limits

Personally inspected byte-current 1.15.1 progress, invalid cron and RU/dark/1440
settings plus 1.10.3 RU/light/520 result/footer in the final directories above.
The narrow Add button originally exceeded its own width; native button labels
now wrap. Preview originally retained an expired date while settings stayed open;
the component-owned status refresh now updates the same draft's preview too.
Settings use the host's vertical scroll region and standard collapsible/Setting
rows. At 520px the host's persistent sidebar leaves a very narrow settings pane;
controls/results wrap rather than hiding or overlapping actions.

The broad native cancellation/restart/rate-limit matrix, old-store compatibility
matrix and 1000-note/20-rule workload remain T046–T051. Basic safety implementations/
unit checks are not a claim that those later acceptance gates passed. US4's simple
schedule editor is unstarted. Exact minimum host and physical mobile remain
unverified. Nonstandard/ambiguous key/status roles conservatively skip; restricted
or unproven batch responses and unverifiable host serialization do not seed
ordinary receipts. Existing unsupported provenance shapes also remain safe skips.
No live Jira test, commit, push, merge or working-app launch was performed.

### T045 hand-off

The same byte-current 1.15.1 candidate passed again in
`tmp/004-auto-first-1151-05` (**3/3**) after the screenshot harness was corrected
to scroll the empty section into view and await actual paint. Personally
inspected `004-automation-empty.png`, `004-automation-status-en-light-1440.png`
and `004-automation-status-ru-dark-520.png` there, in addition to the invalid/
progress/RU-dark-normal and 1.10.3 screenshots listed above. The initial empty
capture had shown only its header at the viewport edge; it was not accepted as
evidence of the empty body.

Closed-dev layout/process checks passed. Installed exact runtime bytes matching
both final native hosts, with a private backup; only `main.js`/`styles.css`
changed, all other **153 files** unchanged:
`tmp/004-us3-first-dev-install-20261201T115945Z/installation.json`.
No rule, connection, note or Base was added/modified in the working vault.
T029–T045 engineering checks are complete; stop at manual review of this first
working background slice. T046–T051, US4 and the retained US1 gaps remain open.
The user-authored `specs/005-mapping-authoring/` concept and the independent edit
to `specs/001-kanban-board/spec.md` were preserved; no commit was made.

### Maintainer rejection of first US3 settings candidate

The maintainer did **not** accept this slice. Native assertions and the recorded
screenshots did not establish satisfactory UX: Folder omitted the existing
suggest, three dates were one unreadable line, Save/Remove visually separated
statistics from their rule, section help was too small, and saved/draft states
were not clearly distinguished. The maintainer requests noticeable descriptions
in the other major sections as well and defers functional review until the US4
normal editor exists. No new runtime or working-vault change was made during this
review. The reuse map/contract now record concrete existing owners; save/apply
interaction remains a design decision rather than an implicit autosave change.

### Approved variant A — revised settings and ordinary schedule editor

The maintainer approved a compact saved-rule list and native Apply/Cancel modal.
The source now separates saved folder/schedule/history from experimental drafts.
Enabled is immediate; edits are revision-guarded. New rules persist configured and
disabled in one save only on Apply; Cancel does not add a root-folder placeholder.
The modal reuses FolderSuggest, native controls, inspector bounded-scroll/footer
and localized ConfirmModal labels. All eight major sections use the shared
CollapsibleSection description owner.

The ordinary editor offers minutes/hours/days/weekdays/months, interval/time,
weekday selection and month day. Only cron is persisted. Simple→cron→simple is
exact, while complex cron requires explicit replacement. Calendar-reset help
explains that steps are not elapsed timers; three future dates are vertical with
one timezone. Invalid drafts cannot replace saved rules.

Engineering checks: full offline **1274/1274** in **106 files**; build, scoped
automation/settings ESLint, locale validation and Node regressions **2/2** pass.
Calendar/projection suites pass **48/48** each in Berlin/New York/UTC. Existing
ordinary/status/import native evidence remains applicable to unchanged writers.

Initial revised native suites passed **8/8 per host** in
`tmp/004-schedule-A-1151-02` and `tmp/004-schedule-A-1103-01`. An expanded check
then added day-31, DOM/DOW explanation, actual device-zone override and keyboard/
bottom-scroll captures. Early expanded failures were test assumptions, not accepted
evidence: modern native ToggleComponent keeps keyboard state in `is-enabled`,
not `input.checked`; the old host focuses its input, the new host its label.
A temporary nested-label experiment was reverted. Accessible names now cover both
native focus targets. Initial disk reads now await the settings-save queue to
avoid reading startup's temporarily truncated JSON.

Final expanded editor suite: **6/6 each**, 1.15.1/Minimal in
`tmp/004-schedule-A-1151-10`, 1.10.3/default in `tmp/004-schedule-A-1103-05`.
Includes day-31 skips, DOM/DOW OR text, device-zone changes without persistence,
native keyboard toggle via the host's actual focus target, and all 8 locale/theme/
width combinations with bottom-scroll captures. Combined editor/background was
**9/9** in `tmp/004-schedule-A-1151-09` before the accessible-name-only final edit;
the unchanged background flow also passed **3/3** in
`tmp/004-schedule-A-1103-03`. No clock/service replacement was used.

Personally inspected all section/list/modal contact sheets from the first passing
redesign runs; after the last accessible-name edit inspected fresh captures:
`004-schedule-keyboard-en-dark-1440.png`, `004-schedule-bottom-en-light-520.png`,
`004-schedule-list-ru-light-1440.png`, `004-sections-en-dark-1440.png` in the
final 1.15.1 directory; `004-schedule-bottom-ru-light-520.png`,
`004-schedule-modal-ru-dark-1440.png`, `004-schedule-complex-replacement.png`,
`004-sections-ru-light-520.png` in the final 1.10.3 directory. Descriptions remain
readable, saved history belongs to its rule, narrow modal content scrolls with
footer actions retained, and date/weekday wrapping does not overlap controls.
The host's desktop settings sidebar still occupies space at 520px; this is not
a physical-mobile acceptance claim.

Installed exact bytes matching both final native host payloads into closed dev:
only `main.js`/`styles.css` changed, all other **153 files** unchanged.
Layout and closed-process checks passed; private backup/hashes:
`tmp/004-schedule-A-dev-install-20261201T142719Z/installation.json`.
No settings/notes/Bases edits, working-app launch, r-vision update or live Jira.
T045 remains a maintainer review, not full feature acceptance.
The full T046–T051 safety/fault/workload matrix and retained US1 gaps remain open.
No mapping-authoring pattern has been added to the user's 005 concept yet.

### Targeted maintainer refinements

The maintainer finds the revised design substantially better and requested:
balanced vertical padding inside the saved-rule heading, breathing room between
modal scroll content and its header/footer, and a short visible result summary.
The time picker was confirmed as native `input type="time"` and left unchanged.

Changes are scoped to automation: shared settings CSS sets equal heading padding
and 12px inset inside its inspector list; unrelated inspector dialogs are not
modified. The saved card now shows the existing localized `automation.result`
paragraph (updated/current/skipped/failed/unprocessed) without a click. Only actual
problem details remain expandable; never-run rules retain the no-runs message.
This follows the inline summary pattern in `StatusRefreshModal`, without another
modal, renderer, persistence format or notification mechanism.

New component regressions cover always-visible counts, partial→successful result
updates, optional problem details and absent first-run statistics. Native suites
now check balanced padding/insets and the production result's visible counters.
Verification and safe dev deployment completed as recorded below.

Refinement checks: build/scoped ESLint and `git diff --check` pass. Full offline
suite: **1277/1277 / 107 files** with `--maxWorkers=4`. The initial default-
concurrency run hit the existing 5s 1000-entry baseline test deadline while both
Electron hosts were starting; no assertions or deadlines were changed.
Both combined native suites passed **9/9**:
`tmp/004-schedule-refine-1151-01` and `tmp/004-schedule-refine-1103-01`.
Personally inspected the fresh normal EN/dark heading/modal, RU/dark normal
modal, RU/light narrow modal bottom, and EN/RU normal completed-result captures.
The visible production summary correctly shows the last run's one updated note.
Additional capture-only reruns of the unchanged runtime pass **3/3 per host**:
`tmp/004-schedule-refine-1151-02` / `tmp/004-schedule-refine-1103-02`.
Personally inspected `004-automation-counts-ru-dark-520.png` and
`004-automation-counts-en-dark-1440.png` in the former, plus
`004-automation-counts-en-light-520.png` and
`004-automation-counts-ru-light-1440.png` in the latter. The complete visible
summary wraps within the saved rule, including long Russian copy, without
covering controls. Header insets are balanced; modal footer remains separate
from the padded scroll content.

Installed byte-identical tested artifacts into closed dev; only `main.js` and
`styles.css` changed, all other **153 files** unchanged, with private backup:
`tmp/004-schedule-refine-dev-install-20261201T164146Z/installation.json`.
No working settings/notes edits, app launch, live Jira or publication. Next is
maintainer review of these targeted refinements; full safety/DST/workload gates
remain open as recorded above.

## Live Jira v2 sample requested by maintainer — 2026-12-02

The maintainer requested 150 real tasks in dev and explicitly authorized pausing
the existing hourly Kanban rule for this preparation/run, then restoring it.
Only Jira reads/searches are authorized. The native workflow keeps private data
and screenshots in `tmp/004-live-large-20261202/`, outside tracked documentation.
Original settings are backed up privately; existing Markdown/Base hashes are
checked after the owned test host closes.

Connectivity/project counts succeeded. The selected 150 RVIS keys exclude existing
dev notes. An initial helper-load attempt made no changes; Node's global require
cannot access Obsidian's plugin-loader-only module. The actual JQL batch command
then fetched the explicit allowlist but created zero notes, rejecting all with
`issue-response-scope-mismatch`. The returned self URL has the correct configured
origin/API prefix but a numeric issue ID; the ordinary response check incorrectly
uses the note resolver, which requires the textual key in that URL.

After the maintainer closed the owned window and authorized restart, recovery
switched to actual board-import controls, verifying each persisted binding.
The first native import succeeded. Its real mapped `self` is numeric, so the
automatic resolver's treatment of that provenance must be checked and reported
honestly; no response rewriting, scope fallback or guard removal is allowed.
This live sample does not close the remaining full fault/DST/workload gates.

### Completed dataset and actual scheduled outcome

- Imported **150/150** through actual board-import controls, with **150 unique
  durable board bindings**. In dev:
  `Jira v2 automation review 2026-12-02/150 Jira v2 tasks.base`.
  Views: native table **150 задач Jira v2** and **Карточки Jira v2** grouped by
  the real mapped statuses. Both were opened and personally inspected in the
  real dev theme; screenshots remain private in the scratch directory.
- Actual scheduled rule for its `Issues` folder finished **partial**:
  discovered 150, skipped **150**, updated/current/failed/unprocessed **0**,
  all problems `conflicting-provenance`. It finished in **0.22s**, because
  ownership resolution rejected the numeric self before the pull. This is
  **not** successful 150-request refresh or a throughput/performance claim.
- Inspected actual summary and expanded 150-problem details in
  `tmp/004-live-large-20261202/150-automatic-result-private.png` and
  `tmp/004-live-large-20261202/150-automatic-details-private.png`.
  The working vault uses a separate settings window: use the native plugin
  setting tab's owner document/CDP target, not a main-document-only selector.
  Final native table capture:
  `tmp/004-live-large-20261202/150-final-table-private.png`.
- The sample rule is **disabled**; its real attempt/result remains saved for
  maintainer inspection. The original rule records, active connection, global
  import folder/template, fetch settings and remembered import choice were
  restored. All pre-existing Markdown/Base byte hashes are unchanged.
  Private original settings backup pointer/preservation evidence:
  `tmp/004-live-large-20261202/handoff.json`; actual run:
  `tmp/004-live-large-20261202/run.json`.
- No Jira issue mutations, source/runtime change, r-vision operation, commit or
  publication. The remaining blocker is proper numeric REST identity handling
  across ordinary response validation and automatic note provenance, preserving
  exact account/base/key proof. Do not rewrite responses/notes or weaken guards
  merely to produce a green sample.

### 2026-12-02 — identity refactor and compact result details

- Shared owner `src/tools/jiraIssueIdentity.ts` separates note/base evidence from
  response identity: numeric REST v2/v3 self must match response string ID;
  structured response key/requested key and exact base remain checked. Note
  resolution still guards stamped account, duplicate accounts, key/path reuse
  and conflicting canonical self. Ordinary writer, key command, board import,
  explicit and automatic pull reuse the response validator. No payload rewriting.
- Full offline suite: **1305/1305, 108 files** after the legacy decorated-note-link
  and case-insensitive requested-key/URL-scheme regressions. Build and scoped
  source ESLint pass.
  The fake-server-only fixture extension separately passed **6/6** after that
  suite. `E2E_JIRA_NUMERIC_SELF=1` opts native GET/search into numeric IDs.
- Native numeric ordinary/JQL import: **5/5** on 1.15.1 in
  `tmp/004-numeric-ordinary-1151-01/e2e-report.json`. Covered two servers with the
  same key, selection change during batch, note/body preservation, rename/rebuild/
  restart and no Jira mutation. The updated fixture note contains numeric self.
- Folder refresh Add now shares a plain description/action row, rather than a
  separate empty native Setting strip. Native Details remain collapsible; a
  compact native search filters displayed paths/reasons. The focusable selectable
  list alone is bounded to 18rem/45vh, scrolls independently and retains omitted
  problem caveats and no-match feedback.
- Native UI: **8/8** EN/RU × dark/light × 1440/520 on 1.15.1 after the last CSS
  adjustment, `tmp/004-details-review-1151-04/e2e-report.json`. Personally inspected
  fresh intro/all/filtered/empty captures across those variants. At 520 the host
  settings sidebar leaves very little width; Add wraps safely onto two lines and
  long paths/reasons wrap without horizontal clipping. Search/reset, selectable
  text and scroll/focus were checked on a **synthetic** 150-problem UI fixture;
  those screenshots are not real-run acceptance.
- Existing schedule modal regression passed **6/6** in
  `tmp/004-details-review-1151-01/e2e-report.json`; that combined report also retains
  an initial failed new-suite setup (wrong store.add argument order), subsequently
  corrected. The server restart interrupted the first numeric automatic test.
  The second attempt exposed a fixture assumption (keyed self in the seeded note
  differs from the numeric response) and a too-short progress window. Seeded notes
  now use the fixture API's actual self. Scheduled regression passed **3/3** in
  `tmp/004-numeric-auto-1151-03`: real timer/no-op seed, subsequent guarded mapped
  update and persistence through physical restart. Two-second fixture latency
  makes its one-second UI progress sampler observable; this is not a latency or
  throughput claim. Final compatibility delta additionally preserves decorated
  legacy note links without permitting query/fragment in response self.
- Real dev's retained 150-skipped attempt remains **pre-fix**. No reclassification,
  reimport or new live Jira operations have been performed during this refactor.
- Final legacy-link-compatible runtime passed **19/19** combined native numeric
  ordinary/JQL, schedule editor and Details checks in
  `tmp/004-final-identity-ui-1151-01/e2e-report.json`; normal/narrow screenshots were
  spot-inspected again. Earlier full UI matrix evidence remains valid for the
  unchanged UI. Decorated note links retain compatibility while response self
  remains strict. Exact-byte scheduled rerun/deployment record follows.
- Final compatibility review also preserves lowercase key lookup/uppercase HTTP
  schemes in response validation. This does not relax exact note/stamp keys,
  numeric ID equality or account/base guards. The final affected native rerun is
  `tmp/004-identity-final-1151-02` (ordinary import plus actual scheduled pull);
  unchanged UI acceptance is reused rather than rerunning unrelated visuals.

Final outcome: **8/8** in `tmp/004-identity-final-1151-02/e2e-report.json`
(numeric ordinary/JQL import and actual scheduled no-op/update/restart).
Installed its exact tested runtime into closed **dev**, changing only `main.js`
and `styles.css`; all other **305 files** are byte-identical, including settings,
rules/history, notes and Bases. Private backup pointer and hashes:
`tmp/004-identity-details-dev-install-20261202T102735Z/installation.json`.
No app launch, real Jira operation, r-vision update, commit or publication.
The maintainer can review the new panel and optionally enable the retained sample
rule; successful post-fix refresh of the real 150-task dataset is still unverified.

### 2026-12-02 — T046–T049 background safety

The accepted panel is unchanged. Extend the existing scoped request/auth
predicate, shared cooldown store and guarded pull; no second queue, limiter or
baseline schema.

Fixed red regressions:

- Cancellation before session login now prevents that request; a login response
  received after cancellation cannot publish its cookie or dispatch the issue GET.
- The account deadline is rechecked at physical dispatch, after async hashing/
  authentication, not only when the folder target is selected.
- All folder-runner wrappers respect the shared uncertain-save dispatch latch.
- Malformed Retry-After cannot erase a known 429. The total shared parser
  `src/api/retryAfter.ts` rejects ambiguous headers, invalid types, rolled calendar
  dates and expired/unbounded values; the runner persists the 60s fallback.
- Login 429 retains typed status/deadline instead of being reduced to a generic
  auth error. Terminal bearer 401 is not hidden by an editor opened during GET.
- Unknown pending/outdated journals yield a typed skip and are preserved.

Offline: **1338/1338 in 110 files**, build passes; scoped source ESLint has zero
errors and seven pre-existing legacy `any` warnings. Node CDP/provenance checks:
**3/3**. Scheduler cases include 20 serial durable claims, busy manual operation,
queued edit/delete/disable, long runs, uncertain completion saves, zone/backward
clock changes and no false last-full-success advancement. Actual plugin load/
save tests preserve absent/opaque automation and future journals/baselines.

Native, on **each actual 1.15.1 and 1.10.3**:

| Checks | 1.15.1 | 1.10.3 |
| --- | --- | --- |
| Safety, 15/15 | `tmp/004-safety-1151-04` | `tmp/004-safety-real-1103-01` |
| Ordinary/JQL import + move regression, 48/48 | `tmp/004-safety-regression-1151-01` | `tmp/004-safety-regression-real-1103-01` |
| Status/full/incremental refresh, 12/12 | `tmp/004-safety-refresh-1151-01` | `tmp/004-safety-refresh-real-1103-01` |
| Real minute-boundary automatic pull, 3/3 | `tmp/004-safety-minute-1151-01` | `tmp/004-safety-minute-real-1103-01` |

Safety covers login/GET rate limiting, same-account rules versus another account,
pause across physical restart and delete/recreate, late edits/editors/disable/
delete, incomplete ordinary receipts, pending/ambiguous/key-only exclusions,
catch-up on/off at startup, focus without inactivity, interrupted persisted
claims and future automation preservation. It invokes production entry points
with real files and loopback HTTP. Overdue/unfinished claim fixtures are explicit;
they do not replace the clock/evaluator/runner or stand in for the already
separate real-minute-boundary test. No workload/DST/real-server acceptance inferred.

Host pitfall: initial nominal `1103` reports actually show **1.12.7**; they are
not 1.10.3 evidence. A newer launcher ignores an older ASAR. The helper now checks
the requested IPC version before capture and after every reload/restart, and
`run-board.sh` derives the expected version from a requested ASAR. Actual 1.10.3
reruns use its separate official Linux binary. Official archive SHA-256:
`cc8f021211ede952067e1e248f863175fc493c969fee684c567338e5399aa08d`.
Final host snapshots were personally inspected; no product UI/style edits.

Deployment **blocked, not installed**: exact tested bundle/style/manifest hashes
and report versions passed the installer, but the user's Obsidian is open. It
stopped before any backup/copy; notes/settings/rules were not changed by this
work. Record: `tmp/004-safety-deployment.json`. Resume
`python3 tmp/004-safety-install.py` after working Obsidian closes, without another
deployment-permission request. No real Jira operation, r-vision update, commit,
push or publication. T050 workload, T051/full acceptance, native DST and retained
US1 gaps remain open.

Deployment follow-up: the maintainer closed Obsidian and approved installation.
Rechecked vault layout, all eight native reports/actual host versions and exact
runtime hashes, then installed into closed **dev**. Only plugin `main.js` changed;
all other **306 files**, including notes/settings, are byte-identical. Private
backup and hashes: `tmp/004-safety-dev-install-20261202T123852Z/installation.json`.
The preceding deployment blocker is resolved; no app launch, r-vision update or
live Jira operation was performed.

### 2026-12-02 — US1 remaining import hardening (complete)

Reuse: shared scoped coordinator/opaque import lease, ordinary materializer/cache
owner, exact-note binding helper, native three-panel shell and surface snapshot.
No second queue, baseline store, form or notification system.

- Reproduced and fixed hidden post-create failure: a failed receipt read used to
  report blocked despite an already created note. Capture the file/content through
  an operation-local callback immediately after create; report actionable partial.
- Recheck exact object/path/ctime and full committed bytes before stamp/binding.
  Preserve user edits, renamed/replaced files and failed-save artifacts without
  deleting or rolling back. Retry finds existing/ambiguous evidence rather than
  silently suffixing another file.
- Revalidate template identity/bytes after projection and before create.
  Red→green alias-key tests additionally reject custom mapping that changes the
  canonical key even when the board uses another key property.
- Reuse dispatch guards through auth/GET and modal opening generations through
  close/reopen and awaited open-note navigation. Sending freezes mode/submit.
- Observe visibility only after releasing the issue lease (at most one second).
  Confirmed-but-hidden imports retain binding and actual status; native EN/RU
  Notice explains filters/status columns and retains explicit Open note.

Offline: **1374/1374 in 111 files** (`tmp/004-us1-final-unit.log`), targeted
import/materialization/concurrency/ordinary/creation/evidence **83/83 in 8 files**.
Production build/typecheck, full ESLint, locale validation, CDP and builtin
provenance regressions pass. Native fixtures use numeric response self IDs and actual
loopback HTTP; fault/barrier injection wraps original vault/save operations.

Completed native reports for the final runtime:

| Actual host | Evidence | Checks |
| --- | --- | --- |
| 1.15.1 / Minimal | `tmp/004-us1-complete-1151-05/e2e-report.json` | 50/50: import 25, ordinary/JQL 5, local 8, Jira-create/recovery 9, review-create 3 |
| 1.10.3 / default | `tmp/004-us1-final-real-1103-01/e2e-report.json` | 25/25 import |
| 1.15.1 / Minimal | `tmp/004-us1-final-1151-02/e2e-report.json` | 27/27 import including collision/corrected-name and ambiguous duplicates |
| 1.10.3 / default | `tmp/004-us1-final-real-1103-03/e2e-report.json` | 52/52: expanded import 27 plus ordinary/local/Jira-create/recovery 25 |

Both cover B memory/restart/cancel, manual A/global switch, retained panel drafts,
outside-folder existing note, read/stamp/bind/edit failures and restart/retry,
template drift, both orders versus actual ordinary and JQL commands, busy failure
counts, scoped stamps/bindings, close/reopen, stale origin/account, absent
connections and hidden results without import mutations.

Personally inspected fresh normal/narrow EN/RU light/dark form, partial and
hidden-result captures from these reports. Inline recovery wraps and both footer
actions remain reachable at 520px; Notice is above the native overlay without
obscuring the form controls. Existing default/Minimal visual language is retained.
An earlier retry's still-live Notice can appear above a later partial fixture;
the current actionable state is the inline message.

Older combined attempt `tmp/004-us1-final-real-1103-02` passed all 25 regression
checks but import setup raced layout restoration after reload (`openLinkText`
with an unparented active leaf). The fixture now waits for native layout readiness
before navigation; final combined rerun is `tmp/004-us1-final-real-1103-03`.
The clean final older-host rerun passed **52/52**, resolving the fixture blocker.
All T007/T011/T015–T019 gates are complete. Verified source/runtime hash:
`ab6ac7ef4bb05bae72405bb7615efc999a7fa138f581118153c04513df456ffa`.
Installed into closed dev after vault-layout and artifact/version checks:
only `main.js` changed, all other **306 files** byte-identical.
Record/private backup pointer:
`tmp/004-us1-dev-install-20261202T145609Z/installation.json`.
No working Jira call, reimport of the retained real dataset, settings/history
modification, r-vision update, app launch, commit, push or publication.
The authorized US1 block ends here; T051/T061 and cross-story acceptance remain.

### 2026-12-02 — T050 workload bounds

Reuse: existing scheduler, folder runner, policy constants, native runner and
move fixtures; no new queue/limiter, baseline schema, UI or dependency.

Initial workload tests exceeded the 30s component guard because every active
predicate revalidated all cron expressions with fresh calendar calculations.
The existing store now reuses at most 100 successful **fixed-epoch UTC cron**
validations; the existing adapter reuses at most 8 **explicit-zone formatters**.
No rule/state/evidence/permission is cached. State is still validated on every
read, output is cloned and serialized mutations revalidate. Regression tests
reject in-place invalid cron/state after a warm cache.

New `tests/__tests__/automation/automationPerformance.test.ts`: **6/6**.
The overlapping case scans 1000 notes through each of 20 rules (20,000 target
visits), observes one runner at a time, 40 durable claim/result saves, and no
file reads/enumeration/saves on idle ticks. Separate tests check the actual
10,000-target limit with 3 explicitly unprocessed targets, 200 persisted details
plus 800 omitted problems, and cancellation after 20 scan/pull operations.
Pull results are mocked **only for these component bounds tests**.

Full offline suite: **1344/1344, 111 files**; automation subset **166/166,
11 files**. Build/typecheck and scoped source ESLint pass. Evaluator/projection
tests pass **48/48 per TZ=Europe/Berlin, America/New_York, UTC**.

Native opt-in workload uses the production scheduler/pull and actual files/HTTP,
not the component mock. It seeds **1000 stamped Jira notes, 20 disjoint 50-note
rules**, then waits for real minute-boundary ticks. Command:
`E2E_AUTOMATION_LOAD=1 JIRA_LATENCY_MS=5 ... bash tests/e2e/run-board.sh --suite v2-folder-automation`.
Use an explicit matching host binary/ASAR and `OBSIDIAN_EXPECTED_VERSION`.

| Actual host | Report directory | Issue GETs | Claim delay | Largest renderer heartbeat gap |
| --- | --- | --- | --- | --- |
| 1.15.1 | `tmp/004-workload-1151-01` | 1000 | 7348ms | 240.6ms |
| 1.10.3 | `tmp/004-workload-real-1103-01` | 1000 | 12875ms | 1257.1ms |

Both passed: 1000 unique reads, all notes current, unchanged bytes/mtimes,
no Jira mutation, board opening, focus change or per-note Notice. Last rule
completed ~24.9s after claim (queue-inclusive). The heartbeat probe ran every
50ms with a <2s responsiveness guard; isolated hosts ran concurrently.
Per-rule counts/timing are in `004-automation-workload.json` beside each report.
The 10,000 limit is component-tested, **not** a claim of 10,000 native HTTP reads.
No product UI changed; retained accepted visual evidence remains applicable.

Exact-bundle safety passed **15/15 per actual host**:
`tmp/004-workload-safety-1151-01`,
`tmp/004-workload-safety-real-1103-01`.
Editor regressions passed **6/6 per host** in
`tmp/004-workload-editor-1151-01` and
`tmp/004-workload-editor-real-1103-01`. Personally inspected unchanged normal
EN/dark and narrow RU/light modal screenshots from those fresh runs; earlier
accepted full UI matrix remains applicable. Real-minute reruns passed **3/3 per
host** in `tmp/004-workload-minute-1151-01` and
`tmp/004-workload-minute-real-1103-01`: no-op bootstrap, positive mapped update,
preserved local body/other notes/focus and history across physical restart.
Node CDP/provenance checks also passed **3/3**.
The first combined regression attempt in
`tmp/004-workload-regression-{1151,real-1103}-01` passed the 3 real-minute checks
and first 4 editor checks, then exposed a fixture-composition issue: the editor
expects exactly one rule after Apply, but the prior suite retains its rule.
These failed reports are **not** accepted evidence. Rerun each suite in a fresh
profile without changing its assertions. Resolve combined/all-suite isolation
at the broader T067 gate; do not treat this as a product calendar failure.
The real 150-task dev dataset/history is untouched; no working Jira request,
commit, remote write or publication. Native DST/T059 and broad acceptance remain
separate.

T050 completed; verified actual IPC versions and exact runtime hashes against all
eight successful native profiles, rechecked vault layout and that Obsidian was
closed. Installed **only plugin `main.js` into dev**, retaining a private backup;
all other **306 files** including notes/settings are byte-identical. Record:
`tmp/004-workload-dev-install-20261202T125835Z/installation.json`.
No app launch, r-vision update, working Jira operation or publication. This does
not close T051, native DST/T059, retained US1 gaps or final cross-story acceptance.

### 2026-12-02 — T059 DST and device-zone acceptance

**24/24 native assertions**, actual Obsidian **1.15.1 and 1.10.3**, four fresh
profiles per host:

| Fixture | Transition | Required result |
| --- | --- | --- |
| `berlin-gap` | 2027-03-28, daily 02:30 | Next date March 29; no shifted 03:00 run/GET |
| `ny-gap` | 2027-03-14, daily 02:30 | Next date March 15; no shifted 03:00 run/GET |
| `berlin-fold` | 2027-10-31, every 15 minutes | 02:30, 02:45, then 03:00; repeated civil hour sends no GET |
| `ny-fold` | 2027-11-07, every 15 minutes | 01:30, 01:45, then 02:00; repeated civil hour sends no GET |

Each case exercises the actual native modal preview, persists/enables its rule,
drives the production runtime, reads its stored cursor/history and observes real
loopback HTTP. Fall cases make exactly **three** GETs across the accepted slots
and none in the repeated hour; spring cases make **zero**. Note bytes/mtimes
remain unchanged and no issue mutation occurs. Changing the device zone to UTC
rebases future work without catch-up/GET, preserves history, and updates the saved
rule's displayed zone/first date to match its persisted future cursor.

Reports and calendar JSON:
`tmp/004-dst-final-{berlin-gap,berlin-fold,ny-gap,ny-fold}-{1151,real-1103}-02`.
Each directory contains `e2e-report.json`, `004-dst-calendar.json`, preview and
rebase captures. Spring/fall preview screenshots were personally inspected.
Additional reruns `tmp/004-dst-final-berlin-fold-1151-03` and
`tmp/004-dst-final-ny-gap-real-1103-03` passed 3/3 each and captured the UTC-rebased
card scrolled into view; both fresh captures were personally inspected.
Actual IPC versions and all runtime artifact hashes were checked against root
and dev: `tmp/004-dst-verification.json`.

Time control is **CDP virtual time in the isolated renderer**, not changed OS
time, patched Date, a replaced evaluator/scheduler/runner or mocked HTTP.
This tests the real host/calendar code at the specified instants; it does not
claim a months-long physical clock run, actual OS suspend or mobile verification.
The unchanged production runtime retains T050's real-minute no-op/update/restart
evidence. Test harness pitfalls fixed without weakening assertions/timeouts:
`initialVirtualTime` uses seconds; screenshots and older Electron requestUrl IPC
need renderer task budgets while their actual operation is pending. A frame
budget before capture alone is racy and was replaced by the bounded task pump.
Failed exploratory profiles remain excluded from accepted evidence.

New process-isolated adapter checks compile the actual source with the existing
esbuild in fresh Node processes under UTC/Berlin/New York and assert exact 2027
UTC dates, including daily and interval folds. **51/51** calendar/projection
checks passed for each outer TZ; **1347/1347 tests in 111 files** passed in the
full suite. An earlier full-suite run concurrent with native startup/other TZ
processes timed out the existing 30s workload test; the clean full rerun passed
without changing its guard or assertions.

No product or UI changes were needed; no rebuild/reinstallation was necessary.
Dev already matches the exact tested T050 runtime. Working notes/settings,
original 150-task history, real Jira and r-vision were untouched. No app launch
in a working vault, commit, push or publication. T051/T061, remaining US1 and the
final cross-story gate stay open.
