# Contract: column model and card renderer

Revised 2026-11-12. This is the planned V2 model/render boundary, not an assertion that the current scalar renderer implements it.

## Model boundary

`buildBoard(snapshot, config, nativeGroups, nativeOrder)` is a pure transformation producing ordered columns, a path-keyed card map, scoped parent relations and diagnostic reasons. Inputs are from one current Bases result generation. No network, settings mutations, frontmatter writes or DOM operations occur here.

1. Honor native source filters and pre-sort. Apply saved board predicates before parent resolution.
2. Normalize grouping IDs and typed Values; derive configured columns and a represented-value index from columnsByProperty for the active grouping property. Values must not belong to multiple configured columns. An aggregated Jira column may represent multiple status values.
3. Merge native entries using canonical grouping for bound Jira notes or a valid exact-note ordinary assignment in Jira mode. Use native order for unranked/reset entries with a view-local manual order overlay. Never reintroduce a source-excluded note or infer Jira identity from placement. Absent/null/empty grouping without assignment enters No value; unknown/multi-valued grouping enters Unlisted. Apply the explicit fallback/hidden policy, checking data.data for uncovered paths; never omit via native groupOrder.
4. Handle typed null before toString; never turn a missing field into the literal null/undefined text. A literal string value is not a missing-value sentinel. Trim optional parent values and reject meaningless serialized null/undefined relations. Never case-fold a status target for Jira writes.
5. Partition hidden-unlisted cards before building scoped parent multimaps from the visible subset. Unique same-connection parents nest; missing/filtered/hidden/duplicate/cyclic/self-parent relations remain top-level with compact details. Hidden children cannot reappear inside a visible parent. Ordinary cards require no Jira relation fields.
6. In nested mode each child appears once under its parent even when its actual value differs. Show child's own status/group badge. In flat mode each card belongs to its own value column and shows its parent indicator.
7. Keep configured empty columns and the No value bucket. Include the shared Unlisted column only in column mode. Collapse produces a narrow label/count/expand strip. Counts distinguish top-level and nested cards and count each included file exactly once.

The conservation invariant is: visible top-level/nested paths union hidden-unlisted paths equals the post-filter source set, with disjoint partitions and no duplicates. Hidden count equals the inspectable hidden set size. Native source filters/limits define authorization input and are never bypassed. Pending/outdated summaries remain inspectable independently of display filtering.

## Renderer interface

```typescript
interface CardRenderInput {
	cardId: string;
	filePath: string;
	title: string;
	blocks: ResolvedCardBlock[]; // text/link/tags/integration with stable layout IDs.
	actualGroupLabel: string;
	statusLabel: string;
	parentIndicator?: string;
	pending: null | { cause: 'dispatching' | 'outcome-unknown' | 'local-sync-failed'; reason: string };
	outdatedStatus?: OutdatedStatusDiagnosticV1; // Shared persistent diagnostic; independent of pending/readOnlyReason.
	capabilities: CardCapabilitySet; // independent local/Jira/integration action reasons.
	children: CardRenderInput[];
}

interface CardActions {
	openNote(cardId: string): void;
	beginMove(cardId: string): void;
	moveTo(cardId: string): void;
	moveWithSubtasks(cardId: string): void;
	refreshPending(cardId?: string): void;
	openCardMenu(cardId: string): void;
	duplicateAsLocalNote(cardId: string): void;
	copyNoteLink(cardId: string): void;
	requestTrashNote(cardId: string): void; // Confirmation and exact-note/recovery guards are service-owned.
	createNoteRelativeTo(cardId: string, side: 'before' | 'after'): void;
	requestPosition(cardId: string): void; // Exact destination/anchor selection; no renderer-owned writes.
}
```

Renderer implementation receives fresh current-generation Value access and an owned Obsidian Component for rendering/cleanup. The model stays primitive; no stale entry escapes to an asynchronous move. Return a disposable card Component/element keyed by file identity. Buttons, listeners and native render resources are destroyed when a card/view disappears.

## Rendering and interaction guarantees

