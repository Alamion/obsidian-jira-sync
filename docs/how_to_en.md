# Jira Issue Manager guide

For Kanban, see the [board setup and customization guide](kanban_en.md).

Use **Add a card → Mode → Import
from Jira** and **Settings → Jira Issue Manager → Folder refresh**. Import requires
only an issue key with a preselected editable connection; it never creates an issue
in Jira. Folder rules update existing proven Jira notes and subfolders only while
Obsidian is running; they never send local edits. Optional explicit JQL queries
can add missing notes using the rule's folder and import defaults, without moving
existing notes. Board refresh also remembers its mode and JQL per table.
New rules are saved disabled after Apply. Review the calendar dates/device timezone
and enable explicitly. Local edits, open editors and uncertain identity are skipped;
read the saved Details rather than repeatedly importing. See the [folder refresh
and creation guide](kanban_en.md) for examples, catch-up, first-pull safety and limits.

The Folder refresh rule list scrolls independently; **Add folder rule** stays
outside it. Focus the list to scroll with PageDown, or Tab to a rule's edit/remove
icon and activate it with Enter or Space.

### Basic Functionality

For basic functionality, it is enough to specify Jira credentials and the folder for created tasks.

**Authentication Methods**
The plugin supports three authentication methods:

- **Bearer Token (PAT)** - Personal Access Token authentication
- **Basic Auth (Email + API token)** - the connection's Email field and API token
- **Session Cookie (Username + Password)** - username/password sign-in through a supported Jira session endpoint

Choose the method supported by your Jira deployment and token type; they are not
interchangeable. Token scopes and Jira project permissions must allow the operations
you use. The plugin sends Basic/Bearer headers or a session cookie; it does not
implement an OAuth authorization flow.

Use `Get issue from Jira with custom key` to fetch one issue by key. The plugin updates its matching note or creates one in the configured folder.

When fetching issues by key or JQL without a custom template, the commands use the built-in template with
basic frontmatter, a Timekeep block and a description marker. A custom template
controls newly created notes; changing it does not rewrite existing note layouts.

