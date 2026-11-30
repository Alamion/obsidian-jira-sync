# Feature Specification: Configurable Obsidian Kanban and Jira Settings UX

**Feature Branch**: `001-kanban-board`

**Created**: 2026-11-10

**Revised**: 2026-11-12

**Status**: Draft

**Accepted platform scope (2026-11-11; clarified 2026-11-12)**: Board-triggered Jira mutations initially require desktop Obsidian with the already accepted controlled mutation transport. On mobile, board viewing, note refresh and existing synchronization commands remain available; board actions cannot dispatch Jira changes and explain the desktop requirement. This Jira transport restriction does not apply to local-stage moves. No uncontrolled fallback is introduced. Plugin mobile compatibility and minimum version remain unchanged.

**Input**: Replace the case-specific board creation form and rigid issue cards with a native Bases Kanban view that supports global defaults, per-view overrides, mixed ordinary and Jira-linked notes, configurable cards, compact columns and independent local or Jira workflows. Preserve safe Jira transitions and recovery. Improve raw issue inspection, long Timekeep history and field mapping authoring. Old Kanban board migration is an external temporary-script task, not a plugin feature.

**Product goal**: A usable Obsidian work surface enhanced by Jira, rather than a fixed Jira data display. Users must be able to organize hundreds of notes into their own workflow, read the information they choose and act on links and timers without opening each note or writing configuration syntax.

## Clarifications

### Session 2026-11-12

- Q: Must an ordinary card without Jira have its own note in the vault? → A: Yes. Every card represents a separate note; a Jira binding is optional. Fileless text cards stored inside a board are out of scope.
- Q: Must a board support working stages independent of Jira status? → A: Yes. Each board explicitly selects either local stages, whose moves change only a local note property, or Jira grouping, whose Jira-linked moves validate and synchronize Jira changes.
- Q: May one board column represent multiple Jira statuses, including workflows with statuses intentionally absent from the board? → A: Yes. A column may group several statuses; configured routing rules and the issue's currently allowed transitions determine the target, with an explicit user choice when ambiguous. A board may intentionally omit statuses belonging to other departments; their presentation follows the next clarification.
- Q: How should the board present cards whose current status is not represented by any configured column? → A: Each board chooses either one shared fallback column or hiding these cards with a compact count and an action to inspect them without adding workflow columns.
- Q: What compatibility with the old Kanban board belongs in the plugin? → A: Shared notes only. Neither an importer nor bidirectional synchronization of board formats belongs in the plugin. A separate temporary migration script for the maintainer's personal board is requested as an external follow-up; it MUST NOT enter plugin source or its bundle.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Open a native board over a chosen set of notes (Priority: P1)

A user selects Kanban as a view of an existing Bases source, without running a plugin creation command. Ordinary notes and Jira-linked notes appear together, grouped by a chosen property. The board shows the selected workflow, not every status used across the organization.

**Why this priority**: This is the core value: a visual overview of work. Everything else builds on it, and it is useful even if the board is read-only.

**Independent Test**: Select Kanban on an existing base containing ordinary and synced notes; configure a subset of status values without editing files. Switch to another native view and back. Verify source membership, formulas, filters and saved board settings are retained.

**Acceptance Scenarios**:

1. **Given** notes with statuses "To Do", "In Progress" and "Done", **When** the user opens the board, **Then** three columns are shown and each note is a card in the column of its status.
2. **Given** the board is configured with the columns "To Do, In Progress, Review, Done" and no note is in "Review", **When** the board is opened, **Then** the empty "Review" column is still displayed in the configured position.
3. **Given** a note whose status is not among the configured columns, including an intentionally omitted status from another department, **When** the board is opened, **Then** it appears in one shared fallback column or is excluded from workflow columns with a compact count and an action to inspect excluded cards, according to the saved board policy; a dedicated column for every Jira status is not required.
4. **Given** a note with no status value, **When** the board is opened, **Then** it appears in a clearly labeled "no value" column.
5. **Given** the user changes the grouping field (e.g. from status to assignee), **When** the board refreshes, **Then** columns are rebuilt from that field's values.
6. **Given** a board that has been configured once, **When** the user closes and reopens the board or restarts the app, **Then** the same columns, order and settings are restored.
7. **Given** a Bases source containing an ordinary note without Jira fields and a synced Jira issue note, **When** the board opens, **Then** both notes render as cards using the configured title and grouping properties; the ordinary card opens its own note and does not dispatch Jira requests or create Jira pending-synchronization records.
8. **Given** an existing base with filters and formulas, **When** the user selects Kanban and later switches to another native view, **Then** the same underlying notes remain usable, source filters are respected, and no separate plugin creation command or one-time configuration wizard is required.
9. **Given** hidden unlisted cards and notes excluded by source filters, **When** the user inspects the hidden-card count, **Then** only unlisted cards admitted by the current source and active filters are listed; inspecting them does not create workflow columns or expand write authorization.
10. **Given** an existing saved board from this plugin, **When** it is opened after upgrading, **Then** supported settings and its Jira behavior are retained; an unsupported configuration is explained without being silently overwritten or causing note or Jira changes.
11. **Given** an ordinary note with a Jira-shaped key or an incidental Jira link and only one configured connection, **When** a V2 board opens or a move is requested, **Then** the note is not automatically treated as bound to Jira and sends no Jira requests. New Jira bindings require explicit confirmation; legacy V1 resolution is confined to the verified originating V1 view.

---

### User Story 2 - Rich cards with clickable data (Priority: P1)

The user chooses the card's title source and ordered content blocks: text properties, links, tags and integration actions. Jira key, summary and status are available but not mandatory visible content. Links to other notes, Jira and Confluence are clickable. Clicking the card outside links and controls opens the underlying note.

**Why this priority**: The board must support the user's existing note-based workflow without forcing every card into one issue schema.

**Independent Test**: Choose several properties to display, including one holding a note link, one holding a web address and one holding a list of labels. Verify they render readably and links open the expected target without opening the card's note at the same time.

**Acceptance Scenarios**:

1. **Given** the user selects "type, priority, labels" as card fields, **When** the board renders, **Then** each card shows those values in the chosen order.
2. **Given** a card field containing a link to another note, a web address or a markdown link, **When** the user clicks that link, **Then** the link's target opens and the card's own note does not open.
3. **Given** a card with an empty or missing field, **When** it renders, **Then** the field is omitted or shown as empty, never as a literal "null" or "undefined".
4. **Given** a card with a very long summary or many labels, **When** it renders, **Then** the card stays readable (truncated or wrapped) and does not break the column layout.
5. **Given** the user clicks on a card's body, **When** the click is not on an inner link or control, **Then** the underlying note opens.
6. **Given** a chosen title property or formula and reordered link, text and tag blocks, **When** the user previews and saves the card layout, **Then** the preview and rendered cards use that order and presentation without requiring code or a template language.
7. **Given** a Jira-linked card whose key and status are hidden from its layout, **When** it renders and an allowed Jira move is requested, **Then** hidden display fields do not remove its internal identity or transition safety checks.
8. **Given** an empty title source or an empty optional field, **When** the card renders, **Then** its title falls back to the note name and optional fields follow the selected empty-value policy; numeric zero and false are not treated as missing.