- Render the configured title and ordered blocks; use basename on missing/empty title. Jira key/summary/status are optional visible blocks. Required operation fields remain internal. A missing Jira key on an ordinary note is not an error banner. Empty-value policy never drops zero or false.
- Resolve ordered row references to independent visible blocks, up to three cells per row with bounded equal-width layout. Omit empty display cells/rows without deleting hidden block positions; text wraps inside the selected width. Assignee/status can share a row or be split/disabled independently. This is a small row builder, not arbitrary nested HTML/CSS or a full docking framework. Preview changes are non-writing and do not execute integration actions.
- Render typed lists/dates/wikilinks through Value.renderTo with a current host render context. Parse safe http/https URLs and markdown links explicitly first, including link-bearing list elements; do not rely on innerHTML equality to detect a plain URL. Use text nodes/validated anchors or host rendering rather than injecting raw property HTML. Unsafe protocols remain text. Jira key links use only the resolved configured Jira base URL.
- Wikilinks open with the note's source path. External anchors use safe rel/target behavior. Anchor/control clicks do not invoke openNote. Card body opens exactly its own note.
- Child click/drag/pointer initiation explicitly stopPropagation. Resolve the nearest card and dedicated handle; a child never invokes its ancestor's action. Preserve host internal-link behavior when suppressing card clicks.
- Links/buttons/inputs are excluded from drag initiation. After a completed drag suppress the synthetic click that might open the note. The Move to action calls the same validation service and permits precise touch/keyboard use.
- Wrap/truncate title, list items and URLs within the selected width; full value remains accessible through details/note opening. No unbounded layout expansion. Controls use compact icon/menu affordances with names, keyboard access, visible focus and non-hover alternatives. Column widths resolve global/view/column preferences without affecting grouping.
- Column presentation supports independent accent, background and title-text colors with reset and low-contrast warnings. Cards retain their own theme colors. Defaults remain theme-safe; category-derived accents require an unambiguous category.
- Mark Checking/blocked targets with visible reason and disabled styling plus non-color cues. Pending/rejection messages are localized and associated with the issue. Durable pending cards show a badge/reason/Refresh action, block repeat moves and retain issue notices even when filtered; rehydrate from the plugin journal before first render. Invalid targets reject gestures as well as service calls.
- Render outdatedStatus as a localized non-color “local status is outdated” warning, including nested cards. Restore from plugin data before first render and retain across rerender/reopen/restart. The state owner clears it after verified regular-sync completion with usable [sync evidence](../data-model.md#regular-sync-evidence), a successful move or successful pending reconciliation, only when exact-file/mapping/persisted canonical-status agreement is verified and the diagnostic is durably removed. Confirmed issue/note disappearance also clears it. Absent/ambiguous evidence, omitted Jira status or failed/ambiguous repair retains it; ordinary edits/metadata reads never clear it. For diagnostic + pending, successful verified recovery clears each badge only after its own durable store removal; journal-cleanup failure retains both; diagnostic-cleanup failure after journal clearance retains its warning without recreating pending state. Apply the same lifecycle to each nested child independently of its parent. A rejected stale move keeps its local-model position and Jira reason; do not label it pending without a separate valid pending cause.
- Subtask body/nesting zones are never re-parent/drop targets. Explicit Move with subtasks opens confirmation of parent/visible board-member children and uses independent service results; no inferred hidden descendants.
- Board-level diagnostics group repeated connection/configuration reasons and list affected cards with actionable details. Each affected visible card gets a compact indicator; pending/outdated uncertainty remains a named, inspectable state even when its card is hidden. A disabled Jira action does not disable links, note opening, independent local stages or an available timer.
- The compact header menu owns the settings entry; a structured settings editor provides property search, individual column/block rows, drag-independent reorder controls, effective/inherited values and preview. It never writes notes or sends mutations. The global section and local editor reuse this model instead of maintaining two divergent forms.
- Optional integration blocks use a named provider capability, not arbitrary HTML/JavaScript. Provider lifecycle attaches to an owned Component and disposes subscriptions when hidden, removed or the view unloads; Timekeep uses one shared clock rather than one interval per card.
- Timekeep controls expose compact readable total/current-session durations, distinct outlined play/stop icons and teal/pink states. Latest reviewed appearance is approximately two-thirds of the larger prototype: 30px control footprint, 18px icon and 12px total/10px session text, with no button background/border, including hover. Preserve an invisible >=44px effective hit area and keyboard-only focus indication without expanding the visual layout. Hiding/rearranging never changes tracking; the shared clock updates text without rebuilding cards or dismissing menus. These visuals do not prove T008 native-store interoperability; prototype timing remains in memory.
- Chevron targets are >=44×44 CSS px in both states, including physical edge clicks. Manual collapse is board-only. Search collapse is derived/transient; clearing search restores manual flags. Column bodies have independent bounded vertical scroll and stationary headers; preserve unaffected columns' scroll positions on rerender and contain wheel/touch overscroll. The board alone scrolls horizontally.
- The card menu adapts note operations from Kanban's ItemMenu: open/rename, duplicate as an unbound local note, copy note link, create before/after, move to a column/position, move up/down/top/bottom and confirmed trash. Fileless split/new-note-from-text and Kanban date/time text rewriting are not imported. Creation must resolve a writable folder inside the current source; unsupported formula/filter sources need an explanation, not source expansion. Duplicates strip configured Jira identity/provenance/binding and running timer state; never clone an active period or create/delete a remote Jira task. Stale identity, read-only config or active/pending recovery blocks destructive note actions.
- This entry is a compact non-modal card-anchored context menu with short labels/icons/separators, using native Obsidian Menu where available in the product. Clamp/flip within viewport and scroll internally on narrow screens. Escape/outside click dismisses it; Escape restores trigger focus and arrow/Home/End navigation is supported. A modal may follow only an explicit confirmation/parameter action. Close on originating-view rerender/scroll/resize; menu-internal scrolling must not close it.
- Header title/count/chevron share one resolved text color, including overrides and collapsed strips. Accent defaults use a maintained RU/EN catalog with exact normalized matching (case/spacing/separators/ё and explicit qualifiers), never unsafe substrings. Overrides win; conflicting represented families remain neutral. Unknown names may use already-known unambiguous Jira categories; color inference never fetches Jira or alters move targets.
- Drag displays the actual insertion marker; same-column reorder never fetches transitions. Cross-column Jira drag carries only a non-durable position intent until the normal move outcome confirms. Keyboard/menu positioning uses the same exact-note/anchor checks. Nested ordering stays within the current parent/sibling scope; no reparenting or cross-column movement of a child via rank manipulation.

## Lifecycle/update contract

Registration uses plugin.registerBasesView and its cleanup. Views/child Components own DOM listeners, timers, Sortable.destroy and render resources through register helpers. onDataUpdated coalesces query updates; do not keep a BasesQueryResult/BasesEntry after replacement. Rename/delete binding maintenance uses owned vault subscriptions; avoid duplicate full-vault scanning. Async responses check view/session generation, while shared move locks are plugin-scoped. Do not destroy active gesture DOM without cancelling/reconciling its session.
