# Additional release-delta review

Maintainer accepted these corrections and explicitly waived a further Android
run before committing/releasing the exact reviewed 1.10.0 candidate.
This is an approved verification exception, not new physical-device evidence.
Current external release execution is tracked in `release-execution.md`.

Baseline: published `1.9.0` / `20fca9c9f47d89caec101dc03c979c49abfb015b`.
Candidate: complete `1.10.0` working tree, including new modules. The explicitly
requested reviewer is read-only and has no execution tools; parent independently
verifies findings. A second pass uses the actual parent-generated adjacent delta
in `tmp/005-additional-review/adjacent-release-delta.diff`.

## Confirmed findings / reuse decisions before fixes

- **D1 High — saved custom mapping disappears at reload.** Parent red regression
  in existing `tests/__tests__/kanban/settings.test.ts` saves custom nested-field,
  statement-body, harmless substring and no-execution sentinel sources, then calls
  actual `loadSettings()`. The old default sample/substring validator drops them.
  Reuse `safeStringToFunction(..., false)` through the existing load transformer,
  matching `saveMappingRecord`'s trusted compilation without executing sources.
  Preserve string bytes and mapping signatures; no new evaluator/fallback.
  Existing compilation-error Notice remains for genuinely un-compilable sources.
- **D2 Low — misleading note-input blocked status / no Reload action.** Parent
  red unit in existing `mappingInputs.test.ts` confirms distinct note states are
  collapsed to `note-missing`. Reuse `MappingTestInputs.describe()` and native
  `Setting` extra-button `refresh-cw` pattern already used for samples; add an
  explicit reread of the same selected note (no autosave/automatic source switch).
  Preserve snapshot/generation cancellation. Distinguish read failure from YAML
  failure in the existing note reader; both remain non-writing and non-executing.
  An additional real-keyboard check exposed that the initial ExtraButton was not
  focusable in the actual host. Replaced it with native `Setting.addButton` +
  icon/tooltip so Tab/focus and Enter use built-in HTML button behavior, not a
  parallel keydown listener. Keep this regression, not only pointer activation.
- **D3 Low — version gate accepts unchanged diff context.** Parent red Node
  regression confirms an unchanged context `"version"` passes. Read only added/
  removed version-key lines and reject formatting-only same-value changes.

Red evidence: `tmp/005-additional-review/r{1,2,3}-red.log`. The initial D1 run
first exposed a missing `register` method in the plugin test mock; the fixture was
corrected before the genuine dropping-mapping failure was recorded.

## Risk dispositions

Second-pass findings independently reproduced before fixes:

- **D4 Medium-low — column count loses configured header color.** Existing
  actual-host `v2-us6` fails `rgb(238,238,238)` vs muted `rgb(92,92,92)`.
  Extend the existing V2 column-header rule in `src/styles/kanban/board.css` with
  scoped count inheritance; do not restore inline static styling or affect V1.
- **D5 Confirmed after native check — recovery Refresh initially visible.**
  Added initial rendered-visibility assertion to the existing appearance suite;
  it fails in actual Obsidian despite `hidden=true`. Reuse native `.hide()`/
  `.show()` alongside the semantic hidden flag, as in global settings, without
  altering unconfirmed-save/readback behavior. Recheck `v2-us7` recovery.
- **D6 Confirmed with unit fixture — drag cleanup discards existing modal height.**
  Existing `dragImage` owner removes a prior inline height (including its priority).
  Preserve/restore that declaration while clearing only the temporary lock;
  leave initially absent height absent. New cases in the existing layout editor
  suite cover both forms, including `!important`.

Evidence: `tmp/005-additional-review/appearance-red/e2e-report.json` and
`tmp/005-additional-review/drag-red.log`. The second reviewer pass found no other
confirmed issues in adjacent scoped transport/configDir/JQL/Timekeep/popout changes.
The reviewer also re-read D1–D3 corrections and reported no further confirmed
findings. All execution and screenshot claims remain the parent's, not the
read-only reviewer's.

- Native store observations remain operator-acquired metadata plus actual file
  hashes, not an automatic standard installer; already documented limitations.
  Do not equate fixtures with delivered release.
- A worker-level engine failure fails closed; accepted session-unavailable policy
  is not a request for unsafe fallback or automatic retries.
- The candidate `selected-paths.txt` includes deletion paths intentionally:
  alternate-index `git add -A -- <explicit paths>` needs removed paths to stage
  relocations/deletions. Do not silently drop those paths or call this stale merely
  because the old files no longer exist. This file is not a copy-only manifest.

## Verification / checkpoint

