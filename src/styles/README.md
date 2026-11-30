# Styles: current ownership

`index.css` is the only build entry. Obsidian loads the generated root `styles.css`,
not these source files. There are no runtime CSS imports or per-view style nodes.

| Source                          | Renderer / invariant                                                                                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings.css`                  | `src/settings/JiraSettingTab.ts`, `CollapsibleSection.ts`: native rows, shared collapsibles, settings container policy and copyable utility                             |
| `mapping-editor.css`            | `src/settings/components/FieldMappingsComponent.ts`, `FieldMappingItem.ts`, `TestFieldMappingsComponent.ts`: editor, examples, test outputs, own responsive adaptations |
| `json-preview.css`              | `src/settings/components/FetchIssueComponent.ts`: only registered JSON tokens; no full-language highlight theme                                                         |
| `worklog.css`                   | `src/modals/IssueWorkLogModal.ts`: independently opened native worklog dialog                                                                                           |
| `timekeep-report.css`           | `src/settings/components/TimekeepSettingsComponent.ts`: current group/entry cards, not retired table columns                                                            |
| `markers.css`                   | `src/postprocessing/`: hidden Jira markers in reading and Live Preview                                                                                                  |
| `jql-preview.css`               | `src/settings/components/JQLPreview.ts`: standalone result table and loading/empty/error states                                                                         |
| `kanban/board.css`              | `src/kanban/JiraKanbanView.ts`, `V2BoardSurface.ts`: shared column/toolbar structure, V2 variants, collapse/load-more                                                   |
| `kanban/cards.css`              | `src/kanban/cardRenderer.ts`: V1 fields and V2 layouts/tags/dates; also preview and drag-ghost card content                                                             |
| `kanban/controls.css`           | Shared focus/native controls and visibility policy used by boards, dialogs and previews                                                                                 |
| `kanban/drag.css`               | `src/kanban/boardDrag.ts`, `settings/editorDrag.ts`: handles, target states, ghosts, insertion placeholders                                                             |
| `kanban/settings.css`           | `src/kanban/settings/`: shared settings sections, bindings/columns/appearance/routing and common native editor rows; V1 column dialog remains supported                 |
| `kanban/creation.css`           | `src/kanban/creation/`: current local/Jira creation forms and recovery controls, not the removed board-creation wizard                                                  |
| `kanban/activity.css`           | `src/kanban/BoardActivityModal.ts`: activity filters, events and paging variants                                                                                        |
| `kanban/feedback.css`           | Diagnostics, local move warnings, pending/outdated indicators and shared layout-message feedback                                                                        |
| `kanban/dialogs.css`            | `src/kanban/inspectorLayout.ts`, `StatusRefreshModal.ts`, move/hidden/diagnostic dialogs: shared inspector layout, exact-note choices and refresh variants              |
| `kanban/timekeep.css`           | `src/kanban/integrations/`: card timer controls, independent of report styles                                                                                           |
| `kanban/card-layout-editor.css` | `src/kanban/settings/CardLayoutEditor.ts`: palette, rows/cells, preview, keyboard layout controls                                                                       |
| `motion.css`                    | Cross-component scoped reduced-motion policy only                                                                                                                       |

Shared/base rules precede component variants. A selector has one component owner;
do not append unrelated overrides to a catch-all legacy/accessibility file. Shared
focus/visibility stays shared rather than copied into each renderer. Container/media
adaptations belong to the same owner as the affected component. Avoid blanket layers
or nesting under a board root: independent modals and body drag portals also need CSS.

Removed after caller checks: unused template selector styles, test header/button,
retired Timekeep table columns, old `.jira-kanban-create` wizard, editor palette/
keyboard container, local-grip icon, JQL total icon and non-JSON highlight palette.
Keep V1 card/column/move selectors: they still have production callers.

Not found as literal classes in TS but intentionally retained: `hljs-*` tokens are
emitted by registered JSON highlighting, `status-*` and `is-checking/blocked/allowed`
are composed from Jira/permission states, and native `setting-item-*`, `modal-header`,
`search-input-container`, `cm-inline-code` are emitted by Obsidian/CodeMirror.

Verify: `yarn build`, `yarn test tests/__tests__/kanban/styleIsolation.test.ts`,
then affected native suites after the last UI edit. DOM/build checks do not substitute
for personally inspected real-host screenshots (normal/narrow, themes/locales/portals).
