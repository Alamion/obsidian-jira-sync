# Final Android acceptance

## Scope and identity

Physical CPH2653, Android 16, Obsidian 1.15.1, WebView 158.0.8127.92,
Timekeep 1.16.0. Only `JiraSync-Mobile-Acceptance-20261210` was changed.
No live Jira actions, working-vault deployment, remote writes or publication.
Human usability/speed was subsequently accepted by the maintainer on PC; the
qualitative timing disposition (not three exact intervals) is in `acceptance.md`.

Final runtime SHA-256:

| Artifact | SHA-256 |
| --- | --- |
| `main.js` | `5ac4b62972a97a8b1e2674602f1bea0d448cb77e7c4c45c6475aba2e6621d0cd` |
| `styles.css` | `9461b057f645e9fe4bf1bba6f7902268a85051b70232985c9077fbf6bcc9d3a3` |
| `manifest.json` | `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245` |

Private backup/installation pointers:
`tmp/005-phone-acceptance/final/installation-final.json`. Plugin unloaded before
transfer; settings retained. The final candidate survived the cold launch.
The user's unsaved typing sample is preserved, not saved as a record, in
`tmp/005-phone-acceptance/final/preserved-draft.json`.

## Results

Relative evidence paths below start at `tmp/005-phone-acceptance/final/`.
Screenshots were opened and personally inspected, not accepted from DOM alone.
CDP touch is not human finger evidence; earlier explicit human acceptance of
selection, preview, completion, mobile layout and landscape input is retained.

| Scenario | Result | Evidence |
| --- | --- | --- |
| RU/EN, real portrait 360×792; light/dark; 100 mappings/exact multiline sources, 260 report entries, 24 layout fields/8 unchanged rows, no browsing writes | Pass, 11 checks each | `portrait-ru-after-cold/`, `portrait-en-verified/` |
| RU/EN, real landscape 792×360/90°; same scale and themes | Pass | `landscape-en/`, `landscape-ru-verified/`; unchanged inventory/layout behavior reused after final focus-only JS correction |
| 100 disabled rules, last Edit, Add/Cancel; board-local 24-field layout/native modal and Cancel; no settings/notes changes | Pass, 6 checks per locale/orientation | `inventory-landscape-en-reloaded/`, `inventory-landscape-ru-verified/`, `inventory-portrait-ru-after-cold/`, `inventory-portrait-en-verified/` |
| 19 builtins, readonly authored directions, selective copy/Discard, real note input, 1,221,036-byte JSON Find/fold/expand/native Back, no writes | Six checks pass per locale/orientation; **whole suite remains failed on Copy** | `inspection-landscape-{en,ru}-verified/`, `inspection-portrait-ru-after-cold/`, `inspection-portrait-en-verified/` |
| Isolated automatic preview, touch child chains/leaf close, error/timeout/recursion recovery, no writes; active To Jira revealed after native animated focus scroll | Pass, 11 landscape / 10 portrait checks | `preview-landscape-ru-scrollend.json`, `preview-portrait-ru-after-cold.json`, `preview-portrait-en-verified.json` |
| Already-open real Timekeep sees external transactional start without reload; its native Stop/Start/Stop preserves every old interval and surrounding Markdown | Pass, 3 checks EN/RU | `native-timekeep-en-stable/`, `native-timekeep-ru-verified/`; later JS edits affect only mapping focus |
| Existing flat/nested Kanban: five exact notes, blank status, parent/orphan, links, disabled mobile moves, child activation, restored workspace, no captured startup errors, unchanged notes/Base semantics | Pass, 19/19 EN and RU | `kanban-smoke-{en,ru}-final.json` |
| User Force stop → launch from icon; new process, exact settings/files/runtime; rules remain disabled; both plugins load | Pass | `cold-report.json`: PID 21370 → 29045, 18 files byte-identical, 100 disabled rules, portrait verified |

The large clipboard rejection is the previously accepted Android limitation.
The failure Notice is truthful; the buffer is not replaced with truncated JSON.
No JSON export was added. Do **not** call the inspection suite fully green or
silently change its Copy assertion.

## Corrections and regression checks

- Short mobile `inspectorLayout` header/footer spacing has one shared owner,
  `src/styles/kanban/dialogs.css`, rather than authoring-only duplication.
  Catalog/rule editor retain usable scrolling content; rule draft help scrolls
  inside the existing list.
- Expanded JSON hides only its duplicate toolbar title in short/wide mobile
  windows. Query/actions/status share a row; Find leaves at least 80 CSS px of
  document. No control or source is removed.
- Android animated focus scroll finishes after the first CM frame. Mapping
  reveal handles CM updates/scroll requests, viewport/panel resize and native
  `scrollend`; deliberate pointer scrolling opts out of scroll-end correction.
  Frames, observers and listeners have modal cleanup. Failed intermediate
  attempts/geometry are retained in `preview-landscape-ru-*`.
- Test adapter corrections: stable visible Timekeep Start (native plugin has
  hidden duplicates); flush native workspace layout before reload; ADB screenshots
  after WebView reload. These are harness corrections, not product fixes.
- New disposable fixtures: disabled rules/folders, separate local-format board,
  native Timekeep note and existing manual note-input fixture. No earlier timer
  history or original board was reset/overwritten.

Checks: full unit **1551/1551**, build/types, lint, scanner, native desktop
authoring and inspector/inventory suites; logs `tmp/005-phone-final-*`.
Transport/fixture contracts pass in `tmp/005-phone-final-fixture-contract.log`.
Final readback `tmp/005-phone-acceptance/final/final-integrity.json` confirms exact
settings/notes, unchanged semantic Base configuration and all 100 rules disabled.
Phone left in RU/portrait on `START.md`, without an open draft. Final
`git diff --check` passes.

## Boundaries

This closes the listed Android engineering scenarios, not a feature-wide release
or other-platform gate. Minimum Obsidian 1.10.1, iOS/other Android/WebView targets,
human numerical SC-001 and remaining T051/T065/T064/T048/T049 work are not inferred
from this pass. Final broader human sign-off remains a maintainer decision.
