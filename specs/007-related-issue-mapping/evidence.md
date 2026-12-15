# Related mapping — implementation evidence

## Setup checkpoint

- Branch `feat/related-issue-mapping`, HEAD equals `origin/master` at `55d1346`;
  one worktree. Existing edit to `specs/001-kanban-board/spec.md` retained.
- T001: synthetic isolation contract passed 3/3 after reproducing the original
  secret-copy failure. Native and `--check` paths verified, including cleanup
  and nonzero child exit code. No private configuration read.
- Baseline command: `E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-baseline-en"
bash tests/e2e/run-isolated.sh --suite v2-mapping-authoring`.
- Actual host: Obsidian/installer 1.15.1, Electron 43.8.9, Chrome
  150.0.7871.250. Suite 4/5: timeout expecting preview success on an unsupported
  tuple. This is not a related-mapping regression and does not authorize expanding
  the preview compatibility allowlist.
- Personally inspected `tmp/related-baseline-en/e2e-final.png`: existing
  two-column native modal, identity rows in scrollable content, collapsed inputs,
  native fixed Save/Close footer, readable unsupported-preview warning; no
  clipping at 1920×1080 light EN. This is baseline only, not feature acceptance.

The verified baseline was subsequently obtained: Obsidian/installer 1.12.7,
Electron 39.8.3, Chrome 142.0.7444.265. Official installer archive SHA-256:
`fcbe08b111d9c1fdb09b9c08952b06e1c829c62163eba2584c4b4ec859be079d`.
Archive/extracted binary are isolated under `tmp/`, not installed over the user's
application. Baseline `tmp/related-baseline-verified-en/e2e-report.json`: 81/81.

## Current scenario and checks

- Production entry point: actual `jira-sync:get-issue-jira-key`, not a test-only
  projection API. Native UI configures one exact outward Relates source,
  user-defined source alias; `.one` explicitly selects the matching issue.
- Manual main/related JSON previews offline. Real Fetch related uses the same
  main sample authority, full-main upgrade and readonly JSON inspector.
- Explicit Save/restart/readback persists source/expression byte-for-byte.
  Import creates ENG-101 with full URL query/fragment in frontmatter and body.
  Only ANA-201 changes before next full pull; description fallback applies to
  empty source field and to confirmed absent relation.
- HTTP 403/404/429 and a 21-second fake read exceeding the logical deadline
  preserve note bytes with a failure Notice; no issue mutations or source notes.
  Exact full-pull success is not claimed for rejected preparations.
- Native keyboard Tab traverses alias → type in normal/narrow viewports.
  Dirty-close discards unsaved related metadata without changing saved metadata.
- Final verified-host runs after the last UI edit:
  `tmp/related-acceptance-{en,ru}/e2e-report.json`, each 22/22.
  Unsupported tuple 1.15.1 / Electron 43.8.9:
  `tmp/related-acceptance-unsupported/e2e-report.json`, 21/21 including mandatory
  unavailable explanation, editable directions, actual Save/restart/import.
  No compatibility allowlist expansion.
- Latest legacy authoring regression:
  `tmp/related-legacy-final/e2e-report.json`, 81/81, including sandbox/privacy,
  keyboard/completion, Save/restart and existing native normal/narrow layouts.
- Final sanitized unit suite: 132 files, 1598/1598;
  JSON report `tmp/related-final-unit.json`, after the type-only provenance
  correction and blocked invalid-expression load regression.
  Backend hardening includes malformed related response, self-link ID and
  whitespace template policy; a cancelled/superseded sample cannot publish a
  late success or an avoidable late error.
- Typecheck/build passed; lint exit 0 with existing `any` warnings; isolation/
  builtin/CDP/isolation Node contracts 9/9. Locale compile then validate exit 0:
  no missing related keys; four inherited dynamic-key scanner warnings remain.
  No test settings file was read and RUN_INTEGRATION_TESTS stayed false.

## Visual inspection

Personally inspected screenshots from the final acceptance EN/RU runs after the last UI edit:
fix: normal 1440×900 and narrow 390×900, default light/dark, related controls,
source/result trace, manual JSON, wrapped red unknown-alias failure and native
dirty-close overlay. Existing Setting labels/controls and fixed Save/Close
footer remain readable/reachable; long successful URLs deliberately scroll
horizontally as existing value displays do.

Found/fixed during inspection: related controls now reuse the existing
`mapping-authoring-context`/`mapping-authoring-inputs` composition; manual JSON
is full width and appears only in JSON mode, not in the real-Jira flow. Related
errors wrap instead of truncating their actionable explanation. Final
readiness tweak disables Fetch related until the main sample/config is ready,
preventing a premature click from producing an avoidable failure.