---

### User Story 3 - Move cards between columns and update Jira (Priority: P1)

A user explicitly configures the board for local stages or Jira grouping. In local-stage mode, moving a card changes only a writable local note property, never Jira. In Jira-grouping mode, a user drags a Jira-linked card from one status column to another; the board only allows moves that Jira's workflow permits for that issue. A successful Jira move changes the issue's status in Jira and updates the local note, so the card ends up in the new column. A disallowed move is blocked with a clear explanation and the card returns to its original place. Jira-mutation scenarios below apply only to Jira-grouping mode.

**Why this priority**: Moving cards is the defining Kanban interaction, and keeping Jira in sync is the reason to build this inside the plugin.

**Independent Test**: With a connected Jira instance, drag a card to a column reachable by a workflow transition: the issue's status in Jira and in the note both change. Drag another card to an unreachable column: nothing changes and a message explains why.

**Acceptance Scenarios**:

1. **Given** an issue whose workflow allows moving to "In Progress", **When** the user drops its card into "In Progress", **Then** the issue's status in Jira is changed, the note is updated and the card is shown in "In Progress".
2. **Given** an issue whose workflow does not allow moving to "Done", **When** the user starts dragging the card, **Then** columns that are not valid targets are visibly marked as unavailable, and dropping there changes nothing.
3. **Given** Jira explicitly rejects a transition (permission error, required fields on the transition screen, workflow conflict), **When** the user drops the card, **Then** the card returns to its original column, the note is unchanged, and the user sees the reason Jira gave.
   3a. **Given** the outcome of a move cannot be determined (the response is lost or the network fails after the request was sent) or Jira confirmed the change but the note could not be updated, **When** this happens, **Then** the card is shown in a clearly marked "pending synchronization" state, the user is told what is unknown, and the board never claims the move succeeded or failed.
   3b. **Given** a card is pending synchronization and current source membership can be validated, **When** an explicit or scheduled refresh has reachable Jira, readable ownership state, a writable identity-safe note and successful persistence, **Then** it reads current Jira state, updates the note and clears pending without replay. Closed-view recovery supports only Markdown-file/folder conditions combined by conjunction/disjunction, without a result limit. Other filters/formulas/limits require the reopened current query. Unavailable ownership retains pending with its reason and forbids the note patch; a saved membership snapshot never authorizes writing.
4. **Given** the board is grouped by a non-status field that is editable (e.g. assignee, priority), **When** the user drops a card into another column, **Then** that field is updated in Jira and in the note, if the field is editable and the value is valid.
5. **Given** the board is grouped by a field the plugin cannot write (read-only or unmapped), **When** the user tries to drag a card, **Then** dragging is not offered and the board explains that the field is read-only.
6. **Given** a drop is in progress, **When** the user drags another card, **Then** the second move is not lost and two moves do not corrupt each other.
7. **Given** a card was moved, **When** the user checks Jira and the note, **Then** both show the new value and no stale value remains on the board.
8. **Given** the device has no supported mutation transport, **When** the user opens the board, **Then** cards remain visible, drag handles are absent, Move to is disabled with a localized explanation, and no mutation or pending-journal entry is created. Existing pending records may still be reconciled through GET-only refresh.
9. **Given** a board in local-stage mode containing ordinary and Jira-linked notes, **When** a card moves to another local stage, **Then** only its configured local stage property changes; no Jira mutation or Jira pending record is created.
10. **Given** a Jira-linked note with an independent local stage, **When** regular Jira synchronization updates its Jira status, **Then** its local stage remains unchanged.
11. **Given** a column representing several Jira statuses, **When** a Jira-linked card is moved into it, **Then** configured routing rules are evaluated against that issue's current allowed transitions; one unambiguous permitted transition may proceed, multiple remaining permitted transitions require an explicit user choice, and no permitted transition blocks the move without changing Jira or the note.
12. **Given** a transition choice is required, **When** the user cancels, **Then** neither Jira nor the note changes and the card remains in its source column.
13. **Given** an ordinary card in Jira-grouping mode, **When** the user moves it, **Then** its column/position changes only in that saved view, without note-property writes, Jira calls or pending records. A stale/ambiguous Jira binding or failed Jira move never silently becomes this ordinary-note path.
14. **Given** local-stage mode and a property synchronized from Jira, **When** the user selects it as the writable stage property or later changes the mapping to create that conflict, **Then** affected local moves are blocked with a configuration explanation, without changing notes or Jira.
15. **Given** local-stage mode with a writable independent property on mobile, **When** the user uses the supported move interaction, **Then** the local move succeeds without requiring desktop Jira transport. A failure known to occur before writing leaves the note unchanged; a write that may have persisted but cannot be verified is shown as an unconfirmed local write, without rollback, replay or a Jira pending record, until a fresh exact-note read establishes the current value.
16. **Given** a present local-property ownership registry that is malformed, unreadable or of an unsupported version, **When** a local move, Jira move or regular Jira-to-local note write is requested, **Then** it is blocked with an ownership-state explanation, the raw registry is preserved and no note is created or changed. Viewing and read-only inspection remain available; the registry is never silently reset to empty.

---

### User Story 4 - Subtasks grouped under their parent (Priority: P2)

For Jira-linked notes with a parent relation, users can select nested or flat display. The inherited default is nested. A subtask retains its own grouping value and can be moved independently; ordinary notes need no Jira relationship fields.

**Why this priority**: Jira boards group subtasks under parents; it matters for teams that decompose work, but a board without it is still useful.

**Independent Test**: Have one parent with two subtasks in different statuses. Verify the parent card contains both subtasks, dragging the parent moves only the parent, and dragging a subtask changes only the subtask.

**Acceptance Scenarios**:

1. **Given** notes where subtasks reference a parent issue key and nested display is selected, **When** the board renders, **Then** each eligible subtask appears inside its parent's card. A subtask excluded by the active filters or hidden-unlisted policy is not reintroduced through nesting.
2. **Given** a parent and a subtask in different statuses, **When** the user drags the parent to another column, **Then** only the parent changes status; the subtask is untouched.
3. **Given** a nested subtask card, **When** the user drags or clicks it, **Then** only the subtask is dragged or opened, never its parent.
4. **Given** a subtask whose status is changed, **When** the move completes, **Then** the subtask stays nested under its parent and shows its new status.
5. **Given** a subtask whose parent is not part of the board (not synced or filtered out), **When** the board renders, **Then** the subtask appears as a top-level card with a visible "parent: KEY" indicator.
6. **Given** the user switches subtask display to "flat", **When** the board refreshes, **Then** every subtask is a top-level card in the column of its own status with a parent indicator.
7. **Given** the user explicitly chooses "move with subtasks" for a parent, **When** they confirm, **Then** the parent and its subtasks are all moved, each validated against its own workflow, and any that cannot move are reported individually.

---

### User Story 5 - Filter cards (Priority: P2)

