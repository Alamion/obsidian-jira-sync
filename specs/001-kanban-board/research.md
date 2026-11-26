# Research: Configurable Kanban and Settings UX

Revised 2026-11-12. The decisions in the current section supersede conflicting creation-form, fixed-card, always-visible-unlisted and native-order assumptions in the historical record below. Existing security/recovery constraints remain binding. Research used read-only local code/SDK inspection; no application, network, build or runtime acceptance was executed during this planning pass.

## Current evidence and decisions

### R1 — Native entry and view settings

**Evidence**: Installed `node_modules/obsidian/package.json` reports SDK 1.12.3. `BasesViewConfig` exposes `get`, `set`, `getOrder`, `getSort`, `getDisplayName`; `set` returns void. `BasesViewRegistration.options(config)` supports simple controls, not custom actions, colors or reorderable structures. Some option types require 1.10.2. `src/kanban/registerKanbanView.ts` already registers the view eagerly; the public SDK provides neither a stable originating `.base` path nor grouping accessors. Existing `src/kanban/boardConfig.ts` uses guarded undeclared grouping methods.

**Decision**: Keep native view selection, host sources/formulas/sorting and a narrow capability-checked grouping adapter. Remove the create-board command/wizard registration. Use a plugin-owned compact header menu to open persistent board settings, and a dedicated plugin section for defaults. Do not invent a public native menu-action hook. Prototype grouping, reset persistence and header/menu behavior in the isolated supported host before new product UI.

**Rationale**: Native entry already exists; structured settings cannot be expressed safely as one text field or nonexistent SDK controls.

**Alternatives considered**: Separate ItemView loses native-source compatibility; extending old Kanban would bind the product to its format/DOM; native options alone lack structured configuration. Copying private host interfaces throughout the feature would expand compatibility risk.

### R2 — Configuration, origin identity and migration

**Evidence**: `src/interfaces/kanban.ts`/`src/kanban/boardConfig.ts` persist V1 as one JSON string at `jiraKanban`. Current view rendering can auto-save inferred columns and clear `groupOrder` before schema validation. `src/kanban/kanbanRuntime.ts` scans `.base` documents for an exact unique saved origin and waits up to five seconds for debounced persistence. Pending/outdated stores have independent strict V1 readers. `src/main.ts` already serializes functional settings updates.

**Decision**: Introduce BoardConfigV2 and separate presentation-only KanbanDefaultsV1. Use sparse overrides with an explicit inherited/reset state, and atomic layout-array replacement. Operational choices remain per-view and explicit. Add a view ID on explicit save, but reject duplicate/copy ambiguity and still verify unique persisted origin/current membership; global resolution is never origin proof. Adapt V1 in memory, freeze its effective presentation as overrides, back up raw V1 before explicit replacement and keep old recovery readers. Never mutate configuration from ordinary render or overwrite unknown schemas.

**Rationale**: Old boards must retain behavior; global display edits must not change authorization, and copied IDs cannot prove provenance.

**Alternatives considered**: Effective-config equality for origin lookup breaks inheritance; eagerly writing V2 changes user files while merely viewing; extending strict pending records with a new view ID would require an unnecessary journal migration.

**Post-analysis refinement (A1)**: V2 Jira membership requires an explicit confirmed file/key/connection tuple. Keys/links and a sole account are suggestions, not authority; ordinary notes with matching keys never trigger Jira calls. Verified V1 origins alone retain legacy inference. Explicit V2 migration previews/materializes confirmed unique current-query bindings, without granting fallback to later V2 notes or changing captured recovery identity.

### R3 — Card layout and grouping model

**Evidence**: `cardRenderer.ts` fixes key/summary/status in its current layout; native `getValue('formula.…')` evaluates per-card properties, while `getEvaluatedFormula` targets the active Base context. Query entries are replaced on updates. `ColumnDefinition.value`, `moveService.ts` and `movePermissions.ts` currently assume scalar destinations. `boardModel.ts` currently nests before assigning fallback columns.

**Decision**: Use ordered standard text/link/tag/integration blocks with a property/formula title and filename fallback. Layout owns display independently of operation roles. Native property order seeds absent layouts or an explicit import-selection action; no two-way layout mirroring. Build a type-sensitive multi-value-to-column index, partition hidden-unlisted cards before nesting, and resolve aggregated Jira targets through a pure connection/issue-type-aware routing resolver over fresh transition offers. Same-column membership is always a no-op.

**Rationale**: This supports real workflows without arbitrary executable card templates, duplicate cards or implicit status changes.

**Alternatives considered**: Raw HTML/JS templates impose programming/security burden; native groupOrder can hide query input and cannot synthesize empty columns; a scalar-only target model cannot implement the approved aggregation semantics.

### R4 — Local stages and synchronization ownership

**Evidence**: `src/file_operations/kanbanMove.ts` requires Jira context and cannot safely write ordinary cards. `src/tools/mapObsidianJiraFields.ts` assigns `issue.fields[property]` even without an explicit mapping, so checking mapping keys alone does not guarantee local-stage independence. Public `processFrontMatter` permits fresh in-callback checks.

**Decision**: Add a separate local service/writer with exact file/ctime/property/source guards and no Jira dependencies. Before enabling a local stage, explicitly reserve its normalized property in a durable plugin-level registry, making it local-only across this plugin's synchronized notes; show the scope to the user. Regular sync skips reserved stage properties, including direct-field fallback, reports explicit mapping conflicts, and preserves all other behavior. Existing explicit/default mappings and captured pending-repair targets conflict with new reservations. Registry release is explicit, never triggered by view closure.

**Rationale**: Independent local stages cannot be guaranteed by frontend checks while the ordinary writer can overwrite them later. A property-level exclusion avoids guessing closed-view arbitrary-filter membership during every sync.

