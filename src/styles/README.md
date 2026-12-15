# Styles: current ownership

`index.css` is the only build entry. Obsidian loads the generated root `styles.css`,
not these source files. There are no runtime CSS imports or per-view style nodes.

| Source                          | Renderer / invariant                                                                                                                                                                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings.css`                  | `src/settings/JiraSettingTab.ts`, `CollapsibleSection.ts`: native rows, shared collapsibles/chevron state, settings container policy, bounded Folder refresh rule inventory/details and copyable utility                                                          |
| `modals.css`                    | `src/modals/IssueCommentModal.ts`, `JQLSearchModal.ts`: native textarea sizing shared by independent dialogs                                                                                                                                                      |
| `mapping-editor.css`            | `FieldMappingsComponent.ts` inventory, `MappingAuthoringModal.ts` CM6 workspace/cursor/temporary tests, `RelatedSourcesEditor.ts` native source spoilers/validation and mobile single-column directions, `BuiltinCatalogModal.ts` readonly source grid            |
| `json-preview.css`              | `src/settings/inspection/{JsonInspector,JsonInspectorModal}.ts`: shared readonly CM6 JSON, icon toolbar, expanded fill-height view, bounded scroll, themed tokens and search matches                                                                              |
| `worklog.css`                   | `src/modals/IssueWorkLogModal.ts`: independently opened native worklog dialog                                                                                                                                                                                     |
| `timekeep-report.css`           | `src/settings/components/TimekeepSettingsComponent.ts`: one bounded report region, native details/summary groups, wrapped entries and container-responsive layout; not retired table columns                                                                      |
| `markers.css`                   | `src/postprocessing/`: hidden Jira markers in reading and Live Preview                                                                                                                                                                                            |
| `jql-preview.css`               | `src/settings/components/JQLPreview.ts`: standalone result table and loading/empty/error states                                                                                                                                                                   |
| `kanban/board.css`              | `src/kanban/JiraKanbanView.ts`, `V2BoardSurface.ts`: shared column/toolbar structure, V2 variants, collapse/load-more                                                                                                                                             |
| `kanban/cards.css`              | `src/kanban/cardRenderer.ts`: V1 fields and V2 layouts/tags/dates; also preview and drag-ghost card content                                                                                                                                                       |
| `kanban/controls.css`           | Shared focus/native controls and visibility policy used by boards, dialogs and previews                                                                                                                                                                           |
| `kanban/drag.css`               | `src/kanban/boardDrag.ts`, `settings/editorDrag.ts`: handles, target states, ghosts, insertion placeholders                                                                                                                                                       |
| `kanban/settings.css`           | `src/kanban/settings/`: shared settings sections, bindings/columns/appearance/routing and common native editor rows; V1 column dialog remains supported                                                                                                           |
| `kanban/creation.css`           | `src/kanban/creation/`: local/Jira creation forms and recovery controls                                                                                                                                                                                           |
| `kanban/activity.css`           | `src/kanban/BoardActivityModal.ts`: activity filters, events and paging variants                                                                                                                                                                                  |
| `kanban/feedback.css`           | Diagnostics, local move warnings, pending/outdated indicators and shared layout-message feedback                                                                                                                                                                  |
| `kanban/dialogs.css`            | `src/kanban/inspectorLayout.ts`, `StatusRefreshModal.ts`, move/hidden/diagnostic dialogs: shared inspector layout including compact short-mobile header/footer, exact-note choices and refresh variants                                                           |
| `kanban/timekeep.css`           | `src/kanban/integrations/`: card timer controls and warning icon/count; explanation uses the native tooltip, independent of report styles                                                                                                                         |
| `kanban/card-layout-editor.css` | `src/kanban/settings/CardLayoutEditor.ts`: rows/cells, preview, keyboard controls; mobile edit panels stack within their original row without changing saved/preview columns; global-only bounds keep title/add/Apply outside, board modal keeps native scrolling |
| `motion.css`                    | Cross-component scoped reduced-motion policy only                                                                                                                                                                                                                 |

Shared/base rules precede component variants. A selector has one component owner;
do not append unrelated overrides to a catch-all legacy/accessibility file. Shared
focus/visibility stays shared rather than copied into each renderer. Container/media
adaptations belong to the same owner as the affected component. Avoid blanket layers
or nesting under a board root: independent modals and body drag portals also need CSS.

Related sources reuse the mapping editor's existing spoiler, context and input
rules. Keep `related-error` with the editor's other result states; source
selection reuses `json-preview.css` through the same `JsonInspector`. Folder
failures use existing automation details and command outcomes use native Notices.
Check `v2-related-mapping` in both locales, narrow/normal and light/dark.

V2 header counts inherit the header's configured text color through
`kanban/board.css`, including collapsed columns; the shared muted-count rule is
not the V2 appearance owner. Verify computed title/count/chevron colors in
`v2-us6` rather than asserting only persisted color settings.

Keep V1 card/column/move selectors for their production callers. The shared
inspector shell in `kanban/dialogs.css` supports `is-wide` through
`src/kanban/inspectorLayout.ts`. In short mobile landscape windows, that same
stylesheet compacts the mapping modal header and top inset. `mapping-editor.css`
owns direction spacing, CM6 padding and completion rows. Check suggestions with
the on-screen keyboard visible on a real device.

Not found as literal classes in TS but intentionally retained: `status-*` and `is-checking/blocked/allowed`
are composed from Jira/permission states, and native `setting-item-*`, `modal-header`, `modal-header-button`,
`search-input-container`, `cm-inline-code` are emitted by Obsidian/CodeMirror.
The host's body `is-mobile` marker selects the shared layout editor's mobile
variant; it is not emitted or persisted by the plugin.
CM6 also emits `cm-content`, `cm-focused`, `cm-selectionBackground` and `cm-cursor` (through `drawSelection`);
the JSON inspector additionally uses native `cm-gutters`, `cm-panels`,
`cm-searchMatch` and `cm-searchMatch-selected`. Its `jira-json-*` token classes
are authored via the host `HighlightStyle`, not a second highlight.js theme.
The editor uses its native selection/caret layer with theme color, not a second
custom cursor. The shared `is-compact` + `is-wide` inspector variants give the
mapping dialog content-sized height without a parallel modal layout.
Mapping selection uses `--text-selection` rather than CM6's light default
palette. Metadata first-child and sibling Setting rules share padding/border
ownership so host defaults cannot stagger columns. Inventory excerpts are
independently labelled/clipped; this never changes the authored expressions.
`src/modals/ConfirmModal.ts`'s optional native-title variant is styled by
`kanban/dialogs.css`: mapping remove/Discard share ordinary title/body typography
and wrapping action buttons. Legacy callers without that variant are unchanged.

Verify: `yarn build`, `yarn test tests/__tests__/kanban/styleIsolation.test.ts`,
then affected native suites after the last UI edit. DOM/build checks do not substitute
for personally inspected real-host screenshots (normal/narrow, themes/locales/portals).
