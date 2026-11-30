# Contract: saved board view

Revised 2026-11-12. Scope: internal `.base` schema and UI persistence. Planned V2 types below are not implemented exports. No public HTTP API is introduced.

## Native configuration

- type: `jira-kanban`; name: user-selected view label.
- groupBy: host grouping remains authoritative; the current SDK declares no grouping getter/setter. Keep existing runtime access isolated behind capability checks, normalize shorthand with the public property parser and verify changes in the host prototype. If unavailable, retain readable cards and explain unavailable grouping controls rather than guessing a write target.
- order: native `config.getOrder()` seeds an absent layout and an explicit “Use native property selection” action. Once a V2 card layout exists, it owns block order/visibility; native order edits do not silently replace it. Per-card formulas use current `entry.getValue('formula.…')`, not the active-file formula helper.
- sort: native sort remains intact and seeds unranked cards/reset. Explicit manual positioning overlays it per saved view/property/column, never changing native sort or Jira Rank. Stable exact-note references and anchor-based insertion preserve hidden neighbours; source filters remain authoritative.
- filters: native base/view source filters. Preserve them when changing plugin options.
- Never populate groupOrder: prior host evidence shows it can filter query input. If it is present, explain the incomplete input and offer an explicit reset on a recognized schema, then wait for the refreshed query. Do not change native keys while rendering unknown/malformed plugin configuration. Do not claim full-card conservation until native input is complete.

## Plugin configuration