**Alternatives considered**: A naming prefix alone can still collide with Jira fields; absence from custom mappings misses default/fallback writes; reusing the Jira writer requires credentials and would produce incorrect pending semantics. Automatic reservation removal on close/restart risks later data loss.

**Post-analysis refinements (U1/U2/I1)**: Only genuinely absent legacy registry state means empty. A present invalid/unsupported/unreadable registry is retained opaquely and blocks plugin-owned note-writing paths/new Jira moves until ownership is readable; failed saves retain last durable valid permissions. Local writes with uncertain persistence/readback use a non-durable `local-unconfirmed` result, exact-file reread and repeat-property guard, never replay/rollback/Jira pending. Early ownership tests exercise the coordinator/service contract; actual Apply-button races are required only after the integrated mapping UI is wired, then run again in final acceptance.

### R5 — Timekeep adapter

**Evidence**: Neighboring `../timekeep/manifest.json` is 1.16.0, with only bundled source. Its instance exposes parsing/duration/running helpers and `stopFileTimekeeps`, but no file-targeted start method. Running state is recursive through leaf entries; timestamps serialize as nullable strings and runtime IDs are not stable. File-wide stop affects all trackers. The old `../obsidian-kanban-timekeep` uses DOM injection and read/modify writes with incorrect nested-state and cleanup assumptions; it is not a supported API.

**Decision**: Implement an optional Jira-plugin-owned, version-gated adapter for tested Timekeep 1.16.0. Discover the enabled plugin through one isolated capability adapter; no neighboring edits. Read/write the existing fenced JSON format with `vault.process`, validate inside the transaction, preserve surrounding Markdown/unknown fields and serialize per note. Start/stop the explicitly selected tracker; require selection for multiple trackers and offer explicit initialization for no tracker. Recursive stopping and duration calculation match native semantics. Use one owned clock/subscription scheduler, not an interval per card. Never use file-wide stop as a selected-tracker operation.

**Rationale**: A narrow format adapter supplies the missing start action without pretending an undocumented broad API exists.

**Alternatives considered**: DOM automation depends on a real Markdown section context and may create backup files on failed saves. Copying old Kanban injection cannot support Bases. Blind first-block parsing or treating malformed JSON as empty can destroy records.

**Required feasibility gate**: Native Timekeep keeps a rendered React store; external modification synchronization is not established by source inspection. Verify board start → native tracker → native stop/edit → both board views, with a native tracker already open, plus restart. If stale-store overwrite occurs, keep write actions disabled and return to the maintainer for an approved integration alternative; do not claim the optional adapter complete or silently patch the neighboring plugin.

### R6 — Sample state and mapping editor

**Evidence**: FetchIssueComponent has raw JSON only and no request-generation guard. FieldMappings saves on hide/render in some paths and has no sample. TestFieldMappings supports independent unsaved expressions/removal/reset but passes null API context and catches errors as null. `fetchIssue(plugin, key, context?)` already supports captured context. Existing mapping signatures are `fromJira(issue, api_version, data_source)` and `toJira(value, api_version)`.

**Decision**: A settings-session sample controller owns connection identity/config revision, request generation, key, fetched time and empty/loading/ready/stale/error states. Pass captured context into the existing read API, discard late responses and never persist raw samples. Keep mapping drafts/tests independently in memory; replace hide/render autosave for edited mappings with explicit Apply/Discard. Supply explicit temporary value/data_source inputs and the sample's API context. Preserve saved mapping strings and the production sync execution path; remove the old test section only after integrated parity passes.

**Rationale**: A sample from another account or stale response must not silently drive suggestions/results or destroy unsaved edits.

**Alternatives considered**: Raw getters with callbacks cannot establish freshness/connection identity; reusing current settings persistence during preview violates the no-implicit-save contract.

### R7 — Preview execution security

**Evidence**: `src/tools/convertFunctionString.ts` uses a substring blacklist, an unsandboxed iframe and main-realm `new Function`; errors are swallowed as null. It is not a security sandbox. Merely moving this code to a Worker does not remove Worker networking capabilities.

**Decision**: Treat preview evaluation as an isolated data-only operation, not a call to the production evaluator. The selected design is a sandboxed opaque-origin iframe (`allow-scripts`, no same-origin privileges) with a restrictive CSP, hosting a dedicated terminable Worker for each evaluation. Deny network/connect, external script imports, frames/forms/navigation/popups, host bridge and Node/Electron access; send cloned JSON inputs and approved pure mapping helpers only. The outer host enforces a 500 ms evaluation timeout, bounds results/messages and validates source/session/request IDs. Do not send functions, credentials, live plugin/app references or parent callbacks. Static completions never execute expressions; preview begins only on explicit user action. Keep errors tagged rather than null.

**Rationale**: Full existing mapping-expression authoring can remain supported without evaluating arbitrary code in the settings renderer, and infinite loops must not freeze that renderer.

**Alternatives considered**: Blacklists, cloning inputs and a bare Worker are insufficient isolation. A constrained AST language would change existing expression semantics. Automatically executing every keystroke increases risk and workload without solving isolation.

**Required feasibility/security gate**: Prove opaque-frame/Worker creation, CSP inheritance/enforcement, helper parity and termination in supported desktop/mobile host WebViews. Attempt global/prototype/constructor escapes, fetch/XHR/WebSocket/importScripts/dynamic import, host/parent access and infinite loops; assert zero outbound requests or note/Jira writes. DOM-dependent helpers must be ported as pure transforms or treated as explicitly unsupported until parity is proven, never delegated as arbitrary host calls. If this design cannot meet isolation/compatibility, stop this workstream for a maintainer decision rather than falling back to main-realm execution. The full integrated-preview requirement remains a release gate; editing/saving existing mappings is not disabled by an unavailable preview.