The user narrows the board to what matters: for example only issues assigned to them, only a given type, or only a given label. Filters are part of the board's saved configuration and can be changed without editing files by hand.

**Why this priority**: Real projects have far more issues than fit comfortably on a board; "only mine" is the most common need.

**Independent Test**: Apply "assignee is me" and verify only matching cards remain while columns stay visible; remove the filter and verify all cards return.

**Acceptance Scenarios**:

1. **Given** a board with issues of several assignees, **When** the user applies an assignee filter, **Then** only matching cards are shown and the columns remain.
2. **Given** a filter that matches no card, **When** the board renders, **Then** an explicit "no cards match" state is shown rather than a broken or blank board.
3. **Given** a filter on a field, **When** a parent is hidden by the filter but one of its subtasks matches, **Then** the subtask is still shown (as a top-level card with a parent indicator).
4. **Given** a saved board, **When** it is reopened, **Then** its filters are applied again.

---

### User Story 6 - Scan and operate a compact board (Priority: P1)

The user adjusts column width, collapses irrelevant columns to narrow vertical strips and assigns colors. Cards have clear boundaries and a readable information hierarchy; actions do not dominate the layout. The user's selected working stages fit into a usable overview even when the source includes hundreds of notes and many more Jira statuses.

**Why this priority**: Density, separation and accessible actions are essential for daily work, not optional decoration.

**Independent Test**: Use 429 notes spanning 20 statuses, configure five working columns, adjust widths and collapse two additional columns. Verify the selected working columns and collapsed strips can be shown together in a 1920-pixel-wide viewport, with readable cards, usable links and keyboard-operable actions in both themes.

**Acceptance Scenarios**:

1. **Given** the user picks a color for a column, **When** the board renders, **Then** the column header and accent use that color.
2. **Given** the board is reopened or the app restarted, **When** it renders, **Then** the chosen colors are unchanged.
3. **Given** the user switches between light and dark themes, **When** the board renders, **Then** colored headers and card text remain readable.
4. **Given** the user clears a column's color, **When** the board renders, **Then** it falls back to the default color.
5. **Given** a configured column width and collapsed columns, **When** the view is reopened, **Then** widths and collapsed states persist; a collapsed column is a narrow strip with its label, count and accessible expand control, not a full-width empty column.
6. **Given** a card with links and available actions, **When** the user activates a link, opens its context menu or uses the move control by keyboard, **Then** the intended action occurs without an accidental drag or note opening. Actions are not available exclusively on hover.
7. **Given** many cards with the same Jira connection ambiguity, **When** the board renders, **Then** it provides a shared actionable board-level explanation and compact affected-card indicators; note opening and independent links remain usable, and only operations requiring the ambiguous binding are blocked.

---

### User Story 7 - Configure global defaults and independent boards (Priority: P1)

The user edits reusable defaults in a dedicated Kanban section of plugin settings, and overrides them from a board's own settings. Lists of columns and card fields are edited as individual items, not configuration text. Two boards can represent different task types and status models without changing each other.

**Why this priority**: A persistent, understandable configuration model replaces the one-off developer-oriented setup form.

**Independent Test**: Configure two views over shared notes with different columns and layouts. Change a global display default, inspect inherited values, reset a local override and reopen both views.

**Acceptance Scenarios**:

1. **Given** plugin settings, **When** the user opens Kanban, **Then** global defaults are available in a dedicated section; the board's menu exposes its persistent local settings without a creation command.
2. **Given** one inherited display value and one local override, **When** the global value changes, **Then** only the inherited value changes; the UI identifies the source of each value and can reset a local override to inheritance.
3. **Given** two views with different sources, grouping modes, columns and Jira bindings, **When** either view or global display defaults are edited, **Then** the other view's explicit configuration is unchanged and no Jira operation is initiated.
4. **Given** a column or card-field list, **When** the user adds, selects, renames, reorders or removes an item, **Then** individual controls provide the operation without comma-separated or multiline configuration syntax. Reordering also works without dragging.
5. **Given** a multi-status column, **When** the user edits its represented statuses and transition routing, **Then** the UI distinguishes its display label from stored values, offers searchable choices and reports duplicate membership or invalid routing before application.
6. **Given** an incomplete or invalid configuration, **When** the user attempts to apply it, **Then** the relevant controls explain the problem and the last valid configuration remains active. Configuration changes alone never move cards or write notes.

---

### User Story 8 - Use Timekeep from a card (Priority: P2)

The user enables a Timekeep card block to see tracked time and start or stop tracking on the underlying note, without opening it. This works on ordinary and Jira-linked notes and does not depend on the old Kanban being installed.

**Why this priority**: Direct time tracking is part of the established workflow and must not be lost when changing board views.

**Independent Test**: With a supported Timekeep installation, enable its card block for ordinary and Jira-linked notes, start and stop a timer, then reopen the board and inspect the stored periods.

**Acceptance Scenarios**:

1. **Given** Timekeep is available and its card block is enabled, **When** a card renders, **Then** it displays the note's tracked time and running state; start/stop updates the same note's Timekeep data without opening the note, dragging the card or sending Jira changes.
2. **Given** Timekeep is unavailable or incompatible, **When** the board opens, **Then** other blocks and actions remain functional and the unavailable integration is explained without fabricating a zero duration.
3. **Given** time tracking changes outside the board or the same note appears in two views, **When** the views update or reopen, **Then** they agree on the underlying tracking state and do not create duplicate periods for one activation.

---

### User Story 9 - Inspect raw issues and long Timekeep history (Priority: P2)

The user inspects an issue's raw JSON and long All Recent Periods history without either section stretching the entire settings page. Large outputs have bounded viewing areas with internal navigation.

**Why this priority**: Troubleshooting and reviewing history should not make the surrounding settings unusable.

**Independent Test**: Load a large nested issue and a long period history in desktop and narrow layouts; search, expand, scroll and copy while keeping adjacent settings reachable.

**Acceptance Scenarios**:

1. **Given** a raw issue larger than the available viewport, **When** it is displayed, **Then** its viewing area is no taller than the available viewport and its complete contents can be reached through internal scrolling, with expandable objects and arrays.
2. **Given** a match inside a collapsed JSON branch, **When** the user searches and navigates matches, **Then** matching keys and values can be located and the relevant branch is revealed; no-match and cleared-search states are explicit. Copying the complete JSON is unaffected by collapsed branches.
3. **Given** a long All Recent Periods history, **When** the section opens, **Then** it uses a similarly bounded area with internal scrolling, search or filtering and expandable period details; all records in the selected history remain reachable without truncating or modifying stored data.

---

### User Story 10 - Author and test mappings in one place (Priority: P2)

The user selects a real issue as a sample and authors mappings in Field Mappings with suggestions based on that issue's raw data, immediate results and useful errors. The separate Test field mapping section becomes unnecessary only after its capabilities are available here.

**Why this priority**: Users should not have to copy expressions between disconnected authoring and testing interfaces.

**Independent Test**: Select a real sample issue, choose a nested field from suggestions, test saved and temporary expressions in both mapping directions, provoke an error and switch samples without losing edits.