Persist one JSON string using `config.set('jiraKanban', JSON.stringify(config))`. JSON-string persistence is established by the spike; structured nested-object round-trips do not need to be assumed. `config.get('jiraKanban')` returns unknown and must be parsed/validated. No credentials, temporary drag state, auth cookies, live transition offers or issue snapshots are persisted here. Durable pending-sync markers live in plugin data.json under pendingKanbanSync, shared across views. The separate outdated-status diagnostic lives in plugin data.json under `outdatedKanbanStatus`, never saved view config; it survives view closure/restart until verified regular-sync completion, a successful move or successful pending reconciliation establishes exact-file/mapping/persisted canonical-status agreement and the diagnostic is durably removed, or issue/note disappearance is confirmed. Failed/ambiguous repair and ordinary edits/metadata reads retain it. It is excluded from the pending recovery scheduler; see [diagnostic lifecycle](../data-model.md#durable-outdated-status-diagnostic) and [data model](../data-model.md#durable-pending-synchronization-journal).

```typescript
type Scalar = string | number | boolean;
type PropertyId = string; // Validated and normalized BasesPropertyId.
type ConnectionId = string; // Persisted connection record connectionId: string, never an array index.

interface BoardConfigV2 {
	schemaVersion: 2;
	viewId: string; // Generated on explicit save; copied IDs require origin disambiguation.
	mode: 'unconfigured' | 'local' | 'jira';
	columnsByProperty: Record<PropertyId, ColumnDefinitionV2[]>;
	unlistedPolicy: 'column' | 'hidden';
	fallbackCollapsed?: { unlisted?: boolean; noValue?: boolean }; // View-local manual state; omitted means collapsed. Explicit false expands.
	presentation: Partial<PresentationSettings>;
	columnPresentation: Record<
		PropertyId,
		Record<string, { width?: number; color?: string; backgroundColor?: string; titleColor?: string }>
	>;
	cardPlacement: Record<
		PropertyId,
		{
			ordinaryColumns: Array<{ path: string; fileCtime: number; columnId: string }>;
			manualOrder: Record<string, Array<{ path: string; fileCtime: number }>>;
		}
	>;
	filters: BoardFilterState; // Retain existing toolbar predicates and native-source AND semantics.
	jira: JiraViewBindings; // Existing roles, connection/me/field targets plus status bindings/routing.
}

interface ColumnDefinitionV2 {
	id: string;
	representedValues: Scalar[];
	label: string;
	collapsed: boolean;
}

interface NoteJiraBindingV2 {
	path: string;
	fileCtime: number;
	issueKey: string;
	connectionId: ConnectionId;
}

interface PresentationSettings {
	columnWidth: number;
	cardLayout: CardLayout;
	subtaskMode: 'nested' | 'flat';
	fallbackColors: { unlisted?: string; noValue?: string };
}

interface CardLayout {
	titleProperty: PropertyId | null; // null or empty result falls back to note name.
	blocks: Array<{
		id: string;
		kind: 'auto' | 'text' | 'link' | 'tags' | 'date' | 'integration';
		property?: PropertyId;
		provider?: 'jira-link' | 'timekeep';
		label?: string;
		showLabel: boolean;
		visible?: boolean; // Default true; disabling preserves its saved row/position.
		empty: 'omit' | 'indicator';
		tagSearch?: 'none' | 'board' | 'vault';
		date?: {
			format?: 'iso' | 'local' | 'relative';
			overdue?: boolean;
			overduePrefix?: string; // Absent: localized default; empty: color-only.
			overdueColor?: string;
			completedProperty?: PropertyId;
		};
	}>;
	rows?: Array<{ id: string; blockIds: string[] }>; // 1–3 cells per row, no nested arbitrary grid.
}

interface KanbanDefaultsV1 {
	schemaVersion: 1;
	presentation: Partial<PresentationSettings>;
}
```

`JiraViewBindings.connectionBindings` contains `NoteJiraBindingV2` tuples. Its connectionId names the persisted settings connection record, never an index. Capture fileCtime at explicit binding/migration, recheck it alongside path/key at use/restart and invalidate a replacement file even if path/key coincide. Owned rename events follow the same file identity. V1 bindings retain their old shape only under the legacy reader; explicit V2 migration materializes current verified stamps. Connection rename/reorder retains IDs; delete/re-add creates a new ID.

Column array order is display order. Represented values must be unique across columns for the active property; null/empty values belong to No value. Scalar identity is type-sensitive. Presentation overrides are keyed by normalized grouping property AND column ID; legacy column IDs may repeat under different properties and MUST NOT leak color/width across them. Local moves need a single scalar target; formula/multi-value grouping is read-only. Jira status aggregation uses explicit connection-scoped status bindings/routing; targets for unsupported aggregation are not invented. Changing grouping retains other properties' definitions. First-use suggestions are drafts discovered locally, not automatic config writes or a hard-coded organization workflow. No-value is always distinct; Unlisted is one shared column or a hidden set with count/inspection according to the saved policy. Fallback IDs cannot collide with configured IDs.

Jira operation roles retain suggested key/status/parent/assignee/type/label properties and the legacy tags alias, but ordinary cards require none. Mode/property/column/routing/binding choices are explicitly view-local. Built-in width is 280 px, user-adjustable in 160–640 px; collapsed strips must accommodate a >=44×44 CSS-pixel expand target plus borders. Layout uses standard blocks, never arbitrary HTML or executable templates. Global defaults whitelist presentation keys; layout arrays override as a whole. Reset removes the override key. Accent/background/title colors use validated #RRGGBB or theme-safe fallbacks; low header contrast is explained with a reset option.

V1 JSON remains readable with a pure adapter: explicit Jira mode, singleton represented values, old native-order/fixed-key/summary layout, column widths and previous defaults frozen as local overrides. Saving V2 is explicit, preserves the original V1 backup first, previews/materializes confirmed unique current-query file/key/connection bindings and never rewrites recovery stores. URL/sole-connection inference stays V1-only: neither a newly selected V2 view nor a later V2 note inherits it. Unknown versions remain opaque and read-only. See [migration rules](../data-model.md#configuration-resolution-and-migration).

## Read/write guarantees

Card layout rows are presentation-only. Omitted `rows` means the existing stacked order, adapted in memory without a render-time save. Explicit editing introduces stable row IDs/references; reject duplicate/dangling block IDs and more than three cells per row. Hidden blocks retain their stored row/position, while empty/disabled display cells do not reserve blank card space. Row arrays and block definitions form one whole-layout override, not independent global/local index merges. Assignee and status are independent text blocks and toggles, never a coupled visibility flag. The editor supports drag into a row/before a field/new row, row reorder buttons, a keyboard placement alternative and an immediate non-writing preview. Only explicit Apply changes the saved view/defaults; cancel/reset remains safe and draft-only. A preview uses labeled demonstration values rather than claiming omitted optional issue fields actually exist.

Presentation inheritance is sparse at the named setting boundary: `columnWidth`, `cardLayout`, `subtaskMode`, `fallbackColors`. Each explicit value replaces that setting as a whole; in particular an explicit empty fallback-color map keeps theme fallbacks instead of inheriting global colors. Reset deletes the named override. Column accent/background/title/width remain independently resettable per property/column ID. This also permits the V1 adapter to freeze all previous presentation defaults, including an empty fallback-color map.

- Read absent config as defaults. Malformed JSON/invalid fields produce a visible warning and conservative read-only move capability, while all query entries still render in safe buckets.
- Unknown schema version is read-only: do not auto-overwrite future config.
- UI edits operate on drafts, parse the latest raw config, reject concurrent changes, validate and call config.set for only the intended key. Do not overwrite native filters/order/sort or another plugin's keys. Config.set returns void: no success acknowledgment is assumed. Verify persisted raw config before move authorization using the existing bounded origin-save wait and prove restart persistence in the actual host.
- External `.base` edits flow through native updates; config change callbacks and plugin controls schedule the same render pipeline. Do not retain stale parsed config between updates or write defaults on every render.
- Collapse and omission are different: collapse keeps a narrow strip; explicit represented-value and unlisted-policy choices control membership presentation. Every post-filter card is accounted for in visible or inspectable hidden sets.
- Only board chevrons edit persisted manual collapse. Search computes transient zero-match collapse on top of it, never saves it or expands manual strips. Clearing search restores manual state. An explicit expand during search may reveal an empty column for that query only. Collapse controls are absent from the settings editor.
- Empty columns remain collapsible. `Unlisted` and `No value` use independent optional `fallbackCollapsed` booleans because they have no configured column definition. Both start collapsed when no explicit state is saved; explicit false remains expanded, including after restart. This is view-local presentation state, excluded from operational revisions and global defaults. Collapse/expand preserves membership, card counts and native source configuration, and survives restart.
- `cardPlacement` never grants membership or Jira identity. Revalidate raw origin, exact path/ctime, current query and destination/anchor at save time; stale/replaced files, deleted columns or ambiguous origins cannot select replacement notes. New notes use native order until placed; hidden/missing identities do not force source expansion. Preserve hidden neighbours on insertion; use owned rename/delete events and validate stamps on restart. Explicit native-order reset removes only order overrides, not ordinary-note column assignments. An ordinary note gaining a confirmed Jira binding stops using its ordinary assignment immediately and uses canonical grouping; never turn that saved assignment into a Jira request.
- Positioning and note-property writes have separate durability results. Config saves are verified using the existing persisted-origin guard; failed/unconfirmed placement saves show a placement-specific warning and fresh-read recovery, never note-write success, rollback, automatic replay or Jira pending enrollment. Jira move rejection/cancel/uncertainty leaves ranking unchanged; confirmed status with a failed placement save reports the ordering failure separately and renders canonical grouping without replaying the transition.
- Connection binding changes require explicit user action; retain issueKey as a guard when paths are reused. Handle rename through owned vault listeners; remove/invalidate deleted paths without writing another note.
- Read legacy spikeColumns/spikeColors only in an explicit development migration utility if needed; the production type is jira-kanban. Do not keep spike debug commands/registration as a release compatibility surface.

## Native entry and persistent settings contract

Remove the dedicated create-board command registration and its wizard entry point. Existing Bases select Jira Kanban through the host's native view selector. Global defaults live in a dedicated plugin settings section; the board's compact menu exposes persistent local settings using the same draft/editor components. The SDK has no custom view-menu action option: implement this entry in the plugin-owned board header menu, not through an assumed host hook. Simple public native options may link conceptually to the same model, but structured columns/layout/routing use the plugin-owned surface. Prototype actual native selector/header behavior before implementing the new product UI.

When Bases constructor/method is absent or registration returns false, plugin settings show a localized explanation and existing non-board functionality remains available. Register capability-checked factories synchronously before workspace restoration. Do not require APIs introduced after 1.10.1; 1.10.2-only file/folder/formula options and getEvaluatedFormula are unnecessary for card property/formula selection.

## Origin identity and authorization

Persisted `viewId` aids origin resolution but is not authority: copied Bases can duplicate it. Scan saved candidate `.base` views and require one matching origin, native view name and raw operational config; ambiguous copies fail closed with an explicit rebind/new-ID action. Never use active workspace file or resolved global presentation as origin proof. Effective display settings, raw overrides, current native query membership and captured recovery identity remain separate. Pending V1 records keep their old origin format; do not add fields to their strict schema without an independent version migration. A legacy mode/layout change cannot erase pending state or widen closed-source eligibility.
