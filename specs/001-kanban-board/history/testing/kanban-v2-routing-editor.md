# View-local routing editor (T053)

## Reuse and implementation contract

Search found no routing editor or editable status-binding UI. Reuse the current
`BoardSettingsModal` draft/save guard, native `Setting` controls and `CollapsibleSection`,
`ColumnEditor` column identities/cleanup, and existing theme styles. Do not create a second
settings shell or global routing configuration.

- Add one lazy view-only Routing section, scoped explicitly to a configured connection.
- Search locally observed scalar status values and saved rules. Labels are hints; only explicit
  canonical IDs enter `jira.statusBindings`/`jira.routing`. Do not infer IDs from names or type names.
- Optional metadata lookup is an explicit read-only action on an already saved, exactly bound
  current-source note. Reuse scoped issue/transition APIs and runtime origin pins. Opening/editing
  the form makes no request. Fetches are session-only, account-scoped and rejected after source,
  identity, connection, selection or lifecycle changes.
- Draft adds/edits/deletes do not write notes/settings/Jira. Cancel discards; only the existing
  verified Apply saves the view. Duplicate local-value bindings/column memberships/equally scoped
  rules and rules outside canonical column membership block Apply with a localized explanation.
- Column shortcuts focus the same Routing section. Column deletion uses existing routing cleanup;
  other column/value edits refresh the editor and revalidate rather than silently retarget a rule.
- Outbound V2 movement remains disabled. Metadata is a configuration hint, never permission for
  another issue or a later transition; dispatch must re-fetch and revalidate.

Verify pure draft behavior and current-code composition, then real-host cancel/apply/restart,
explicit GET-only metadata, two connections, stale responses, keyboard access and EN/RU
light/dark/narrow screenshots. Use only disposable profiles and loopback fake Jira.

## Implemented behavior and owners

- `src/kanban/settings/RoutingEditor.ts` composes the lazy fifth board-settings section.
  Account selection is explicit. Saved bindings/rules remain visible while both add forms start
  collapsed. Search filters local scalar choices and saved records without changing scalar identity.
- `src/kanban/settings/routingDraft.ts` owns pure validation and atomic adds; the existing
  `src/kanban/settings/BoardSettingsModal.ts` validates before verified Apply. Correcting a routing
  error clears the old Apply message. Existing general and exact-type rules can coexist.
- `src/kanban/settings/ColumnEditor.ts` supplies the status-column shortcut, label-change refresh
  and draft-only rule cleanup on column removal. Without status columns the editor explains
  the required Bases grouping and disables rule creation; it never creates columns implicitly.
- `src/kanban/V2BoardSurface.ts` supplies scoped GETs for `status,issuetype` and transitions.
  It checks the saved base origin, current source generation, exact file/key/account and modal
  lifetime before/between/after reads. It does not acquire note-writing authority.
- Metadata remains session-only. Account/note changes and repeated loads clear old hints;
  stale/unloaded responses cannot publish. Failed repeat loads leave no old suggestions.
  Missing connections remain visible for deliberate correction/removal.

## Checks after final UI edit

- Full offline unit run: **606 passed**, including 11 draft and 11 editor cases.
- `yarn tsc -noEmit -skipLibCheck` and scoped ESLint for the six changed implementation owners passed.
- Native Obsidian **1.10.3** isolated regression: **49/49** across
  `v2-preview-diagnostics,v2-routing-editor,v2-settings-review,v2-us2,v2-us6,v2-us7,v2-status-refresh`.
  The routing suite covers explicit GET-only lookup, two accounts, stale account responses,
  duplicate/target validation, cancel, verified Apply, physical restart, column shortcut/removal,
  missing status columns and unchanged notes/global defaults/recovery stores.
- Personally inspected fresh final-source screenshots: EN dark 1440×1000, RU light 520×800,
  including the expanded rule form, and the empty-column explanation. Controls/text remain
  bounded; add forms are collapsed initially; footer actions are reachable by scrolling.
- Evidence: `tmp/kanban-v2/routing-editor-evidence/e2e-report.json`,
  `tmp/kanban-v2/routing-editor-evidence/unit-report.json` and adjacent `routing-editor-*.png`.
  These are local gitignored artifacts, not a deployment.
- Real Jira, physical mobile/minimum-host, dedicated routing keyboard-navigation acceptance
  and outbound dispatch are not covered by this increment.
