# Native V2 row-layout increment

2026-11-17. Implemented and visually inspected increment, **not full US2 acceptance or final design approval**.

Later collapse/settings/binding revision: see `docs/testing/kanban-v2-settings-review.md` for the shared-component redesign and newer verification.

## Implemented

- `src/kanban/cardLayout.ts`: primitive title/row/cell projection; basename fallback, zero/false, independent visibility, empty indicators, stable row/anchor moves with a three-cell limit. Hidden cells retain their saved positions. Legacy block-only layouts remain readable without render-time migration.
- `src/kanban/settings/CardLayoutEditor.ts`: drag fields beside another field or into a new row; keyboard/no-drag placement, row ordering, searchable property/formula input, add/remove, labels, text/link/tags, empty policy and explicit reset to inherited layout. The editor supports up to eight rows; existing larger saved layouts are not truncated.
- Actual cards and draft preview share the renderer. Preview uses detached primitive values from a current note, not retained Bases entries/Values; it is inert and does not invoke links, timers, note operations or Jira. Only explicit Apply can write view configuration. Cancel leaves both saved configuration and notes untouched.
- The native surface snapshots selectable note/native/formula properties synchronously. A whole-layout override remains view-local; reset deletes that override. Operational Jira membership and identity fields remain independent of visible blocks.
- Field lists, links, wrapping and tags use safe text/native Value paths, not executable templates or raw property HTML. Scalar boolean false is rendered explicitly rather than exposing an unowned host checkbox.
- Native settings are wider, column forms live in a collapsed section, row reorder buttons are compact arrows with meaningful names, and narrow windows stack preview above the editor. Informational read-only text is neutral/compact rather than a dominating orange warning. Column chevrons retain their 44px targets without large raised button frames.
- Style rules are bundled in `src/kanban/cardLayoutStyles.ts` and owned by the V2 surface. The protected loaded `styles.css`/`main.js` are not rebuilt or deployed; this is intentional rather than writing review styles into the live vault artifact.

## Verification

- Red-first pure projection/draft suite: **5/5 failed** before implementation, then green. Additional editor tests cover independent hiding, inert preview, owned drag-token scope and no-drag placement. A renderer test reproduces the host false-checkbox behavior.
- Final complete unit run: **472/472**, 42 files. `yarn tsc --noEmit -p .` and focused ESLint passed (existing package module-type/TLS-test warnings remain).
- Actual Obsidian 1.10.3 `/tmp/obsidian-board-e2e.XY2Htd/e2e-report.json`: **44/44** — saved V1 **19**, V2 native entry **13**, new layout **6**, V2 origin/recovery **6**. Layout checks cover all 429 notes, current formula title, three cells, zero/false, safe links, inert draft preview, physical pointer drag, no-drag placement, Apply/Cancel and physical restart. The layout/native read-only journeys made zero Jira requests and preserved sampled note bytes. The separate origin suite performs its explicit fake fixture move and GET-only recovery; it is not described as a zero-request journey.
- Source provenance regression: Obsidian serializes YAML object keys in a different order. `/tmp/obsidian-board-e2e.TcH55v` reached **3/4** layout checks but correctly retained an unconfirmed save when the old order-sensitive revision comparison disagreed. `captureBoardOrigin` now canonically sorts object keys while preserving array order and all values; a unit test proves a real grouping-direction change still changes the revision. Final host Apply/restart passed without relaxing raw/origin/account checks or replaying a write.
- Earlier `/tmp/obsidian-board-e2e.uykRaU` expected an incorrect `.md` suffix from native `file.name` and used a now-ambiguous details selector in the retained suite. Both tests now target the real native contract/stable section identity. `/tmp/obsidian-board-e2e.0HBqR9` exposed the actual native false-checkbox issue fixed above.
- Disposable preview build/preparation succeeded at `/tmp/obsidian-v2-review.b53aVa/review`, with 429 offline notes and empty credentials. The preview generator now provides a representative inherited tag/assignee/status/priority layout, not just two plain text fields.

## Mandatory visual inspection performed

Native screenshots were read directly, not accepted solely from geometry assertions. Inspected dark/light editor, 760px viewport and light board in `/tmp/obsidian-board-e2e.XY2Htd`. Workspace copies:

- `tmp/kanban-v2/layout-editor-dark.png`
- `tmp/kanban-v2/layout-editor-light.png`
- `tmp/kanban-v2/layout-editor-narrow.png`
- `tmp/kanban-v2/layout-board-light.png`

The first inspection in `/tmp/obsidian-board-e2e.TcH55v` found a cramped side-by-side narrow editor, preview links displayed as raw Markdown, oversized row controls and excessive column-form/warning prominence. These were changed, then the final images were inspected again. Narrow preview now occupies the available width, metadata stays inside cells, links have their real label, and three-cell rows remain independent. The interaction model follows the approved spike's row builder; the pinned spike assets are unchanged.

This is **not a claim of final design parity**: the test source deliberately leaves most optional properties empty beyond its rich first note. Full density/long-content acceptance, card menus, precise card placement, per-column color controls, global settings UI and real Timekeep/executable-preview integration remain subsequent work. Integration cells currently explain unavailability rather than simulate tracking or Jira actions. A final whole-product visual review and design revision remain required before completion.

## Review without deployment

```bash
bash tests/e2e/open-v2-preview.sh
```

Enable community plugins only in the new isolated vault if prompted, open `V2 Review.base`, then ⋯ → Board settings → Card layout. No working-vault deployment, commit, version bump or release is part of this increment.