All six confirmed findings have narrow corrections and retained regression
coverage. The read-only reviewer rechecked D1–D3 and D4–D6 in separate follow-up
passes and reported **no further confirmed findings**. This is not a guarantee of
exhaustive coverage or execution by the reviewer.

Parent execution:

| Gate | Actual result |
| --- | --- |
| Full root unit suite after D1–D6 | **1556/1556**, 125 files, `unit-final2.log` |
| Final lint/build/types/locales | Pass, `*-final2.log` |
| Final scanner | **200/200 TS/JS + 22/22 CSS; 0 Error / 1206 warnings / 0 inconclusive** |
| Frozen clean export install/build | Pass, `candidate/{install,build}.log` |
| Clean targeted settings/input/layout/composition suite | **61/61**, `candidate/targeted.log` |
| Clean Node contracts | **51/51**, `candidate/node.log` |
| Audit with unchanged dependency locks | **0 vulnerabilities**, `audit.log` |
| Final exact-payload native matrix | **5/5 runs, 337 checks**, `final-native-matrix.json`; every runtime hash matches root/clean |

Earlier 1.12.7 EN/RU and 1.15.1 production authoring runs passed **80/80** each
before the keyboard refinement. The subsequent native keyboard check exposed
an unfocusable ExtraButton (retained failed evidence `native-keyboard/`).
After replacement with the native HTML ButtonComponent, EN/RU **81/81** each
passed, including focus/Enter, real host reload and execution of the persisted
custom mapper. The final matrix repeats affected authoring/inspector/appearance/
global-drag cases against the final D4–D6 bytes rather than reusing those older
runtime hashes as exact final-payload proof.

Final native coverage: actual **1.12.7**, appearance **7/7**, global settings/
physical drag/recovery **7/7**, EN authoring+inspector **121/121**, RU
authoring+inspector **121/121**; actual **1.15.1**, EN authoring **81/81**.
All use Electron 39.8.3 and the final candidate bytes
(`final-verified-runtime-matrix.json`). The appearance suite's injected failed
verification uses the real native setter; Refresh independently verifies persisted
width 300 with exactly one setter dispatch, no replay. A supplementary appearance
rerun **7/7** captures the recovery footer after scrolling it fully into view:
`final-appearance-visible/appearance-unconfirmed-refresh.png`.

Personally inspected final screenshots: all eight note-reload EN/RU × light/dark ×
1440/390 captures, expanded/collapsed custom-color headers, narrow appearance
editor, the fully revealed board recovery footer, global unconfirmed recovery and
RU narrow global layout. Native button wrapping in narrow note input remains
within its existing row/scroll region; focus/Enter and reload recovery pass.
The global/editor drag tests confirm preserved layout persistence; prior inline
height value/priority restoration is additionally covered by the red/green unit.
Two fictional public board/layout images were regenerated against these final
bytes and personally inspected before replacement (`public-images.json`).

Fresh numerical/privacy evidence, same final hashes:
completion max **117.6ms EN / 118.4ms RU**, p95 **117.3 / 116.9ms**,
index build **2.1 / 2.9ms**; 1,111,356-byte/depth-10 JSON Find
**165.4 / 161.6ms**. Both privacy reports pass with zero leaks/forbidden packets.
Source: `final-technical-measurements.json` and original per-run reports. The
script's human-timing fields remain unverified by design; the previously accepted
maintainer human-usability/timing disposition is retained, not replaced with
fabricated human runs.

The first full-unit run hit the outer shell's 120s limit during concurrent work
and recorded a 30s workload timeout. It is not a pass. The unchanged suite then
passed **1553/1553**, and after D4–D6 passed **1556/1556** with reduced concurrency
and a larger outer budget; the workload test's own deadline was not changed.

Final built root and clean runtime hashes match (`final-runtime-hashes.json`):

- `main.js`: `a07db0a22c7435ed4071c9d054aa8198e68f38ce9f17e62198e7491d4240a7a0`
- `styles.css`: `4373daa2d2bcc51655ff3bebbe552f78d06fef0fa1a02ee7594d8aedb3b2eccf`
- `manifest.json`: `21158c168711b244f86eef4cac2e5f92eda76812d8c443987848ed8faaef9088`

Final source/export location: `tmp/005-additional-review/candidate/`.
Runtime-only install/review files: `tmp/005-additional-review/candidate/artifacts/`.
Earlier clean candidates and phone acceptance belong to their recorded prior
runtime hashes. Physical Android, minimum 1.10.1 and other platforms were not
retested by this review, and no new preview target is enabled.
No commits, deployment, working-vault restart, live Jira or publication; protected
user spec remains unchanged and excluded from the selected candidate.
