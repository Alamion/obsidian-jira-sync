# Kanban boards

[README](../README.md) · [Русский](kanban_ru.md) · [General plugin guide](how_to_en.md)

> Requires Obsidian Bases. The declared minimum is **1.10.1**; that exact version is unverified.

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
2. Run **Create Jira Kanban board** from the command palette. The plugin also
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

In the plugin's global Kanban defaults, the field rows and preview scroll
independently; title/add controls and Apply/Discard stay outside those areas.
Board settings use the native modal's scrolling instead. Focus a scroll area
and use PageDown; row grips support arrow-key reordering. Layout changes remain
a draft until Apply.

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

For status moves, list the exact Jira status names in each column. For example,
a **Working** column can include `In Progress` and `Review`. If only one action
leads to `In Progress` and none to `Review`, the board selects it without asking
for IDs. Use **Jira statuses · Advanced** for aliases and exceptions. Manual
bindings and rules take precedence for the selected connection.
Changing the plugin's currently selected connection must not reroute an already
bound issue to another server.

A Jira-key note without a valid, unambiguous binding has a
small broken-link warning. Activate it for an explanation; it does not grant move
permission or choose an account. **Board settings → Board appearance → Show unbound
Jira notes** is on by default and belongs to this view. Turning it off hides only
the warning. If a move is unavailable, check the status names and the actions
available for that issue in Jira. A manual binding does not grant permissions.

### Jira moves and transition forms

A cross-column Jira move checks the exact note/account and available workflow
actions. When several are available, choose **action → status**. If the options
change before submission, review the new list. If Jira already reports the target
status, the board can correct the note without sending a transition. Supported screen
fields can be prefilled and edited; current required fields must be satisfied.

Supported forms cover common text, URL, numeric, date/datetime and enumerated
fields, plus Priority and Resolution. They are not a generic renderer for every
Jira add-on, user picker or cascading widget. Unsupported required inputs block
submission and offer opening Jira instead. Workflow changes and permissions can
make an apparent destination unavailable.

### Create cards

Use **Add a card** in a column:

- **Mode** switches between **Local note** (initial mode),
  **New Jira issue and note** and **Import from Jira** in one window. Each panel
  retains its draft without submitting it. Unsupported modes explain why.
- Create a local note without creating an issue.
- For Jira creation, explicitly choose the connection/project/type and complete the
  supported creation fields. The issue starts in its workflow's initial status;
  the plugin does not silently transition a newly created issue to fit a column.
- Configure the local card template/folder under **Card creation**. These can differ
  from the plugin's ordinary Jira note template/folder.

The board resolves the folder and template independently: view settings first,
then Kanban defaults, then the main plugin settings. An explicit blank selects
the vault root or no template. Reset the override to inherit again.

Board templates retain empty and populated properties, literal expressions and
entire `timekeep` and `simple-time-tracker` blocks, including history and running
timers. Use an empty history in the template to start fresh. The local form sets
the title and, in local mode, the group. A copied key or link does not connect
the note to Jira. Folder refresh and import by key skip this local copy. Confirm
the connection in board settings and save to bind it.

Jira creation and import replace template values such as `key`, `parent`, `self`,
`link` and `openlink` with issue data. A missing parent leaves an empty property.
Custom mappings also populate missing properties. A marker alone needs no duplicate property unless
the board requires it. If a new issue has incomplete fields, the notice lists
their names. Fix the mappings, select the same connection, project and issue type,
verify the key and path, then use **Check and finish local binding**. This updates
the existing file with the current Jira status and preserves text outside managed
fields. If that status is missing from the board, add it to a column first.
Do not submit a second creation request. Import by key stops before creating a
note if a field conversion fails.

For **Import from Jira**, enter the **Jira issue key** and use **Import issue**.
The connection is preselected: first available initially, then the last connection
submitted specifically for import, including after restart. You can change it;
cancelling a selection or using another Jira command does not change import memory.
An empty name uses the ordinary issue filename template. The board's effective
creation folder/template and current field mappings apply.