### R8 — Bounded viewers and editor dependencies

**Evidence**: Raw output currently uses whole-object stringify/Highlight.js; history eagerly renders every group and can truncate its in-memory projection via maxItemsToShow. History processing can lose full file-path identity by reducing files to basenames. Installed CodeMirror state/view/language/JavaScript/autocomplete exist; search and JSON-language packages are absent. `esbuild.config.mjs` externalizes host CM core/autocomplete/search; installed versions are not host-version proof.

**Decision**: Use a lazy accessible JSON tree with iterative full-data key/value search, ancestor expansion, match navigation and full-source copy; no new JSON editor dependency. Bound height by available settings pane space using an owned resize observer. History uses a separate lazy period projection retaining full file paths, explicit existing limits and access to older selected records; display search never changes worklog-send selection. Mapping authoring uses CM6 JavaScript plus a sample-path completion source, valid bracket notation and lazy bounded branch enumeration. Declare autocomplete directly when imported; do not bundle duplicate state/view cores. Capability-check required host exports and test exact supported runtimes.

**Rationale**: Users need inspection, not a second code editor for raw JSON. Lazy nodes avoid giant DOMs while every data item remains reachable.

**Alternatives considered**: CSS max-height alone lacks search/folding; eager trees or full search traversal on every keystroke can stall; basename identity conflates notes; adding search/JSON packages is unnecessary for the selected viewer.

### R9 — Reuse and validation boundaries

**Decision**: Preserve controlled mutations, scoped identities/locks, durable pre-dispatch journal, GET-only recovery, outdated diagnostics and accepted closed-source restrictions. Expand actual-host tests rather than replace existing fault suites. Validate 429 notes/20 statuses, five expanded/two collapsed columns, inheritance, migration, ordinary/local moves, aggregated targets, mapping safety and Timekeep. Prototype approval precedes product UI implementation; real workflow approval precedes deployment.

**Evidence/limits**: `tests/e2e/run-isolated.sh` already builds in a disposable copy; `run-board.sh` checks override collisions, owns process groups and creates a separate vault/profile/display. Historical successful desktop, Android and Jira tests are recorded in `docs/research/kanban-us3-followup.txt`, `kanban-compatibility-1.10.3.txt`, `kanban-android-smoke-20261111.txt`, `kanban-live-jira-20261111.txt`, `kanban-live-customfields-20261111.txt` and `kanban-native-controls-20261111.txt`. They supersede earlier blocker-status claims below for the old implementation, not the new UX. Exact 1.10.1/iOS, revised host behavior and all new performance/security/interoperability targets remain unverified gates.

## Historical record — 2026-11-10/11

Retained to preserve accepted recovery/transport rationale and earlier findings. Any earlier statement about new creation commands, fixed visible issue fields, mandatory visible Unlisted, 300-card-only acceptance, missing stable connection IDs or unfinished historical fixes is superseded by R1–R9 and the later reports above. This section is not an implementation task list for the revised feature.

## Evidence baseline

- Spike: custom Bases view works on Obsidian 1.15.0; grouping, Values, config.set persistence, independent subtask writes. groupOrder hides unlisted values and creates no empty groups. The early hot-reload warning is qualified by the later verified manual hot-reload plus close/reopen procedure.
- Installed obsidian.d.ts: BasesView/registerBasesView/onDataUpdated/config.get/set/getOrder/getSort/groupedData are annotated since 1.10.0. Registration returns false if Bases is disabled. Results and entries are replaced on updates. groupBy typing is only `{}`. No color-picker option. createFileForView/evaluated-formula helpers are 1.10.2 and unnecessary.
- src/api/issues.ts: the brief's “getTransitions” is actually fetchIssueTransitions. It discards target IDs/categories/screens/fields. updateJiraStatus takes a transition ID despite its parameter name. Successful PUT/POST can return 204/null, not the updated issue. Batch/JQL helpers are existing sync infrastructure, not the board source.
- src/api/base.ts/auth.ts/self.ts and src/main.ts: requests, headers and auth retries use global current connection. fetchSelf is array-typed though `/myself` returns one user. Connections have no stable IDs; the key-only cache cannot establish ownership/duplicates.
- src/api/base.ts logs requestParams (including Authorization/Cookie) and whole responses; src/tools/debugLogging.ts is always enabled in Obsidian. Scoped requests must omit inherited headers/secrets/raw bodies and unsafe errors (T051); T042 spies on logs for bearer/basic/session success/rejection/retry. src/api/auth.ts authenticate/validateSettings emit hardcoded English Notices: scoped auth returns typed localizable reasons and suppresses helper Notices (T052), with en/ru missing/expired/failed-auth proof in T042/T098. Unscoped behavior is preserved.
- mapObsidianJiraFields.ts: generic conversion catches/skips errors/null. Generic local sync updates existing fields, skips null clearing and updates body markers. createOrUpdateIssueNote may search/create/open notes. Neither is an appropriate targeted move writer. updateJiraToLocal currently receives no connection context and reads the active API version. fetchAndOpenIssue awaits fetchIssue before createOrUpdateIssueNote calls that writer, and fetchIssue uses configured field selection, which may omit status. Current selection/URL alone cannot establish fetch-time account identity for diagnostic clearance (especially same-URL accounts).
- Default template has key/summary/status/assignee/tags/description, optional fields are not guaranteed. Parent/type/priority/labels/provenance depend on custom templates. Handle missing properties and expose field selectors, including tags as a label source; do not hydrate every card from Jira.
- Localization: en/ru YAML sources compile to JSON. Validator logs issues but does not reliably fail its process; inspect output.
- E2e: separate Xvfb/vault/profile, CDP and reported prior 20/20. Current checks use spike commands and synthetic DragEvents, not Jira-backed gestures, actual color UI, full app restarts or mobile hardware.

