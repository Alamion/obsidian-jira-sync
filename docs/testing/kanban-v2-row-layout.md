# Kanban prototype: row layout and Timekeep visuals — 2026-11-12

Scope: UX prototype, tests and design contracts only; G1 and T008 remain open. The supplied timer screenshot was read directly. No native Timekeep file/store, working vault, neighboring plugin or remote Jira issue is written in this revision.

## Prototype behavior

- Timer totals use 18px tabular numbers, active-session time in parentheses and outlined 26px play/stop icons inside 44px teal/pink targets. Initial examples reproduce short running and long stopped timers. One performance-based shared clock updates text only; Stop freezes totals, Start activates the selected simulated tracker. Preview controls are disabled. No periods, journal entries, worklogs or native tracking state are created.
- Layout is a list of rows with up to three independent fields. Visibility is separate from placement; hidden fields keep their row/position. Assignee and status are distinct fields. Drag by the grip into an existing row/before a chip/new row; reorder rows with buttons or place a field using the keyboard alternative. Invalid anchors/full rows are rejected. Empty editor rows are removed on Apply; hidden field definitions remain.
- Immediate preview uses explicitly labeled demonstration values, including an example priority even if the underlying sample note omits it. It is not a claim about remote issue data. Apply updates only prototype memory; Cancel/global inheritance/local overrides remain separate. Neither field edits nor preview starts/stops the timer.

## Evidence

Final timer-only revision supersedes the initial large styling described above: 30px transparent/borderless control, 18px symbol, 12px total/10px session and a 44px transparent hit extension. No row-layout behavior changed. The UI assertion verifies compact dimensions/transparency and physically stops the timer by clicking four pixels outside its visual footprint, then checks frozen time/no note opening. Keyboard focus styling remains. Final actual-host repeat: **51/51**, exit 0, `/tmp/obsidian-board-e2e.J3Yc5k`; the earlier run below is historical row-layout evidence.

- `RUN_INTEGRATION_TESTS=false yarn test`: **363/363**, 31 files, after the layout implementation. Existing isolated TLS-test warning is expected.
- New `tests/__tests__/kanban/cardLayoutPrototype.test.ts`: **4/4**, independent assignee/status, immutable grouping, hidden-position preservation/new rows, stale/invalid/full targets and empty-row compaction.
- `yarn tsc --noEmit -p .`: passed.
- Focused ESLint on the prototype, layout model and editor: passed with the existing package module-type warning only. Test paths remain ignored by repository lint configuration.
- `OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian OBSIDIAN_EXPECTED_VERSION=1.10.3 bash tests/e2e/run-design-probes.sh --suite prototype`: **51/51**, exit 0; artifacts `/tmp/obsidian-board-e2e.sGrTch`.

Actual desktop pointer/keyboard/clock proof covers large play/stop targets, elapsed-time advancement with stable card DOM identity, stop freezing time without opening a note, independent visibility in the draft only, physical field drag with insertion marker into a three-field row, keyboard split into a separate row, Apply and independent-view defaults. All earlier card drag/menu/column scroll/search/color/safety checks remain. All fixture Markdown hashes/settings bytes/fake Jira ledger are unchanged. Dark/light/narrow board and editor screenshots are retained; `prototype-layout-editor.png` and `prototype-dark-1920.png` were visually inspected.

Early host checks exposed a selector counting description fields in the hidden preview as board content, then a preview sample without priority causing a misleading grouping assertion. Assertions now scope the actual board separately, and the preview explicitly labels complete demonstration data. The final physical-drag and independent-view assertions pass; failed attempts do not count as acceptance.

This proves browser UX, not native note persistence, mobile touch behavior or Timekeep 1.16.0 store interoperability. Product work is assigned to the row-layout/timer follow-up in `specs/001-kanban-board/tasks.md` and remains unchecked. The prototype allows at most eight editor rows as a demonstration guard; no arbitrary docking engine or nested executable layout is introduced.