Import reads an existing issue, creates a complete local note and confirms its
board binding; it never creates or changes an issue in Jira. The actual Jira status,
not the column where you opened the form, determines placement. An existing note
is offered for **Open note**, not overwritten or duplicated—even outside the board
folder. Correct an unrelated filename collision explicitly.

If a note was created but binding could not be confirmed, keep it and inspect it
before confirming its binding through board settings. Do not import another copy.
Mapping errors identify the affected field; custom mappings must handle empty Jira
values. Closing a sending import cancels subsequent local commits, not necessarily
the already dispatched HTTP read.

Creation remains subject to the Base source/filter: a successfully created note can
be outside the visible source. Do not repeatedly submit to make it appear.

## 6. Refresh is a pull, not a Jira mutation

The board toolbar refresh button opens a confirmation. It reads Jira and updates
existing mapped note properties and Jira-marked content. Unrelated text, reserved
local properties and bindings are preserved. Review the scope: a pull can replace
local edits in mapped fields. It does not create issues or submit Jira mutations.

**Only changed in Jira** is optional. The choice is remembered for each table,
including Cancel and app restart:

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
  minified function names. Incompatible baselines require a new verified pull;
  saved recovery journals are not rewritten or replayed.
- Locally edited, unverified, changed-mapping or diagnostic-bearing notes still
  require guarded full fetches. Missing checkpoints can cause extra reads next time.
