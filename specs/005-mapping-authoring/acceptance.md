# First production scenario — acceptance checkpoint

**Latest code-review follow-up:** six confirmed release-delta defects were fixed;
current identity/checks are in [additional release review](additional-release-review.md).
The following numerical/human/phone history retains its original payload identity.
Do not treat prior `5ac4b629…` runtime acceptance as an exact hash match for the
post-review candidate. Preview target policy and the accepted limitations remain
unchanged; no physical-phone/minimum-host recheck is claimed by this follow-up.

**Current release routing:** local candidate version **1.10.0** is approved;
commit/push/tag/publication/store submission are not. Final technical timings are
consolidated in `tmp/005-release-readiness/technical-measurements.json`:
completion max **108.9 ms EN / 119.4 ms RU**, p95 **108.7 / 118.7 ms**,
index build **0.7 / 0.9 ms**; 1,111,356-byte/depth-10 JSON Find
**88.5 / 86.4 ms**. All three measured runtime hashes match the final accepted
phone product; the version bump changes the manifest and requires exact candidate
reconciliation, not another human stopwatch run. Store delivery remains blocked,
not rejected/confirmed: official native registry lacked `jira-sync` and rendered
page installation was disabled. See `release-execution.md`.

**Accepted feature routing:** the maintainer accepted the record editor,
Tab/Discard corrections and, after dev review, the T057 builtin catalog.
T058 shared JSON inspection and the tooltip-only T059 Timekeep refinement have
also been accepted. Desktop T060 lifecycle checks are verified and accepted by
the maintainer; the next slice
is T061 scale/bounded settings: Timekeep/Folder refresh/chevron were accepted;
remaining layout/100-mapping/1 MiB scale was installed in dev and accepted.
T062 partial completion disclosure is also accepted. Remaining pre-release
work is routed through T051/T065/T064; T063 obsolete-control disposition is
explicitly accepted (no restoration of whole-list reset/defaults/validation UI).
Phone-vault preparation is authorized and completed after USB-debugging approval.
Exact T062 is loaded on Android 16 / Obsidian 1.15.1 / WebView 158.0.8127.92;
first editor/Save availability and unchanged settings are observed. JSON long-press
selection is physically accepted; per-character search has actual WebView evidence.
Native Android Back→Continue/Discard and Save/readback/reopen passed using ADB/CDP.
Android preview now runs on the exact Android 16 / Obsidian 1.15.1 /
WebView 158.0.8127.92 tuple: production From/To/data_source, error/timeout/recursion
recovery and no-write checks **7/7**, RU portrait/dark From/To screenshots inspected.
Maintainer accepted that first working preview. Mobile completion-tap chaining is
now implemented and installed: device suite **9/9**, including both direction
chains and leaf closure, repeated successfully; physical finger review of this
refinement is accepted. The final phone matrix is recorded in `phone-final.md`. Other Android/
iOS targets are not accepted.
Installation/runtime evidence is routed in the current `tasks.md` checkpoint. Current
evidence and the next review point are in [tasks](tasks.md). Full feature-wide
acceptance, missing numerical/platform gates and remaining release work are not
closed by those scenario approvals. No publication is authorized.

Separate phone Timekeep fixture: actual Timekeep 1.16.0 loaded with the exact
accepted jira-sync candidate; warning/native tooltip, Start/Stop/readback/
WebView reload and all-old-data preservation passed (**5/5** device checks).
RU portrait/dark warning and stopped screenshots inspected. Maintainer finger
review of warning help and Start/Stop is accepted. 100-mapping/24-field/260-entry
scale checks passed in both themes with real portrait/landscape dimensions;
stacked mobile field-edit panels were accepted. Landscape authoring needed a
further keyboard/header correction, now explicitly accepted by the maintainer. The
final Android engineering pass is now recorded in
`specs/005-mapping-authoring/phone-final.md`: remaining locale/orientation,
board/rule/native-Timekeep scenarios and final portrait recheck completed.
Actual Force stop/launch changed PID 21370 → 29045 and retained exact settings
and all 18 files; this is cold-start evidence, unlike earlier WebView reloads.

Remaining routing is feature-wide T051/T065/T064/T048/T049, not the listed phone
engineering scenarios. The maintainer accepted desktop human usability/speed;
SC-001 disposition and the distinction from three exact timings are below.
The large Android clipboard
rejection is an explicitly accepted limitation; no JSON export is planned here.

