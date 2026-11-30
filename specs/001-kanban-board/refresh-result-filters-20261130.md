# Refresh result discovery

## Reopened: actual 106-bound / 326-unbound case

Read-only aggregate inspection (no credentials/note text output) confirms 106
explicit bindings, 106 byte-matching baselines, and one current mapping contract.
Static Acorn inspection of earlier/current bundles proves builtin description and
comments function strings changed solely with minifier helper identifiers. Existing
`mappingFunctionIdentity` uses stable provenance for saved expressions but raw
`toString()` for builtins, so unrelated rebuilds invalidate the full contract.

Reuse that identity owner; register builtin function provenance in the default
mapping module without wrapping/changing mapping execution or saved expressions.
New build helper is justified: raw function strings cannot distinguish semantic
source changes from minifier naming changes. Build-time SHA-256 covers the canonical
mapping source plus both conversion helper modules, then keys by field/direction.
A small esbuild onLoad plugin injects the revision and watches helpers; unbundled
code conservatively retains raw-source behavior. No manual semantic version to forget.
Verify minified/unminified identities agree and semantic source changes change hashes.

Changed-only results mean actual note changes/problems: omit current outcomes and
ordinary `note-not-jira-bound` skips, while retaining failures and other bound-note
skips. Still establish missing/old baselines safely; no guessed baseline migration.
One compatibility revalidation may be required; unrelated later builds must not
repeat it. Existing journals are preserved and not re-signed.

**Reopened fix complete and installed:** 1105 offline tests, 2 Node regressions
(build provenance and CDP), 15/15 affected native per host on 1.10.3/default and
1.15.1/Minimal. Exact 432-result compatibility fixture (106 full-fetch current,
326 unbound skips) now produces zero changed-only rows/counters; full mode still
reports all outcomes. Production service/native tests retain request/readback guards.
Fresh EN/dark normal and RU/light narrow empty states personally inspected.
Full lint, fresh isolated locale validation, builds and formatting/diff checks pass.

Automatically installed exact tested `main.js` into closed dev/r-vision; all other
156/1038 vault files byte-identical. Record/private backups:
`tmp/changed-only-reopened-20261130/installation.json`; tested artifact/source hashes:
`runtime-manifest.json` there. Read-only live-vault inspection output only aggregate
counts/hash comparisons, never credentials or note bodies. No live Jira requests,
working-app restart, baseline/journal rewriting or publication.
Actual working-vault changed-only acceptance remains for the maintainer; one safe
compatibility baseline recheck can occur after this identity-format change.

Maintainer subsequently confirmed changed-only now behaves as intended and accepted
the working-vault result before requesting the final shallow documentation check.

## Follow-up: changed-only planning and spacing

Maintainer reports the changed-only operation still visually processes the whole
source and supplies screenshots of flush separator/content edges. Verified reuse:
`StatusRefreshModal.ts` still loops all targets and suppresses baseline-only outcomes
after each callback; `V2BoardSurface.ts` records activity even for unchanged checks.
`statusRefresh.ts` already owns guarded baseline/search validation. Extend this owner
with a read-only planning pass, then execute only targets that need a full fetch;
do not duplicate identity/mapping/pending checks in a new planner. Preserve first
fetches for missing baselines, local drift, metadata gaps and diagnostics.
Local aggregate inspection only (no note bodies or credentials): r-vision has 106
verified baseline entries, not proof that all 432 source notes may be skipped.

The modal will show a stable preparation phase, then progress over required fetches,
not all examined source notes. Keep planning failures/skips visible, except verified
unchanged checks; no Jira issue fetch or note projection in the planning pass.
Do not record successful unchanged checks as per-note activity. Reuse the existing
`IncrementalRefreshRun` for per-invocation shared contract-hash caching.
Fix separator breathing room in `src/styles/kanban/dialogs.css`, scoped to this
modal so first-child theme overrides cannot erase padding.
Verify final Minimal/default, EN/RU, light/dark and narrow screenshots; automatically
deploy exact tested artifacts if Obsidian is closed, otherwise report the blocker.

**Follow-up complete:** planning emits no issue fetch/projection; only required
targets enter synchronization. Contracts hash once per identical input/invocation;
unchanged checks no longer generate activity. Source/local checks remain mandatory,
and missing baselines still need a first full read. No unmeasured speedup claim.
Container spacing plus correctly scoped first-visible border rules fix both supplied
screenshots without a new style owner.