## 1. Source filtering and FR-028

**Decision**: Retain native Bases filters for source/folder/general constraints. Add a saved board toolbar for assignee including Me, type, label and free text in jiraKanban.filters. Apply these predicates to the native filtered dataset, then build nesting. OR values within a category; AND categories and native filters. Text is case-insensitive literal substring over key/summary/displayed field text. Empty results keep columns and show No cards match. Explain that source filters can already exclude notes.

Resolve Me through scoped `/myself` per connection on activation. Match exact accountId or server name/key against the selected local assignee property. The default mapping uses `.name`, potentially absent on Cloud; allow explicit per-connection aliases selected from actual note values. Persist aliases in view config for offline filtering. Do not assume configured username/email or equate display names across servers. If identity cannot be resolved, show an action to connect/bind; do not silently interpret Me as All. Missing/unassigned never equals Me. Cache identities in memory per connection/account and invalidate on changes.

**Rationale**: Public Bases APIs do not establish Jira-current-user semantics or the mandatory text toolbar. Saved controls make all FR-028 filters discoverable without hand editing while preserving native filtering.

**Alternatives considered**: Native-only lacks a verified Me/text solution; rewriting native filters for shortcuts risks expression escaping/version coupling and changes to user source filters; JQL violates local-source scope.

## 2. Drag layer and tests

**Decision**: Bundle SortableJS with forceFallback true, cross-column grouping, sort false, handles, links/controls excluded, dragoverBubble false, and touch-only activation delay. Centralize initial adapter constants: 200 ms touch delay, 5 px touch threshold, 4 px fallback tolerance, adjusted from gesture tests. Child pointer/drag/click initiation calls stopPropagation and resolves the nearest card. Only column zones accept status drops; nesting zones never accept re-parenting or accidental status changes.

Start asynchronous permission loading on drag initiation, visibly mark every destination Checking and reject until ready. Sortable onMove is synchronous: consult session permissions only. On drop refresh/validate again. Restore provisional Sortable DOM insertion and render pending state from the authoritative model; a moved child remains nested. Dispose instances/registered listeners on rebuild/unload; defer destructive DOM updates during gestures.