## Final local candidate / requirement reconciliation

Local **1.10.0** preparation only; no Git remote writes or publication.
Clean source export: `tmp/005-release-candidate-110/source`, selected paths and
SHA-256 inventory in its parent. User work in `specs/001-kanban-board/spec.md`
is excluded, preserved in the working tree; additive JQL correction is included.
Source export uses an alternate index, not the real staging area.

| Requirements | Final evidence / disposition |
| --- | --- |
| FR-001–008 | Accepted record UI/Save/delete, completion/provenance, captured context and serialized conflict guards; authoring **76/76 EN + 76/76 RU**, drafts **12/12**, owner tests in full unit suite. Note input semantics follow accepted frontmatter-only To Jira refinement, not the superseded body picker. |
| FR-009–013 | Both API/directions/shared data_source/temporary tests/typed failures/privacy in production authoring; preview **32/32**, unchanged accepted 85-case corpus and runtime isolation evidence retained. Unsupported targets fail closed, never host fallback. |
| FR-014–015 | Catalog **41/41**, accepted selective copy/rename/replacement/Discard/Save, original immutability. |
| FR-016–020 | Inspector **40/40 EN + 40/40 RU**, scale **14/14**, inventory **7/7**, completion limits **9/9**; notes/settings/network checks and personally inspected screenshots. |
| FR-021–022 | Timekeep **16/16** desktop plus actual native Timekeep phone cycles/history preservation in `phone-final.md`; accepted warning/partial-total behavior retained. |
| FR-023–025 | Clean scanner **200/200 TS/JS + 22/22 CSS**, **0 Error / 1206 warnings / 0 inconclusive**; accepted risk dispositions in `release-review.md`. Existing CI extended, not replaced. |
| FR-026–027 | Delivery implementation contracts **30/30**, both CI workflows wired; actual **1.10.0 delivery not-run**, **1.9.0 blocked/not-listed**, not rejection or success. |
| SC-001 | Human review accepted with explicit exception below; not three recorded ≤180s runs. |
| SC-002–003 | Production no-write/privacy/readback/temporary-test checks pass; explicit Save/delete are the only intended mapping mutations. |
| SC-004 | 1,111,356-byte/depth-10 desktop Find **88.5ms EN / 86.4ms RU**; full desktop Copy verified. Android large clipboard rejection is an accepted limitation, not a full Copy pass. |
| SC-005–006 | Accepted desktop/physical-phone bounds and locale/theme/orientation matrix; fresh 1.10.0 native **116/116 EN + 116/116 RU** (authoring+inspector), normal/narrow/theme captures. |
| SC-007 | Desktop regression and real phone Start/Stop/cold launch preserve old intervals; exact phone evidence in `phone-final.md`. |
| SC-008 | No scanner Error; original warning categories have explicit accepted dispositions, not a count-only waiver. |
| SC-009 | No release published in this preparation. Store blocker is retained, no GitHub-only confirmation. |

Clean export checks: frozen Yarn install, build/types, **1551/1551 unit tests**,
lint (0 errors), locales, **50/50 Node contracts**, audit (**0 vulnerabilities,
306 packages**), immutable scanner tools and scanner all pass. The first Node
invocation inherited the parent repository's ignored `tmp` and failed the export
eligibility contract. An isolated Git context corrected the harness setup; the
unchanged tests passed. No source assertion/deadline was weakened.

Root/clean/fresh native EN/RU asset SHA-256 are identical:

| Asset | SHA-256 |
| --- | --- |
| `main.js` | `5ac4b62972a97a8b1e2674602f1bea0d448cb77e7c4c45c6475aba2e6621d0cd` |
| `styles.css` | `9461b057f645e9fe4bf1bba6f7902268a85051b70232985c9077fbf6bcc9d3a3` |
| `manifest.json` | `21158c168711b244f86eef4cac2e5f92eda76812d8c443987848ed8faaef9088` |

JS/CSS equal the accepted phone/numerical payload. The manifest-only version bump
does not imply a new physical-phone run. Seven additional native suites began
before the bump under 1.9.0 metadata; their JS/CSS match. Timekeep and both JQL
suites ran under 1.10.0. Exact suite/hash inventory:
`tmp/005-release-readiness/native-matrix-identity.json`.

