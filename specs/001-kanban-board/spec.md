# Feature Specification: Jira Kanban Board

**Feature Branch**: `001-kanban-board`

**Created**: 2026-11-10

**Status**: Draft

**Input**: User description: "Jira-like Kanban boards over locally synced Jira issue notes: columns grouped by a field (e.g. status), subtasks grouped under their parent, filtering, rich cards with clickable links, drag-and-drop that updates Jira with transition validation, per-column colors."

## User Scenarios & Testing _(mandatory)_

### User Story 1 - View synced issues as a board grouped by status (Priority: P1)

A user who already syncs Jira issues into notes opens a board and sees those notes as cards laid out in columns, one column per status, in a stable and meaningful order. Columns that currently have no cards are still shown, so the full workflow is visible.

**Why this priority**: This is the core value: a visual overview of work. Everything else builds on it, and it is useful even if the board is read-only.

**Independent Test**: Create a board over a folder of synced issue notes with several different statuses. Confirm each note appears as a card in the column matching its status, empty workflow columns are visible, and notes with no status are shown in a clearly labeled column rather than hidden.

**Acceptance Scenarios**:

1. **Given** notes with statuses "To Do", "In Progress" and "Done", **When** the user opens the board, **Then** three columns are shown and each note is a card in the column of its status.
2. **Given** the board is configured with the columns "To Do, In Progress, Review, Done" and no note is in "Review", **When** the board is opened, **Then** the empty "Review" column is still displayed in the configured position.
3. **Given** a note whose status is not among the configured columns, **When** the board is opened, **Then** the note is not hidden: it appears in an additional column for unlisted values.
4. **Given** a note with no status value, **When** the board is opened, **Then** it appears in a clearly labeled "no value" column.
5. **Given** the user changes the grouping field (e.g. from status to assignee), **When** the board refreshes, **Then** columns are rebuilt from that field's values.
6. **Given** a board that has been configured once, **When** the user closes and reopens the board or restarts the app, **Then** the same columns, order and settings are restored.

---

### User Story 2 - Rich cards with clickable data (Priority: P1)

Each card shows the issue key and summary plus a user-chosen set of additional fields (type, priority, assignee, labels, custom fields). Links inside cards — links to other notes, web addresses, and Jira issue links — are clickable. Clicking the card itself opens the issue note.

**Why this priority**: Without readable, interactive cards the board is not a usable replacement for Jira's board.

**Independent Test**: Choose several properties to display, including one holding a note link, one holding a web address and one holding a list of labels. Verify they render readably and links open the expected target without opening the card's note at the same time.

**Acceptance Scenarios**:

1. **Given** the user selects "type, priority, labels" as card fields, **When** the board renders, **Then** each card shows those values in the chosen order.
2. **Given** a card field containing a link to another note, a web address or a markdown link, **When** the user clicks that link, **Then** the link's target opens and the card's own note does not open.
3. **Given** a card with an empty or missing field, **When** it renders, **Then** the field is omitted or shown as empty, never as a literal "null" or "undefined".
4. **Given** a card with a very long summary or many labels, **When** it renders, **Then** the card stays readable (truncated or wrapped) and does not break the column layout.
5. **Given** the user clicks on a card's body, **When** the click is not on an inner link, **Then** the issue's note opens.

---

### User Story 3 - Move cards between columns and update Jira (Priority: P1)

A user drags a card from one status column to another. The board only allows moves that Jira's workflow permits for that issue. A successful drop changes the issue's status in Jira and updates the local note, so the card ends up in the new column. A disallowed move is blocked with a clear explanation and the card returns to its original place.

**Why this priority**: Moving cards is the defining Kanban interaction, and keeping Jira in sync is the reason to build this inside the plugin.

**Independent Test**: With a connected Jira instance, drag a card to a column reachable by a workflow transition: the issue's status in Jira and in the note both change. Drag another card to an unreachable column: nothing changes and a message explains why.

**Acceptance Scenarios**:

1. **Given** an issue whose workflow allows moving to "In Progress", **When** the user drops its card into "In Progress", **Then** the issue's status in Jira is changed, the note is updated and the card is shown in "In Progress".
2. **Given** an issue whose workflow does not allow moving to "Done", **When** the user starts dragging the card, **Then** columns that are not valid targets are visibly marked as unavailable, and dropping there changes nothing.
3. **Given** Jira explicitly rejects a transition (permission error, required fields on the transition screen, workflow conflict), **When** the user drops the card, **Then** the card returns to its original column, the note is unchanged, and the user sees the reason Jira gave.
   3a. **Given** the outcome of a move cannot be determined (the response is lost or the network fails after the request was sent) or Jira confirmed the change but the note could not be updated, **When** this happens, **Then** the card is shown in a clearly marked "pending synchronization" state, the user is told what is unknown, and the board never claims the move succeeded or failed.
   3b. **Given** a card is in the "pending synchronization" state, **When** the user triggers a refresh (or the next scheduled refresh runs), **Then** the board reads the issue's current status from Jira, updates the note to match, and clears the pending state; the move is never replayed automatically.