**Acceptance Scenarios**:

1. **Given** a selected sample issue, **When** the user edits a mapping, **Then** suggestions reflect its actual property paths, types and example values; the issue key, connection and sample freshness are visible.
2. **Given** a field absent from the selected sample, **When** the user supplies its path manually, **Then** it is not rejected solely for absence from that sample; null, missing, list, object, zero and false remain distinguishable in results.
3. **Given** an edited saved mapping or an unsaved test expression, **When** the user previews extraction or conversion to a Jira value, **Then** the result or error appears beside it using the applicable connection context, without saving the mapping or writing to Jira or notes.
4. **Given** no sample, a failed fetch or a changed connection, **When** the editor is used, **Then** it explains unavailable or stale sample data, retains unsaved edits and does not silently present another connection's sample as current.
5. **Given** the integrated editor supports temporary expressions, multiple independent tests, results, errors, removal and reset of tests, **When** the separate Test field mapping section is removed, **Then** those existing capabilities remain available in Field Mappings.

---

### Edge Cases

- A note's status changes outside the board (edited by hand or via a re-sync): the board reflects it without the user reopening it.
- A note is added, deleted, or renamed while the board is open.
- Two notes share the same issue key.
- The status of a note matches a column by a different spelling or letter case.
- Jira is unreachable or credentials are missing/expired when a card is dropped: the move is not sent and the card returns; if the request may have been sent, the card becomes "pending synchronization".
- Jira confirms a move but the note cannot be written (deleted, read-only, renamed): the card is marked "pending synchronization"; no reverse transition is attempted.
- The issue was already transitioned in Jira by someone else, so the local status is stale at drop time.
- The workflow requires fields on the transition (resolution, comment); the user needs a way to supply them or is told the move cannot be done from the board.
- A board with hundreds of cards must remain usable.
- A card is dropped on the column it already belongs to (no change, no Jira call).
- The user has several Jira connections; a card must be updated through the connection it belongs to.
- A parent-child cycle or a subtask pointing to itself.
- Re-parenting a subtask by dropping it on another card is not supported and must not accidentally change status.
- Boards opened on mobile where drag-and-drop with a finger is available but less precise.
- Several Jira statuses share a display name across connections; routing must use the correct connection's identity, never a display-name guess.
- One status is assigned to multiple columns, or a local multi-value property would place a note in multiple columns: reject ambiguous writable configuration or show a read-only explanation, without guessing a write.
- A hidden-unlisted card has a parent in a visible column, or a transition moves an issue outside represented statuses: the selected visibility policy still applies and the result remains inspectable.
- Global defaults change while another board has local overrides; neither explicit overrides nor operation authorization may silently change.
- A Jira mapping is changed after a local-stage property was selected; conflicting local moves stop before writing.
- A local-property ownership registry is absent on a legacy installation versus present but invalid or unsupported: only the former means a valid empty initial registry; the latter must not enable writes.
- A local write may have persisted before readback fails: show uncertainty, re-read the exact file, never force the old position or replay/roll back the write, and do not create a Jira recovery entry.
- A title source disappears, a formula cannot be written, a link uses an unsafe destination, or a card contains very long text: keep a usable note-name fallback and explain unavailable operations.
- A column aggregates statuses from different workflows and several transitions remain possible: require a choice; cancellation changes nothing.
- Large nested JSON, empty objects, arrays, repeated keys and matches in collapsed branches remain searchable without losing original data.
- A sample issue is absent, stale, fetched from another connection, or fetch fails while mapping edits are unsaved: retain edits and identify the actual sample context.
- Timekeep is absent, disabled, changed externally or the same note is visible in several cards: independent board functionality remains available and actions must not duplicate tracking periods.
- Migration encounters an unknown configuration version or unsupported setting: preserve the original, explain the limitation and do not dispatch mutations.

## Requirements _(mandatory)_

### Functional Requirements

**Board and columns**

- **FR-001**: The system MUST let users select Kanban as a native view of an existing Bases source, without a dedicated plugin board-creation command or mandatory one-time wizard. A board MAY contain both ordinary notes without Jira and synced Jira issue notes; every card MUST represent a separate note. Fileless text cards stored inside a board are out of scope.
- **FR-002**: The board MUST group cards by a user-chosen property, including a formula for read-only grouping. Jira status is a suggested grouping for Jira mode, not a required schema for all notes. Each represented value MUST belong to at most one configured column; writable targets MUST be unambiguous.
- **FR-003**: Users MUST be able to define the list, order, and visibility of columns, including columns that currently contain no cards. Users MUST also be able to reorder cards within a column and insert into a precise position in another column through drag and keyboard/menu alternatives. Manual card order is view-local, not Jira Rank or a native sort rewrite; native sort supplies the initial/unranked order and an explicit reset. Searching MUST preserve hidden neighbours' relative order.
- **FR-004**: A board MUST support a selected subset of a Jira workflow's statuses, including intentionally omitting statuses belonging to other departments. Each board MUST persist an explicit unlisted-value policy: show these cards in one shared fallback column, or hide them from workflow columns with a compact count and an action to inspect them without adding workflow columns. This policy applies to cards in the current source and active filters; cards excluded by source filters MUST NOT be reintroduced. Missing grouping values MUST remain distinguishable from known but unlisted values and retain their labeled no-value column.
- **FR-005**: Board-specific configuration/overrides (mode, grouping, columns/values/routing, visibility, width, manual collapse, colors, filters/layout/integrations/subtasks, manual card order and ordinary-note assignments) MUST persist with the individual saved view across reopening/restart. Search-derived collapse is transient and MUST NOT overwrite saved manual state.
- **FR-006**: The board MUST update when underlying notes are changed, added, removed or renamed, without requiring a manual reload.

**Cards**

- **FR-007**: Each card MUST support a user-selected title and ordered additional fields. Jira identity and summary MUST be available for Jira-linked cards but MUST NOT be prerequisites for rendering ordinary note cards.
- **FR-008**: Links inside cards (to notes, web addresses, markdown links, Jira issue references) MUST be clickable and MUST NOT trigger opening the card's own note.
- **FR-009**: Clicking a card outside of inner links and interactive controls MUST open its underlying note, whether or not it is linked to Jira; activating controls MUST NOT also open or drag it. The card menu MUST expose note opening/renaming, duplication, copy-note-link, insertion before/after, positioning and deletion with confirmation. Deletion means trashing the exact note, never deleting Jira. Duplication creates an unbound local note without Jira identity/binding or active Timekeep state. Every newly created card has its own note; note actions require exact identity/current source checks and no Jira mutation. Destructive actions are blocked for active/pending repair identities rather than orphaning recovery.
- **FR-010**: Missing or empty values MUST never be displayed as literal "null"/"undefined" text.
- **FR-011**: Long text and long lists MUST NOT break the layout of cards or columns.

**Moving cards**