Fresh screenshot matrix: `tmp/related-acceptance-{en,ru}/related-{en,ru}-{light,dark}-{1440,390}.png`.
Also inspected final manual JSON, unknown-alias, dirty-close and unsupported-host
screens. No clipping, unreadable labels or inaccessible footer found in this
matrix. Successful long URL output keeps the existing intentional horizontal
scroll. Physical mobile and expanded full related inspector are not accepted here.

Production legacy fingerprint check: `src/default/obsidianJiraFieldsMapping.ts`,
`src/tools/markdownHtml.ts`, `src/tools/markdownToAdf.ts` are byte-for-byte HEAD
(`git diff --exit-code` passed). Type augmentation lives outside these raw-hashed
files; provenance algorithm and salts remain untouched. Build and builtin Node
contracts passed after this correction, which does not alter rendered UI.

After native acceptance, a persisted invalid opt-in expression was explicitly
tested red then fixed: the blocked row retains its authored fingerprint and
continues shadowing a same-name builtin. Final full suite/build passed after
the correction. Valid-record execution and all rendered UI are unchanged, so
their successful native evidence is reused; no broader scenario is inferred.

## Maintainer review boundary

Review correction: related mappings are domain-neutral. Reuse
`RelatedSourcesEditor.ts` and existing localization/guest/native suite owners;
replace role-specific defaults/examples with alias `source`, without rewriting
persisted user aliases. Validate the exact Linux Obsidian 1.15.1 / Electron
43.8.9 tuple through production confinement/parity and related native suites
before deploying; retain fail-closed handling for all other unverified tuples.

T024 is **not accepted** until the maintainer explicitly reviews this working
scenario. Parent/subtasks, full source catalog/completions/temporary-test support,
automation dependency checking and mobile/minimum-host/final release gates remain
T025+. No commits or remote writes.

## Authorized v3 fixtures and dev installation — 2026-12-13

At the maintainer's explicit request, created only two synthetic issues in the
existing Cloud v3 test project:

- Main and source issue identifiers are kept in the local receipt only.
- Main issue has outward `Relates` → source (link ID `10000`).
- Source `customfield_10046` contains
  `https://specs.example.invalid/related-007/full?rev=1&mode=review#acceptance`;
  `customfield_10047` is numeric `0`. Both issues use existing type `Task`.
- Main description contains a fictional fallback URL. The original fixture names
  and URL query values remain historical live data; they are not domain contracts
  and were not silently changed following the terminology correction.
- Label: `related-mapping-007-review-20261213`. No new fields, types or unrelated
  issue changes. A transport timeout after writes was reconciled with GET;
  no mutation was retried. Receipt: `tmp/related-live-fixture-20261213.json`.

The exact candidate passed isolated native related checks **22/22** on
Obsidian 1.12.7 (RU), report:
`tmp/related-dev-candidate-20261213/e2e-report.json`.
Installed its `main.js`, `manifest.json`, `styles.css` into the closed `dev`
vault after `yarn check:vault-layout <dev-vault>` passed.
All three installed hashes match the candidate; whole-vault before/after hashes
confirmed all other files unchanged, including notes and plugin settings.
Backup: `~/.cache/obsidian-jira-sync/related-review-dev-20261213-151015`.
Receipt: `tmp/related-dev-deployment-20261213.json`.

This is installation evidence, not startup/runtime acceptance in the working dev
vault. No mapping was installed or settings changed. Maintainer setup/checklist:
`specs/007-related-issue-mapping/quickstart.md#authorized-live-v3-review-fixtures`.
Next action is maintainer testing and explicit T024 acceptance or corrections;
T025+ remains paused.

## Review corrections — 2026-12-14

Follow-up authoring refinement reuse decision: retain
`MappingAuthoringModal.ts`'s CodeMirror placeholder and
`RelatedSourcesEditor.ts`'s native Setting descriptions. Show the fourth From Jira
argument and live alias-specific one/all access examples, with no draft-expression
rewrite or implicit fetch. Reuse the production guest/native related suite to
demonstrate v3 ADF `.match` failure and conversion recovery. Full related-path
completion and temporary-test integration remain outside this refinement.

- Related mappings are domain-neutral: new source drafts and EN/RU hints use
  alias `source`; code, tests, feature docs and skill examples no longer assign
  participant roles. Persisted aliases/expressions are not migrated. Native
  fixtures now use an ordinary `Task` selection predicate, not a role-specific type.
- The previous unsupported-host observations above are historical. The exact Linux
  Obsidian **1.15.1 / Electron 43.8.9** tuple is now approved after production
  QuickJS confinement/parity, cleanup/memory and related native checks:
  **54/54**, exit 0. Report and actual target:
  `tmp/related-current-host-final-20261213/e2e-report.json`,
  `tmp/related-current-host-final-20261213/mapping-target.json`.
  This includes 85 parity cases, host-global/constructor confinement, loop/regex/
  recursion/heap/output limits, 100 repeated worker disposals and subsequent
  recovery. Guest initialization is still mandatory; other unverified tuples
  remain fail-closed. No host-evaluation fallback or limit relaxation.
