The functionality of the plugin can be divided into several parts.

For Kanban in 1.8.0+, see the [board setup and customization guide](kanban_en.md).

Version **1.9.0** also provides **Add a card → Mode → Import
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
These additions are not part of the published 1.8.0 payload.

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

When running `Get issue from Jira with custom key`, the command will download the latest tasks from Jira and save them in the specified folder.

If no custom template is configured, new issue notes use the built-in template with
basic frontmatter, a Timekeep block and a description marker. A custom template
controls newly created notes; changing it does not rewrite existing note layouts.

#### Template

The template can consist of several different parts:

##### Frontmatter

Meta-information at the top of the screen. When specifying keys for it and using any `Get issues from Jira` variant, they will be populated with corresponding fields from the response data.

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

- `Get issue from Jira with custom key` - allows creating a file in the configured folder that imports information from Jira using a manually specified ID.
- `Batch Fetch Issues by JQL` - allows mass issue import from Jira using a JQL query.
- `Get current issue from Jira` - updates the active issue note using its `key` and verified connection ownership.
- `Update issue in Jira` - sends mapped note values to Jira using its issue key. Some system fields (e.g., `status`) require dedicated commands.
- `Create issue in Jira` - creates an issue from note values. Include `summary`; `project` and `issuetype` can be supplied or selected during creation.
- `Update work log in Jira manually` - submits the entered duration, date and comment to Jira; it does not add a local tracker entry.
- `Update work log in Jira by batch` - submits worklogs supplied in `jira_worklog_batch` as an array or JSON string.
- `Update issue status in Jira` - allows updating a task's status by selecting one of the available options.
- `Add comment to Jira` - allows adding a comment to the current task in Jira.
- `Rebuild issue file cache from filesystem` - rebuilds note lookup hints while preserving verified ownership information.
- `Create Jira Kanban` - creates a native Bases board (1.8.0+; requires Bases).

### Advanced Usage

#### Field Mapping

In the settings, you can configure custom mapping for any additional fields received from Jira. To do this:

- Configure how information is sent to Jira (e.g., with the `null` function, the field will be ignored).
- Define how it is received from Jira (e.g., `issue.fields.creator?.displayName ?? ""` retrieves a display name for a separate readable property).

Similarly, you can configure a derived `progressPercentage` property using
`issue.fields.progress.total ? 100 * issue.fields.progress.progress / issue.fields.progress.total : 0`.
Mappings use JavaScript expressions or arrow functions, not TypeScript syntax.
They are trusted executable code, not a sandbox; only use expressions you understand.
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

Field mapping can like this:

![](images/field_mapping_demo.png)

#### Time Tracking Statistics

Statistics can be accessed through the plugin settings in the "Timekeep work log statistics" section. This feature provides a dynamically generated table (or series of tables) showing work statistics and allowing you to send work logs to Jira. You can conveniently select time periods for calculation and transfer work log information to Jira directly from the settings interface.
The statistics feature supports timekeep and simple-time-tracker time tracking formats.

The table looks like this:

![](images/statistics_example.png)