- **FR-012**: Each board MUST explicitly select local-stage mode or Jira-grouping mode. Local-stage moves MUST update only the configured writable local note property, for both ordinary and Jira-linked notes, without Jira mutations or Jira pending records. Local-stage mode MUST NOT write a property targeted by Jira synchronization; invalid configurations MUST be rejected with an explanation so regular Jira synchronization cannot overwrite independent local stages. In Jira-grouping mode, desktop with the supported mutation transport MUST support dragging Jira-linked cards; unsupported devices MUST retain viewing and refresh with disabled Jira mutation controls and a localized reason, without falling back to the uncontrolled host mutation transport. Jira transport restrictions MUST NOT by themselves disable local-stage moves.

    Ordinary notes MUST remain movable in Jira mode: save a view-local exact-note column assignment/order without changing note properties, calling Jira or creating a Jira journal. This path requires a genuine ordinary-note classification, never automatic downgrade from a broken explicit Jira binding/auth/workflow. Same-column positioning of any card is presentation-only, not a transition or status change. Cross-column Jira positioning commits only after the existing confirmed outcome; rejection/cancel/uncertainty never optimistically persist a target placement or replay it during recovery.

    Ownership protection MUST distinguish an absent legacy registry from present invalid/unsupported/unreadable state. Invalid state MUST be preserved, never defaulted to empty; until it can be safely read, plugin-owned Jira-to-local note writes (including creation/body updates), local-stage writes, new Jira moves and recovery note patches MUST be blocked, with read-only use retained. Failed reservation/release persistence MUST leave the last durable valid ownership state active, never publish unpersisted permissions. If a local write may have persisted but verification fails, report an unconfirmed local result, block repeat writes to that file/property and read its current persisted value without replay or rollback; this is not Jira pending synchronization.

- **FR-013**: In Jira-grouping mode, when the grouping field maps to Jira status, a Jira-linked card move MUST be performed as a Jira workflow transition, and the board MUST only permit moves to statuses that Jira offers for that issue.
- **FR-013a**: A column MAY represent several Jira statuses. The board MUST use configured routing rules together with the issue's currently allowed transitions to resolve a move into such a column. It MUST NOT guess between multiple remaining permitted transitions: the user MUST explicitly choose one. If none is permitted, the move MUST be blocked without changing Jira or the note. Unrepresented statuses MUST NOT automatically become dedicated workflow columns.
- **FR-014**: While a card is dragged, columns that are not valid targets MUST be visibly distinguished and MUST reject drops.
- **FR-015**: When Jira explicitly rejects a transition (permission, required fields, workflow conflict), the card MUST return to its original column, the local note MUST remain unchanged, and the user MUST be told the reason.
- **FR-015a**: When a move outcome is unknown or Jira confirmed it but the local update failed, the board MUST retain durable pending state and explain the uncertainty, without automatic retry/rollback. An eligible explicit/scheduled refresh reconciles current Jira state and then clears pending. Eligibility requires readable nonconflicting property ownership and validated current source membership: an open originating view uses its current query; a closed view supports only Markdown-file/folder conditions joined by conjunction/disjunction, without a result limit. Other conditions/formulas/limits require the reopened current query. Unavailable ownership or unvalidated membership MUST retain pending/reason without note patch or marker clearance. Captured membership is not permanent authorization, MUST NOT expand the source and MUST retain exact issue/connection/note checks across display, visibility and mode changes.
- **FR-016**: In Jira-grouping mode, when the grouping field maps to an editable non-status Jira field, a Jira-linked card move MUST update that field in Jira and in the local note; the local note MUST NOT be updated if the Jira update fails. Ordinary cards MUST NOT acquire an implicit Jira binding or dispatch Jira requests in either mode.
- **FR-017**: When the grouping field is not writable, the board MUST NOT offer dragging and MUST explain why.
- **FR-018**: A move to the column where the card already is MUST NOT cause any note or Jira change, including when the column aggregates multiple statuses. Such a gesture MUST NOT implicitly change status within the column.
- **FR-019**: A Jira move MUST be sent to the Jira connection the issue belongs to. A V2 card requires an explicitly confirmed exact-note/key/connection binding that cannot transfer to a replacement note sharing its path/key; a Jira-shaped key, incidental link or sole connection MUST NOT establish it. Missing, duplicate or ambiguous bindings MUST block affected Jira operations, not note opening or unrelated local actions. Old inference MAY remain only for the verified originating V1 view; explicit V2 migration MUST preview/confirm eligible bindings before preserving them, never grant fallback to new V2 notes.
- **FR-020**: Concurrent moves of different cards MUST NOT interfere with each other.
- **FR-021**: If the local status is stale relative to Jira at the time of the move, the system MUST rely on Jira's current allowed transitions and report a clear result.

**Subtasks**

- **FR-022**: Jira subtasks MUST support nested and flat display, with nested as the built-in default subject to global defaults and per-view overrides. Nesting MUST NOT reintroduce notes excluded by source filters or the hidden-unlisted policy. Ordinary notes MUST NOT require parent fields.
- **FR-023**: A subtask MUST keep its own status and MUST be movable independently of its parent; moving a parent MUST NOT change its subtasks unless the user explicitly chooses to move them together.
- **FR-024**: Drag and click on a nested subtask MUST affect only that subtask.
- **FR-025**: A subtask whose parent is not on the board MUST be shown as a top-level card with a visible parent indicator.
- **FR-026**: "Move with subtasks" MUST validate each issue separately and report per-issue success or failure.
- **FR-027**: Changing a subtask's parent through the board is out of scope and MUST NOT happen as a side effect of dragging.

**Filtering**

- **FR-028**: Users MUST be able to filter the cards by field values (at minimum assignee including "me", type, label, and free text) and the filters MUST persist with the board.
- **FR-029**: When a filter matches nothing, the board MUST show an explicit empty state.
- **FR-030**: A subtask matching a filter MUST remain visible even if its parent does not match.

**Colors**

- **FR-031**: Users MUST be able to independently set/reset top accent/border, column background and column-title text colors; values persist per saved view/property/column with theme-safe defaults. Card text colors remain independent; warn about low header contrast and offer reset rather than silently ignoring the user's selection.
- **FR-032**: Column accent defaults MUST support a maintained English/Russian synonym catalog for backlog/new, ready, progress, review/testing, done/closed/resolved, blocked/failure, waiting, deferred and archive/cancelled. Normalize case, whitespace, separators and Russian ё for color lookup only, never Jira routing. Explicit color overrides win, then applicable explicit global defaults, then unambiguous name/value presets, then an unambiguous already-known Jira category, otherwise neutral. Unknown/negated names and conflicting mixed-status groups MUST NOT become green through substring guessing or trigger metadata requests. Reset removes the override so automatic defaults apply again.
- **FR-033**: Colored elements MUST stay legible in light and dark themes.

**Compatibility and safety**