4. **Given** the board is grouped by a non-status field that is editable (e.g. assignee, priority), **When** the user drops a card into another column, **Then** that field is updated in Jira and in the note, if the field is editable and the value is valid.
5. **Given** the board is grouped by a field the plugin cannot write (read-only or unmapped), **When** the user tries to drag a card, **Then** dragging is not offered and the board explains that the field is read-only.
6. **Given** a drop is in progress, **When** the user drags another card, **Then** the second move is not lost and two moves do not corrupt each other.
7. **Given** a card was moved, **When** the user checks Jira and the note, **Then** both show the new value and no stale value remains on the board.

---

### User Story 4 - Subtasks grouped under their parent (Priority: P2)

Subtasks are shown nested inside their parent card instead of as separate top-level cards. A subtask keeps its own status, which the user can change independently by dragging the subtask card.

**Why this priority**: Jira boards group subtasks under parents; it matters for teams that decompose work, but a board without it is still useful.

**Independent Test**: Have one parent with two subtasks in different statuses. Verify the parent card contains both subtasks, dragging the parent moves only the parent, and dragging a subtask changes only the subtask.

**Acceptance Scenarios**:

1. **Given** notes where subtasks reference a parent issue key, **When** the board renders in the default mode, **Then** each subtask appears inside its parent's card.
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

### User Story 6 - Column colors (Priority: P3)

The user assigns a color to each column (for example grey for To Do, blue for In Progress, green for Done). Colors are visible in the column header and in its accent, and are remembered with the board. If no color is chosen, sensible defaults derived from the status category are used where available.

**Why this priority**: Improves scanability and mirrors Jira's look, but the board works without it.

**Independent Test**: Set a color for one column, reload the app and verify the color persists and remains legible in both light and dark themes.

**Acceptance Scenarios**:

1. **Given** the user picks a color for a column, **When** the board renders, **Then** the column header and accent use that color.
2. **Given** the board is reopened or the app restarted, **When** it renders, **Then** the chosen colors are unchanged.
3. **Given** the user switches between light and dark themes, **When** the board renders, **Then** colored headers and card text remain readable.
4. **Given** the user clears a column's color, **When** the board renders, **Then** it falls back to the default color.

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

## Requirements _(mandatory)_

### Functional Requirements

**Board and columns**

- **FR-001**: The system MUST let users create a board over a set of synced issue notes and open it as a view inside the vault.
- **FR-002**: The board MUST group cards into columns by a user-chosen field, with status as the default.
- **FR-003**: Users MUST be able to define the list, order, and visibility of columns, including columns that currently contain no cards.
- **FR-004**: The board MUST NOT hide any card because its value is missing from the configured column list; such cards MUST appear in dedicated "unlisted" or "no value" columns.
- **FR-005**: Board configuration (grouping field, columns, order, colors, filters, card fields, subtask mode) MUST persist with the board and survive reopening and restarting the app.
- **FR-006**: The board MUST update when underlying notes are changed, added, removed or renamed, without requiring a manual reload.

**Cards**

- **FR-007**: Each card MUST show the issue key and summary, and a user-selected, ordered list of additional fields (such as type, priority, assignee, labels and custom fields).
- **FR-008**: Links inside cards (to notes, web addresses, markdown links, Jira issue references) MUST be clickable and MUST NOT trigger opening the card's own note.
- **FR-009**: Clicking a card outside of inner links MUST open its issue note.
- **FR-010**: Missing or empty values MUST never be displayed as literal "null"/"undefined" text.
- **FR-011**: Long text and long lists MUST NOT break the layout of cards or columns.

**Moving cards**

- **FR-012**: Users MUST be able to move cards between columns by dragging.
- **FR-013**: When the grouping field is status, a move MUST be performed as a Jira workflow transition, and the board MUST only permit moves to statuses that Jira offers for that issue.
- **FR-014**: While a card is dragged, columns that are not valid targets MUST be visibly distinguished and MUST reject drops.
- **FR-015**: When Jira explicitly rejects a transition (permission, required fields, workflow conflict), the card MUST return to its original column, the local note MUST remain unchanged, and the user MUST be told the reason.
- **FR-015a**: When the outcome of a move is unknown (response lost, network failure after sending) or Jira confirmed the change but the local note could not be updated, the board MUST mark the card as "pending synchronization", MUST tell the user what is unknown, MUST NOT automatically retry or roll back the Jira change, and MUST reconcile the note with Jira's current state on an explicit or scheduled refresh, then clear the mark.
- **FR-016**: When the grouping field is an editable non-status field, a move MUST update that field in Jira and in the local note; the local note MUST NOT be updated if the Jira update fails.
- **FR-017**: When the grouping field is not writable, the board MUST NOT offer dragging and MUST explain why.
- **FR-018**: A move to the column where the card already is MUST NOT cause any Jira change.
- **FR-019**: A move MUST be sent to the Jira connection the issue belongs to.
- **FR-020**: Concurrent moves of different cards MUST NOT interfere with each other.
- **FR-021**: If the local status is stale relative to Jira at the time of the move, the system MUST rely on Jira's current allowed transitions and report a clear result.

