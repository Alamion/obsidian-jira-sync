# Jira Issue Manager — Agent guide

## Project facts

- **Plugin ID**: `jira-sync`, display name: "Jira Issue Manager"
- **Entry**: `src/main.ts` → `main.js` (bundled via esbuild)
- **Package manager**: yarn (required)
- **Author**: Alamion, min App Version: 1.10.1, mobile-compatible

## Known bugs

- `src/tools/debugLogging.ts:1` — `process.env.NODE_ENV` is always `undefined` in Obsidian (no Node.js). Logging is **always on**. Uses `console.log('[DEBUG]', ...)` etc.

## Quick reference

| Concern        | Location                                                                               |
| -------------- | -------------------------------------------------------------------------------------- |
| Commands       | `src/commands/*.ts` — 10 commands, each in `register*Command(plugin)`                  |
| API requests   | `src/api/base.ts` — `baseRequest(plugin, method, path)`                                |
| Settings       | `src/settings/default.ts` — `JiraSettingsInterface`, persisted via `loadData/saveData` |
| Modals         | `src/modals/*.ts` — search, JQL, worklog, project/type/status selectors                |
| Cache          | `Map<string, string>` in `JiraPlugin`, persisted in `settings.issueKeyToFilePathCache` |
| i18n           | `src/localization/` — YAML sources → compiled JSON, auto-detect locale                 |
| Field mappings | JS arrow-function strings in `fieldMappingsStrings`, validated with `acorn`            |
| View markers   | `` `jira-sync-section-*` ``, `` `jira-sync-line-*` ``, `` `jira-sync-inline-*` ``      |

## Important patterns

- **UI reuse is mandatory**: reuse existing plugin styling/components whenever possible. Settings use `src/settings/CollapsibleSection.ts`, Obsidian `Setting` rows and existing native controls; do not introduce a parallel section/form design. Inspect existing settings before changing UI. Verify visual changes in actual Obsidian (expanded/collapsed, light/dark, narrow) rather than relying only on DOM assertions.

- **Transient feedback uses native toasts**: show operation/save/apply results through Obsidian `Notice`, not persistent text appended to a board, settings section or dialog. Do not expose implementation terms such as “V2” in user-facing copy. Field validation and durable pending/uncertain recovery states may remain inline when they explain a current actionable problem; do not confuse them with temporary operation results. See `.opencode/skills/jira-sync/references/kanban.md` for the settings/notification owners.

- Commands use `checkCallback` (except `add-comment-jira` which uses `editorCheckCallback`, and `rebuild-issue-cache` which uses `callback`)
- Always use `this.register*` helpers for listeners/events — never leak
- Use `this.getCurrentConnection()` to access active Jira connection
- Cache is maintained via vault `rename`/`delete` event listeners
- Migration check runs in `loadSettings()` — `checkMigrateSettings()` handles old single-connection → multi-connection migration

## Directory structure

```
src/
├── main.ts              # lifecycle, cache, registration
├── api/                 # Jira REST API layer
├── commands/            # user commands
├── modals/              # UI dialogs
├── settings/            # settings tab + components
├── file_operations/     # note read/write
├── tools/               # utilities
├── postprocessing/      # view rendering (Live Preview + Reading)
├── default/             # defaults (template, mock issue, field mappings)
├── interfaces/          # TypeScript types
└── localization/        # i18n
```

For general Obsidian plugin development conventions and project-specific details, see `.opencode/skills/`.

Keep source checkouts outside vault `.obsidian` storage; run `yarn check:vault-layout <vault>`
before dev deployment. Source/runtime paths and startup evidence are in
`.opencode/skills/jira-sync/references/kanban.md`; historical `../jira-sync` rollout scripts
must not be replayed from the relocated workspace.