[Kanban card creation](kanban_en.md#create-cards) has separate defaults. To start
with a timer on the board, include an empty `timekeep` block in the board's
effective template. A blank board template does not insert a tracker.

#### Template

The template can consist of several different parts:

##### Frontmatter

Frontmatter is the YAML block at the start of a note. Include the properties you want populated by the corresponding From Jira mappings.

##### Body

The main content of the page. When using indicators like `jira-sync-"type"-*`, they will be filled with the corresponding fields from the response data.

The difference between these options is as follows:

- `line` reads and writes values from the current line.

Example:

```md
The responsible person for this task is `jira-sync-line-assignee` Bob
The description is `jira-sync-line-description` Some description
```

- `section` reads values from multiple lines after the indicator, stopping only at any other indicator or a heading.

Example:

```md
### Responsible `jira-sync-section-assignee`

Bob

### Description `jira-sync-section-description`

Some description
`jira-sync-section-customfield_10842`
...
```

- `inline` allows indicator of start and end to be placed anywhere in the text. Must have an ending part of indicator (`jira-sync-end`).

Example:

```md
The responsible person for this task is `jira-sync-inline-start-assignee`Bob`jira-sync-end`, and the description is `jira-sync-inline-start-description`Some description`jira-sync-end`.
```

- `block` is basically the same as `inline`, but with line break before and after indicators.

Example:

```md
The responsible person for this task is `jira-sync-block-start-assignee`
Bob
`jira-sync-end`, and the description is `jira-sync-block-start-description`
Some description
`jira-sync-end`.
```

An example can be found in [the template example](template_example.md).

Include these basic frontmatter properties: `key` (the Jira issue key used for updates),
`summary` (the issue title) and `status` (the current Jira status).

When a field occurs in both frontmatter and body markers, the frontmatter value
takes precedence in the data sent to Jira. Frontmatter can preserve typed values,
whereas marker content is text.

Not all fields are predefined, and some may need adjustments. To add any custom nonusual fields, features of their representation in .md format and how to update their info in Jira, refer to the advanced usage section below.

### Commands

Currently, the plugin provides the following commands:

- `Get issue from Jira with custom key` - imports or refreshes one issue by key.
- `Batch Fetch Issues by JQL` - allows mass issue import from Jira using a JQL query.
- `Get current issue from Jira` - updates the active issue note using its `key` and verified connection ownership.
- `Update issue in Jira` - sends mapped note values to Jira using its issue key. Some system fields (e.g., `status`) require dedicated commands.
- `Create issue in Jira` - creates an issue from note values. Include `summary`; `project` and `issuetype` can be supplied or selected during creation.
- `Update work log in Jira manually` - submits the entered duration, date and comment to Jira; it does not add a local tracker entry.
- `Update work log in Jira by batch` - submits worklogs supplied in `jira_worklog_batch` as an array or JSON string.
- `Update issue status in Jira` - allows updating a task's status by selecting one of the available options.
- `Add comment to Jira` - allows adding a comment to the current task in Jira.
- `Rebuild issue file cache from filesystem` - rebuilds note lookup hints while preserving verified ownership information.
- `Create Jira Kanban board` - creates a native Bases board (requires Bases).

### Advanced Usage

#### Field Mapping

Open **Settings → Jira Issue Manager → Field mappings**. The list shows saved
records; **Add mapping** opens a new record and **Edit mapping** opens the selected one.
Obsidian field name and the optional Jira field tag are separate.

1. In **Issue inputs**, choose a connection and either an issue key (automatically
   fetched after a short pause) or manual JSON for offline experiments.
2. In **From Jira**, enter a JavaScript expression such as
   `issue.fields.customfield_10042.value`. The example's nested fields supply
   suggestions: use arrows/Tab to select and continue through child fields.
   Enter accepts the suggestion and leaves the editor; with no popup it adds a line.
3. In **To Jira value**, supply a JSON value, or choose an existing note to read the
   frontmatter value of this Obsidian field. For a value that appears only in
   a body marker, enter it manually as a JSON string. Check the displayed source and value.
   If the note changes, its old value is blocked: use the circular-arrow
   **Reload selected note** control beside its path. Read errors, invalid YAML
   and an absent field are reported separately from a missing note.
   For `{"label":"Platform"}`, `({ value: value.label })` produces the Jira object.
   The test's `data_source` JSON is explicit and shared by the preview inputs.
4. Results update automatically after a short pause. Invalid code, timeouts and
   unavailable preview have distinct explanations; fixing the code restores preview.
   Preview never saves mappings or changes notes/Jira.
5. **Save** commits only this record. Closing a changed draft offers Continue/
   Discard. Removing a saved record requires confirmation.

![Saved mapping inventory and its Add/Edit controls](images/mapping-settings-en.png)
![One mapping with automatic From Jira and To Jira results](images/mapping-editor-en-dark.png)

Use **Built-in mappings** in the mapping settings or record editor to browse the
plugin's read-only examples in both directions. **Copy to editor** prepares one
mapping, not the whole list. Choose another Obsidian field name to add a copy;
an existing name requires replacement confirmation. If the editor already has
unsaved edits, loading the copy also asks whether to discard them.
Only **Save** makes the copied mapping active; closing and discarding leaves
existing mappings unchanged. Browsing never changes the built-in originals.

![Read-only built-in mapping and selective Copy to editor](images/mapping-catalog-en.png)

For large or deeply nested inputs, the editor identifies which suggestions are
incomplete (`issue`, `related`, `value` or `data_source`). You can still type a full path
manually; the advisory does not truncate data or change preview/Save behavior.

The issue JSON view in Fetch issue and the mapping editor is read-only. Use
**Find** or Ctrl+F (Cmd+F on macOS) while focused inside it to search keys and
values. Previous/Next or Shift+Enter/Enter traverse matches and reveal folded
branches. Escape closes only this local search. Fold controls never remove data:
**Copy full JSON** includes the entire sample regardless of search or folding.
Long lines scroll horizontally; the document has its own bounded vertical scroll.
The toolbar uses a magnifying glass for **Find**, overlapping sheets for
**Copy full JSON**, and expanding arrows for a wider JSON window. This window
keeps the same sample, search and folded branches. Restore it with the inward
arrows or close it to return to the mapping draft without losing your edits.

![Expanded issue JSON with local Find](images/mapping-json-en.png)

On phones, tap suggestions to continue through child paths; the popup closes at
a leaf. From/To editors stack vertically. Short landscape dialogs keep their
actions beside each other; scroll to reach inputs/results. A floating OS keyboard
can cover the application without reporting its bounds: reposition or dock it
if needed. Android may reject large clipboard writes; the plugin reports failure
instead of truncating the JSON. File export is not provided.

Automatic isolated preview is enabled only on verified targets: Linux / Obsidian
1.12.7 or 1.15.1 / Electron 39.8.3, Linux / Obsidian 1.15.1 / Electron 43.8.9,
and Android 16 / Obsidian 1.15.1 /
WebView 158.0.8127.92 or 159.0.8154.58. Guest initialization must still succeed. Other targets show
an unavailable explanation rather than executing the expression in the host;
record editing/Save remain available.

##### Related issue sources

Open **Related issue sources** in the mapping editor and enable the switch.
Choose typed/directed issue links, the immediate parent or immediate subtasks.
Add up to four sources; each needs a distinct name when there is more than one.
A single source hides its internal name; existing names and code are not rewritten.
From Jira accepts `(issue, api_version, data_source, related) => …`:
`issue` is the main issue; `related.one()?.fields.summary` reads a linked
issue's summary. `one()` returns `undefined` for no match and rejects multiple
matches; select with `related.one(item => item.key === "PROJ-123")` or process
the array from `related.all()`. With multiple configured sources, specify a name:
`related.one("source")` / `related.all("source")`. Unnamed calls then report an
error, never select the first source. Named expressions remain compatible.
For example, `related.all("parts").reduce((sum, item) => sum + (item.fields.customfield_12345 ?? 0), 0)`
sums a numeric field from a source named `parts`. A named predicate is
`related.one("parts", item => item.key === "PROJ-123")`.

**Fetch related** explicitly reads the configured sources using the selected
connection; editing a selector or expression does not fetch them. Type suggestions
come only from the current main sample. JSON mode accepts a main issue and a
separate related snapshot whose source names must exactly match the configuration.
The shared JSON viewer selects main, complete related or individual-source data;
Copy includes the whole selected JSON and Expand reuses the same viewer.
Completions insert executable `related.one(...)` / `related.all(...)[index]` paths.
Temporary From Jira tests share these inputs; To Jira receives no `related`.

Reads stop after one hop and never create source notes or change Jira. Each note
operation allows twenty additional distinct issues and one hundred relation
records, with two concurrent additional reads and a twenty-second preparation
deadline. Use fallback only for confirmed empty data: a consumed source failure
blocks the entire ordinary import/update, even if caught by the expression.
For a derived read-only field, explicitly set To Jira to `null`.

Full imports (including batch, board and folder imports) and scheduled folder
refreshes read the sources again. Kanban **Only changed in Jira** also rechecks them
when the main issue's update time stays the same. Status-only refresh does not.
After changing a mapping, run a manual full refresh to establish a new baseline.
Background refresh skips local edits, open editors and pending operations.
An access failure can pause that account for the run; Jira rate limits also
apply when the expression did not use the unavailable source.

When creating an issue from a note, the plugin creates only the main issue.
If the follow-up read fails, check the key in the notice and refresh the existing
issue after restoring access. Do not repeat the create command. Creation with
related fields requires the desktop scoped write transport.

Jira API v3 descriptions are ADF objects, not strings. Before calling `.match()`
or other string methods, convert them with `adfToMarkdown(raw)`. For a mapping
that also handles v2 strings, use this **From Jira** expression with one source
and **To Jira** set to `null`. It takes the specification URL from the related
issue, otherwise the first URL in the main description. Replace the example
field ID with your own. If neither has a URL, `""` clears the mapped value.

```javascript
(issue, api_version, data_source, related) => {
	const url = related.one()?.fields.customfield_12345;
	if (url !== null && url !== undefined && url !== '') return url;
	const raw = issue.fields.description;
	const text = typeof raw === 'string' ? raw : ((raw ? adfToMarkdown(raw) : '') ?? '');
	return text.match(/https?:\/\/[^\s]+/)?.[0] ?? '';
};
```

##### Testing expressions

Use **Temporary tests** in the mapping editor for extra expressions in either
direction. If a sample fails to load, its error identifies an HTTP failure when
available. HTTP 404 can mean a missing issue **or insufficient permission** for
the selected connection; seeing the issue in a browser under another account
does not establish access for the plugin's API credentials.

In the settings, you can configure custom mapping for any additional fields received from Jira. To do this:

- Configure how information is sent to Jira (e.g., with the `null` function, the field will be ignored).
- Define how it is received from Jira (e.g., `issue.fields.creator?.displayName ?? ""` retrieves a display name for a separate readable property).

Similarly, you can configure a derived `progressPercentage` property using
`issue.fields.progress.total ? 100 * issue.fields.progress.progress / issue.fields.progress.total : 0`.
Mappings use JavaScript expressions or arrow functions, not TypeScript syntax.
Preview uses an isolated guest, but saved mappings used by synchronization are
trusted executable JavaScript, not a sandbox. Only use expressions you understand.
Cloud user identity uses `accountId`; Server/Data Center mappings commonly use `name`.
Use a separate display-name property when needed rather than replacing the identity.

Additionally, you can use some of the built-in functions:

- `jiraToMarkdown` - converts Jira markup to Markdown. (for Jira API v2)
- `markdownToJira` - converts Markdown to Jira markup. (for Jira API v2)
- `markdownToAdf` - converts Markdown to Atlassian Document Format (ADF). (for Jira API v3)
- `adfToMarkdown` - converts ADF to Markdown. (for Jira API v3)
- `JSON.parse` - converts a JSON string to an object.
- `JSON.stringify` - converts an object to a JSON string.

and modules: (original JavaScript syntax)

- `Math` - provides access to mathematical functions, such as `Math.round()`.
- `Date` - provides access to date functions, such as `Date.now()`.
- `String` - provides access to string functions, such as `String.fromCharCode()`.
- `Number` - provides access to number functions, such as `Number.isNaN()`.
- `Boolean` - provides access to boolean functions, such as `Boolean(true)`.
- `Array` - provides access to array functions, such as `Array.isArray()`.
- `Object` - provides access to object functions, such as `Object.keys()`.

#### Time Tracking Statistics

Statistics can be accessed through the plugin settings in the "Timekeep work log statistics" section. This feature provides a dynamically generated table (or series of tables) showing work statistics and allowing you to send work logs to Jira. You can conveniently select time periods for calculation and transfer work log information to Jira directly from the settings interface.

The report scrolls independently of the period and send controls. Expand a group
by clicking its heading or focusing it and pressing Enter or Space. Long task
paths wrap; browsing or expanding the report does not modify your notes.
The statistics feature supports timekeep and simple-time-tracker time tracking formats.

The table looks like this:

![Timekeep settings and expanded report using fictional entries](images/statistics-en.png)