- If a note uses [related issue sources](how_to_en.md#related-issue-sources),
  the plugin rereads them even when the main issue's `updated` is unchanged.
  A failed read required by the mapping leaves the note unchanged.
- For mappings that rely on the timestamp check, use a full refresh if Jira
  indexing lags, a converter depends on time or a change does not bump `updated`.
- Unsupported search fails safely; full refresh is the fallback. Custom-domain
  Cloud enhanced-search detection is not supported.

Folder rules below run independently of open boards. Status-only repair is
available in diagnostics, not as a second general refresh action.

### Add missing notes from JQL

In the refresh dialog, optionally enable **Add missing notes from JQL**. Select
an explicit connection for each query, use its saved preset or enter JQL, and
**Check JQL** before starting. The enable switch and connection/query rows are
remembered per table, including Cancel and restart. Reference help starts collapsed.
This also works on an empty Jira board grouped by its configured Jira status.

Existing board notes still refresh independently of the queries. Missing notes
use the board's effective creation folder/template and receive confirmed Jira
bindings. An existing verified note anywhere in the vault prevents a duplicate;
it is never copied or moved. Query overlap is deduplicated per account. Up to
10 queries are supported, each matching at most 1000 issues; an oversized query
fails before importing a truncated subset. Results distinguish created notes.
If creation was only partially confirmed, inspect the retained note before retrying.
Changing a saved connection's account/server requires explicitly selecting it again.

### Folder refresh

Open **Settings → Jira Issue Manager → Folder refresh → Add folder rule**.
Choose an existing vault-relative **Folder** using suggestions; explicitly clearing
the field selects **Vault root**, including subfolders. In **Schedule editor** use
**Simple** or **Cron (advanced)**. Review the three upcoming dates and device timezone,
then **Apply**. The rule is saved **disabled**; use **Enabled** in its saved card
when ready. Editing uses an isolated Apply/Cancel draft; Cancel never adds a rule.
Deleting a rule does not delete notes.

| Simple frequency              | Example cron     | Calendar meaning                    |
| ----------------------------- | ---------------- | ----------------------------------- |
| Minutes, step 15              | `*/15 * * * *`   | :00, :15, :30, :45 each hour        |
| Hours, step 2, minute 10      | `10 */2 * * *`   | :10 of hours 0, 2, …, 22            |
| Days, step 2, 09:00           | `0 9 1-31/2 * *` | Day 1, 3, 5, …; restarts each month |
| Weekdays, Mon/Wed/Fri, 09:00  | `0 9 * * 1,3,5`  | Every selected weekday              |
| Months, step 2, day 15, 09:00 | `0 9 15 */2 *`   | January/March/…; restarts each year |

These are calendar schedules, not elapsed timers from Apply. Multiple-week
intervals are not offered. Months without the chosen day are skipped. Five-field
cron supports lists/ranges/steps and month/day names, not seconds or Quartz
extensions. Restricting both day-of-month and weekday means **OR**. Impossible
schedules block Apply; complex valid cron remains intact unless you explicitly
choose **Replace with a daily schedule**. Cron is the only saved schedule.

Schedules run **only while Obsidian and the plugin are running**, with no board
required. Without JQL opt-in they refresh existing notes only. To add missing notes,
configure **Add missing notes from JQL** in the rule editor and **Apply**; Cancel
discards these rule drafts. New notes use the rule's existing folder and current
import template/filename defaults. The same query limits and vault-wide duplicate
checks apply. Saved results include created counts and actionable failure details.
No Jira push, issue creation or per-note toasts occur. Each existing note needs proven account identity;
the globally selected connection is not a fallback. Local notes, ambiguous identity,
pending operations, open Markdown editors and unverified/local edits are skipped.
No-op notes retain their bytes and modification time.

A safe first background write needs a verified complete pull baseline. A successful
manual command with conversion errors is not that proof. Without proof, an already
equal full Jira projection can establish a read-only baseline; a differing note is
skipped. Review the reason, then perform an intentional explicit pull if appropriate,
rather than deleting safety metadata or reimporting.

**Refresh once after inactivity** is off by default. When on, startup or at least
90 seconds without checks coalesces missed times into at most one attempt. When
off, missed times are skipped. Ordinary delayed timer checks and focus changes
without inactivity are not missed runs. A claimed attempt is not replayed after
restart, even if it failed; interrupted/partial results are not full success.

The card shows **Next run**, **Last attempt**, **Last full success**, live progress
and finished counts. Expand **Details** and use **Search details…** for saved
problems; searching does not retry. Jira rate limits pause that account across all
rules and restarts; expiry alone does not force a retry. Disabling/editing/deleting
a rule stops further old work; already confirmed writes remain.

The device's IANA timezone controls dates: spring-gap local minutes are skipped,
repeated fall-back minutes run once, and changing zone rebases future dates.
The plugin does not change the OS clock or ask for a manual one-hour correction.
Bounds: one folder run at a time, sequential issue reads, 100 rules, 10,000 targets
per run and at most 200 saved problem details with an omitted-count warning.
Rules run only while Obsidian is open. Do not rely on scheduled execution
while the device sleeps or the OS suspends the app.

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
a timer. Compatibility depends on the tracker format and Timekeep version.

A completed interval whose end precedes its start shows a warning icon with the
number of excluded intervals. The displayed total includes only valid intervals;
new Start/Stop actions remain available. If hovering does not show the explanation
in Obsidian 1.15.1, try focusing or tapping the warning. The count on the card
remains visible without the tooltip.
The plugin never repairs or removes old history automatically. Unreadable data,
conflicting edits, future active starts and uncertain saves retain their safety
blocks.

## 8. Diagnostics, safety and compatibility

If an operation is **pending**, **uncertain** or blocked, open its diagnostic.
Use read-only refresh/readback where offered; do not repeat a create or transition
just because the acknowledgement was lost. Recovery journals are not cleared or
replayed by changed-only refresh. Note replacement, conflicting ownership and
stale configuration intentionally block writes.

The [mapping editor](how_to_en.md#field-mapping) runs previews in an isolated
engine with a time limit on supported platforms. During synchronization, saved
mappings run as **trusted JavaScript**. Save only code you understand. If a
conversion fails, board refresh leaves the affected note unchanged. Custom
mappings take precedence over defaults. For Cloud users, use `accountId`;
the plugin does not rewrite `name` in saved expressions. An empty outbound
mapping skips the field rather than unassigning the issue.

The plugin is mobile-compatible, but **scoped Kanban Jira mutations require desktop
Node transport**. Do not infer mobile mutation support from the platform badge.