- An earlier identical run reached 54/54 but its shell timed out during teardown;
  it is not the final accepted run. The repeat above completed normally.
- Personally inspected all four fresh RU light/dark × 1440/390 captures in
  `tmp/related-current-host-final-20261213/related-ru-*.png`: neutral hints/default,
  wrapping, keyboard focus, scroll and Save/Close remain readable/reachable.
- Full sanitized unit suite **1598/1598** and lint exit 0:
  `tmp/related-current-checks-20261213/{unit,lint}.log`. Then added an explicit
  existing-alias preservation regression and reran its owner, **10/10**.
  Production build/typecheck passed in the native run. Locale compile/validation
  passed with the same four inherited dynamic-key scanner warnings.
- Verified candidate runtime SHA-256:
  `d3b7ed529c415081c4730974ac6b18869f3e1c95e1615284c71d82f0156f8a0e`.
  Manifest/styles hashes match the prior deployment.

Current stopping boundary: T024 still awaits review. After the maintainer closed
Obsidian and requested installation, deployed the exact verified candidate to
`dev` on 2026-12-14. Only differing `main.js` was replaced; all three runtime
hashes match the candidate. Vault layout passed; before/after hashes of all 307
vault files confirm no other changes. Settings, notes and live Jira data were not
modified. Backup:
`~/.cache/obsidian-jira-sync/related-review-correction-dev-20261214-004049`.
Receipt: `tmp/related-dev-correction-deployment-20261214.json`.
Working-vault startup is for the maintainer; the agent did not launch it.
Additional EN native check passed
**22/22**, exit 0: `tmp/related-current-host-en-20261214/e2e-report.json`.
Personally inspected its four fresh EN light/dark × 1440/390 screenshots too.

### Authoring help refinement

Historical checkpoint; alias controls below are superseded by the unnamed-source
refinement at the end of this file. The main From Jira placeholder shows the fourth `related` parameter.
Existing native Setting descriptions explain `issue` versus related sources,
the alias (not an issue key), single/multiple-match behavior and read-only
one/all examples using the current alias. Invalid alias drafts show validation
instead of misleading examples. Alias edits neither rewrite source nor fetch.
Temporary-test related support remains deferred.

The reported `description.match` error is reproducible with a v3 ADF object;
`|| ''` does not convert it to text. The existing `adfToMarkdown` helper fixes the
expression, while a type branch preserves v2 strings. No automatic payload
conversion or builtin/helper-source change was introduced. EN/RU guides document
this distinction.

Targeted tests **36/36**, lint exit 0 and locale compile/validation (only inherited
scanner warnings): `tmp/related-help-checks-20261214/{unit,lint,locale}.log`.
Initial RU native **27/27**, including ADF error/conversion recovery, plain-string
handling, placeholder and live alias examples:
`tmp/related-help-ru-20261214/e2e-report.json`. Personally inspected its initial
placeholder and normal-light/narrow-dark source controls. Final EN/RU reruns passed
**27/27 each**, exit 0, under `tmp/related-help-final-{ru,en}-20261214`.
Personally inspected all eight dedicated access-help captures (light/dark,
1440/390, RU/EN): descriptions wrap, examples are readable, narrow content stays
in the existing scroll region, native focus and fixed footer remain usable.
Actual host is 1.15.1 / Electron 43.8.9 for both runs; production build/typecheck
passed. Full final sanitized suite: **1600/1600**, report
`tmp/related-help-full-checks-20261214/unit.log`. Formatting and diff checks pass.

Obsidian was closed, so standing authorization allowed installing the exact tested
candidate into `dev`. Only `main.js` changed; all three runtime hashes match both
tested locales. All other vault-file hashes unchanged (307 total), including
settings and notes. Runtime SHA-256:
`8fba3534659eb2af5994399135535bb5f28a38132c269c165a090f035bf29394`.
Backup: `~/.cache/obsidian-jira-sync/related-help-dev-20261214-005830`.
Receipt: `tmp/related-help-dev-deployment-20261214.json`.
No live Jira mutations, working-vault startup, commits or remote writes.
Next step is maintainer testing; T024 remains pending review.

### Unnamed source access — approved refinement

Approved reuse decision: extend the existing shared `createRelatedEvaluation`
accessor and `RelatedContext` type, not a second guest implementation. Omitted
aliases resolve only when exactly one configured snapshot source exists; multiple
sources produce sticky `ambiguous-source`, never a first source selection. Keep
named calls and persisted aliases/fingerprints unchanged. Support `one(predicate)`
as the unnamed counterpart of `one(alias, predicate)`. Hide the alias row in the
existing single-source native editor and update its one/all examples; multi-source
authoring/catalog remains outside this refinement. The maintainer reports the
representative scenario works; this API refinement is the current review action,
not authorization to start T025+.

