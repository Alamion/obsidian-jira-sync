# Kanban boards

[README](../README.md) · [Русский](kanban_ru.md) · [General plugin guide](how_to_en.md)

> Requires Jira Issue Manager 1.8.0 or later; unavailable in 1.7.5.

A board is a **view of Markdown notes in Obsidian Bases**, not a second issue database.
Use it for Jira issues, ordinary notes or a mixture of both. Keep a table view of the
same source for detailed inspection; change the card layout without changing your
note template or Jira workflow.

![Release-planning board in real Obsidian](images/kanban-cloud.png)

The example uses 11 fictional notes and a demo Jira Cloud/API v3 connection in an
isolated vault. Names, keys and tracked periods are invented. The screenshot shows
real rendering, not a mockup; capturing it made no Jira requests.

## 1. Create a board and choose its source

1. Enable the **Bases** core plugin and Jira Issue Manager.
2. Run **Create Jira Kanban** from the command palette. The plugin also
   offers a ribbon button and a folder context-menu action.
3. The new `.base` opens with board settings. Select the intended behavior, configure
   columns and use **Apply**. **Cancel** discards the settings draft.
4. Use native Bases **Filter**, **Group**, **Sort** and **Properties** controls to
   select notes, grouping property, ordering and available fields. A folder-created
   board starts with that folder as its source.
5. Reopen board settings from the board toolbar's **… → Board settings**.

Start with a dedicated folder and Markdown-only source. Import issues first with
the key/JQL commands if needed: creating a board does not download a Jira project.
The `.base` stores view configuration; the Markdown files remain the actual notes.
Add a native table view in the same Base to inspect the same properties as rows.

### What movement changes

| Action                                 | What changes                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Reorder cards within a column          | Manual order in this board view; no Jira status change.                                              |
| Move an ordinary note between columns  | Placement in this board view; no note-property or Jira change.                                       |
| Move using a local grouping property   | The selected local note property, after explicit reservation; no Jira request.                       |
| Move a bound issue using Jira behavior | A reviewed, permitted Jira transition or configured field change; not an arbitrary frontmatter edit. |

Board settings offer unconfigured, local and Jira behavior. Selecting a mode is not
permission to write: local-property reservation and Jira bindings are separate.
Read the board's movement hint before dragging. Drag the card body; links, tags and
timer buttons retain their own actions. The card menu provides non-drag move/order
actions where available, including a keyboard-accessible path.

## 2. Build columns around your workflow

Choose the grouping property through native Bases **Group**, then configure the
corresponding columns in board settings:

- Give each column a readable name, position and one or more represented values.
- Combine `In Review` and `QA` into **Review & QA**, for example. This is a display
  grouping, not a Jira workflow edit or a new Jira status.
- Reorder columns, collapse quiet ones and choose their width, accent, background
  and title colors. Per-column overrides can differ from the view default.
- Decide whether unlisted values appear in **Unlisted** or are hidden. Notes with no
  grouping value have a separate **No value** column. Hidden is not deleted.

The example groups by `status`: **Planned** represents `To Do`, **In progress**
represents `In Progress`, **Review & QA** represents two statuses, and **Done**
represents `Done`. A combined destination does not select a transition by itself:
Jira can require choosing between several valid actions.

For a personal planning lane such as `stage`, use local behavior instead. Explicitly
reserve that property through the board menu before writing it. Reservation protects
it from the plugin's Jira field synchronization; opening a board does not reserve
anything. Releasing the last owner removes that protection. Other views can retain
their own reservations, so read the release confirmation.

## 3. Design useful cards

Open **Board settings → Card layout**. Set the title to a note property or a Bases
formula, or return to the note name. Add fields, drag them into rows and place up to
three independent fields on one row. The preview is read-only.

![Native card-layout editor and preview](images/kanban-cloud-layout.png)

Each field can have its own label, visibility and empty-value behavior. Presentation
choices include automatic type detection, text, links, tags and dates. Changing
presentation does not edit the source value.

### A practical release-planning layout

| Row   | Fields                          | Purpose                                             |
| ----- | ------------------------------- | --------------------------------------------------- |
| Title | `note.summary`                  | Readable task title instead of the filename.        |
| 1     | `note.key`, `note.issuetype`    | Issue identity and type without repeated labels.    |
| 2     | `note.labels`                   | Clickable topic chips, using board search.          |
| 3     | `note.owner`, `note.priority`   | Display name and urgency.                           |
| 4     | `note.duedate`, `note.estimate` | Formatted deadline and planning estimate.           |
| 5     | Timekeep integration            | Existing tracked time and live Start/Stop controls. |

