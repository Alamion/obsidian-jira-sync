# Native settings usability and interaction latency

2026-11-17. Follow-up to `docs/testing/kanban-v2-settings-review.md`; not whole-product Kanban acceptance.

## Interaction changes

- Collapse no longer locks all column controls until the host saves the `.base` document. It paints immediately and coalesces further presentation intent while one exact-origin save is verified. Only confirmed saves permit subsequent queued intent; an uncertain result stops the queue and requires explicit read-only Refresh. Jira/note writers remain disabled for new V2 moves.
- Unchanged card content is reused across native result updates. Collapse-only renders retain column DOM as well. Content signatures include primitive note/formula values, layout, file basename and operation/membership state, so real content changes still repaint. Native document persistence still has host latency; this is not a promise of zero-time disk saves.
- Search uses a 160 ms trailing debounce. Literal, case-insensitive visible matches are wrapped in text-only marks; links and event-owned nodes are preserved, no HTML is evaluated, and clearing removes marks. Current grouping values was an inspector for raw grouping-property values (several can belong to one column), not another column list. Its redundant board-menu entry is removed; raw values remain selectable in column settings.

## Settings changes

- Column names update their existing shared section title on blur/Enter. Child column sections reuse existing theme tokens/components but have bounded, distinct card-like surfaces instead of another identical nested left border.
- Column grip and trash controls live in the closed section header. Selected represented values have their own grips and trash controls; available source values and explicitly typed new values can be added. Removing a value removes only its column association, never a note/property. Removing a column retains the prior placement/routing cleanup contract.
- Field and row grips use native following drag images, insertion gaps and owned drag state. Modal height is held only during drag so insertion gaps cannot recenter the modal underneath the pointer. Escape/drag-end/unload clean the preview. Native grips also support arrow-key reordering without a separate placement form.
- Field visibility is inside Field settings. Trash is at the field’s top right. Custom label commits the visible editor name on blur/Enter; whitespace-only labels fall back to the property name, as do property edits without a custom label. Card title controls are directly above the first row; row up/down buttons and Position without dragging are removed.
- Optional `horizontal` is validated by the strict V2 layout codec and renders label/value on one line. Missing values preserve the existing vertical behavior. Preview remains inert; Apply/Cancel retain their draft-only semantics.

## Connection defaults

Built-in `self`, `link` and `openLink` mappings in `src/default/obsidianJiraFieldsMapping.ts` provide Jira URLs. `connectionSuggestion.ts` compares only those already-cached frontmatter fields against compiled configured HTTP(S) origins and base paths. It handles browse links, Markdown links and REST self URLs, including numeric Jira IDs. Wrong hosts/paths/keys, credential-bearing URLs and conflicting accounts do not select a default. The matcher is rebuilt only when configured IDs/URLs change; a weak cache avoids retaining historical metadata objects and repeated URL parsing.

A unique match **preselects a connection only**. It never writes a binding, grants operational membership or sends a request. Existing confirmed bindings take precedence; explicit per-note Confirm and Apply remain required. This intentionally preserves the approved explicit-membership contract rather than silently converting URL evidence into Jira-write authorization.

## Verification

- Complete unit suite: **483/483**, 46 files. TypeScript and focused source ESLint passed (existing module-type/TLS test warnings remain).
- Intermediate native run `/tmp/obsidian-board-e2e.UHybPa`: **29/29** across settings/collapse, layout/search and native entry. Held-save rapid toggles retain unchanged card content; source note bytes and fake Jira ledger remain unchanged by the UI journeys.
- Earlier `.cEMZOy`, `.Y79Dkt` and diagnostic `.S11yhj` runs exposed insertion-driven modal recentering and a test target outside the modal. The modal-height hold fixes the real drag geometry; the test closes expanded field settings before targeting another row. Drag testing physically initiates an HTML drag and delivers its captured native payload through CDP; it does not fabricate an editor token.
- Final expanded native regression `/tmp/obsidian-board-e2e.BETAyU/e2e-report.json`: **57/57** (settings 10, layout/search 9, V2 native entry 13, retained V1 19, origin/recovery 6). Held-save first-frame collapse measured **27 ms** on 429 notes. Rapid toggles, retained content, native column/value/row/field drag, blur/Enter names, blank fallback, horizontal preview, debounced link highlighting, URL suggestion without binding, explicit confirmations and physical restart passed.
- The expanded row test additionally exposed top-margin collapse moving the insertion gap outside its event-owning list. Sortable lists now establish a formatting context, preserve a gap under a stationary pointer, and suppress scroll anchoring during the drag. `.naMqb4` passed the targeted **19/19** before the final complete run. The URL fixture initially contained conflicting A/B `self`/`link` evidence and correctly selected nothing; the positive test now aligns both fake URLs, verifies no binding is inferred, and restores its deliberately prepared fixture bytes afterward.
- Read the final native screenshots directly, including dark child columns/insertion gaps, light/narrow reordered layout, horizontal preview, highlighted native link and narrow binding review. Workspace copies and report: `tmp/kanban-v2/settings-usability-evidence/`. Native drag images are configured through the host drag API; CDP page screenshots show insertion gaps, not the OS-owned cursor image. Physical mobile and exact minimum-host behavior remain unverified.
- Baseline comparison and approved prototype hashes passed: protected loaded artifacts/settings/credentials and HEAD are unchanged. No working-vault deployment, commits, version bumps or releases occurred.

## Review build

Fresh credential-free review vault: `tmp/kanban-v2/settings-usability-preview-r2/vault`. It was launched as a separate desktop test process with its own profile, initially opening `V2 Review.base` / Local stages. The previously open test profile and working vault were not stopped or modified. Updated `START HERE.md` describes the new grips, search, field controls and explicit URL-based suggestions.

Outstanding broader scope remains in `specs/001-kanban-board/tasks.md`: V2 moves, rich note menus, precise placement, column-color controls, timers, global presentation settings and final whole-product design acceptance are not completed by this revision.

## Empty fallback-column follow-up

`Unlisted` and `No value` were incorrectly disabled because they lack configured column definitions, not because their card count was zero. Both now use independent optional view-local `fallbackCollapsed` booleans, the same immediate/coalesced save path, and persistent restart restoration. Older V2 payloads without this field remain readable and expanded by default. The codec rejects nonboolean/unknown state, and operational revisions exclude this presentation state. Search-only collapse remains transient. Explicit first-use collapse can save an otherwise absent view configuration without creating Jira membership.

Verification: **485/485** units, TypeScript and focused source ESLint passed. Actual Obsidian 1.10.3 `/tmp/obsidian-board-e2e.dgfrQt/e2e-report.json`: **33/33** across settings/collapse, native entry and row layout. The new check collapses both zero-card fallback columns and verifies saved booleans; physical restart restores all five manually collapsed strips. Directly inspected `tmp/kanban-v2/fallback-collapse-evidence/review-empty-fallbacks-collapsed.png`. UI journeys retain note bytes and issue no Jira requests. Fresh offline build: `tmp/kanban-v2/fallback-collapse-preview/vault`; existing desktop windows were not restarted for this follow-up.

The maintainer's requirement to embed these same presentation editors in global plugin defaults is explicitly recorded under US7/T050–T054 in `specs/001-kanban-board/tasks.md`. This remains mandatory future work with shared components and sparse view inheritance/reset, not a separate form implementation or a claim that the global settings UI already exists.

Subsequent maintainer-approved behavior: both fallback columns now start **collapsed** when no state is saved; explicit saved false still wins. See `docs/testing/kanban-v2-us6.md` for this default change and the next width/color implementation increment. The earlier expanded-default evidence above is historical, not the current default.