Targeted accessor/compiler/projection/authoring/preview tests **47/47** and
production build/typecheck passed. First RU native run correctly showed the
localized multi-source error, but its test incorrectly expected the internal
failure code in user-facing text. Corrected the assertion to require the localized
explanation (typed status still required).

Final evidence:

- Full sanitized unit suite **1605/1605**, lint exit 0, locale compile/validation
  with the same four inherited dynamic-key scanner warnings, and Node contracts
  **9/9**: `tmp/related-unnamed-checks-20261214/{unit,lint,locale,node}.log`.
- Native **32/32 RU** and **32/32 EN**, exit 0 on actual
  Obsidian 1.15.1 / Electron 43.8.9:
  `tmp/related-unnamed-final-{ru,en}-20261214/e2e-report.json`.
  Includes default one/all, predicate, named compatibility, localized source
  ambiguity and caught-error latch, Save/restart/import/full refresh, fallback
  only for confirmed empty and preservation on required-source HTTP/timeout failure.
- Personally inspected all eight fresh access-help captures (light/dark,
  1440/390, RU/EN) and both localized ambiguous-source captures. Alias input is
  absent, unnamed/predicate examples wrap, focus reaches direction, controls and
  footer remain reachable in the existing scroll region.
- Builtin authored files remain byte-for-byte HEAD. Production build/typecheck,
  formatting and diff checks passed. Both locale runs produced identical runtime.

Obsidian was closed and vault layout passed. Installed exact-tested `main.js`
into `dev`; manifest/styles were already identical. All three installed hashes
match the candidate; all other vault-file hashes are unchanged (307 total).
Runtime SHA-256:
`63c20839379db25b9bbec195408e18d0c92be5321869698690e5da0f4cad36fc`.
Backup: `~/.cache/obsidian-jira-sync/related-unnamed-dev-20261214-012053`.
Receipt: `tmp/related-unnamed-dev-deployment-20261214.json`.
No working settings/notes, live Jira, startup, commits or remote writes.

## Maintainer acceptance — 2026-12-14

Maintainer explicitly accepted the scenario and its UI/API refinements:
«Да, принимаю, всё работает и выглядит как надо».
T024 is complete; T001–T024 are checked. The accepted runtime is the exact dev
candidate recorded above, including unnamed single-source access, named-call
compatibility and hidden alias control. This closes the review boundary, not the
entire feature or release/platform acceptance.

At this acceptance checkpoint US2 / T025–T037 was the next planned stage; no
further feature implementation had started. The subsequent authorization below
supersedes that pause.

## US2 authorization and reuse decision

The maintainer subsequently authorized T025–T037 autonomously, stopping at a
visible review result. Review scenario: configure parent/subtasks plus typed
links in the existing modal, explicitly fetch or paste snapshots, select/aggregate
with completions and temporary rows, inspect main/related JSON with one existing
JsonInspector, Save/restart and import the aggregate with the ordinary command.
Keep the accepted single-source unnamed syntax and all source-failure guards.

Reuse `relatedIssueResolver.ts` and its operation-wide limiter/budgets, extracting
pure relation discovery to `src/tools/relatedRelations.ts` so parent/subtasks and
typed links share validation without adding transport or a second resolver.
Extend `RelatedSourcesEditor.ts` using native Settings/buttons and existing
spoiler/layout styles; no new dialog or dependency. Extend `completions.ts` with
data-only related paths (never invoking accessors); keep the modal's existing
generation/input authority and TemporaryTests row lifecycle. Move related
inspection into the modal's existing JsonInspector via a native data selector,
not synchronized viewers. Reuse auto-discovered native suites and add the planned
fixed-authored Node parity contract. T038+ and publication remain unauthorized.

## US2 implementation and verification checkpoint — 2026-12-14

Implemented parent, subtasks and typed inward/outward sources in the same resolver.
The operation-wide distinct-issue/relation union, scoped identity proof, two
physical additional GET permits and one-hop boundary remain shared. Conflicting
IDs for one key fail the affected collections before reading that issue.

The existing authoring modal now composes up to four native source sections,
alias/type validation, sample-only type suggestions, real related completion
paths and one selected JSON inspector. Temporary From Jira rows share the same
prepared snapshot/revisions and trace formatter; To Jira receives no related.
Manual JSON must pass plain-input bounds and exactly match configured aliases
before inspection, completion or execution. Invalid/stale snapshots clear the
selected related viewer instead of silently showing main or previous data.
Source errors continue to block whole-note ordinary writes, not enable fallback.