`owner`, `estimate` and `completed` in this example are custom note properties, not
universal built-in Jira mappings. Configure mappings if you want Jira to supply them.
Cloud assignee identity is an `accountId`; a separate display-name field can make
cards readable without replacing that identity.

A minimal local example for the layout above (it does **not** create a Jira binding):

```yaml
---
key: ATLAS-241
summary: Design a calmer onboarding flow
status: To Do
issuetype: Story
owner: Maya Chen
priority: High
labels: [design, onboarding]
duedate: 2026-12-04
estimate: 5 pts
completed: false
---
```

For a child note add `parent_key: ATLAS-244` and configure that property as the
parent role. Adjust the dates and fields to your own notes; frontmatter alone is
not permission to send Jira actions.

**Tags and labels.** Choose whether a tag field is inert, filters the current board
or opens native vault search. A Jira `labels` list is not the same as Obsidian
`tags`: searches target the configured property. Board text/tag search is temporary;
the native Base source/filter still determines which notes can appear.

**Dates.** Choose ISO, local or relative display. Enable overdue emphasis, choose a
color and customize its prefix—including an empty prefix for color-only emphasis.
Date-only values are compared as calendar days; today, invalid and missing dates
are not marked overdue. Select a boolean completion property to suppress overdue
styling for completed work; the board does not guess completion from status names.

**Defaults and overrides.** Global Kanban settings provide defaults. A view may
override its layout, width and subtask presentation; individual columns may override
appearance. Reset an override to inherit again. A table view's columns and a
Kanban card's field rows are separate presentation choices.

## 4. Subtasks, navigation and everyday note actions

- Choose **nested** or **flat** subtask presentation. Configure the parent/key roles
  for your notes; ordinary indentation in Markdown does not define Jira hierarchy.
  Nested children show their own status and parent context.
- Click a title to open its note; Ctrl/Cmd-click uses native new-tab navigation.
- Use card menus for available note actions: rename, duplicate as a local note,
  trash, ordering and mode-specific moves. Trashing honors Obsidian's trash setting;
  it does not delete the Jira issue.
- A local duplicate removes Jira identity and supported time-tracking blocks from
  the copy. The original is untouched; this is not “clone issue in Jira.”
- Large columns load cards progressively. Counts, search and ordering use the whole
  source, not only the cards already rendered. This is not constant-memory virtualization.

## 5. Connect notes to the right Jira account

Configure connections in the plugin settings. For Jira Cloud use the Cloud/API v3
configuration and appropriate credentials; see the [general guide](how_to_en.md).
Then review the board's Jira field roles and **Review Jira bindings**.

A key such as `ATLAS-244` alone is not proof of ownership. Bind each note to the
correct configured connection, especially when different servers share issue keys.
URL-derived suggestions can help; review them individually or use **Accept all**
for valid unambiguous suggestions, then **Apply**. Suggestions do not write notes,
contact Jira or silently bind an account.

Status bindings/routing tell the board how local values and destinations relate
to the selected connection's workflow. They do not grant missing Jira permissions.
Changing the plugin's currently selected connection must not reroute an already
bound issue to another server.

### Jira moves and transition forms

A cross-column Jira move checks the exact note/account and available workflow
actions. Choose the action when several lead to the destination. Supported screen
fields can be prefilled and edited; current required fields must be satisfied.

Supported forms cover common text, URL, numeric, date/datetime and enumerated
fields, plus Priority and Resolution. They are not a generic renderer for every
Jira add-on, user picker or cascading widget. Unsupported required inputs block
submission and offer opening Jira instead. Workflow changes and permissions can
make an apparent destination unavailable.

### Create cards

Use **Add a card** in a column:

- Create a local note without creating an issue.
- For Jira creation, explicitly choose the connection/project/type and complete the
  supported creation fields. The issue starts in its workflow's initial status;
  the plugin does not silently transition a newly created issue to fit a column.
- Configure the local card template/folder under **Card creation**. These can differ
  from the plugin's ordinary Jira note template/folder.

