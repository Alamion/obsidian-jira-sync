# Contract: column model and card renderer

## Model boundary

`buildBoard(snapshot, config, nativeGroups, nativeOrder)` is a pure transformation producing ordered columns, a path-keyed card map, scoped parent relations and diagnostic reasons. Inputs are from one current Bases result generation. No network, settings mutations, frontmatter writes or DOM operations occur here.

1. Honor native source filters and pre-sort. Apply saved board predicates before parent resolution.
2. Normalize native group property IDs and typed Values; derive configured columns from columnsByProperty for the active groupBy.
3. Merge groupedData into configured columns. Unknown/ambiguous values enter one Unlisted bucket with value badges; absent/null/empty scalar enters No value. Multi-valued groups render each path once in Unlisted and are not draggable in v1. Check data.data for any uncovered card path. Preserve relative native sort order when merging groups.
4. Handle typed null before toString; never turn a missing field into the literal null/undefined text. A literal string value is not a missing-value sentinel. Trim optional parent values and reject meaningless serialized null/undefined relations. Never case-fold a status target for Jira writes.
5. Build scoped parent multimaps from filtered cards. Unique same-connection parents nest; missing/filtered/duplicate/cyclic/self-parent relations remain top-level with visible warnings. No recursive loops or silently lost cards.
6. In nested mode each child appears once under its parent even when its actual value differs. Show child's own status/group badge. In flat mode each card belongs to its own value column and shows its parent indicator.
7. Keep configured empty columns and both fallback columns. A collapse retains header/count/expand control. Counts distinguish top-level cards and nested children; every included card is accounted for exactly once.

The conservation invariant is: the set of paths represented by all top-level and nested cards equals the post-filter source path set, without duplicates. No column config, graph shape or malformed property may reduce that set. Explicit native filters/limits define input membership and are not bypassed by this invariant.

## Renderer interface

```typescript
interface CardRenderInput {
	cardId: string;
	filePath: string;
	issueKey: string;
	summary: string;
	propertyOrder: string[];
	actualGroupLabel: string;
	statusLabel: string;
	parentIndicator?: string;
	pending: null | { cause: 'dispatching' | 'outcome-unknown' | 'local-sync-failed'; reason: string };
	outdatedStatus?: OutdatedStatusDiagnosticV1; // Shared persistent diagnostic; independent of pending/readOnlyReason.
	readOnlyReason?: string;
	children: CardRenderInput[];
}

interface CardActions {
	openNote(cardId: string): void;
	beginMove(cardId: string): void;
	moveTo(cardId: string): void;
	moveWithSubtasks(cardId: string): void;
	refreshPending(cardId?: string): void;
}
```

Renderer implementation receives fresh current-generation Value access and an owned Obsidian Component for rendering/cleanup. The model stays primitive; no stale entry escapes to an asynchronous move. Return a disposable card Component/element keyed by file identity. Buttons, listeners and native render resources are destroyed when a card/view disappears.

## Rendering and interaction guarantees

- Always render key and summary, falling back to basename for absent summary; missing key displays a localized warning and makes remote moves unavailable. Additional values follow config.getOrder, omitting duplicate key/summary roles.
- Render typed lists/dates/wikilinks through Value.renderTo with a current host render context. Parse safe http/https URLs and markdown links explicitly first, including link-bearing list elements; do not rely on innerHTML equality to detect a plain URL. Use text nodes/validated anchors or host rendering rather than injecting raw property HTML. Unsafe protocols remain text. Jira key links use only the resolved configured Jira base URL.
- Wikilinks open with the note's source path. External anchors use safe rel/target behavior. Anchor/control clicks do not invoke openNote. Card body opens exactly its own note.
- Child click/drag/pointer initiation explicitly stopPropagation. Resolve the nearest card and dedicated handle; a child never invokes its ancestor's action. Preserve host internal-link behavior when suppressing card clicks.
- Links/buttons/inputs are excluded from drag initiation. After a completed drag suppress the synthetic click that might open the note. The Move to action calls the same validation service and permits precise touch/keyboard use.
- Truncate/wrap summary, list items and URLs within column width; full value is accessible by host tooltip/note opening. No unbounded layout expansion.
- Color affects border/dot/header accent. Essential text stays on host theme text/background colors. Apply solid fallback before feature-detected optional color-mix tint; default known categories new/indeterminate/done use neutral/blue/green, otherwise neutral.
- Mark Checking/blocked targets with visible reason and disabled styling plus non-color cues. Pending/rejection messages are localized and associated with the issue. Durable pending cards show a badge/reason/Refresh action, block repeat moves and retain issue notices even when filtered; rehydrate from the plugin journal before first render. Invalid targets reject gestures as well as service calls.
- Render outdatedStatus as a localized non-color “local status is outdated” warning, including nested cards. Restore from plugin data before first render and retain across rerender/reopen/restart. The state owner clears it after verified regular-sync completion with usable [sync evidence](../data-model.md#regular-sync-evidence), a successful move or successful pending reconciliation, only when exact-file/mapping/persisted canonical-status agreement is verified and the diagnostic is durably removed. Confirmed issue/note disappearance also clears it. Absent/ambiguous evidence, omitted Jira status or failed/ambiguous repair retains it; ordinary edits/metadata reads never clear it. For diagnostic + pending, successful verified recovery clears each badge only after its own durable store removal; journal-cleanup failure retains both; diagnostic-cleanup failure after journal clearance retains its warning without recreating pending state. Apply the same lifecycle to each nested child independently of its parent. A rejected stale move keeps its local-model position and Jira reason; do not label it pending without a separate valid pending cause.
- Subtask body/nesting zones are never re-parent/drop targets. Explicit Move with subtasks opens confirmation of parent/visible board-member children and uses independent service results; no inferred hidden descendants.

## Lifecycle/update contract

Registration uses plugin.registerBasesView and its cleanup. Views/child Components own DOM listeners, timers, Sortable.destroy and render resources through register helpers. onDataUpdated coalesces query updates; do not keep a BasesQueryResult/BasesEntry after replacement. Rename/delete binding maintenance uses owned vault subscriptions; avoid duplicate full-vault scanning. Async responses check view/session generation, while shared move locks are plugin-scoped. Do not destroy active gesture DOM without cancelling/reconciling its session.
