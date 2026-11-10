# Contract: saved board view

Scope: internal `.base` view schema and UI persistence. This is design documentation, not a new public HTTP API.

## Native configuration

- type: `jira-kanban`; name: user-selected view label.
- groupBy: native `{property, direction}`; default status. Read property through a narrow adapter because installed typing is `{}`. Normalize serialized `status`/`note.status` with the public property parser. A change through native or plugin controls rebuilds columns from that property's saved definitions.
- order: native ordered displayed properties, obtained through config.getOrder. Key/summary always show; remove duplicates of their role properties from additional fields.
- sort: native sort, already reflected in query data. Do not implement independent card ranking.
- filters: native base/view source filters. Preserve them when changing plugin options.
- Never populate groupOrder. If present from a legacy/manual edit, clear that key via config.set, explain it, and wait for fresh complete data before rendering. Do not depend on a 1.14.3 API.

## Plugin configuration

Persist one JSON string using `config.set('jiraKanban', JSON.stringify(config))`. JSON-string persistence is established by the spike; structured nested-object round-trips do not need to be assumed. `config.get('jiraKanban')` returns unknown and must be parsed/validated. No credentials, temporary drag state, auth cookies, live transition offers or issue snapshots are persisted here. Durable pending-sync markers live in plugin data.json under pendingKanbanSync, shared across views. The separate outdated-status diagnostic lives in plugin data.json under `outdatedKanbanStatus`, never saved view config; it survives view closure/restart until verified regular-sync completion, a successful move or successful pending reconciliation establishes exact-file/mapping/persisted canonical-status agreement and the diagnostic is durably removed, or issue/note disappearance is confirmed. Failed/ambiguous repair and ordinary edits/metadata reads retain it. It is excluded from the pending recovery scheduler; see [diagnostic lifecycle](../data-model.md#durable-outdated-status-diagnostic) and [data model](../data-model.md#durable-pending-synchronization-journal).

```typescript
type Scalar = string | number | boolean;
type PropertyId = string; // Validated and normalized BasesPropertyId.
type ConnectionId = string; // Persisted connection record connectionId: string, never an array index.

interface BoardConfigV1 {
	schemaVersion: 1;
	fields: {
		key: PropertyId;
		summary: PropertyId;
		status: PropertyId;
		parent: PropertyId;
		assignee: PropertyId;
		type: PropertyId;
		labels: PropertyId;
	};
	columnsByProperty: Record<PropertyId, ColumnDefinition[]>;
	fallbackColors?: { unlisted?: string; noValue?: string };
	subtaskMode: 'nested' | 'flat';
	filters: {
		assignee: { mode: 'any' | 'me' | 'values'; values: string[] };
		types: string[];
		labels: string[];
		text: string;
	};
	connectionBindings: Array<{
		path: string;
		issueKey: string;
		connectionId: ConnectionId;
	}>;
	meBindings: Array<{
		connectionId: ConnectionId;
		property: PropertyId;
		aliases: string[];
	}>;
	fieldTargets: Array<{
		connectionId: ConnectionId;
		property: PropertyId;
		localValue: Scalar;
		jiraField: string;
		jiraValue: unknown; // Validated supported schema/identity only.
	}>;
}

interface ColumnDefinition {
	id: string;
	value: Scalar;
	label: string;
	collapsed: boolean;
	color?: string; // #RRGGBB; absent means category/neutral default.
	wipLimit: null; // Reserved; no WIP limit behavior in v1.
}
```

connectionBindings.connectionId refers exactly to the persisted `connectionId: string` on a settings connection record. Legacy normalization and the Add-connection handler generate IDs before use; rename/reorder retain them and delete/re-add creates a new ID.

Column array order is column display order. Configured null/empty values are rejected and directed to the dedicated No value bucket. Scalar identity is type-sensitive. Changing grouping retains each property's definitions; first use seeds values discovered locally, not a hard-coded Jira workflow. Add empty workflow columns through UI. Fallback Unlisted/No value columns are synthesized last in that order, remain visible when empty and cannot be deleted to hide cards. Their colors use fallbackColors. Rendered fallback IDs are reserved separately from user column IDs and cannot collide.

Default field roles are note.key, note.summary, note.status, note.parent_key, note.assignee, note.issuetype and note.labels. For existing notes using tags, the setup UI offers note.tags as the labels role. Missing optional fields do not require changing notes. Default subtask mode is nested; filter lists/text are empty; connection/me/target bindings are empty until needed. Native order is seeded with mapped key/summary/status/type/priority/assignee/labels, then follows the user's property picker.

## Read/write guarantees

- Read absent config as defaults. Malformed JSON/invalid fields produce a visible warning and conservative read-only move capability, while all query entries still render in safe buckets.
- Unknown schema version is read-only: do not auto-overwrite future config.
- UI edits parse the latest config, patch only the intended field, validate and call config.set. Do not overwrite native filter/order/sort keys or another plugin's keys. Config.set returns void; show any persistence error and verify saved state in restart tests.
- External `.base` edits flow through native updates; config change callbacks and plugin controls schedule the same render pipeline. Do not retain stale parsed config between updates or write defaults on every render.
- Column visibility controls collapse to a visible header/count/expand action. Cards remain in the model and accessible; columns are never silently removed.
- Connection binding changes require explicit user action; retain issueKey as a guard when paths are reused. Handle rename through owned vault listeners; remove/invalidate deleted paths without writing another note.
- Read legacy spikeColumns/spikeColors only in an explicit development migration utility if needed; the production type is jira-kanban. Do not keep spike debug commands/registration as a release compatibility surface.

## UI creation contract

The create-board command uses checkCallback and capability availability. Its modal accepts base name/location, source folder, initial grouping/property roles, optional connection selection and column edits. It creates only the new `.base` through the vault API, opens it, and initializes persisted view config once. Default source is the configured issues folder. If ownership cannot be inferred, the user can bind the selected notes through this setup or a card action; never infer it from currentConnectionIndex alone in a multi-connection vault. Existing Bases can choose Jira Kanban from the native view selector.

When Bases constructor/method is absent or registration returns false, the command is unavailable and existing plugin settings show a localized explanation. Do not evaluate a subclass before this guard, and do not use createFileForView (1.10.2) as a required creation API.
