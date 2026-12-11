# Kanban V2: six review corrections — 2026-11-12

## Scope

This is a revision of the in-memory UX prototype, not product UI implementation or G1 approval. No live Jira request, new remote issue, working-vault change or neighboring-plugin edit occurs in this revision. The existing live V1 sandbox is unchanged and does not gain these features.

Read-only reference: `../obsidian-kanban/src/components/Item/ItemMenu.ts` (note-link, duplication, insertion before/after, top/bottom, delete) and its board modifiers. Operations are adapted to one-note-per-card; no text-card storage/importer or executable neighbor code is incorporated.

## Implemented prototype changes

1. Ordinary notes, including a note with an incidental Jira-shaped key, move in Jira mode through independent per-view assignments/order. No Jira-route choice, status property, remote request or journal. Confirmed Jira cards retain routing prompts. This is not a fallback after a Jira failure.
2. Chevron buttons have >=44×44 CSS-pixel hitboxes in expanded and collapsed columns; the glyph no longer defines the target. The test actually clicks near a collapsed button's edge.
3. Three-dot menu: open/rename, duplicate as local, copy its note link, create before/after, column/position choice, move up/down/top/bottom and confirmed deletion. Delete confirmation explains note trash, not remote deletion; Escape cancels. A duplicate has no Jira identity or running timer. Note-writing actions are disabled for the modeled ownership/verification/recovery faults. Copy uses the actual clipboard only on an explicit copy click and offers manual selection if unavailable.
4. Stable view-local order supports exact positional insertion and visible drag markers. Same-column reorder makes no transition choice. Hidden neighbours are not reconstructed from the filtered list. Position alternatives remain available in the menu. Native Bases sort and Jira Rank are not written.
5. Dense sample content adds nine ordinary notes to each expanded workflow column. Each body is bounded and independently scrollable beneath its stationary header; overscroll is contained, page height is bounded, neighbour scroll positions remain independent. Horizontal board scrolling is separate.
6. Nonempty search derives zero-match collapse without writing manual flags; clearing it restores manual state. Existing manual strips never auto-expand for matches. An explicit expansion during one query is transient. Only chevrons control manual collapse; settings expose accent, background and title text colors with reset, not collapse checkboxes.

## Validation

- New pure tests: `RUN_INTEGRATION_TESTS=false yarn test tests/__tests__/kanban/prototypeReview.test.ts` — 4/4. Exact insertion, two-view isolation, hidden-neighbour order/stale anchors, transient/manual collapse and safe duplication. The initial missing-module bootstrap was not counted as a behavioral red test.
- Full suite after changes: `RUN_INTEGRATION_TESTS=false yarn test` — **341/341**, 29 files. Existing isolated TLS warning remains expected.
- `yarn tsc --noEmit -p .` — passed.
- Focused ESLint on `docs/prototypes/kanban-v2/{board-state,prototype,serve}.mjs` — no errors; existing package module-type warning only. Test files are ignored by project ESLint, not falsely counted as linted.
- Actual isolated desktop command: `OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian OBSIDIAN_EXPECTED_VERSION=1.10.3 bash tests/e2e/run-design-probes.sh --suite prototype` — final **33/33**, artifacts `/tmp/obsidian-board-e2e.Z7MV7z`. Includes a matching search inside a manual strip and wheel overscroll at a column's lower boundary. Earlier 28/28 and 31/31 runs were superseded by this expanded pass.

Original product source, loaded artifacts and private configuration hashes match the preparation baseline. The current static server and imported placement module return 200 on port 4177. The 125 task IDs remain intact, with only T001–T007 complete and T010/G1 still unchecked.

The UI suite uses real CDP pointer/key/wheel input and native HTML drag interception/drop, not dispatching only synthetic DOM events. It checks the insertion marker/exact final order, independent scroll/page bounds, chevron edge hit, all three computed colors, empty-search restoration, ordinary Jira-mode placement, menu actions/cancellation, narrow keyboard dialogs and dark/light screenshots. Full-vault Markdown hashes, settings bytes and fake-Jira ledger stay unchanged despite in-memory deletion/duplication. Unit tests and this browser UX proof do not establish product file persistence, native trash behavior or real Jira transaction/recovery integration for the new features. Physical mobile/touch and all product acceptance remain pending.

## Contract and gate

Updated `specs/001-kanban-board/spec.md`, related contracts/data model/plan/quickstart and the existing 125-task queue. The queue's G1 revision table assigns new requirements to concrete implementation/test tasks without marking future product work complete. T008/T009 remain separate feasibility gates; T010 remains unchecked. Maintainer feedback must be reviewed again before product implementation.
