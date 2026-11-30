# Native V2 settings and collapse revision

2026-11-17. Targeted usability revision, not full Kanban acceptance.

## Changes

- Collapsed RU/EN column titles remain a single vertical line; flex card bodies are explicitly hidden. The DOM paints immediately, before persistence verification. Further persistent toggles are locked during verification; an uncertain outcome requires read-only Refresh rather than replay.
- Board settings use the existing `src/settings/CollapsibleSection.ts` and native Obsidian `Setting` controls. Columns, Card layout and Jira bindings start closed and render lazily. Existing plugin sections retain eager rendering and persisted expansion preferences.
- Columns use the same shared section component, native typed-value toggles and native reorder/remove controls.
- Jira bindings provide title/key/path search, state filters, eight-row pages, explicit account confirmation and removal. Outside-source records remain visible for review/removal. Same-account duplicate identities are rejected; selecting another account alone never changes a binding. Apply saves the draft, Cancel discards it.
- Removed an intermediate sticky footer after actual-host inspection found that it obscured pagination. Refresh is explicitly hidden until needed. Board controls now use native icons.
- Mandatory reuse of existing UI components/styles is recorded in `AGENTS.md`.

## Verification

- Complete units: **478/478**, 45 files. TypeScript passed. Focused source ESLint passed; the repository excludes test paths from lint, so this is not test-file lint coverage.
- Intermediate actual Obsidian 1.10.3 run `/tmp/obsidian-board-e2e.86Pgz3`: **7/7** settings-review checks after the footer correction. Earlier `.qU3dR1` passed native/layout journeys but exposed the obscured pager; its held-save collapse measurement was **97.3 ms**.
- Retained/native regression `/tmp/obsidian-board-e2e.rQoEI8`: **44/44** across V1, V2 native entry, row layout and origin/recovery. Its additional settings latency assertion failed at 340 ms despite already-collapsed DOM: the measurement included the return CDP round trip and two later frames. The revised test samples DOM and elapsed time in the first animation frame scheduled directly by the click, while save verification remains deliberately held. This avoids conflating transport delay with collapse latency; the 250 ms threshold is unchanged.
- Final settings regression `/tmp/obsidian-board-e2e.EzuzLo/e2e-report.json`: **7/7**. First-frame collapse measured **137.9 ms**, with disk verification deliberately held. All three strips are 64 px wide, labels stay within their bounds, and card bodies have `display:none`. Search/pagination, duplicate rejection, explicit second-account confirmation, outside-source removal, Apply/restart and zero Jira requests passed. Together with the retained/native run above this provides **51 passing host assertions across two final runs**, not a claim that the earlier 44/45 invocation was green.
- Screenshot capture waits for all 429 keys to be indexed and finishes CSS transitions to avoid incomplete candidate counts and transitional visuals. The final initial binding count is 430: 429 candidates plus one outside-source record.
- Approved prototype hashes still match; baseline comparison confirms unchanged HEAD and protected loaded artifacts/settings/credentials. No working-vault deployment, commit, release or Jira mutation is authorized by this revision.

## Offline review

A fresh credential-free build with 429 notes is prepared at `tmp/kanban-v2/settings-review-preview/vault`. It does not replace or close the previously opened isolated profile. Open `V2 Review.base`, then the board menu → Board settings. Expand Card layout or Review Jira bindings as needed.

## Visual inspection

Read the final native screenshots directly: dark/light collapsed columns, collapsed settings, expanded Card layout, binding list, focused narrow/light binding review and original plugin settings. The shared border/heading/chevron styling now matches the existing settings; words no longer stack letter-by-letter, controls remain inside the narrow modal and pagination is accessible. Evidence is copied under `tmp/kanban-v2/settings-review-evidence/`, including `review-collapsed-dark.png`, `review-settings-dark.png`, `review-layout-section-dark.png`, `review-bindings-dark.png`, `review-bindings-narrow.png` and `review-existing-plugin-settings.png`.

## Remaining scope

This revision does not complete V2 movements, rich note actions, precise positioning, per-column color controls, compact timers or global presentation settings UI. Timekeep/native executable-preview interoperability, physical mobile/minimum-host behavior and whole-product design acceptance remain separate gates.
