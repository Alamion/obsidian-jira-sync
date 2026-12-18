# Jira Issue Manager

A two-way Jira synchronization plugin for Obsidian. Templates, custom field mapping, time tracking, and batch operations — all without leaving your notes.

![Basic workflow: fetch a Jira issue, work on its Obsidian note and synchronize changes](docs/images/demo.gif)

## Features

- **Full two-way sync** — fetch issues from Jira, edit in Obsidian, push changes back
- **Custom templates** — put Jira fields in frontmatter, sections, lines, inline text or blocks using [note templates](docs/how_to_en.md#template)
- **Field mapping** — map standard and custom fields exposed by Jira using built-in mappings or JavaScript expressions
- **Related issues** — read fields from linked issues, the immediate parent or subtasks into the main note. Choose one match or combine several with `related.one()` and `related.all()`
- **Mapping editor** — edit one field at a time, navigate nested suggestions, inspect JSON and copy built-in examples. On [supported platforms](docs/how_to_en.md#field-mapping), preview both directions with explicit inputs
- **Time tracking** — built-in work log statistics and batch submission. Supports Timekeep and Super Simple Time Tracker formats
- **Status management** — transition issues through workflows directly from Obsidian
- **Multiple authentication methods** — Bearer Token (PAT), Basic Auth, or Session Cookie
- **Multi-connection support** — work with multiple Jira instances
- **JQL search and batch fetch** — find and pull in issues by query
- **Scheduled folder refresh** — keep existing notes current and optionally import missing notes from explicit JQL queries. Simple or cron schedules run while Obsidian is open; new rules start disabled
- **Inline comments** — add comments to Jira issues with text selection support

![Jira issue and its Obsidian note: mapped properties, description and comments](docs/images/demo_image.png)

_Jira ↔ Obsidian: issue fields become note properties and synchronized sections._

### Mapping editor

![Mapping editor with independent From Jira and To Jira previews](docs/images/mapping-editor-en-dark.png)

_Actual Obsidian UI with fictional data. Preview does not save settings or modify Jira._

## Kanban boards

> Requires Obsidian Bases. The plugin declares Obsidian 1.10.1 as its minimum; compatibility with that exact version is unverified.

Turn your issue notes into a working board inside **Obsidian Bases**, alongside a
table view of the same notes.

![Jira Kanban in Obsidian: custom columns and card fields, nested subtask, due dates and Timekeep timers](docs/images/kanban-cloud.png)

_Real Obsidian screenshot with fictional Jira Cloud-mode notes; no live Jira data._

- **Your workflow, your columns** — group by a note property, combine several statuses in one column, reorder, collapse and color columns.
- **Move by status name** — list exact Jira status names in each column. The board uses the one available transition or lets you choose between actions. IDs are only needed for advanced overrides.
- **Cards that show what matters** — choose a title property or formula; arrange fields in rows with text, links, clickable labels, formatted dates and overdue highlighting.
- **Plan locally or act in Jira** — mix ordinary and linked notes, keep board-only placement separate from local-property edits and explicit Jira transitions.
- **More than flat cards** — nested subtasks, manual ordering, search and filters, plus Start/Stop controls for existing Timekeep trackers.
- **Multiple Jira connections, explicit control** — reviewed note/account bindings, workflow-aware actions and creation forms, manual refresh with an optional changed-only mode.
- **One Add a card dialog** — create a local note, create a Jira issue or import by key. [Board templates](docs/kanban_en.md#create-cards) preserve tracker history. If a mapping fails after Jira creation, repair the same note without creating another issue.
- **Refresh on your terms** — remember refresh mode and optional JQL additions per table, with duplicate prevention and visible unbound-note warnings.

Detailed setup, examples and safety limits: **[English](docs/kanban_en.md)** ·
**[Русский](docs/kanban_ru.md)**.

## Quick start

### Installation

1. In Community Plugins, search for "Jira Issue Manager". Installation through this
   channel requires an approved listing; if unavailable or disabled, a GitHub
   release alone does not establish store availability.
2. Open Settings → configure Jira URL and authentication
3. Use `Get issue from Jira with custom key` from the command palette
4. Edit your note — changes sync back with `Update issue in Jira`

## Documentation

- [English guide](docs/how_to_en.md)
- [Russian guide](docs/how_to_ru.md)
- [Template examples](docs/template_example.md)
- Mapping editor, built-in examples and JSON inspection: [English](docs/how_to_en.md#field-mapping) · [Русский](docs/how_to_ru.md#маппинг-полей)
- Related issue sources and fallback example: [English](docs/how_to_en.md#related-issue-sources) · [Русский](docs/how_to_ru.md#источники-связанных-задач)
- Kanban boards: [English](docs/kanban_en.md) · [Русский](docs/kanban_ru.md)

### Building review artifacts

Keep the source checkout outside `.obsidian`. Before deploying, run
`yarn check:vault-layout /path/to/dev-vault` to check for large directory trees
that Obsidian would watch. See [Contributing](CONTRIBUTING.md) for development setup.

Use Node 22+ and Yarn 1.22.22: `yarn install --frozen-lockfile`, then `yarn build`.
Edit CSS by its [component owner](src/styles/README.md); the build emits one generated root `styles.css`.
Ship `main.js`, `manifest.json` and `styles.css` together, not the source checkout.
`yarn lint`, `yarn validate_locale_once`, `yarn test --maxWorkers=2` and `yarn audit`
are the automated checks; real Obsidian visual/platform acceptance is separate.

## Why this one?

Work in Obsidian and send selected changes back to Jira:

- True two-way synchronization (not just display)
- Programmable mappings for fields your Jira account can access
- Integrated time tracking and batch work log submission
- Statistics and batch worklogs from supported tracker data; optional Timekeep controls on cards
- Markers are hidden in both Live Preview and Reading mode

![Obsidian Downloads](https://img.shields.io/badge/dynamic/json?logo=obsidian&label=downloads&query=$[%27jira-sync%27].downloads&url=https://raw.githubusercontent.com/obsidianmd/obsidian-releases/refs/heads/master/community-plugin-stats.json)
![GitHub release](https://img.shields.io/github/v/release/Alamion/obsidian-jira-sync)
![Platform](https://img.shields.io/badge/platform-desktop%20%7C%20mobile-blue)

## License

MIT — originally forked from [obsidian-to-jira](https://github.com/angelperezasenjo/obsidian-to-jira).
