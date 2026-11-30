# Kanban prototype: context menu and color follow-up — 2026-11-12

Scope: in-memory prototype and design/task contracts only. The supplied screenshot was read directly as the visual reference. No working-vault deployment, product source change or live Jira mutation/request occurs in this revision; G1 remains open.

## Changes

- Header count inherits the exact title/chevron color, including custom colors and collapsed strips.
- Three-dot actions use a 272px non-modal anchored menu with SVG icons, compact labels and separators. It flips/clamps inside the viewport, scrolls internally, closes on outside click/Escape/parent scroll/rerender/resize and restores trigger focus on Escape. Arrow/Home/End navigate enabled items. Explicit parameter or destructive-confirmation actions may still open their own dialog; the menu entry itself never does.
- A standalone data-only preset catalog defines nine families and 263 declared English/Russian aliases, including gender/plural forms of completed/closed/resolved. Lookup normalizes Unicode/case/spacing/separators/ё and explicit qualifiers, not status IDs. Unknown names/negations and conflicting represented families remain neutral; no substring-based green guesses or metadata fetches. Explicit manual color wins; reset removes it. The sample starts from inferred defaults instead of copied manual accents.

## Validation after the last prototype edit

- `RUN_INTEGRATION_TESTS=false yarn test`: **359/359**, 30 files. Existing isolated TLS-test warning is expected.
- `tests/__tests__/kanban/statusColorPresets.test.ts`: **18/18**, including every declared alias, negated/unknown strings, ambiguous aggregation, category fallback and override priority.
- `yarn tsc --noEmit -p .`: passed.
- Focused ESLint on `docs/prototypes/kanban-v2/{prototype,board-state,status-colors,serve}.mjs`: no errors, existing package module-type warning only. Test files remain excluded by the repository lint config.
- Actual isolated Obsidian command: `OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian OBSIDIAN_EXPECTED_VERSION=1.10.3 bash tests/e2e/run-design-probes.sh --suite prototype`: **42/42**, exit 0. Artifacts: `/tmp/obsidian-board-e2e.BSgijb`.

The UI proof checks compact non-dialog geometry, keyboard menu navigation, Escape/focus return, outside dismissal, identical expanded/collapsed header colors, automatic RU/EN green, manual override/reset and all previous physical-drag/scroll/search/note-operation journeys. Full fixture Markdown hashes, settings bytes and the fake Jira ledger remain unchanged. The menu screenshot `prototype-context-menu-dark.png` was visually inspected against the supplied reference. This is desktop browser/UX evidence, not native product Menu integration or physical-mobile proof.

The static server was restarted to expose its new allowlisted module. No credential paths or Jira proxy were added. Native-product implementation remains assigned to unchecked T041–T046 and associated acceptance tasks in `specs/001-kanban-board/tasks.md`.
