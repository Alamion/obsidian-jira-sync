# Jira Issue Manager

A two-way Jira synchronization plugin for Obsidian. Templates, custom field mapping, time tracking, and batch operations — all without leaving your notes.

![Basic workflow: fetch a Jira issue, work on its Obsidian note and synchronize changes](docs/images/demo.gif)

## Features

- **Full two-way sync** — fetch issues from Jira, edit in Obsidian, push changes back
- **Custom templates** — structure your issue notes however you want using `jira-sync-section`, `jira-sync-line`, and `jira-sync-inline` markers that are hidden from view
- **Deep field mapping** — sync any Jira field, including custom fields from ScriptRunner, Insight, and other add-ons. Built-in mappings for 15+ standard fields, with support for custom JavaScript transform functions
- **Mapping authoring** — edit one field at a time, navigate nested suggestions, preview both directions with explicit inputs, inspect/search JSON and copy built-in examples without replacing your mappings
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

> Requires Obsidian Bases. Minimum supported Obsidian: 1.10.1.

Turn your issue notes into a working board inside **Obsidian Bases**, alongside a
table view of the same notes.

![Jira Kanban in Obsidian: custom columns and card fields, nested subtask, due dates and Timekeep timers](docs/images/kanban-cloud.png)

_Real Obsidian screenshot with fictional Jira Cloud-mode notes; no live Jira data._

- **Your workflow, your columns** — group by a note property, combine several statuses in one column, reorder, collapse and color columns.
- **Cards that show what matters** — choose a title property or formula; arrange fields in rows with text, links, clickable labels, formatted dates and overdue highlighting.
- **Plan locally or act in Jira** — mix ordinary and linked notes, keep board-only placement separate from local-property edits and explicit Jira transitions.
- **More than flat cards** — nested subtasks, manual ordering, search and filters, plus Start/Stop controls for existing Timekeep trackers.
- **Multiple Jira connections, explicit control** — reviewed note/account bindings, workflow-aware actions and creation forms, manual refresh with an optional changed-only mode.
- **One Add a card dialog** — create a local note, create a Jira issue or import an existing issue by key.
- **Refresh on your terms** — remember refresh mode and optional JQL additions per table, with duplicate prevention and visible unbound-note warnings.

Detailed setup, examples and safety limits: **[English](docs/kanban_en.md)** ·
**[Русский](docs/kanban_ru.md)**.

## Quick start

### Development vault layout

Keep source checkouts outside the vault's `.obsidian` directory. On Linux, Obsidian
recursively watches real directories there, including dependency trees and Git metadata.
Use installed plugin artifacts or an explicitly configured plugin-directory symlink,
not a full checkout copied into `.obsidian/plugins`.

Run `yarn check:vault-layout /path/to/dev-vault` before deployment to detect large
hidden directory trees. This read-only development check does not change vault settings.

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
- Kanban boards: [English](docs/kanban_en.md) · [Русский](docs/kanban_ru.md)

### Building review artifacts

Use Node 22+ and Yarn 1.22.22: `yarn install --frozen-lockfile`, then `yarn build`.
Edit CSS by its [component owner](src/styles/README.md); the build emits one generated root `styles.css`.
Ship `main.js`, `manifest.json` and `styles.css` together, not the source checkout.
`yarn lint`, `yarn validate_locale_once`, `yarn test --maxWorkers=2` and `yarn audit`
are the automated checks; real Obsidian visual/platform acceptance is separate.

## Why this one?

Most Jira plugins for Obsidian treat issues as read-only. This one is built for people who want to work _in_ Obsidian and push changes back to Jira. Key differentiators:

- True two-way synchronization (not just display)
- Support for arbitrary custom fields with programmable mapping
- Integrated time tracking and batch work log submission
- Statistics and batch worklogs from supported tracker data; optional Timekeep controls on cards
- Markers are hidden in both Live Preview and Reading mode

![Obsidian Downloads](https://img.shields.io/badge/dynamic/json?logo=obsidian&label=downloads&query=$[%27jira-sync%27].downloads&url=https://raw.githubusercontent.com/obsidianmd/obsidian-releases/refs/heads/master/community-plugin-stats.json)
![GitHub release](https://img.shields.io/github/v/release/Alamion/obsidian-jira-sync)
![Platform](https://img.shields.io/badge/platform-desktop%20%7C%20mobile-blue)

## License

MIT — originally forked from [obsidian-to-jira](https://github.com/angelperezasenjo/obsidian-to-jira).
