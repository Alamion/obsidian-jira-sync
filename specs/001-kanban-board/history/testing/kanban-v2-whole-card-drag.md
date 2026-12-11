# Whole-card drag and ordinary-note placement

## Scope and reuse

Maintainer requested whole-card dragging, a linked note title, reliable drops and independent
ordinary-note movement. Extend `BoardDrag`, `KanbanCard`, `MoveCoordinatorV2`,
`cardPlacement[property].ordinaryColumns` and `saveBoardDraftV2`; no new drag library, note writer,
Jira authority or placement format.

- V2 card body initiates dragging. Title, field links, buttons and inputs remain controls.
  The title is an internal note link with owned click/keyboard activation. Legacy V1 grips remain.
- Drops over top-level cards mean their column, not re-parenting or precise insertion.
  Nested child containers remain invalid destinations.
- A fast V2 gesture can provisionally target a Checking column. DOM is restored before the
  captured coordinator performs fresh validation. Checking is never mutation authorization.
- Wait for drag-start preflight to release the runtime's scoped busy/pin slot before fresh drop
  validation. Otherwise a quick drop races its own GET and receives a false stale-source block.
  Resolve V2 release targets from the actual pointer hit rather than Sortable's possibly stale
  parent. Both bugs were reproduced by the physical fast-Checking regression.
- Recompute eligibility after a collapse save finishes. Native data updates during
  `collapseSaving` can destroy the adapter and mark cards disabled; clearing the flag alone is
  insufficient. The ordinary-note native test expands a fallback column before dragging.
- Exact, bound Jira notes retain scoped preflight/choice/dispatch/pending recovery.
- Genuine ordinary notes in Jira mode save a view-local column assignment, even with a matching
  Jira-looking key/link. Their note bytes, status property, Jira state and journals remain unchanged.
  Stale/broken explicit bindings never downgrade to ordinary placement.
- Local mode still changes one reserved scalar property through the independent local worker.
  Opening/moving does not implicitly reserve a property.
- Ordinary placement rechecks membership, file creation identity, grouping, source token, expected
  local value, operational revision and saved origin. Existing board-save CAS and uncertain-save
  guards serialize persistence; no parallel state owner.
- Configured columns, including aggregates, support ordinary placement. Fallback-column assignment,
  precise insertion/manual ranking, physical-mobile and minimum-host acceptance remain open.

## Accepted isolated desktop checks

- Full offline units: 765/765 passed; TypeScript and scoped source ESLint passed.
- Isolated Obsidian 1.10.3 native suites: **50/50** assertions passed across `v2-us3`,
  `v2-local-drag`, `v2-origin`, `v2-preview-diagnostics`, `v2-note-actions`, `v2-local-menu`.
  This includes fast Checking-drop dispatch, restoration after collapse-save, ordinary placement
  into an occupied aggregate, exact title-link navigation, physical restart, local uncertainty,
  scoped recovery, native menus and the 429-note diagnostics fixture.
- Fresh dark desktop and light/narrow choice/board screenshots were personally inspected:
  link hierarchy, removed grips, menu/close clearance, checking/blocked cues and scroll regions.
- Final repeated `v2-us3` run passed **10/10**, including persisted-origin acknowledgement before
  inspecting saved placement. The RU light 520px board was reopened after setting the locale,
  avoiding a misleading screenshot of retained English DOM from the restart.
- Production build passed outside the loaded plugin; source locale key/placeholder parity is
  469 keys per EN/RU language. Source files and the staged package are checked before handoff.
- These are isolated host/fake-Jira results, not acceptance on the user's dev Obsidian 1.15.1
  or real Jira. The running dev bundle has not yet been replaced by this increment.
- Tests must await persisted origin after native config changes before inspecting saved placement.
  A displayed card in its new column is not proof the Base file has already been saved.
- Retained evidence: `tmp/kanban-v2/whole-card-evidence/`. The authorized Console updater
  `tmp/kanban-v2/dev-rollout/apply-whole-card-update.js` verifies staged hashes, refuses active
  operations, backs up the installed artifacts/settings, replaces only the three bundle files,
  preserves settings and opens a fresh Server board tab. No direct Jira mutations are made.
- Before handoff, all 185 non-generated source files matched the staged production build and
  all three artifact hashes matched. The package is approved for dev review, not installed yet.

## Dev review data

The separately authorized dev setup created TEAMTEST-10/11/12 and KBSMOKE-3/4/5.
Web issue links were added to these six notes and two explicitly ordinary matching-key notes in
the dev review folder. Birth stamps were preserved and no Jira mutations were made by link insertion.
Local notes without an issue have no fabricated link. Secrets/backups are outside tracked files.