Creation remains subject to the Base source/filter: a successfully created note can
be outside the visible source. Do not repeatedly submit to make it appear.

## 6. Refresh is a pull, not a Jira mutation

The board toolbar refresh button opens a confirmation. It reads Jira and updates
existing mapped note properties and Jira-marked content. Unrelated text, reserved
local properties and bindings are preserved. Review the scope: a pull can replace
local edits in mapped fields. It does not create issues or submit Jira mutations.

**Only changed in Jira** is optional and off by default on each invocation:

- The first verified pull establishes baselines. Later runs search remote `updated`
  versions within the exact account and fetch issues that need a full read.
- A preparation phase checks remote versions and local note state before
  synchronization starts. Synchronization progress counts only notes requiring a
  full fetch, not every note examined during preparation. Unchanged checks do not
  create per-note Activity entries. Local checks remain necessary to detect edits;
  this option cannot safely skip unverified notes merely because Jira looks unchanged.
- Already-current notes and notes without a confirmed Jira binding are omitted from
  changed-only result rows/counters, including current results after a compatibility
  recheck. Actual note changes, failures and other bound-note skips remain visible.
- Built-in mapping identity is based on authored mapping/converter sources, not
  minified function names, so unrelated builds no longer discard baseline evidence.
  The first run after this compatibility fix may need to reverify older baselines;
  saved recovery journals are not rewritten or replayed.
- Locally edited, unverified, changed-mapping or diagnostic-bearing notes still
  require guarded full fetches. Missing checkpoints can cause extra reads next time.
- Jira search indexing can lag. Related metadata, time-dependent converters and
  changes that do not bump `updated` require an explicit full refresh.
- Unsupported search fails safely; full refresh is the fallback. Custom-domain
  Cloud enhanced-search detection is not supported.

There is **no scheduled refresh/polling**. Status-only repair lives in diagnostics,
not in a second general refresh menu action.

### Find a failed note among hundreds of results

![Failed-only filter isolates three notes from 500 completed refresh results](images/kanban-refresh-failures.png)

During or after a refresh, choose **Synchronization result → Failed**. The dropdown
shows counts for all completed synchronization results. Use **Find results** to narrow
them by note path, captured issue key or reason; the two filters combine. Search is
case-insensitive and literal, not a Jira query. New results respect the active filter.
The shown/total line describes the filtered view; the run summary does not change
when you search. Filtering never retries a request or changes the refresh targets.
Status-only refresh from diagnostics has the same controls. Activity already has
search/outcome filters; diagnostics has search/cause filters.

## 7. Timekeep on the board

Add a **Timekeep timer** layout block to show existing supported `timekeep` fenced
blocks from a note. Each tracker has independent controls; multiple views reflect
the same note. Missing trackers are omitted, not created automatically.

Start/Stop changes the local tracker data, **not a Jira worklog**. Submit worklogs
through the plugin's separate worklog commands when intended. Malformed/unsupported
tracker data is explained without being rewritten. The editor preview never starts
a timer. Native interoperability has been checked with Timekeep 1.16.0 and 4.0.4;
this is not a guarantee for every third-party version or format.

## 8. Diagnostics, safety and compatibility

If an operation is **pending**, **uncertain** or blocked, open its diagnostic.
Use read-only refresh/readback where offered; do not repeat a create or transition
just because the acknowledgement was lost. Recovery journals are not cleared or
replayed by changed-only refresh. Note replacement, conflicting ownership and
stale configuration intentionally block writes.

Mapping expressions are **trusted JavaScript, not sandboxed code**. Use only code
you understand: validation/preview runs on the UI thread without an execution
deadline. Strict board refresh aborts a failed conversion instead of partially
projecting the issue. Saved/custom mappings remain authoritative; old saved Cloud
user mappings are not silently upgraded from `name` to `accountId`. An empty outbound
mapping skips the field; it is not an automatic unassign request.

The plugin is mobile-compatible, but **scoped Kanban Jira mutations require desktop
Node transport**. Do not infer mobile mutation support from the platform badge.
The current native review matrix uses Obsidian **1.10.3/default** and
**1.15.1/Minimal**, with English/Russian, light/dark and narrow-layout checks.
Exact 1.10.1 and physical mobile acceptance remain unverified. The documentation
screenshot itself uses 1.15.1/default and offline fixtures, not live Cloud acceptance.