Visual acceptance: existing accepted unchanged flow evidence retained; fresh
1.10.0 EN dark normal editor, EN light narrow Discard, RU light normal editor and
RU dark narrow expanded Find personally inspected. Actions/layering/wrapping
remain reachable; deep JSON intentionally uses horizontal scrolling. Twelve
fictional public mapping/settings/statistics/board images were inspected and
promoted; no working-note/account screenshots or raw private logs are published.
Public image hashes/capture paths: `tmp/005-release-readiness/public-images.json`.

**Compatibility limit:** exact Linux 1.12.7/1.15.1 + Electron 39.8.3 and Android
16/Obsidian 1.15.1/WebView 158.0.8127.92 only. Minimum 1.10.1 and other OS/hosts
remain **unverified**; preview remains unavailable there. This is a local
pre-release gate with those disclosed limits, not universal compatibility or
standard-store delivery acceptance.

## Human desktop acceptance — accepted with timing disposition

The maintainer explicitly accepts the current mapping UI's clarity and real-human
interaction speed after the desktop review: approximately **30–60 seconds** for a
familiar user who knows the workflow, including nontrivial JavaScript; approximately
**4–5 minutes** for an unfamiliar first-time user is acceptable to the maintainer.
Reported verdict: «Считаю, что проверку по понятности и скорости взаимодействия
реального человека с текущим интерфейсом маппинга плагин проходит».

**Disposition:** human usability/speed review is accepted; no further human
stopwatch runs are required for this review point. The first-time learning interval
is an explicitly accepted exception to treating 180 seconds as a universal human
limit. This is not three recorded independent ≤180-second runs and must not be
reported as numerical proof of that original protocol. Exact completion/search/
index-build timings and other T064/T048/T049 gates remain separate.

### Preparation and original measurement protocol (historical)

User requested a visible isolated test Obsidian for the three human timings.
Opened `tmp/005-sc001-human-20261211/JiraSync-SC001-Test` with its own profile,
without restarting or changing a working vault. Existing board fixture generator
and exact final phone-candidate runtime artifacts are reused; source hashes are in
`tmp/005-sc001-human-20261211/preparation.json`.

Actual host: Linux 7.2.11-200.fc44.x86_64, Intel i7-13700H / 20 logical CPUs /
33,348,186,112 bytes RAM; Obsidian **1.12.7**, Electron **39.8.3**, Chrome
142.0.7444.265, RU/dark, viewport **1026×802 CSS px**.
`tmp/005-sc001-human-20261211/environment.json` records actual environment/input;
`ready.png` personally inspected. Human may resize the window; record that change
with returned timings. This preparation does not establish a timing pass.

Manual JSON sample is loaded, From Jira is empty, both editors/results and native
Save/Close visible. Path `issue.fields.status.name` should yield `"To Do"`;
then `throw new Error("review"); return null;` should yield a diagnostic.
Three fresh Add/Discard sessions, each ≤180s, excluding input preparation/loading.
Instructions also live in test-vault note `SC-001 — Замер.md`. No real Jira/server
is used; sample is the existing synthetic fixture. The review was concluded by the
maintainer's explicit acceptance above instead of three exact returned intervals.

## Required cross-feature regression — additive JQL key-only pages

Defect owner: [Jira Server key-only search](../006-jql-assisted-refresh/defect-2026-12-10-key-only-search.md).
Reuse the existing tests; do not create a duplicate 005-only implementation.

| Contract / path | Existing coverage | Acceptance requirement |
| --- | --- | --- |
| Jira Server key-only search may omit `fields`; real-field requests must still reject omission | `tests/__tests__/kanban/ordinaryApiReview.test.ts` | Both positive normalization and negative real-field omission checks pass |
| Manual board additive discovery/import | `tests/e2e/board/v2-jql-addition.mjs` | Run against `tests/e2e/fake-jira.mjs` omitting `fields` for key-only POST search; verified imports/readback, not only preview |
| Folder additive discovery/import | `tests/e2e/board/v2-jql-folder.mjs` | Same fake behavior; imports and existing scope/safety policies preserved |
| Candidate identity | Root/runtime/dev SHA-256 comparison | Reuse evidence only for identical payloads; rerun affected suites after a rebuild |