- **FR-034**: The feature MUST work with the plugin's currently supported minimum Obsidian version, or the board entry point MUST be hidden/disabled with an explanation on versions that lack the required capability.
- **FR-035**: Boards MUST be usable on desktop and, where the host app supports it, on mobile.
- **FR-036**: The feature MUST NOT modify notes outside the board's authorized source and MUST NOT make Jira changes other than explicit user-initiated moves of Jira-linked cards. Ordinary note cards MUST NOT dispatch Jira requests or create Jira pending-synchronization records.
- **FR-037**: User-visible text MUST be localized in the languages the plugin already supports.
- **FR-038**: Compatibility with the old Kanban plugin MUST consist of using shared underlying notes. The plugin MUST NOT implement an importer or bidirectional synchronization of old Kanban board files. A temporary script to migrate the maintainer's personal board is a separate external deliverable, excluded from plugin source and the runtime bundle; its mappings and execution require separate agreement before modifying vault data. This exclusion does not remove the requirement to design a Timekeep integration for the new board.

**Persistent settings and configuration UX**

- **FR-039**: The plugin MUST provide a dedicated Kanban settings section for reusable defaults and a persistent settings entry in each board's menu for local configuration. Configuration MUST remain editable after initial setup.
- **FR-040**: Settings MUST resolve in the order built-in defaults, global user defaults, then explicit saved-view overrides. The UI MUST distinguish inherited and overridden values, display the effective value and allow resetting an override. Changing a global display default MUST NOT alter explicit view overrides, source selection, grouping mode, represented values, routing or Jira bindings. Operational configuration MUST be explicitly confirmed per view before moves become available.
- **FR-041**: Columns and card blocks MUST have individual add, remove, select and reorder controls, including keyboard alternatives to dragging. Column labels, stored values and routing MUST be distinct; selectable properties and status values MUST be searchable. Invalid or duplicate assignments MUST be explained at the relevant control before application. No primary configuration flow MAY require handwritten lists, code or configuration syntax.
- **FR-042**: Configuration edits MUST provide a preview for card layout and column presentation, preserve the last valid configuration on invalid input, and MUST NOT themselves write notes or dispatch Jira changes. Multiple boards MAY use shared notes with different explicit settings; changing a shared note intentionally remains visible in all views that include it.
- **FR-043**: Existing board configurations from this plugin MUST retain supported effective behavior when migrated. Prior per-board values MUST remain explicit overrides rather than silently adopting new defaults. Unsupported or newer configuration versions MUST be preserved without destructive rewriting, with an explanation and no mutations through the unsupported configuration.

**Card layout, density and accessible interactions**

- **FR-044**: Users MUST be able to configure the title source from a note property or Bases formula, with note name as fallback, and an ordered set of standard text, link, tag and integration-action blocks. Users MUST control field visibility, labels and omission of empty optional values. Zero and false MUST remain displayable. Identity, grouping, relation and Jira-operation fields MAY be required internally but MUST NOT force a fixed visible key, summary, status, assignee or type layout.

    Layout editing MUST support simple ordered rows of up to three independent fields, drag placement beside another field or into a new row, row reorder/keyboard alternatives and immediate draft preview. Assignee/status visibility and placement MUST be independent. Hidden fields retain their chosen positions when reenabled; disabled/empty cells do not create blank card space. This is not an arbitrary nested docking/grid editor. Global/local whole-layout inheritance, explicit Apply/Discard and legacy stacked-layout readability remain required.

- **FR-045**: Column width MUST be adjustable and persisted per view. Collapsed columns MUST become narrow vertical strips exposing a label, count and expand control with at least a 44×44 CSS-pixel hitbox in both expanded and collapsed states. Manual collapse is controlled only by on-board chevrons, not settings controls. Nonempty search temporarily collapses columns with zero matches; clearing it restores manual state and search MUST NOT expand already manually collapsed columns. Search-derived state is not persisted. Every expanded column MUST scroll vertically independently with a stationary header; board horizontal scrolling is separate, and reaching a column edge MUST NOT scroll the whole page or another column. Cards/columns stay distinguishable in both themes.
- **FR-046**: Main settings, column operations, card actions and a non-drag move alternative MUST be keyboard-operable, have accessible names and visible focus, and remain available without hover. Links, timer controls, note opening and dragging MUST NOT activate each other. Narrow layouts MUST retain access to controls without overlapping or clipping them; horizontal scrolling of the board is permitted.

    The three-dot entry MUST open a compact non-modal menu anchored to the card, with brief labels/icons/groups, not a board-sized modal. Keep it within the viewport with flip/clamp/internal scroll. Outside click/Escape dismisses it; Escape restores trigger focus; arrow/Home/End keys navigate. Confirmation/parameter dialogs may follow only an explicit action. Column title, count and chevron MUST share the same resolved header text color in both expanded and collapsed states.

- **FR-047**: Repeated connection/configuration problems MUST have one actionable board-level summary with compact affected-card indicators and accessible per-card details. Pending and outdated states MUST remain visible and inspectable even for cards hidden by the unlisted-value policy. Neither deduplication nor compact styling MAY hide an uncertain Jira outcome or enable an unsafe move.

**Timekeep integration**

- **FR-048**: An optional Timekeep card block MUST show tracked duration and running state, and allow start/stop for the underlying note using the installed supported Timekeep integration. It MUST work for ordinary and Jira-linked notes without requiring the old Kanban plugin, preserve the existing time-record format and MUST NOT send Jira changes or create duplicate periods for one activation. Changes made elsewhere MUST be reflected on update and reopen.

    Match the reviewed compact timer affordance: total time and running session time in parentheses, colored outlined play/stop symbols without button background/border, a compact visual footprint and an invisible >=44px effective hit area. Preserve keyboard focus indication and accessible action names. Repositioning/hiding MUST NOT change tracking; preview cannot dispatch timer operations. Native-store writes remain gated by T008, irrespective of prototype animation.

- **FR-049**: Missing or incompatible Timekeep support MUST disable only its dependent actions with an explanation. Users MUST be able to hide or reorder the Timekeep block; absent data or unavailable support MUST NOT be misrepresented as a valid zero duration.

**Bounded data inspection**

- **FR-050**: Raw issue output MUST use a viewing area no taller than the available viewport, with internal scrolling to all content, expandable/collapsible objects and arrays, search over keys and values, match navigation that reveals collapsed branches, explicit no-match state and copying of the complete original JSON independent of folding or search.
- **FR-051**: All Recent Periods MUST use a similarly bounded, internally scrollable area with search or filtering and expandable period details. All records in the selected history MUST remain accessible; presentation MUST NOT truncate, delete or alter stored time records.

**Integrated Field Mappings**

- **FR-052**: Field Mappings MUST use a selected raw issue sample to suggest actual field paths, types and example values, and show its issue key, connection and freshness. Suggestions MUST support nested objects and arrays, while allowing manually supplied paths absent from the sample. One sample MUST NOT be presented as the complete Jira field schema.
- **FR-053**: Users MUST be able to preview both extraction from Jira and conversion to Jira values alongside each edited mapping, using the applicable connection/API-version context. Results MUST distinguish missing, null, empty, zero, false and structured values; errors MUST be shown alongside the relevant expression. Preview MUST NOT implicitly save mappings, modify notes or write to Jira.
- **FR-054**: The integrated editor MUST retain temporary unsaved expressions, multiple independent tests, result/error inspection, removal and reset of tests before the separate Test field mapping section is removed. Missing, failed, stale or cross-connection samples MUST be explained without losing unsaved mapping edits or silently using the wrong context.