1104/1104 offline tests; 15/15 native per host on 1.10.3/default and
1.15.1/Minimal. Final screenshots personally inspected after the last CSS edit.
The 500-check/two-fetch UI case and actual guarded two-fetch service/native case
both show a synchronization total of two. Full lint, isolated builds/fresh locale
validation, CDP regression and diff/format checks pass.
Automatically installed exact tested `main.js` + `styles.css` into closed
dev/r-vision; all other 155/1037 vault files remain byte-identical. Private backups/
hashes: `tmp/refresh-planning-20261130/installation.json`; candidate:
`runtime-manifest.json` there. No working-app restart, live Jira, publication or
scheduled-refresh changes. No remaining blocker.

## Request / reuse decision

Maintainer sees three failed notes among ~500 refreshed notes and needs search and
outcome filtering in this and similar dialogs. Also show one running timer in the
documentation showcase.

Verified owners: `src/kanban/StatusRefreshModal.ts` serves both full board refresh and
status-only repair; reuse `inspectorLayout.ts`, native `Setting.addSearch/addDropdown`,
and `src/styles/kanban/dialogs.css` (already handles hidden rows and bounded scroll).
`BoardActivityModal.ts` already has search/result filters; `BoardDiagnosticsModal.ts`
already has search/cause filters; `HiddenNotesModal.ts` already has search. Do not
introduce a parallel form/filter system or add meaningless sync outcomes to forms.

Extend only the missing full/status result controls. Preserve newest-first rows,
scroll anchoring, close/stop semantics, all global counters and captured targets.
Transient modal filters affect presentation only, never requests, selected targets,
baselines, note writes or journals. Search path, captured key, localized outcome and
localized/raw reason (case-insensitive literal substring); combine with one outcome
filter. Counts refer to all completed results, shown count to the intersection.
Keep zero-result feedback and reachable controls/footer in EN/RU light/dark narrow.

Maintainer follow-up: verified status-only is still used by diagnostics and explicitly
chose to retain it. In changed-only mode, verified baseline/search matches must not
produce result rows or contribute to result counters. Mark only that service fast path;
do not hide genuine full-fetch `current` outcomes, failures, skipped/blocked notes or
local-drift refreshes. Progress tracks all checked targets independently. All-unchanged
runs explain that no note needed synchronization, without fabricating result rows.

## First scenario / review point

Offline real host: 500 refresh results with exactly three failures. Select Failed,
find one by key/path/reason, clear search, observe late results under an active filter,
and verify total counters/request scope remain unchanged. Exercise the shared
status-only path too. Present this working scenario for maintainer acceptance before
expanding scope. No live Jira or working-vault data edits.

## Checkpoint

Representative scenario is complete in the real isolated host: three failures among
500 are immediately filterable/searchable, including streaming and keyboard input;
changed-only baseline matches disappear from rows and counters. Shared status-only
repair remains available in diagnostics by explicit maintainer choice.

Full offline 1096/1096; affected native 15/15 per host, keyboard follow-up 3/3 per
host; builds/lint/locales/CDP checks pass. Final normal/narrow EN/RU light/dark
screenshots inspected. Started ATLAS-248's real timer and replaced both documentation
images after verifying saved running state and nonzero elapsed UI.
Evidence: `docs/testing/kanban-refresh-result-filters-20261130.md`.

Installed automatically under the standing dev/r-vision authorization after the
maintainer reminded the agent not to defer deployment. Confirmed no Obsidian process,
both vault layouts, source fingerprints and exact tested artifact hashes. Privately
backed up each plugin, replaced only `main.js`; all other 156/1038 vault files are
byte-identical. Evidence: `tmp/publication-docs-20261130/filter-installation.json`.
The root bundle is still the prior build; deployment used the byte-verified native
candidate, not an untested rebuild.

**Completion/review point:** both vaults can now use the controls on next opening.
No live Jira testing; existing r-vision failures are not diagnosed. No remaining
planned dialog expansion: Activity/diagnostics already have the relevant controls.
No scheduled-refresh changes. Future verified updates must install automatically
when the app is closed; if it is open, report the safeguard blocker, not a missing
authorization. No working-app restart or publication.