Verified correction to the earlier scope note: T059/dev `main.js`
`179508d3e3ef9ad250da6f54796eeb9f1c59383df54c67a31f733ccd439c6b8c` is
byte-identical to the runtime in `tmp/006-key-only-fix-1796908723/`, whose report
records the existing two native JQL suites. Thus this payload includes the fix;
the previous statement that it excluded it was mistaken. T058 evidence alone
does not verify this combined payload. Tooltip-refinement rebuild evidence is
recorded in `tasks.md`. Existing JQL suites were rerun on the tooltip build:
**12/12**, actual Obsidian 1.12.7, `tmp/005-t059-tooltip-jql/e2e-report.json`.
Root and that native run's `main.js`/manifest/CSS are byte-identical:
`3f370ec8f12c54af76b5e0f79edb46fbc0ae5b724545f4dccda653e765eaddec`,
`ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
`4627e0cfa601c9690aebc568c442bb4e40be2daf9924a8b9af12b3d98a6f6195`.
Unit `ordinaryApiReview` is included in the **66/66** targeted run and
**1539/1539** full run (`tmp/005-t059-tooltip-{targeted,unit}.log`).
Installed dev artifacts match the same verified payload; deployment checkpoint
and full-vault preservation evidence are in `tasks.md`.
No live requests or r-vision deployment are part of this acceptance follow-up.

## Partial completion disclosure — T062

Implemented, desktop-verified, installed in dev and accepted by the maintainer.
The existing own-descriptor index carries affected root namespaces; main editors
show a linked native-description advisory after lazy completion indexing.
The 100-visible-options cap alone does not falsely mark an index incomplete.
Input changes clear obsolete text; manual full paths remain usable. Hint rendering
does not schedule preview, fetch or persistence; accepted Tab behavior is unchanged.

Actual Obsidian **1.12.7 / Electron 39.8.3**, native **9/9 EN + 9/9 RU**:
`tmp/005-t062-final-en/e2e-report.json`,
`tmp/005-t062-final-ru/e2e-report.json`; deep manual paths and 50001-property
inputs verified, exact notes/settings/network preserved. Fresh source-specific
EN/RU normal/narrow light/dark screenshots personally inspected.
Existing authoring regression **76/76**, full unit **1549/1549**, targeted
**21/21**, Node **19/19**, build/types/locales/lint passed; scanner full coverage
with **0 errors / 1206 warnings / 0 inconclusive**.

Candidate identity and installation checkpoint: `tasks.md`. After Obsidian
closed, only the differing `main.js` was installed; 306 other vault files,
including settings, were preserved. Dev now contains the verified T062 build.
No working-app restart, r-vision update, live Jira, Git publication or physical
phone acceptance is implied.

## Bounded settings — T061 remaining layout / scale

Desktop scope is implemented/verified and accepted by the maintainer, as recorded
in the current routing above. The following is the retained implementation evidence.
Global layout rows and preview use separate bounded regions (28rem/50vh);
title/add/new-row and Apply/Discard stay outside. Board settings preserve their
actual native modal scroll owner rather than another nested row scroller.
Mapping inventory reuses its existing bound, named focus region and native
keyboard icon buttons. No row/source/data truncation or new store/coordinator.

| Inventory area | Current owner / acceptance |
| --- | --- |
| Custom mappings | Existing `FieldMappingsComponent.ts` / mapping CSS; 100 records, exact multiline tail Edit, no inspection saves |
| Builtins / temporary tests | Accepted T057 catalog and T056 authoring-modal flow retained; retired standalone Test not restored |
| Raw JSON / test outputs | Existing bounded inspector/output owners; current native inspector rerun on 1 MiB/depth-10 input |
| Timekeep periods/groups | Accepted single report region and native disclosure retained |
| Folder refresh rules/details | Accepted bounded inventory, Add outside, independent existing Details/search retained |
| Global layout rows/preview | 8 rows / 24 open fields with long values; each 448 px, all fields/tails/actions reachable |
| Board layout | Actual native modal scrolling (fixture 763 px); no extra row scroller, Cancel preserves Base |
| Connection / property / file / preset selectors | Native existing select/datalist/suggestion/result owners retained; no whole-form overflow wrapper introduced |

Final actual Obsidian **1.12.7 / Electron 39.8.3** reports:
`tmp/005-t061-layout-final-en/e2e-report.json` **52/52** (14 scale + 38 inspector),
`tmp/005-t061-layout-final-ru/e2e-report.json` **14/14**,
existing `tmp/005-t061-layout-final-us7/e2e-report.json` **7/7**.
The existing US7 suite verifies real drag, draft-only changes, Apply/readback,
conflicts and uncertain-save recovery. Its hidden Refresh defect was fixed using
native `HTMLElement.show()` without bypassing the write barrier or replaying writes.
Fresh EN/RU normal/narrow light/dark screenshots personally inspected.
Full unit **1547/1547**, targeted **37/37**, Node **19/19**,
build/types/locales/lint passed; scanner full coverage, **0 errors /
1206 warnings / 0 inconclusive**.

Root/native/dev identity and installation evidence are in `tasks.md`. After the
maintainer closed Obsidian, guarded backup/install changed only runtime/CSS;
305 other vault files, including settings, were preserved byte-for-byte.
The new layout candidate is available in dev for maintainer review.
No working-app restart, r-vision update, live Jira or publication.
All physical-phone checks remain required before publication; wider T064/release
gates are not closed by this desktop scope.

## Bounded settings — T061 review corrections (accepted)

The section-chevron regression is fixed at the shared settings style owner:
its own header `aria-expanded` drives rotation, while the report retains its
native group-state selector. Badge appearance remains scoped to plugin settings.
Folder refresh uses its existing rule list as a bounded focusable region;
Add and modal dialogs stay outside; all rules/actions remain present.
Existing extra-icon edit/remove actions support Tab and Enter/Space.

- New inventory fixture: **100 persisted disabled rules**, real folders,
  **448 px** list height, PageDown, last-rule keyboard Edit and native Cancel,
  Add/Cancel without writes, real transform transitions and reduced motion.
- Final inventory + report: **12/12 EN + 12/12 RU** on actual Obsidian
  **1.12.7 / Electron 39.8.3**:
  `tmp/005-t061-corrected-en/e2e-report.json`,
  `tmp/005-t061-corrected-ru/e2e-report.json`.
- Existing Details/search regression: **8/8** at
  `tmp/005-t061-corrected-details/e2e-report.json` (not separate RU-host evidence).
- Unit **1544/1544**, focused post-style **11/11**, Node **19/19**,
  build/types/locales/lint passed; scanner full coverage, **0 errors /
  1206 warnings / 0 inconclusive**.

Fresh normal/narrow EN/RU light/dark screenshots personally inspected after the
last UI edit. Exact root/native/dev identity and safe installation:
`tasks.md` active correction checkpoint. No working-app restart, settings/notes
changes, r-vision update or live Jira. Corrections await maintainer review;
layout/100-mapping portions remain open. Physical phone remains pre-publication.

## Bounded settings — first T061 scenario (historical candidate)

The large Timekeep statistics report is implemented and desktop-verified;
maintainer review is pending. This does **not** close the full T061 inventory.
The existing Vault reader/totals/send path is retained. The report has one
focusable named scroll region, native group disclosure, wrapped entry paths,
and container-responsive layout; period/send controls stay outside.

- `tests/e2e/board/v2-settings-scale.mjs`: real notes with **20 periods /
  80 groups / 1720 entries**, no report DOM mock.
- Native **5/5 EN + 5/5 RU**, Obsidian **1.12.7 / Electron 39.8.3**:
  `tmp/005-t061-final-en/e2e-report.json`,
  `tmp/005-t061-final-ru/e2e-report.json`.
- **448 px** report height, no horizontal overflow at **690 / 392 px**
  content widths (1440 / 800 px desktop viewports with real host navigation).
  Enter/Space group toggles, report PageDown, final entry and following settings
  checked; exact notes/settings bytes and network ledger unchanged.
- Fresh normal/narrow EN/RU light/dark screenshots personally inspected after
  the last UI edit. The original 390 px desktop-shell limitation is not hidden
  or mislabelled as mobile acceptance.
- Unit **1542/1542**, targeted **28/28**, Node contracts **19/19**;
  build/types/locales/lint passed; scanner full coverage, **0 errors /
  1206 warnings / 0 inconclusive**.

Root/native/dev candidate identity and safe deployment evidence:
`tasks.md` active T061 checkpoint. Only dev runtime/CSS updated with Obsidian
closed; no working-app restart, r-vision update or live Jira.
Next after review: automation/layout inventory and 100-mapping scale.
All physical-phone checks are deferred but **required before publication**.

## Mapping lifecycle — desktop T060

The existing production Save/ownership/lifecycle logic passed without a runtime
code change. `tests/e2e/board/v2-mapping-drafts.mjs` is auto-discovered by the
existing native runner; no second runner or settings coordinator was introduced.

| Case | Evidence / result |
| --- | --- |
| External mappings / registry before Save | Save refused; dirty metadata/form and external data retained |
| Mappings / registry changed inside the actual serialized callback | Revalidated before write; no mapping overwrite |
| Dirty Escape, Escape on the confirmation, physical backdrop, Continue / Discard | EN/RU 1440/390 light/dark; draft retained or discarded as chosen; no settings write |
| Forced unload with a real guest result held at delivery | Worker live at unload, terminated by disposal; replay cannot mutate live or detached UI |
| Queued Save at unload | Actual queue released after disposal; no `saveData` dispatch, no late success |
| Dispatched delayed sample GET at unload | Completion awaited; no ready sample, reopened modal or data write |
| Data and scope | Exact plugin data + all notes/Bases unchanged; only fixture GET/HEAD; no working-vault writes |

Targeted owner checks **63/63**, full unit **1541/1541**, Node contracts
**19/19**. Native **12/12 EN + 12/12 RU**, actual Obsidian **1.12.7 /
Electron 39.8.3**:
`tmp/005-t060-verified-en/e2e-report.json`,
`tmp/005-t060-verified-ru/e2e-report.json`.
Representative conflict and Discard screenshots were personally inspected in
both locales/themes and widths after Notices expired.

All native copies, root and existing dev artifacts match the current tooltip/JQL
payload hashes above; no runtime rebuild or dev redeployment was needed.
This does not prove physical mobile-back or other platform/minimum-host gates.
Queued writes can be cancelled before dispatch; an explicit Save already handed
to the host filesystem cannot be promised rollback on unload.

The snapshots below are **historical**. Their pending-review wording, artifact
hashes and installed versions are not the current candidate or current authority.
Engine/risk/verified-desktop-first approval is accepted; reproduction and
resolution: [preview adoption](preview-adoption.md).

## Historical corrected candidate — isolated checkout

### Visual/keyboard follow-up

Latest incremental corrections: Tab reopens the next level of child paths;
root → nested leaf works with arrows/Tab in both directions. Exact matches
exclude the accepted path and sibling-prefix collisions. Parent metadata
preserves arrays/quoted keys and direct siblings under the 100-option limit.
Discard now shares Remove's native-title/paragraph variant; RU buttons wrap at
390 px without clipping.

Evidence: **70/70**, Obsidian 1.15.1/Minimal, `tmp/005-chain-minimal3/`;
**69/69**, 1.12.7/default, `tmp/005-chain-default112/`.
Full Vitest **119 files / 1462 tests**, `tmp/005-chain-vitest-final.log`;
build/types and lint passed (`tmp/005-chain-{build,lint}-final.log`).
Personally inspected fresh Tab root/nested popups and Discard EN/RU,
light/dark, normal/narrow screenshots after the final UI changes.
The preview security boundary is unchanged; previous security evidence applies.

Latest dev installation: Obsidian closed, vault-layout passed, root and both
tested native payloads byte-identical. Only plugin `main.js`/`styles.css`
changed; **305 other files** including `data.json` preserved.
Private backup/snapshots/report:
`~/.cache/obsidian-jira-sync/dev-005-tab-chain-20261208T144200Z/`.
No restart, settings/note edits, live Jira or publication.

| Asset | Latest installed SHA-256 |
| --- | --- |
| `main.js` | `dbf23f68de4d2193a9da838e8e0dea4fe4b29bc23c47dc9628e494e1ed9100a1` |
| `manifest.json` | `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245` |
| `styles.css` | `81d60c01e8d9c644ec12ba1845cde9f305304d6d0780c65aaefc8e677b448acc` |

Next action: maintainer checks Tab chaining and Discard; no backlog expansion.
Older install records below are historical.

- Separate labelled From/To code excerpts; multiline/complex source remains
  byte-identical through Save/reopen. Production-like Confluence-link regex
  fixture verifies exact source and actual result.
- Metadata columns align without native sibling borders/padding drift.
  Selection uses the host theme palette and is readable in dark/light.
- Removal uses native title + regular body text. Tab accepts/keeps focus;
  Enter accepts/blurs; without completion normal newline/Tab navigation remain.
- Native follow-up: **62/62**, Obsidian 1.15.1 with loaded Minimal,
  `tmp/005-polish-minimal3/`; **61/61**, 1.12.7 default theme,
  `tmp/005-polish-default112-final/`. Default 1.15.1 also passed **60/60**
  before the additional narrow-inventory check: `tmp/005-polish-default3/`.
- Screenshots personally inspected after the final UI changes: multiline
  inventory normal/narrow (800 px desktop window), editor normal/390 px narrow,
  removal normal/390 px, metadata, focused selection in both editors,
  EN/RU and light/dark. Native desktop settings sidebar limits 390 px inventory;
  no host chrome override/mobile claim. Evidence in the above directories.
- Full Vitest **119 files / 1460 tests**: `tmp/005-polish-vitest-final.log`.
  Build/types, lint (0 errors), locales passed; logs `tmp/005-polish-*.log`.
  Security **32/32**, fixed corpus **85/85** rechecked:
  `tmp/005-polish-security115/`. Earlier exact 1.12.7 backend evidence remains
  applicable: the guest/client security boundary is unchanged.

Maintainer reports the rest of the review passed. Exact SC-001 times were not
provided; do not invent them or close the remaining device/mobile/minimum gates.

### Visual follow-up installed in dev

Obsidian was closed; standing deployment authorization applies. Vault-layout
check passed. Root, 1.15.1/Minimal, 1.12.7/default and 1.15.1/security artifact
hashes matched exactly. Updated only `.obsidian/plugins/jira-sync/main.js`
and `.obsidian/plugins/jira-sync/styles.css`; **305 other files** including
`data.json` remained byte-identical. No app restart or live Jira testing.

| Asset | Installed SHA-256 |
| --- | --- |
| `main.js` | `5bcd368bb5ddddb84212e15a9aa9290e74e61b4ba6a4231568be3aeaaebaf8d0` |
| `manifest.json` | `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245` |
| `styles.css` | `d28b82a859ecef0b96a0caf1a989b6923f4123910cf095a6e1a903798b361312` |

Private backup/snapshots/report:
`~/.cache/obsidian-jira-sync/dev-005-visual-polish-20261208T141302Z/`.
Next: maintainer opens dev and checks the five follow-up items at the top of
[manual review](manual-review.md). Prior install records below are historical.

Inventory → selected record → separate field name/Jira tag → both directions →
shared issue/connection/sample → automatic suggestions and 450 ms isolated preview →
explicit per-record Save/readback. Confirmed delete, Discard/Continue,
failed-save retry and snapshot guards preserve adjacent/unknown settings.
To Jira uses manual JSON; note/template inputs, builtins, Find/fold, Timekeep
and release readiness remain pending.

- Native Obsidian **1.15.1** authoring: **37/37**,
  `tmp/005-review-authoring4/e2e-report.json`.
  Повтор на **1.12.7**: **37/37**, `tmp/005-review-authoring112/`.
- Native security/disposal/host-memory: **32/32**, fixed corpus **85/85** on
  **each** exact Linux/Obsidian 1.15.1 and 1.12.7/Electron 39.8.3 target:
  `tmp/005-review-security115/`, `tmp/005-review-security112/`.
- Full Vitest: **119 files / 1460 tests**,
  `tmp/005-review-vitest-final2.log`; build/types passed,
  `tmp/005-review-build-final.log`.
- Actual index-build and 30 current-prefix input→frame timings are in
  `tmp/005-review-authoring4/mapping-timing-report.json`.
- Current screenshots personally inspected: EN/RU × light/dark × normal/narrow,
  narrow To Jira keyboard reachability, highlighted JSON, caret, inventory.
  Evidence: `tmp/005-review-authoring4/mapping-review-*.png`.
- Node guest/provenance/CDP, locales and audit passed:
  `tmp/005-review-{node,locales,audit}-final.log`.

No live Jira test. Corrected candidate installed in dev by maintainer request;
see the handover below. Human UI acceptance, three SC-001
runs/device approval and physical mobile/minimum host remain **unverified**.
Stop for renewed first-scenario review before expanding the remaining scope.

## Corrected candidate — dev handover

Maintainer requested dev update for personal review. Obsidian was closed;
vault-layout check passed. Root build and both exact-tested native authoring
payloads matched before installation.

Changed only `.obsidian/plugins/jira-sync/main.js` and
`.obsidian/plugins/jira-sync/styles.css`. **305 other vault files** including
`data.json` remained byte-identical; manifest already matched. No restart or
live Jira request was performed. Startup and human acceptance remain pending.

| Asset | Installed SHA-256 |
| --- | --- |
| `main.js` | `3a6e003ef6141b79cb484a56ef89d11e650631e1f961ad7286e529418b2ac17b` |
| `manifest.json` | `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245` |
| `styles.css` | `d56bba3d95b7dcff3905978b8ba5531d1f5684edc5f5785ab8682453cc78e29b` |

Private backup, full-vault snapshots and deployment report:
`~/.cache/obsidian-jira-sync/dev-005-review-20261208T132617Z/`.
Next action: maintainer opens dev and follows [manual review](manual-review.md).

## Historical candidate before UI rejection

Real settings → one in-memory fromJira draft → existing scoped sample GET →
typed completion → explicit QuickJS Test → real result/error/timeout.
JSON highlighting and separate Obsidian-name/Jira-tag controls are retained.
No mapping/settings/note writes or guest network/host execution fallback.
Apply, full list, toJira inputs, builtins, Find/fold, Timekeep and release readiness
remain in the approved backlog.

## Historical first-scenario evidence and then-unverified gates

| Gate | State |
| --- | --- |
| Native scenario/privacy/no-write UI | 33/33, `tmp/005-cleanup-authoring-final/` |
| Fixed authored corpus | 85/85 |
| Native security/cleanup | **32/32**, `tmp/005-cleanup-security-corpus-final/` |
| Recursive tail call | `expression-error` / `stack overflow`, clean teardown |
| Repeated normal disposal / settled host memory | Passed; not a hard host-memory security guarantee |
| Completion input→current-prefix frame | 30 samples, max 119 ms / p95 118.7 ms |
| Actual completion index-build time | Unmeasured |
| Device approval / three human SC-001 runs | Unverified |
| Minimum Obsidian 1.10.1 / physical mobile / other targets | Unverified, unavailable |

Measured host: Linux 7.2.11-200.fc44.x86_64, i7-13700H / 20 logical cores,
33,348,190,208 RAM bytes, Obsidian 1.12.7 / Electron 39.8.3.
Native reports record viewport/theme/locale. Narrow desktop is not mobile proof.
The timing report retains every completion interval; scripted interaction does
not replace human SC-001 acceptance.

Fix: guest stack lowered 512 KiB → 64 KiB so tested recursion raises a managed
`stack overflow` instead of a host-stack exception followed by failed cleanup.
The failed WeakSet hypothesis was removed. Disposal, `with(context)` and trusted
mapping semantics are preserved. Full details in [preview adoption](preview-adoption.md).

Full regression: **118 files / 1450 tests**, `tmp/005-cleanup-vitest-final.log`;
Node guest/provenance/CDP **43/43**, `tmp/005-cleanup-node-corpus-final.log`.
Build/types/locales, lint (0 errors) and audit (0 vulnerabilities) passed.

## Historical first-scenario review point (completed; see current routing)

Complete missing timing/human evidence (SC-001, device approval, index-build
latency) and show the first production scenario to the maintainer before
expanding US2+. Unverified is not pass.

## Historical maintainer-approved dev handover

The maintainer accepted the cleanup/scenario result and explicitly requested dev
installation plus a human-review checklist. This authorizes this incomplete stage
in **dev only**, not a release, r-vision rollout or Jira mutation testing.
Human SC-001 and working-host startup remain unverified until their report.
Checklist: [manual review](manual-review.md).

Obsidian was closed; `yarn check:vault-layout /home/JRCD/apps/obsidian/dev` passed.
Installed files match root and `tmp/005-cleanup-authoring-final/` tested artifacts:

| Asset | SHA-256 |
| --- | --- |
| `main.js` | `a621b4ec53ad3a52c1863132b1d9e809ed22f713035ebf2556fe60086720cce5` |
| `manifest.json` | `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245` |
| `styles.css` | `f14a58fcbbbc103cb7655faad7b2d49cb38049f4c98e1bf458a3f943117bb19b` |

Only `.obsidian/plugins/jira-sync/main.js` and
`.obsidian/plugins/jira-sync/styles.css` changed; manifest already matched.
Hashes of **306 other vault files**, including `data.json`, remained unchanged.
No application was started/restarted; startup and manual interactions belong to
the maintainer. Manifest version remains 1.9.0 because this is a development build.

Private backup/report:
`~/.cache/obsidian-jira-sync/dev-005-mapping-preview-20261208T111058Z-336205b1/`.
Its full-vault hash snapshot stays private, outside the repository.