**Rationale**: Sortable documents touch/fallback, handles, cross-list operation, synchronous rejection and destroy. One mouse/touch fallback path can be tested with CDP. [Sortable documentation](https://github.com/SortableJS/Sortable/blob/master/README.md).

**Alternatives considered**: Native HTML5 DnD is smaller and spike handler tests work, but do not establish mobile gestures. Custom pointer sorting adds unnecessary gesture/scroll complexity. No need for card ranking or within-column reordering.

**Verification**: CDP Input.dispatchMouseEvent and Input.dispatchTouchEvent exercise real handles, empty targets, delayed permission lookup, cancellation, blocked columns, scrolling and child independence. Synthetic DragEvent tests alone cannot certify Sortable. [CDP Input protocol](https://chromedevtools.github.io/devtools-protocol/tot/Input/).

## 3. Transition screens and validation

**Decision**: Add a detailed transition helper using expand=transitions.fields. Preserve action ID, destination ID/name/category, screen flag and field requirements. Match status by ID when known, otherwise a unique exact name. v1 blocks transitions needing user-supplied required fields, showing field names and Open in Jira; do not invent resolution/comment defaults. A screen alone is not a block if no additional required input exists. Unknown workflow validators can still reject the POST and their reason is surfaced. If several usable actions reach one status, prompt to choose an action rather than guessing.

Refresh transitions at drop. POST only the chosen transition ID, never PUT status. Keep the existing lightweight helper/interface for current callers. The [Jira Cloud issue API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/) documents expanded transition metadata and edits; [Server 8.20.1 reference](https://docs.atlassian.com/software/jira/docs/api/REST/8.20.1/) provides the v2 counterpart.

**Rationale**: Existing helper loses required metadata. Jira remains the workflow authority, including when local status is stale.

**Alternatives considered**: Generic transition forms expand v1 into Jira screen/custom-field rendering. Blind POST cannot explain drag-time blocks. Local-only transition validation fails concurrent Jira changes.

## 4. Per-note routing, field writes and local sync

**Decision**: Persist `connectionId: string` on each connection record, generating it during legacy normalization and when creating each new connection in src/settings/components/ConnectionSettingsComponent.ts before immediate board use. Persist before exposing the new connection to binding/moves; preserve records/active index and IDs across rename/reorder/reload. Delete/re-add creates a new ID; board references name this field, never an array index. Test add → immediate binding/move → reload, delete/re-add and rename/reorder. Resolve ownership using explicit view file binding first, otherwise a unique configured Jira base URL matching note self/link/openLink (include server context path). A sole configured connection is a legacy fallback only without conflicting URL evidence. Multiple accounts at one URL, ambiguous matches, conflicting provenance or deleted bindings require an explicit selection. Save `{path,issueKey,connectionId}` bindings in the view; rename updates paths; mismatched keys invalidate bindings. Never silently use the global active connection when ownership is ambiguous.

Pass a captured connection context through every issue/self/metadata/write request, auth headers, authentication and 401 retry. Existing callers retain getCurrentConnection as default. Do not mutate currentConnectionIndex or clone plugin instances. If a bound connection disappears, block; do not adopt another record by array position. The board's scoped identity/path indexes replace the global key-only cache for board operations.

After confirmed Jira write, read back the affected field and use its fromJira mapping to patch exactly that note property with processFrontMatter. Recheck file/key/provenance; capture mapping and TFile. Null readback explicitly clears/deletes the local field. Avoid full sync/import/create/open and body writes. This preserves other note content and resolves Jira canonical IDs/names. Failure after remote success is pending synchronization under accepted C-001 variant A, never a rollback. Persist the marker in plugin settings before sending; clear it only after guarded canonical local synchronization.

Non-status moves require a note property, bidirectional mapping, edit metadata permitting set, supported schema and valid target payload. Convert only the chosen property; assert exactly one permitted Jira field. Handle mapping throws/null as blocked instead of generic catch-and-skip behavior. Priority targets use validated IDs; assignee targets use canonical identities with explicit UI binding for ambiguous local text. Cloud can use v2, so detect accountId versus server name from scoped user/metadata responses, not API version alone. Multi-value group fields are viewable but read-only because replacement/add semantics are ambiguous. Unknown schemas are read-only with a reason. No value is writable only when metadata/mapping allow clearing; Unlisted is never a target. Body-marker-only fields are read-only in this frontmatter view.

**Rationale**: Existing settings/templates lack reliable note ownership. UI bindings safely support legacy notes without rewriting them. Write helpers may return no issue; full sync is broader than a move.

**Alternatives considered**: Global connection switching races FR-020; always using current connection violates FR-019; broad cache migration is unnecessary; full note re-sync touches body/other fields and mishandles null; optimistic frontmatter writes violate confirmation-before-write.

## 5. Performance, live updates and conservation

**Decision**: Use onDataUpdated as source of truth, snapshot primitives/file identities and never retain BasesEntry across updates. Build path/group/scoped parent maps in O(cards + columns + displayed values), preserve native sorting, use keyed card/column Components, memoized scalar signatures, lifecycle-owned handlers and animation-frame coalescing. No per-card Jira calls on opening; metadata is fetched for active moves; explicit or scheduled pending refresh reads only the affected issues, never hydrates the whole board. Unknown category colors stay neutral.

Merge configured columns with groupedData and check data.data for uncovered paths. Missing/null/empty scalar enters No value; unknown/ambiguous enters Unlisted with original-value badges. Multi-value grouping entries render once by path. Do not use groupOrder. If an externally authored legacy groupOrder exists on this custom view, clear with config.set('groupOrder', null), explain the reset, and wait for fresh results before claiming completeness; this uses baseline config APIs only.

Column visibility means collapsed visible header/count with expand control, never a hidden workflow group. Build nesting after filtering. Self/cyclic/ambiguous relations stay top-level with parent warnings. Nested children count once and show their own value/status badge even in a different parent column.

During gestures retain newest pending snapshot, cancel/revalidate affected sources, and reject stale drag results by session/view generation. Modal and in-flight service intents retain a per-source revision so another issue's query update does not cancel an independent move. A failed query invalidates captured source authorization. Plugin-scoped per-issue locks survive view recreation. Rename updates file references/bindings; delete prevents local writes. Do not poll the whole vault or attach duplicate vault listeners for native query updates.

**Rationale**: Typings explicitly promise new query data on vault/config changes. Seven-card spike performance says nothing about SC-006. Benchmark 300 cards with long/nested fields.

**Alternatives considered**: Full DOM rebuild per event/pointer motion is excessive; remote hydration slows local opening; initial virtualization complicates nested drag. Measure keyed rendering first; virtualization is not a v1 prerequisite.

## 6. Minimum version and mobile

**Decision**: Keep 1.10.1. Guard exported BasesView constructor and registerBasesView method before evaluating/loading any subclass. Register the factory synchronously during plugin onload, before workspace restoration; false means unavailable/disabled. Defer pending recovery lifecycle until layout readiness. Hide/disable creation entry points and show localized enable-Bases/upgrade explanation in existing settings. Recheck on plugin reload; explain that enabling Bases may require reloading Jira Issue Manager. Do not use private internalPlugins or undocumented enable events. Dispose views/drag and prevent writes when host support disappears.

**Restart evidence (2026-11-11)**: Delaying factory registration until layout readiness leaves a saved active Base at `Unknown view type: jira-kanban`; registering later does not recreate its controller. The isolated physical-restart regression reproduces this before any harness reload/reopen (`/tmp/obsidian-board-e2e.FpD81G`) and passes with eager capability-checked registration (`/tmp/obsidian-board-e2e.JUmWJn`, 5/5). Harness reloads independently wait for a new document identity so an old document cannot satisfy readiness.

**Rationale**: Required API annotations start at 1.10.0. The [desktop 1.10.0 changelog](https://obsidian.md/changelog/2025-10-01-desktop-v1.10.0/) introduces Bases API; the [mobile 1.10.1 changelog](https://obsidian.md/changelog/2025-10-21-mobile-v1.10.1/) incorporates desktop functionality. This supports compatibility intent, not proof of execution on old/mobile apps. Historical early-access labels do not create a Catalyst dependency.

On mobile provide horizontal scrolling, touch-sized handles/actions, delayed drag and a Move to action through the same service for precise touch/keyboard use. Colors use our modal/input, not a nonexistent Bases option. Apply solid border/dot and standard text colors first, with optional color-mix tint; arbitrary selected colors never determine essential text contrast.

**Alternatives considered**: Raising to 1.14.3 is unnecessary; method-only checks fail if extends undefined is evaluated first; desktop-only acceptance fails FR-035. CDP touch emulation cannot certify physical Android/iOS WebViews. Minimum-version and physical mobile execution remain unverified release gates.

## 7. Module layout and spike evolution

**Decision**: Follow [plan.md](plan.md)'s layout. Adapt native grouping/config/value/subtask lessons. Replace demo local writes with the move service; replace debug commands/singleton state with instance UI; replace inline styles/full rebuilds with scoped CSS/owned Components. Keep creation/actions in existing commands/modals patterns, API/auth in api, precise writes in file_operations. Remove spike registration/code before release. Put every new user-visible string in en/ru YAML and compile through existing scripts.

**Rationale**: main remains lifecycle glue; model tests need no DOM, renderer tests need no Jira, service tests need no drag. Fix the spike's unreliable innerHTML-before/after URL fallback by parsing safe URLs/markdown links before native rendering.

**Alternatives considered**: Separate plugin/ItemView contradict fixed decisions. Productionizing the spike unchanged retains unsafe writes and static state. Broad API/cache refactoring exceeds scope.

## 8. Tests and fixture strategy

**Decision**: Vitest covers config/merge/normalization/filters/graphs, renderer event/link safety, capability guards, service ordering/mapping/no-op/rejection/auth/concurrency. E2e retains Xvfb, separate user-data-dir/vault and trust setup; T005 must replace legacy selector-based cleanup and validate override collisions to establish owned-process cleanup; add real gestures and loopback fake Jira, exercising production request construction rather than stubbing move methods. Assert DOM + note + fake Jira state + request ledger; blocked/no-op/invalid cases produce zero writes.

Extend seven spike notes with unlisted/null/missing/case-distinct values, long data, within/across-connection duplicate keys, filtered parents, cycles, editable/unsupported fields, required fields/multiple transitions, stale status, concurrent/delayed moves and a deterministic 300-card generator. Two loopback Jira base paths can use the same key to test routing. Fake credentials go only in throwaway settings. Harness refuses non-loopback test destinations. Full isolated app restart on the same temporary vault/profile proves persistence, not merely tab reopen.

| Story | Vitest                                          | Autonomous CDP                                                                                                              |
| ----- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| US1   | Config, merge, typed grouping, conservation     | Create, grouping switch, empty/fallbacks, edit/add/rename/delete, restart, 300-card timings                                 |
| US2   | Values, links, propagation/order                | Actual link/body clicks, chosen fields, long/missing values                                                                 |
| US3   | Metadata, scoped context, locks, payload/no-op  | Allowed/blocked/loading mouse+touch drag, errors/required fields, stale state, non-status, two connections and interleaving |
| US4   | Filter-before-nesting, cycles/duplicate parents | Parent/child clicks/drags, badge, orphan/flat, explicit cascade mixed results                                               |
| US5   | Me bindings per connection, filter composition  | All four filters, no matches, filtered parent, full restart, My issues timing                                               |
| US6   | Color/default/clear validation                  | Real picker set/clear, restart, light/dark and fallback                                                                     |

Cross-cutting: missing/disabled Bases, en/ru UI, payload/path tampering, out-of-board writes and cleanup. Optional real Jira tests use explicitly configured disposable issues; never the user's default connection. Existing API integration tests are gated and predominantly read-only; yarn test does not prove live Jira write correctness. Accepted C-001 fault injection covers commit-then-response-loss, no-commit response loss, canonical-read failure, local-write failure and restart; refresh must issue GETs only and leave ledger mutation counts unchanged.

**Alternatives considered**: Taking over developer UI violates the brief. Method-only e2e does not prove gestures/UI persistence. Default live Jira is nondeterministic and risks unrelated issues.

## Recorded decision C-001 (variant A)

**Decision**: The owner accepted variant A and updated FR-015, FR-015a, US3.3/3a/3b and SC-005. Explicit Jira rejection returns the card to its local-model column, leaves note bytes unchanged and explains the rejection. An outcome that cannot be determined after sending, or remote confirmation followed by readback/local-write failure, becomes **pending synchronization**. Tell the user what is unknown or not yet local; never claim completed success/failure, retry the move automatically, or submit a compensating transition.

**Recorded reasoning**:

1. If the note says To Do, Jira already says In Progress and Done is rejected, retaining the note cannot itself establish agreement. SC-005 explicitly permits this pre-existing staleness: preserve rejection bytes and retain a separate durable outdated-status warning until verified regular sync, successful move or pending reconciliation repairs status and durably removes the diagnostic, or disappearance of the issue/note is confirmed. Compare scoped current Jira status against the captured local mapped status; do not enroll the warning in pending recovery.
2. If Jira commits Done but the response is lost, an offline client cannot determine whether the request took effect. Replaying the non-idempotent action can apply it twice.
3. If Jira confirms Done but the file becomes read-only/deleted, a reverse transition may not exist and would be a second remote mutation that can itself fail. SC-005 explicitly requires a writable note: retain pending and its actionable reason until the first eligible refresh with reachable Jira, a writable identity-safe note, validated current source membership and successful persistence restores agreement in one pass.

**Recovery contract**: Save a minimal versioned journal in plugin data.json before dispatch (connection ID, expected connection identity, operation ID, exact path/key/file creation stamp, originating Base/view, affected local/Jira field, status property and reason/timestamp). It is shared across views and survives restart; no credential copy, target mutation payload or retained BasesEntry. Persistence failure blocks dispatch. Incomplete entries after a crash are conservatively pending. The issue is locked against repeat moves until reconciled.

On explicit Refresh or the plugin-owned 60-second scheduled pass, read current status and the affected field through the captured configured connection, validate the exact note/key/provenance/mapping, patch only those mapped properties and persist removal of the journal entry. For status moves this is one status property; for non-status moves also reconcile status so the same consistency rule holds. Failures retain the marker with an actionable reason, including connection removal, deleted/reused paths and mapping changes. Rename follows owned vault events. A missing note is never recreated or replaced by a same-key file. Reopen shows pending state immediately; a scheduled GET may later resolve it, but never replays a move. Persisted journal cleanup failure keeps a conservative marker. The first eligible refresh with reachable Jira, a writable identity-safe note, validated current source membership and successful persistence clears it in one pass, subject to the accepted T071 closed-view limit below.

**Alternatives considered**: Keeping the former absolute failure-agreement rule would imply distributed atomicity. Silent retry and reverse transitions can cause unintended mutations. Volatile view-only markers lose uncertainty on restart. A `.base`-only journal splits an issue's state across views and disappears if that view is closed; plugin settings provide shared durable state without placing credentials in the board.

**Outdated-status lifecycle (I-005)**: The plugin-owned pendingSyncStore.ts also owns a distinct `outdatedKanbanStatus` key next to `pendingKanbanSync`, carrying exact scoped issue/file identity and observed canonical status; no credentials or `.base` storage. Restore across rerender/reopen/restart. Verified regular-sync completion, a successful move or successful pending reconciliation can clear it only after the same verification used for pending clearance: captured exact file/key/connection/account/provenance and mapping, canonical Jira status readback, successful persistence and verification of the mapped status, then durable diagnostic removal before UI clearance. Thus a stale diagnostic followed by a successful status move clears; diagnostic + pending followed by successful GET-only recovery clears both stores/UI after their respective durable removals. Failed/ambiguous repair retains the diagnostic, with any pending marker retained/removed under its own rules; journal-cleanup failure retains both, while diagnostic-cleanup failure after journal clearance retains its warning without recreating pending state. A non-status move without verified status agreement retains the diagnostic and still patches only its one affected property. Confirmed issue/note disappearance also clears only the diagnostic, without relaxing pending guards or selecting a replacement note. Ordinary edits/metadata reads never clear it. Owned metadata/vault events track readiness/identity changes, not completed sync. This diagnostic neither adds a pending cause nor enters the pending-only 60-second scheduler.

**Regular-sync evidence (G-003)**: Add optional [RegularSyncEvidence](data-model.md#regular-sync-evidence), preserving ordinary sync defaults. In `fetchAndOpenIssue` (src/commands/getIssue.ts), capture the configured connectionId/base/account/API version, key, existing exact TFile identity and status mapping before the fetch await. `fetchIssue` (src/api/issues.ts) accepts/forwards an optional captured RequestContext through the scoped API/auth chain without changing configurable fields or its JiraIssue return shape. Attach canonical status only from actually returned issue.fields.status after checking the returned key. Thread evidence through `createOrUpdateIssueNote` (src/file_operations/getIssue.ts) to both `updateJiraToLocal` writer branches (src/tools/mapObsidianJiraFields.ts), using captured API version for evidence-bearing mapping. Emit the completion callback only after frontmatter and body updates finish; pendingSyncStore.ts verifies persisted status against this evidence before durable clearance. If no existing file was captured at fetch time, the writer resolves a different file, evidence/status is absent or ambiguous, or identity/mapping verification fails, retain the warning. Never reconstruct the account from current selection or URL alone, borrow a key-cache replacement or infer canonical status from local bytes; configured fields may legitimately omit status. This minimal producer/call-chain work belongs to T059 and guarded consumption/lifecycle to T062; no general sync/cache refactor. T045/T049 prove successful status-move repair; T047/T050 prove the real normal-sync fetch → writer → observer with selection changed mid-flight, same-URL accounts, omitted status, diagnostic + pending recovery and failed-repair retention.

**Approval**: C-001 is a recorded owner decision. Both current SC-005 exception branches are required passing assertions in tasks.md and quickstart.md; runtime proof remains future work.

## Verification limits

No source/dependency/settings/constitution/version/changelog changes in this phase. No runtime, real Jira, physical mobile, 300-card benchmark, Vitest or e2e execution here. Prior spike results and public API annotations have the limits above; planned validation is in [quickstart.md](quickstart.md).

## Accepted closed-view recovery limit (T071)

**Owner decision (2026-11-11)**: Accept limited background recovery for a closed originating Bases view. The plugin can validate source membership for `file.ext == "md"`, `file.inFolder(...)` and `and`/`or` combinations, provided neither the Base nor its view has a source `limit`. Under these conditions an eligible explicit or scheduled refresh performs the existing scoped GET-only reconciliation and guarded exact-note write.

For unsupported native source filters/formulas or any source `limit`, retain the durable pending marker and actionable reason through refresh/restart until the originating view is reopened. Its current Bases query must validate source membership before a refresh becomes eligible. A previously saved membership snapshot alone is not permanent write authorization; do not expand the source, select replacement notes or replay the move. All connection/file/key/mapping/persistence guards remain required.

**Rationale**: The public Bases API does not expose a general evaluator for closed-view source filters/formulas or query limits. Treating captured membership as permanently valid would permit writes after a note left the source. Retaining pending preserves uncertainty safely while the current query is unavailable. This narrows the closed-view recovery promise and the SC-005 first-eligible-refresh preconditions; it does not alter C-001 rejection, GET-only recovery or no-replay behavior.

**Required acceptance**: In the isolated app, close/restart a supported folder/extension source and verify scheduled recovery with zero issue mutations. Separately close/restart a view with unsupported native source filters/formulas or a source `limit`; verify pending/reason and note bytes are retained, then reopen that originating view and verify recovery only after its current query validates membership. A note excluded by that query must remain guarded. T071 stays unchecked until actual runtime evidence passes.

## Implementation validation blockers (2026-11-11)

The initial resumed implementation checkpoint used the actual Obsidian desktop app in disposable Xvfb/CDP vaults and the loopback fake Jira. These findings prevented accepting T049/T050/T071; unit tests with mocked `requestUrl` do not establish the host transport contract. The host mutation replay is addressed by the subsequent accepted Node transport below; the other story blockers remain open.

- **Mutation replay below the plugin boundary**: The `committed-then-drop` fixture produced one renderer IPC `request-url` POST but two identical server-ledger POSTs. The first transition committed; the second returned HTTP 400 because the action was no longer offered. The service classified that response as a definite rejection and removed the dispatch journal. Local inspection of the host implementation showed one IPC send and one `electron.net.request`; replay occurs below that boundary. Evidence: `/tmp/obsidian-board-e2e.MZMXI9/e2e-report.json`. Reproduce with `bash tests/e2e/run-isolated.sh us3-pending`. Preserve the strict fault and ledger assertions. A transport whose mutation retries can be controlled requires separate design work before US3 acceptance.
- **Rejected header workaround**: A throwaway-copy experiment added `Connection: close` to every scoped request. It passed the initial lost-response cases in isolation, but priming the shared pool with an ordinary keep-alive GET immediately before the mutation restored the duplicate POST. Evidence: `/tmp/obsidian-board-e2e.uHJRxK/e2e-report.json`. No header workaround was applied to production; it cannot establish the no-replay contract with shared sockets. Mobile transport remains unverified.
- **Closed-source verification races its own host write**: In the supported folder/extension source, scheduled recovery read canonical Jira state and persisted `Done`. Four source checks returned the exact file with scoped count one; the check after `processFrontMatter` returned no source while the host metadata-cache key was temporarily absent. The durable marker remained with `source-membership-changed`. Evidence: `/tmp/obsidian-board-e2e.zj3KBv/e2e-report.json`. Reproduce with the mandatory `bash tests/e2e/run-isolated.sh us3-source`. The accepted source limitation does not excuse this failure for supported sources. Keep T071 unchecked; the remaining unsupported-filter/limit/excluded-note cases are not yet validated because execution stops at this first failure.
- **Story dependencies**: The US3 acceptance suites retain required nested-card and toolbar-filter assertions, supplied by US4 and US5. Their current absence must remain visible in full acceptance; do not delete or weaken those assertions to mark US3 complete.

Gesture validation also exposed layout changes during preflight and Sortable's fallback next-click latch. The implementation now preserves the busy handle's layout, uses column outlines, and drains the fallback latch on the suppressed source. The test helper waits for scroll delivery and checks the physical click target. These fixes require regression checks in the real host; they do not resolve the transport or closed-source blockers above.

## Accepted Node mutation transport spike (2026-11-11)

**Owner decision**: Investigate option 2 in an independent subagent spike, implement it on success, and return to the alternatives on failure. Desktop-only Kanban mutation capability is sufficient for the first implementation. Mobile retains viewing, GET-only refresh and existing synchronization commands; no new browser fallback is added.

**Result**: PASS for direct desktop HTTP/HTTPS connections. The independent copy was `/tmp/jira-node-transport-spike.nu3w_b71`; the complete spike report is retained in `docs/research/kanban-node-transport-spike.txt`. In one real Obsidian app the original host path reproduced two POSTs after warm keepalive/socket loss; the Node adapter emitted one. The final spike gate passed 20/20, including pending, GET-only recovery, PUT, Basic/v2, session 401 authentication/retry and actual Electron-Node TLS certificate rejection/trusted fixture success. Evidence: `/tmp/obsidian-board-e2e.znZsAW/e2e-report.json`. Local HTTP/HTTPS spike tests passed 13/13. These are scoped proofs, not guarantees about arbitrary intermediary proxies or Jira-side effects.

**Implementation**: `src/api/nodeMutationRequest.ts` performs only POST/PUT through lazy Node HTTP/HTTPS with `agent: false`, explicit certificate verification, no redirects/retry, an absolute 15-second deadline, a 64-KiB response bound, cancellation and complete-response validation. `src/api/nodeMutationTransport.ts` guards platform/capability and owns cancellation. Its lifecycle is initialized in `main.ts` before any move or authentication await, so plugin unload aborts active requests and blocks a delayed first mutation. `base.ts` selects it only for scoped mutations. Reads, scoped session login and unscoped callers retain the existing host API. No mutation falls back to that API after a Node failure. Only an explicit non-application session 401 can authorize one authentication-and-retry cycle.

**Production regression**: `bash tests/e2e/run-isolated.sh us3-transport` passed 19/19 against the ported production code, including exact server-ledger payload/count, durable pending and disabled repeats, explicit/scheduled GET-only recovery, Basic/v2 and a real expired-cookie 401/login/retry. Normal move confirmation and paint took 1748 ms under the 300-ms/request profile. Evidence: `/tmp/obsidian-board-e2e.XhJc5g/e2e-report.json`. The mandatory named suite is included in the default runner and uses distinct fixture keys. Its keepalive traffic and Node requests are real; observation wrappers do not fabricate responses. Historical original-host replay evidence is retained rather than requiring a future Obsidian version to keep that bug. Raw adapter tests separately use real localhost HTTP/HTTPS; API/service tests use an explicit mocked transport boundary and are not claimed as host-network proof.

**Limits**: The first implementation uses direct connections and Node trust configuration. It does not inherit Electron/system proxy/PAC/CONNECT or establish parity with custom certificate stores; a local probe confirmed ambient `HTTP_PROXY` was not used. It does not disable TLS checks or add an insecure option. Physical mobile and minimum-host execution remain unverified; mobile blocking and preserved viewing/refresh are guarded in code and tested at the API/service/UI boundary. The accepted source limitation and remaining metadata-cache/concurrent-move/nesting blockers still prevent claiming complete US3 acceptance. T049/T050/T071 remain unchecked.
