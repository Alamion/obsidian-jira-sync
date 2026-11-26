# Contract: Settings Inspection, Mapping Preview and Timekeep

Date: 2026-11-12. Proposed internal interfaces and UI guarantees; not implemented exports or a new upstream public API.

## Settings-session ownership

An owned settings-session controller shares a `RawIssueSample` between Fetch Issue and Field Mappings, and owns editors, test drafts, subscriptions and cancellation. Raw samples/test values stay in memory. Settings close, row removal and rerender dispose editors/debounces/observers and invalidate pending responses. Explicit Apply persists mapping drafts through serialized settings updates; Discard resets drafts. Do not retain the old render/hide autosave path for these edits. Connection settings and other unrelated persistence patterns are not broadly rewritten.

Ownership tests are staged explicitly: the early `v2-ownership` suite exercises the Apply service/coordinator and actual host writers, without claiming coverage of the future button. After the real Apply handler is connected, the separate `v2-ownership-ui` suite must click it during local-write/reservation races, verify conflict rejection before settings mutation and run in integrated/final acceptance. Service calls or mocked callbacks cannot substitute for this UI proof.

Sample identity includes connection ID, sanitized endpoint/account/API-version fingerprint, issue key, fetched timestamp and request generation. Credentials are resolved by the scoped API chain, never stored in the sample view model. `fetchIssue(plugin, key, capturedContext)` remains read-only. Accept responses only for the current generation/context; mark retained data stale after a connection change, including edits to the same connection record. Do not evaluate against stale data as if it were current. A failed fetch preserves drafts and explains the error.

## Raw JSON and history inspectors

- JSON uses a lazy tree over unchanged source data, not raw property HTML. Objects/arrays have named disclosure controls and keyboard navigation. A viewport-aware bounded scroll region leaves surrounding settings reachable; resize observers are lifecycle-owned.
- Search covers complete keys and scalar values independent of rendered/folded branches. Store full-path match identities, reveal ancestor chains on next/previous, show count/no-match and clear-search states. Traverse iteratively in bounded work batches for large/deep data; folding/search cannot truncate data. Copy is explicit and serializes the complete source, not visible rows.
- History is a separate period/group projection retaining exact file paths and record identity, not basename-only grouping. Search/filter controls do not change the selection used for sending worklogs. Existing date range/limits are visible; older records in the selected history can be reached through explicit expansion/loading rather than an inaccessible slice.
- History rendering/search never updates time records. JSON/raw issue/history content is not logged, persisted to a new cache, sent as telemetry or copied automatically.
- Validation fixture: at least ten expanded viewport heights, arrays/deep objects/unusual keys/repeated values, zero/false/null/empty values, duplicate note basenames and keyboard/narrow layouts.

## Mapping authoring and completion

CM6 JavaScript editors retain drafts outside the DOM. Use a sample-derived completion source that lazily enumerates paths/types/short escaped examples, including array elements; use bracket notation for non-identifier keys. Suggestions are advisory and never execute expressions or reject absent manually supplied fields. Declare direct imports in the package manifest and use the host's compatible core CM modules rather than bundling another state/view instance.

Preview input is immutable cloned data:

```typescript
interface MappingPreviewRequest {
	requestId: string;
	draftRevision: number;
	sampleRevision: number;
	direction: 'fromJira' | 'toJira';
	expression: string;
	apiVersion: '2' | '3';
	issue?: unknown;
	value?: unknown;
	dataSource?: Record<string, unknown>;
}
```

`fromJira` receives `(issue, api_version, data_source)`; `toJira` receives `(value, api_version)`. Show user-supplied temporary local input/data_source, including when the latter defaults to an empty object; do not infer a note context from raw issue data. Preserve multiple independent temporary tests, remove/reset and per-expression results/errors before removing Test field mapping.

Results carry matching request/draft/sample revisions and a discriminated tag for missing/undefined, null, scalar, array, object, syntax error, runtime error, unsupported capability or timeout. A null return is not a swallowed exception. Bound serialized result size to 1 MiB with an explicit limit error, not a silent truncation or successful partial value. Late results never replace newer drafts/results.