The representative fictional scenario uses `WORK-100`, parent `WORK-10`, children
`WORK-101/102`, outward `WORK-200`, inward `WORK-300`, with aliases `upstream`,
`parts`, `outbound`, `incoming`. It aggregates
`Parent value | 8 | Outgoing | Incoming`, saves exact metadata/source, restarts
the real host and imports the same value into frontmatter/body. Five immediate
sources are read once; a parent-of-parent sentinel is never read, source notes
are not created and the request ledger contains no Jira mutations.
Offline manual samples are in `tests/e2e/fixtures/related-mapping/`.

Intermediate evidence (not final acceptance):

- `tmp/related-us2-first-ru-20261214`: 36/37; test attempted the native close
  button absent from this inspector layout. Switched to the existing explicit
  `[data-json="close-expanded"]` footer control; no product assertion removed.
- `tmp/related-us2-second-ru-20261214`: 47/47.
- `tmp/related-us2-final-{ru,en}-20261214`: 48/48 each, before final validation/
  manual-boundary refinements.
- `tmp/related-us2-review-ru-20261214`: 56/56; EN initial 40/41 because native
  details had not finished layout before the temporary-test Add scroll/click.
  Added two animation frames and centered the same real control, preserving the
  native click and deadline. `tmp/related-us2-review-en-retry-20261214`: 56/56.
- Personal screenshot review found the generic save failure remained after
  repairing a duplicate alias. Added the existing `mapping-invalid-related`
  diagnostic to Save's known validation codes and clear only that diagnostic on
  related draft edits. Fresh native checks after this last UI change follow below.
- `tmp/related-us2-legacy-20261214`: existing authoring/inspector 121/121 before
  the last related-validation-only edit.

No background/full-pull-adapter changes, commits, remote writes or publication.

### Final US2 desktop evidence

After the last UI edit:

```bash
for locale in ru en; do
 E2E_LOCALE="$locale" OBSIDIAN_EXPECTED_VERSION=1.15.1 \
 E2E_DISPLAY=123 CDP_PORT=9255 JIRA_PORT=19125 \
 E2E_WORKDIR="$PWD/tmp/related-us2-acceptance-$locale-20261214" \
 bash tests/e2e/run-isolated.sh --suite v2-related-mapping || exit "$?"
done
```

Both reports pass **56/56** on actual Linux Obsidian 1.15.1 / Electron 43.8.9.
Personally inspected all fresh `related-{ru,en}-us2-sources-{light,dark}-{1440,390}.png`
and `related-{ru,en}-us2-completions-{light,dark}-{1440,390}.png`, plus both
`us2-invalid-alias` and `us2-inspector-expanded` captures in those workdirs.
Headings/long RU labels wrap, source disclosures and modal body scroll without
covering fixed Save/Close, theme contrast/focus and native validation are legible.
Completion menus fit the viewport; narrow results/JSON retain their intended
horizontal/document scroll rather than clipping the dialog. Expand rehosts the
same inspector and returns to the selected source. Repaired alias validation no
longer leaves a false footer error. Native checks exercise Tab insertion, focus,
manual empty/invalid/deep data, source failures, dirty-close and exact readback.
Desktop narrow emulation is not physical-phone acceptance.

`tmp/related-us2-acceptance-checks-20261214` records the sanitized full suite:
**135 files / 1627 unit tests**, lint, production build/typecheck, compiled locale
validation and Node isolation/CDP/builtin/related parity contracts, all passed.
The three immutable authored builtin inputs remain byte-for-byte HEAD.
T025–T037 are checked; current docs and project skills describe actual owners and
limitations. The manual offline review path is in `quickstart.md` under US2;
the visible result is ready for maintainer review, not full-feature publication.

EN/RU runs produced identical exact-tested artifacts:

- `main.js`: `7c5648a5254f5e663474f2d18af0b96ea9d734e1676eba56e56656eab508c5d3`
- `manifest.json`: `21158c168711b244f86eef4cac2e5f92eda76812d8c443987848ed8faaef9088`
- `styles.css`: `7220a28454f604317c0e48bcb07f361ded54b3ac2e14e734c55872bee2a4198f`

Personally read the resulting `Related imports/WORK-100.md` in the isolated RU
vault: the same aggregate is present in frontmatter and its body marker, alongside
the untouched fictional personal text. Safe layout check for existing `dev`
passed (35 `.obsidian` directories; no nested checkout).

Additional legacy run:
`tmp/related-us2-acceptance-legacy-20261214` completed authoring/inspector/drafts
checks but is **not a passing combined run** (162/163). Its preview suite passed
the 85 authored/API/legacy parity cases and confinement checks, then failed setup
with `Fixture HTTP 400`: preview tries to seed `MAP-1`, already created by the
preceding suites. Its memory sampler started before the seed and kept the process
alive until the 600-second outer timeout (SIGTERM). No product assertion or
deadline was weakened. Rerun preview alone in a new isolated workdir/server;
do not combine those fixture owners. This verified harness limitation is recorded
in the mapping-authoring project reference.