**Acceptance gate**

- **FR-055**: A realistic UX prototype covering the board, configurable card, collapsed columns, global defaults and view overrides MUST be reviewed and approved by the maintainer before product UI implementation. Final acceptance MUST include the large-board workflow and interactions in the actual host application; isolated unit tests or screenshots alone do not establish usability. Updating the working vault requires separate approval.

### Key Entities

- **Board**: A saved native Bases view over notes, including ordinary notes and optionally synced Jira issue notes. Has a grouping field, an ordered list of columns, card fields, filters, subtask display mode and per-column colors.
- **Column**: A group of cards for one or more configured values of the grouping field. Has represented values, display name, order, optional color, and may be empty. In Jira status grouping, configured routing rules and current Jira transitions resolve a move to a represented status, with explicit user choice when ambiguous. The board need not represent all Jira workflow statuses.
- **Card**: The representation of one separate note on the board. Has a configurable title, selected additional fields and a grouping value; Jira identity and Jira parent relations are optional. A card without a note is not supported.
- **Issue note**: A note holding synced Jira issue data. The board's data source. Belongs to one Jira connection.
- **Subtask relation**: A link from an issue note to its parent issue; defines nesting.
- **Transition**: A workflow change Jira allows for an issue at a given moment. Defines which columns are valid drop targets for a status board.
- **Pending synchronization**: A marked state of a card whose move outcome is unknown or whose confirmed change is not yet written to the note. Cleared by reconciling with Jira's current status.
- **Filter**: A condition on a field that narrows which cards are shown.
- **Global Kanban defaults**: Reusable display and behavior preferences used where a view has no explicit override; they do not authorize Jira operations or replace per-view operational choices.
- **View override**: An explicit local setting attached to one saved Kanban view, distinguishable from inheritance and resettable to the global or built-in default.
- **Card block**: An ordered, optional display unit for text, links, tags or integration actions, independent of internally required operation fields.
- **Grouping mode**: The explicit choice between independent local stages and Jira-backed grouping. Local stages use a writable property not targeted by Jira synchronization.
- **Routing rule**: A per-view choice that narrows the target Jira status or transition within an aggregated column, always constrained by the issue's actual allowed transitions.
- **Unlisted-value policy**: A per-view choice to use one fallback column or hide otherwise eligible cards with a count and an inspection action.
- **Issue sample**: Raw issue data with its issue identity, connection and fetch time, used for field suggestions and non-writing mapping previews; not an authoritative schema of every possible issue.
- **Timekeep card state**: Duration and running-state information read from the underlying note's time records, with optional actions supplied by a supported integration.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A user with an existing source and valid grouping properties can select the Kanban view, choose a mode and see notes accounted for in the selected workflow in under 2 minutes, without a plugin creation command or handwritten configuration.
- **SC-002**: 100% of notes admitted by the current source and active filters MUST be accounted for in configured columns, the labeled no-value column, or the selected unlisted-value policy. In hide mode, the count MUST equal the number of excluded unlisted-value cards and every such card MUST be inspectable without adding workflow columns. The board MUST NOT require showing every Jira workflow status as a column.
- **SC-003**: On a supported desktop, an unambiguous permitted Jira move completes with the card, Jira and note reflecting the new value within 3 seconds under normal network conditions, excluding explicit user choice time. The planning phase MUST define the repeatable network and device acceptance profile without weakening the existing timing target.
- **SC-004**: 100% of moves not permitted by Jira's workflow are blocked with an explanation, and none of them change the note or Jira.
- **SC-005**: After a failed Jira move, board/note/Jira agree except for explicitly pending cards and notes already stale before the move. Every pending card returns to agreement after the first eligible refresh with reachable Jira, readable nonconflicting ownership, a writable identity-safe note, validated membership under FR-015a and successful persistence. Until then it remains inspectable, even when hidden. Unavailable ownership or a closed source with unsupported filters/limits retains pending/reason without repair writes or marker clearance. Stale rejection leaves the note unchanged with an outdated indicator until verified synchronization. No divergence is left unmarked.
- **SC-006**: A source of 429 cards spanning 20 statuses opens in under 2 seconds on the agreed desktop acceptance profile, and continuous scrolling produces no input stall longer than 100 ms. The profile and measurement procedure MUST be specified during planning; fewer visible columns MUST NOT require dropping source data or removing inspection of hidden cards.
- **SC-007**: Dragging or clicking a subtask never changes or opens its parent (0 occurrences across the acceptance suite).
- **SC-008**: In every restart acceptance case, both global defaults and view overrides retain their effective values and inheritance state. Updating a global default changes inherited display values but none of the explicit operational settings or local overrides on either of two independently configured views.
- **SC-009**: Users can find "my issues" on a board of 100+ issues in under 10 seconds using the filter.
- **SC-010**: The main flows (native view selection, settings inheritance, card layout, both move modes, transition choice/cancellation, hidden-card inspection, recovery, subtask independence, links, Timekeep, data inspection, mapping preview and persistence) are covered by end-to-end checks in the actual application without taking over the developer's screen or interfering with other running applications. Jira Server and Cloud regression checks retain proof of the intended remote changes and absence of unintended duplicate mutations.
- **SC-011**: In the 429-note, 20-status acceptance fixture, five expanded working columns at a user-selected width of at least 240 pixels and two collapsed columns fit together within a 1920-pixel-wide board viewport without horizontal scrolling. Other statuses are accounted for by the chosen fallback policy. The same layout remains readable in light and dark themes; at narrow widths all controls remain reachable even when board scrolling is necessary.
- **SC-012**: The maintainer can configure a title, a Jira link, a Confluence link and customer/work-type tags, reorder them, omit empty values and preview the result without writing code. Link activation, timer activation, moving and note opening each trigger only their intended action in every interaction acceptance case.
- **SC-013**: Across local-stage acceptance cases, moves produce zero Jira mutations and zero Jira pending records, regular Jira refresh preserves local stages, and an ordinary card requires no Jira identity. A conflicting synchronization mapping blocks the local write with an explanation.

    Invalid ownership-registry fixtures MUST preserve their raw state and produce zero plugin-owned note writes or new Jira moves. Failed registry saves MUST retain the last durable valid permissions. A persisted-write/readback-failure fixture MUST display local uncertainty and block repeats until an exact-file reread; restart MUST use current note data without replay, rollback or Jira journal creation.