**Subtasks**

- **FR-022**: Subtasks MUST be displayed nested in their parent's card by default, with the option to display them as flat top-level cards.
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

- **FR-031**: Users MUST be able to set and clear a color per column through the plugin's UI, and colors MUST persist with the board.
- **FR-032**: Columns without a chosen color MUST use sensible defaults, using Jira status category where it is known.
- **FR-033**: Colored elements MUST stay legible in light and dark themes.

**Compatibility and safety**

- **FR-034**: The feature MUST work with the plugin's currently supported minimum Obsidian version, or the board entry point MUST be hidden/disabled with an explanation on versions that lack the required capability.
- **FR-035**: Boards MUST be usable on desktop and, where the host app supports it, on mobile.
- **FR-036**: The feature MUST NOT modify notes outside those belonging to the board's issues and MUST NOT make Jira changes other than the explicit user-initiated moves.
- **FR-037**: User-visible text MUST be localized in the languages the plugin already supports.

### Key Entities

- **Board**: A saved view over a set of synced issue notes. Has a grouping field, an ordered list of columns, card fields, filters, subtask display mode and per-column colors.
- **Column**: A group of cards for one value of the grouping field. Has a value, display name, order, optional color, and may be empty.
- **Card**: The representation of one issue note on the board. Has key, summary, selected additional fields, status and optional parent.
- **Issue note**: A note holding synced Jira issue data. The board's data source. Belongs to one Jira connection.
- **Subtask relation**: A link from an issue note to its parent issue; defines nesting.
- **Transition**: A workflow change Jira allows for an issue at a given moment. Defines which columns are valid drop targets for a status board.
- **Pending synchronization**: A marked state of a card whose move outcome is unknown or whose confirmed change is not yet written to the note. Cleared by reconciling with Jira's current status.
- **Filter**: A condition on a field that narrows which cards are shown.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A user with synced issue notes can create a board and see all issues in the correct columns in under 2 minutes without editing any files by hand.
- **SC-002**: 100% of issues present on the board are visible in some column; no issue is silently hidden due to configuration.
- **SC-003**: Moving a card to a permitted column completes (card in the new column, Jira and note both updated) within 3 seconds under normal network conditions (see the [quickstart acceptance profile](quickstart.md#performance-acceptance-profile)).
- **SC-004**: 100% of moves not permitted by Jira's workflow are blocked with an explanation, and none of them change the note or Jira.
- **SC-005**: After any failed move, the board, the note and Jira agree on the issue's status, except for (a) cards explicitly marked "pending synchronization" and (b) notes that were already out of date before the move was attempted. Every pending card returns to full agreement after the first refresh in which Jira is reachable and the note can be written, and stays visibly marked until then. A note that was already out of date is left unchanged by a rejected move and shows a "local status is outdated" warning until the next regular synchronization. No divergence is ever left unmarked.
- **SC-006**: A board of 300 cards opens and scrolls without noticeable lag (opens in under 2 seconds; see the [quickstart acceptance profile](quickstart.md#performance-acceptance-profile) for scrolling acceptance).
- **SC-007**: Dragging or clicking a subtask never changes or opens its parent (0 occurrences across the acceptance suite).
- **SC-008**: Board configuration (columns, order, colors, filters, fields) is retained across 100% of app restarts.
- **SC-009**: Users can find "my issues" on a board of 100+ issues in under 10 seconds using the filter.
- **SC-010**: The main flows (render, move, blocked move, subtask independence, filter, colors, persistence) are covered by an automated end-to-end check that runs without taking over the developer's screen or interfering with other running applications.

## Assumptions

- Issue notes are already created by the plugin's existing sync using configurable templates/mappings. The default template contains key, summary, status, assignee, tags and description. Optional role fields (type, priority, labels and parent key) depend on the configured template/mappings; legacy tags can serve as the labels role.
- The board source is locally synced notes. Live querying of Jira (for example a JQL-driven board) is out of scope for the first version and may be added later.
- Status changes are applied to Jira through workflow transitions, using the connection already configured for the issue; non-status fields are updated through Jira's field update.
- The local note is updated only after Jira confirms a change, or the plugin's existing sync is used to refresh it afterwards.
- The board is built on Obsidian's native Bases views, so users get Bases filtering and property selection in addition to the board-specific features. The minimum supported Obsidian version stays at the plugin's current baseline.
- Reordering cards inside a column is not part of the first version; cards inside a column follow a configured sort.
- Swimlanes, WIP limits, creating new issues from the board, and re-parenting subtasks are out of scope for the first version.
- Column colors are stored with the board; there is no cross-board color theme.
- The Catalyst platform is not a target of this feature.
- Linked-issue field resolution (taking a value from a related issue when the current one lacks it) is a separate feature specified independently; the board only displays whatever values the notes contain.
- The plugin's existing localization languages are the required set for user-visible text.