Standalone clean preview rerun:
`tmp/related-us2-preview-standalone-20261214`, **32/32** passed, including all 85
authored/API/legacy parity cases, confinement and 100 repeated success/error/
timeout/cancel disposals with renderer RSS/heap measurements inside existing
drift limits. No production code changes were needed for the fixture collision.

The clean authoring/inspector/drafts rerun
`tmp/related-us2-legacy-clean-20261214` passed **133/133**, including keyboard
completion, sample invalidation, temporary rows, exact saves/reload, conflict/
ownership guards, native themes/widths, 1 MiB JSON inspection and unload/late
response/queued-Save lifecycle cases. Together with standalone preview 32/32 this
closes the affected desktop regressions on the same production runtime.

### US2 review installation

Verified Obsidian was closed, backed up existing artifacts privately and installed
only differing exact-tested `main.js` into existing `dev`. Manifest/styles were
already identical. Installed hashes match the final EN/RU candidate listed above;
all other vault-file hashes are unchanged (307 total). No settings, notes, other
plugins or enabled-plugin lists were edited; no working app was started.

- Backup: `~/.cache/obsidian-jira-sync/related-us2-dev-20261214-022732`
- Receipt: `tmp/related-us2-dev-deployment-20261214.json`

Stopping point: maintainer can open `dev` and review US2 controls/behavior using
the offline walkthrough in `quickstart.md`. T038+ remains unstarted; physical
mobile/minimum-host/final-platform and full background acceptance remain later
gates. No commit, push, live Jira test or publication occurred.

### US2 maintainer acceptance — 2026-12-15

«Проверил, всё отлично работает как надо, принимаю реализацию».
US2 accepted through T037. T038–T060 remain open.

### US3 desktop verification — 2026-12-15

T038–T052 complete for maintainer review. No live Jira, commit, push or release.
The working Obsidian was running at the deployment check; `dev` still has US2.

- Isolated Yarn suite: 138 files, 1649/1649 tests; 19/19 Node contracts
  (checkout, builtin provenance, CDP and related parity). Production build and
  typecheck passed. Lint: 0 errors, 115 warnings. Locale compile/validation
  exited successfully with existing dynamic-key diagnostics. Prettier and
  `git diff --check` passed. Logs: `tmp/us3-final-unit.log`,
  `tmp/us3-contracts.log`, `tmp/us3-final-lint.log`, `tmp/us3-locales.log`.
- `bash tests/e2e/run-isolated.sh --suite v2-related-mapping` under
  `OBSIDIAN_EXPECTED_VERSION=1.15.1`, `E2E_LOCALE=en` and `ru`:
  **61/61 each** on Obsidian 1.15.1 / Electron 43.8.9.
  Reports: `tmp/us3-accept-en/e2e-report.json`, `tmp/us3-accept-ru/e2e-report.json`.
  Both tested `main.js` SHA-256:
  `55a8dbc5e780aa4edd035b74ee51c5de6cc61833d82f6072e23584345d580ead`.
- The isolated command, folder runner and board exercised manual denial/timeout
  and recovery, editor and drift blocks, exact note SHA-256 vs persisted baseline,
  unchanged main timestamp, same source key on two accounts, pre-dispatch status
  guard and persisted 429 cooldown. The ordinary create command made one fixture
  POST, kept the returned key and previous value on denial and showed a partial
  result. Board/folder creation races and batch aggregation are covered by unit
  entry-point tests. No physical mobile or minimum-host claim.
- Inspected fresh EN/RU reports at 1440 and 520 px, light/dark, plus manual
  failure, board and created-incomplete captures. Overview:
  `tmp/us3-report-review.png`, `tmp/us3-note-review.png`. Narrow report text
  wraps within the existing scroll region. Wait for the import completion Notice
  before injecting another fault and expand the lazy automation section before
  locating its result list; early attempts exposed both harness races.

## 2026-12-15 — final desktop candidate and remaining acceptance

US1 and US2 accepted; US3 provisionally accepted with authorization to proceed
through final checks. Both guides contain the exact expression exercised inside
the native editor. Offline isolation and guest parity now run in both existing
workflows. Local Node contracts passed 63/63; scanner candidate tests also
passed in the real checkout. An empty Git repository in the disposable check
tree prevents accidental traversal to the enclosing ignored `tmp/` directory.

Privacy review: removed expression, exception, mapping inventory, section value
and import path diagnostics from the affected converters and import path.
Kept a constant console error and localized Notice for non-strict conversion
failures, preserving the existing pending-sync assertion. Targeted tests 33/33
(`tmp/007-privacy-final.log`). Related reads use captured Jira transport and
issue identities, not source URLs. Manual samples stay in memory; the preview
guest receives bounded data without credentials or host bridge. Failed required
reads abort note projection; invalid metadata cannot fall back to builtins.
The separate post-create recovery case preserves the already-created key.