- **SC-014**: For aggregated columns, every ambiguous permitted Jira move requires a user choice; cancellation and a drop into the current column produce zero note or Jira changes. Every unpermitted choice is blocked.
- **SC-015**: Every supported existing-board migration fixture preserves source, effective grouping behavior, represented values, layout settings and bindings without dispatching mutations. Unknown configuration versions are left intact and explained.
- **SC-016**: For a nested raw issue and a history large enough to exceed the viewport by at least ten times when expanded, viewing areas never exceed the available viewport, all content remains reachable and adjacent settings remain usable. JSON search finds test matches in collapsed branches and complete-copy output equals the original parsed data; history presentation does not alter stored periods.
- **SC-017**: In mapping acceptance cases, sample-derived nested paths and types are offered, both mapping directions show results/errors in place, absent paths remain manually usable and unsaved edits survive a sample switch or failed fetch. Preview produces zero Jira or note writes and zero implicit mapping saves; all former standalone test capabilities remain available.
- **SC-018**: With supported Timekeep enabled, one start/stop activation records exactly the intended period on the underlying note and both views of that note agree on duration/running state after update. Without Timekeep, unrelated board actions still work and unavailable tracking is explained.
- **SC-019**: All primary configuration and card-action journeys can be completed using only the keyboard, with visible focus and named controls; none depends solely on hover or distinguishing colors. Repeated source-ambiguity diagnostics appear once in the board summary with inspectable affected-card details, rather than full paragraphs on every card.
- **SC-020**: The maintainer approves the realistic UX prototype before product UI implementation and approves the final real-application workflow before deployment to the working vault. Passing automated checks alone does not bypass either approval.

## Assumptions

- Jira-linked notes are already created by the plugin's existing sync using configurable templates/mappings. Ordinary notes do not require Jira fields. The default Jira template contains key, summary, status, assignee, tags and description. Optional role fields (type, priority, labels and parent key) depend on the configured template/mappings; legacy tags can serve as the labels role.
- The board source is local notes, which MAY mix ordinary notes and synced Jira issue notes. Live querying of Jira (for example a JQL-driven board) is out of scope for the first version and may be added later.
- In Jira-grouping mode, status changes are applied to Jira through workflow transitions, using the connection already configured for the issue; mapped non-status fields are updated through Jira's field update. Local-stage mode never dispatches Jira mutations.
- For Jira-grouping moves of Jira-linked cards, the local note is updated only after Jira confirms a change, or the plugin's existing sync is used to refresh it afterwards. Local-stage moves write only the independent local stage property without waiting for Jira.
- The board is built on Obsidian's native Bases views, so users get Bases filtering and property selection in addition to the board-specific features. The minimum supported Obsidian version stays at the plugin's current baseline.
- Manual card order and ordinary-note placement in Jira mode are now explicitly in scope following prototype feedback on 2026-11-12. Native sort remains host-owned and is the initial/reset order; view-local manual ordering never writes Jira Rank, native sort or arbitrary note ranking properties.
- Swimlanes, WIP limits, creating new issues from the board, and re-parenting subtasks are out of scope for the first version.
- Display defaults, including width, card layout and color preferences, may be global; explicit column definitions and overrides belong to the saved view. Built-in color fallback must remain theme-compatible when no global or local choice exists.
- The Catalyst platform is not a target of this feature.
- Linked-issue field resolution (taking a value from a related issue when the current one lacks it) is a separate feature specified independently; the board only displays whatever values the notes contain.
- Old Kanban board format import and bidirectional synchronization are outside the plugin's scope. The maintainer's personal migration will be handled separately by a temporary script, not by product code. Migration of this plugin's own existing board configuration is not excluded by this decision.
- The plugin's existing localization languages are the required set for user-visible text.
- An ordinary note remains visible in Jira-grouping mode but is not movable there; users choose local-stage mode explicitly when ordinary and Jira-linked notes should move locally together. This is not an automatic fallback after failed Jira resolution.
- A column may aggregate Jira statuses, but each represented status belongs to only one configured column in that view. Matching and routing must distinguish the appropriate Jira connection and status identity rather than relying on coincidentally equal labels.
- Local multi-value grouping and formula grouping do not acquire implicit write semantics. Where a unique writable target cannot be established, the view remains readable and explains why moving is unavailable.
- The card editor initially uses standard configurable blocks and native properties/formulas; arbitrary executable card templates and a general-purpose page builder are outside scope. Existing advanced mapping expressions remain supported; the no-code configuration requirement concerns ordinary board setup, not removal of advanced mappings.
- Empty-title fallback is the note name. Optional card values may be omitted or shown with an explicit empty indicator; this is a display preference, not deletion of stored properties.
- Raw issue samples are selected by the user and explicitly fetched/refreshed. Automatic collection of all Jira field schemas, unioning samples across connections and background Jira writes from the editor are outside scope.
- Timekeep means the existing note-based tracking workflow. Exact supported integration versions and the extension mechanism are planning decisions; edits to a neighboring plugin require separate authorization. Missing integration support must degrade gracefully, not require old Kanban installation.
- Raw JSON and long-history viewers are bounded inspection tools, not replacements for editing the underlying issue/time records. Their controls must also work by keyboard and in narrow layouts.
- This specification supersedes the earlier creation-form and fixed-card product assumptions. Existing plan, data model, contracts and task artifacts remain historical inputs until regenerated against this revision; their completed tasks are not evidence that the new requirements are implemented.
- No production vault changes, product implementation, commits, releases or temporary migration-script execution are authorized by specification approval alone.

## Authorized pre-release hardening — 2026-11-29

The maintainer authorizes planning and sequential autonomous implementation of the
findings in `docs/testing/pre-release-audit-20261129.md`, including **all** runtime
CSS, not just the post-release stylesheet diff. Intermediate scenario review is
waived for this bounded hardening pass; the next maintainer acceptance point is
the complete verified review candidate, not an unchecked collection of refactors.
Execution and evidence: `specs/001-kanban-board/pre-release-hardening.md`.

- Compiled mapping identities MUST describe the actual executable expression, not
  only a shared wrapper. In-flight edits MUST invalidate guarded work; strict
  refresh errors MUST abort without partial note updates or successful baselines.
- User identity mapping MUST handle Data Center and Cloud distinctly without
  changing Data Center note values or overwriting user-defined converters.
- Timekeep parsing used for local note copies MUST agree with the supported timer
  provider. Unknown/malformed data MUST still fail closed; no adjacent plugin edits.
- Source CSS MAY be split and use moderate nesting, but distribution MUST retain one
  generated `styles.css`; styles MUST not affect unrelated host/plugin elements.
  Portals, independent views, themes, narrow panes, keyboard/focus and reduced-motion
  behavior MUST remain supported. Static layout belongs to CSS; runtime geometry
  and user-configured values retain explicit JS/CSS-variable ownership.
- Optional refresh evidence MAY use bounded batch/checkpoint persistence, but loss,
  cancellation or failed persistence MUST only cause extra reads, never false
  freshness or lost authoritative recovery evidence. Pending/create journals
  retain pre-dispatch durability and no mutation replay; metadata TTL stays 180s.
- Bundle/dependency improvements MUST be measured and use existing owners/tooling
  where suitable. Legacy V1/recovery and type-only modules are not dead code.
- Review readiness requires regression tests for the audit findings, full build/
  lint/locale/tests, current native/visual acceptance, updated project skills/docs
  and an exact review-artifact manifest. Supported platform gaps must be explicit.
  Publication, live Jira testing, neighbouring-plugin edits and remote Git writes
  remain unauthorized. Standing safe dev/r-vision deployment permission applies.