## Preview capability/security boundary

The existing `safeStringToFunction` and validation iframe are not isolation boundaries and MUST NOT execute preview or authoring validation in the main realm. Syntax validation uses the parser only. Editing/saving existing expression strings and production mapping semantics remain compatible; this feature does not silently migrate the production evaluator.

Selected execution design: a dedicated Worker created within a sandboxed opaque-origin iframe, with restrictive CSP, no same-origin privileges/host bridges and no network/external script loading. The frame contains trusted bootstrap only; untrusted expressions run in the Worker, not frame/parent. Send cloned input and approved pure helper code, never parent callbacks, app/plugin objects, Node/Electron bindings, credentials or functions with host capabilities. Authoring preview runs only on explicit action. The outer host terminates evaluation after 500 ms and disposes its frame/Worker/session on cancellation or close. Authenticate messages by actual source/session/request IDs; result objects cannot be interpreted as host commands or HTML.

The feasibility gate must establish Worker/opaque-frame support and CSP inheritance on the supported desktop/mobile runtimes. Test prototype/constructor escapes, parent/global/Node access, networking/import attempts, forged messages, deep/oversized results and infinite loops with zero note/Jira writes or outbound requests. Pure helper behavior must match production transforms on fixtures, including Jira/Markdown/ADF conversions; no arbitrary callback bridge may substitute for this proof. Failure keeps preview explicitly unavailable and blocks claiming the revised mapping feature complete; it requires a maintainer decision, not a main-realm fallback.

## Timekeep provider

Support baseline: enabled Timekeep 1.16.0, observed local format/capabilities, verified in the actual host before enabling write actions. No compatibility claim for other versions without tests. Isolate plugin discovery and runtime probes in one adapter. Neighboring plugins are read-only inputs, not implementation targets.

Proposed interface:

```typescript
interface TimekeepProvider {
	read(file: TFile): Promise<TimekeepCardState>;
	start(file: TFile, tracker: TrackerSelection, activationId: string): Promise<TimekeepCardState>;
	stop(file: TFile, tracker: TrackerSelection, activationId: string): Promise<TimekeepCardState>;
	subscribe(file: TFile, listener: () => void): () => void;
}
```

These methods belong to the new adapter, not Timekeep's public API. Runtime state must distinguish valid zero duration, no tracker, malformed tracker, multiple trackers, unsupported version and a running tracker. No-tracker offers explicit initialization, never an implicit overwrite. Multiple trackers require explicit selection; a selection captures block position/content identity and is revalidated against fresh content before write. Runtime-generated entry IDs are not persisted identity.

Canonical storage remains the existing fenced JSON with recursively nested entries, nullable timestamp strings and group metadata. A leaf has `subEntries: null`; an empty subentry list is a group. Running means any recursively located leaf with start and no end. Start stops existing running leaves in the selected tracker at one timestamp, then appends one schema-compatible leaf. Stop ends all running leaves in the selected tracker, not every tracker/file. Preserve other blocks, unknown fields, group collapse/folder state, line endings and surrounding Markdown. Invalid data is never replaced with an empty tracker.

Use guarded `vault.process`, fresh parse/checks within the transaction, per-note serialization across board views and activation deduplication. Recheck running state inside the transaction. These locks do not protect against other plugins' stale stores; actual native Timekeep interoperability is mandatory. In particular, open a native tracker before board writes, then edit/stop there and verify neither side overwrites newer periods. If that gate fails, disable writes and return for an integration decision rather than silently modifying the Timekeep plugin.

One plugin-owned running clock updates visible cards; owned vault subscriptions invalidate note snapshots. Removing a card/view/provider or unloading disposes all subscriptions and clock resources. Start/stop must not open the note, drag/open the card, send Jira changes or create Jira journals. Missing/incompatible integration disables only its block/actions, never ordinary board functionality.