`tmp/007-gate-{unit,node,build,lint,scanner}.log`: 1650/1650 tests in 138 files,
typecheck, production build and locale validation passed. Lint 115 warnings,
scanner 1231 warnings, both zero errors; scanner zero inconclusive. Yarn audit
reported zero vulnerabilities in 306 packages (`tmp/007-final-audit.log`).
Prettier and `git diff --check` passed.

Reports `tmp/007-gate-<name>/e2e-report.json`, verified all checks and hashes:

- Linux 1.15.1 / Electron 43.8.9: `en` and `ru` 61/61 each, `authoring` 81/81,
  `preview` 32/32, `drafts` 12/12, `inspector` 40/40. Separate fixture vaults.
- `older`: Linux 1.10.3 / Electron 37.9.0, 41/41 including unavailable preview,
  editing, Save, restart and runtime import. This does not satisfy T058.
- Inspected `tmp/007-gate-visual-0.png` and `tmp/007-gate-visual-1.png`:
  EN/RU normal and narrow layouts, light/dark controls, report wrapping,
  failure and incomplete creation states. Desktop widths are not mobile evidence.

SHA-256 across all seven runs and installed `dev`:

```text
0b5167230a140cdb6fd8976e25fd7362565d00ca3736b82eae434d859f7938ba  main.js
7220a28454f604317c0e48bcb07f361ded54b3ac2e14e734c55872bee2a4198f  styles.css
21158c168711b244f86eef4cac2e5f92eda76812d8c443987848ed8faaef9088  manifest.json
```

Closed `dev` received US3 then the privacy-fixed candidate after layout checks
and private backups. Both snapshots changed only the plugin bundle out of 307
files. Receipts and backup locations: `tmp/us3-dev-deployment.json` and
`tmp/007-dev-deployment.json`.

T057 physical Android: `tmp/related-007-device` transferred to the dedicated
`Documents/JiraSync-Related-007` vault (16 files verified). CPH2653, Android 16,
Obsidian 1.15.1, WebView 159.0.8154.58. `tmp/007-phone/final-*.json`:
4/4 checks each in Russian, 360×792 and 792×360, light and dark. Inspected
`tmp/007-phone/portrait.jpg` and `tmp/007-phone/landscape.jpg`: native selector,
warning, fixed actions and wrapping visible. Both preview directions correctly
unavailable; related expression editable, Save enabled, manual fetch disabled,
no settings/note/Base writes. CDP touch passed; maintainer subsequently
confirmed comfortable finger interaction. Rotation and theme restored. T057
accepted with production preview unavailable as designed.

Separate capability probe on the same WebView: `tmp/007-phone/probe.mjs`
used `buildMappingPreviewWorker` and `preparePreviewRun` with the production
embedded helper revision. `tmp/007-phone/worker159.json`: 10/10, including
From/To, absent host/network globals, zero, empty fallback, caught source
failure, thrown error, loop timeout (1043 ms including startup), recursion
and recovery. Each run terminated its Worker. This does not enable or verify
automatic preview inside the installed modal on WebView 159.

T058
blocked: no actual 1.10.1 package locally or in the checked public release tags.
For the subsequent maintainer decision see [final acceptance](#final-acceptance).
Live Jira Cloud/DC unverified; all native Jira traffic used isolated fixtures.

## 2026-12-15 — separately authorized WebView 159 preview

After T057 the maintainer authorized adding Android 16 / Obsidian 1.15.1 /
WebView **159.0.8154.58** alongside the existing exact targets. The same guest
initialization and execution budgets apply. Adjacent patch versions and plain
Chrome remain rejected. Installed only in `Documents/JiraSync-Related-007`
after checking for drafts, backing up the plugin and unloading it. Receipt:
`tmp/007-phone/install159.json`; settings hash unchanged. Production bundle
SHA-256 `6bb804babcbab4b5dd44b69749587c28ca6844aa94f800f8411c0e5906e6669a`;
manifest and CSS hashes match the desktop candidate above.

`tmp/007-phone/w159-*.json`: 12/12 per portrait theme and 13/13 per landscape
theme, Russian, on the same CPH2653. Automatic From/To, shared inputs, touch
completion, isolation, timeout/recursion recovery, related success with MOB-6
trace, confirmed absence, failed source without stale output and unchanged
notes/Bases/settings. Inspected `tmp/007-phone/p159.jpg` and `tmp/007-phone/l159.jpg`:
results and failure details are visible in both themes. Landscape keyboard
partially obscures the completion popup; CDP selection passing does not prove
finger access behind the keyboard. Restored portrait and dark theme.

Production build/typecheck, 1651/1651 unit tests, 14/14 CDP and related parity
contracts passed. Lint 115 warnings, scanner 1231 warnings, zero errors and
zero inconclusive scanner results. Logs `tmp/007-phone/{build,unit,lint,scanner}159.log`.

## 2026-12-15 — compact landscape editor

On the same Android test vault, the original wrapped `issue.fields.summary`
suggestion occupied y=141–203 CSS px; the keyboard began at approximately 160.
After installing the production stylesheet it occupied y=96–145. The modal
starts at 20 instead of 24, the header is 28 instead of 44 and the close
target remains 44×44. Inspected physical screenshots `tmp/007-phone/compact-before.jpg`,
`tmp/007-phone/compact-{dark,light}.jpg` and `tmp/007-phone/compact-portrait.jpg`.
The wrapped first suggestion clears the keyboard in both landscape themes.
This does not guarantee visibility of all rows in a longer list or other IMEs.
Restored auto-rotation and dark theme. Existing draft retained; settings hash
unchanged. Only `styles.css` changed on device (SHA-256
`0fcb4a4657cd40045b06a6c342e7975f2ec2ec004e4b64e306990385ee60ea52`).
Production build and formatting passed; scanner zero errors or inconclusive
results, 1231 warnings (`tmp/007-phone/compact-scanner.log`).
The maintainer rechecked landscape on the phone, confirmed the suggestion
fits fully above the keyboard and accepted the compact layout.

## Final acceptance

The maintainer explicitly accepted the absence of an Obsidian 1.10.1 run and
approved closing the stage. **T058 is an accepted limitation, not a pass.**
T057 is accepted on physical Android; T060 is closed. No live Cloud/DC claim.

All seven final desktop runs matched `tmp/007-phone/compact/` byte for byte
for the bundle, stylesheet and manifest. Reports `tmp/007-close-<name>/e2e-report.json`
passed **328/328**: Obsidian 1.15.1 `en` 61, `ru` 61, `authoring` 81,
`preview` 32, `drafts` 12, `inspector` 40; Obsidian 1.10.3 `older` 41.
Inspected the EN/RU 390px dark and 1440px light captures in `tmp/007-close-review.jpg`.
Node contracts passed 63/63 (`tmp/007-close-node.log`). The 1651 unit tests,
physical Android checks and final CSS build/scanner evidence above apply.
The desktop `dev` installation described earlier predates the Android changes.

## Documentation audit

The EN/RU `docs-mapping` runs on Obsidian 1.15.1 used the same three artifacts
as `tmp/007-phone/compact/`. Reports and captures: `tmp/007-docs-{en,ru}/`.
Ten inspected screenshots replace the guide images. The stylesheet provenance
check exposed an omitted native Obsidian class, `modal-header-button`, after
the landscape change. Registered the host class in the test and style owner map;
the full rerun passed 1651/1651 (`tmp/007-docs-tests.log`).

## 1.11.0 release candidate

The staged checkout with frozen Yarn 1.22.22 dependencies on Node 22.23.4,
the root build and the Obsidian 1.15.1 installation in `tmp/007-release-native/`
match on all three files. The RU related-mapping suite passed 61/61;
inspected `tmp/007-release-review.jpg` (light 1440 and dark 390).
The only change from the accepted runtime is the manifest version.

| Asset           | SHA-256                                                            |
| --------------- | ------------------------------------------------------------------ |
| `main.js`       | `6bb804babcbab4b5dd44b69749587c28ca6844aa94f800f8411c0e5906e6669a` |
| `styles.css`    | `0fcb4a4657cd40045b06a6c342e7975f2ec2ec004e4b64e306990385ee60ea52` |
| `manifest.json` | `6c9a37946aaa577167cc985291d68c6f09bd06019ee7aec96fa698782c015de6` |

Use explicit checks instead of the repository-wide mutating hook to preserve
an unrelated local spec edit. Staged version gate, whitespace, changed source
and documentation formatting, locale validation, build, scanner, lint (0 errors),
63 Node contracts and audit (0 vulnerabilities) passed. Keep the two JSON files
emitted by `version-bump.mjs` byte-exact, without a trailing newline.
See [release notes](release-notes.md).

## 1.11.0 publication

Published [1.11.0](https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.11.0)
at 2026-12-15 08:29:54 UTC. [PR #33](https://github.com/Alamion/obsidian-jira-sync/pull/33)
merged `d0ccdd4` as `09d34b1102291179b5c8d1ff1a0f2e72682f4c02`, the verified
target of the annotated tag. The clean unit run passed 1651/1651.

Both `checks` and `dependencies` passed on the
[PR](https://github.com/Alamion/obsidian-jira-sync/actions/runs/49496340001)
and [master](https://github.com/Alamion/obsidian-jira-sync/actions/runs/49496856224).
Downloaded both review runtimes, the [tag workflow](https://github.com/Alamion/obsidian-jira-sync/actions/runs/49497374200)
draft and the public assets. All four sets matched the three candidate hashes above.
GitHub confirmed Latest, non-draft, non-prerelease and matching release notes.
This verifies GitHub publication only; Obsidian Community Plugins delivery is unverified.
