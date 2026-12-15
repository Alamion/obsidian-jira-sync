# Mapping authoring — current implementation and reuse

Use before changing mapping settings, raw issue inspection or expression testing.
Use [the editor flow](#current-flow) for input and draft ownership, and
[verification](#reuse-and-verification) for production checks.
Cross-cutting contracts: [development](development.md#mapping-details).

## Related issue mapping

One-hop links, parent and subtasks share one preparation flow across authoring,
imports, full refresh and ordinary post-create enrichment. Platform evidence:
`specs/007-related-issue-mapping/evidence.md`.

### Owners and reuse

- `src/interfaces/relatedIssueMapping.ts` owns the optional persisted metadata,
  snapshots and typed failures. `src/tools/relatedMappingConfig.ts` validates
  exact schema/keys/aliases and policy bounds without normalizing opaque data.
- `src/tools/mappingSource.ts`, `src/tools/convertFunctionString.ts` opt in the
  fourth From Jira parameter only. `src/settings/mappings/mappingRecords.ts`
  preserves metadata across Save/rename/reload and removes it only on explicit
  disable. Future/malformed records remain unavailable, never builtin fallback.
  A persisted opt-in with invalid expression syntax must also remain a blocked
  callable with authored identity; a failed compile must not drop that row.
  `src/tools/mappingContract.ts` appends related metadata/policy only for opted-in
  rows, retaining legacy tuple order/salts.
  Keep type augmentation in `src/interfaces/relatedIssueMapping.ts`: production
  builtin provenance hashes entire authored files, including type-only edits.
  Do not edit `src/default/obsidianJiraFieldsMapping.ts` merely to add related
  types; preserve its bytes and the two converter sources for unchanged builtins.
- `src/sync/relatedIssueResolver.ts` prepares active records together with scoped
  `src/api/relatedIssues.ts` reads. It reuses `fetchIssue` full-response provenance,
  auth/current guards and the existing limiter. `src/main.ts` initializes the
  plugin-owned lifecycle before dispatch. Unload invalidates queued reads;
  logical deadlines do not return physical permits until requests settle.
  `src/tools/relatedRelations.ts` discovers exact type/direction links, immediate
  parent and subtasks once. Share union issue/relation budgets across records;
  stable key dedup must not hide conflicting REST IDs. Never recurse.
- `src/tools/relatedMappingContext.ts` is the pure shared host/QuickJS accessor:
  `.one` returns undefined for empty, rejects ambiguity, and latches consumed
  failures even if configured JS catches them. `.all` returns detached issues.
  `.one` selected keys and `.all` considered keys are trace, not exact provenance
  of every output character.
- `src/tools/mapObsidianJiraFields.ts:prepareRelatedNote` extends the existing
  projector/writer, preparing frontmatter and body before one guarded commit.
  `src/file_operations/getIssue.ts` reads the existing ordinary template policy
  before creation and publishes only exact readback receipts/cache stamps.
  Legacy notes retain ordinary two-phase writes. Failed preparation creates no
  note; late failures do not rollback existing artifacts.
  `materializeImportedIssue` also prepares board and folder templates inside
  their existing lease. `src/sync/pullService.ts` uses the strict writer for
  dependency-aware bootstrap and guards; `src/kanban/statusRefresh.ts` bypasses
  only the main-timestamp shortcut for active related properties.
  See [automation](automation.md) and [ordinary sync](ordinary-sync.md).
- Verify `tests/__tests__/automation/relatedPull.test.ts`,
  `tests/__tests__/file_operations/relatedImports.test.ts` and
  `tests/__tests__/file_operations/relatedPostCreate.test.ts` with the resolver
  and role suites. Native `tests/e2e/board/related-refresh-scenario.mjs` runs
  inside `v2-related-mapping`. Await command completion, not just modal close
  or equal cached values, before injecting the next source fault.
- `assertPlainMappingRoles` guards actual configured roles at capture/validation,
  ordinary status/update and board-create pre-dispatch. Move/recovery paths reuse
  `captureKanbanNote`/`validateKanbanIdentity`; single-field mappers are a second
  defensive guard, not a substitute for pre-dispatch checks. Board creation also
  rejects derived `description`, which its existing narrow readback projects.
- `MappingAuthoringModal.ts` composes `RelatedSourcesEditor.ts` using native
  Setting rows and existing `mapping-authoring-context/inputs` styles; it still
  owns the only draft/Save modal. `relatedSampleController.ts` explicitly fetches
  related data through the same main `sampleController.ts` authority, recapturing
  its own full-main upgrade revision. JSON mode accepts a bounded manual snapshot
  without network; its bounded plain copy is cached by text/config signature.
  Require exact configured aliases before inspection, completion or preview.
  `relatedInspection.ts` owns explicit main/snapshot/source selection: stale or
  missing selected data never silently falls back to main. Use one readonly
  `JsonInspector`, including its existing Copy/Find/expand/restore actions.
  Fetch stays disabled until main/config readiness. `fetch()` returns whether a
  current result was published; never turn a superseded request into a late UI
  error just because the awaited promise settled.
- `preview/helpers.ts` embeds the same accessor in QuickJS. `preview/prepare.ts`
  and production share `src/tools/mappingInput.ts`'s bounded plain-copy boundary;
  no getters/toJSON/host objects are transferred. Client validates enum, trace and
  correlation. `ambiguous-selection`, `ambiguous-type`, `unknown-alias` remain
  distinct from ordinary `expression-error`; exact host compatibility is owned by
  `preview/client.ts:approvedPreviewTarget`, not by the related source editor.

### Invariants and checks

- Limits: four sources per record; twenty distinct additional issues and one
  hundred relation records per note operation; two physical additional GETs per
  plugin instance; twenty-second logical preparation deadline including queue.
  Logical timeout does not release a physical permit before HTTP settles.
- Omitted names in `related.one()` / `related.all()` resolve only when exactly
  one source exists. `one(predicate)` selects within that source. Multiple sources
  require a name (`ambiguous-source`, sticky even if caught); zero sources fail
  `source-unavailable`. Named calls and stored aliases retain their semantics.
  New single-source drafts keep internal name `source`; do not migrate existing
  aliases, expressions or fingerprints. The single-source editor hides that name.
- The main From Jira placeholder lists `related` as the fourth argument.
  `RelatedSourcesEditor.ts` explains main `issue` versus configured related
  sources using native Setting descriptions and unnamed one/all examples.
  Selector validation refreshes examples without rewriting expressions or fetching.
  Temporary From Jira rows share the same snapshot/revisions and trace formatter;
  To Jira has no related binding. Jira v3 descriptions are ADF objects: convert with
  `adfToMarkdown` before string operations, preserving plain strings for v2.
- Good: `related.one(candidate => candidate.fields.issuetype?.name ===
"Task")?.fields.customfield_12345`; explicitly choose fallback only after a
  ready empty collection/field. Bad: catch a source error and save fallback, read
  source URLs, change global account selection, or choose the first ambiguous task.
- `RelatedSourcesEditor.ts` edits up to four sources with native Setting controls.
  Multiple sources use native details/summary with alias and relation-kind labels,
  retained disclosure state, inline alias/type validation and focus restoration
  after add/remove/kind changes. One source retains unnamed examples and hidden alias.
  Type suggestions come only from the current sample, never a new crawler.
- `completions.ts:relatedCompletionIndex` constructs executable `.one(...)` and
  `.all(...)[index]` paths from plain ready snapshots. Never call related accessors
  or getters to populate options, or insert inspector-only `related_data`.
  Bound combined options at 50,000; key modal caches by main/related revisions and
  config. Manual edits invalidate options/results and leave To Jira rows intact.
- Verify through the sanitized runner: related config/compatibility/context/
  resolver tests under `tests/__tests__/tools/`, `relatedNoteProjection.test.ts`,
  `relatedSample.test.ts`, `relatedRoleSafety.test.ts`, and existing regression
  owners. Native `v2-related-mapping` is auto-discovered by
  `tests/e2e/cdp-board.mjs:boardSuites()`; do not add a second shell registry.
  `tests/e2e/board/related-authoring-scenario.mjs` continues that suite with four
  sources, native completion insertion, shared inspector/temporary rows and
  Save/restart/import readback. Offline manual fixtures:
  `tests/e2e/fixtures/related-mapping/`. Production guest/reference parity:
  `tests/e2e/related-mapping-parity.test.mjs` (fixed-authored reference only).
- Run `v2-mapping-preview` in its own fresh isolated workdir, not after
  `v2-mapping-authoring`/`v2-mapping-inspector` in one shared vault/server.
  Their `MAP-1` fixture collides with preview's explicit seed; HTTP 400 is a
  harness setup failure, not expected preview behavior. Preview starts its memory
  sampler before that seed, so the failed combined run can remain alive until
  the outer timeout. Do not waive assertions; rerun the standalone suite.
- Compile locales before validating them in the **same** isolated invocation;
  compiled JSON from a previous disposable copy is not retained. Validator's
  inherited dynamic-key warnings are not evidence of missing related YAML keys.

## Growing settings areas

- Physical-device preparation reuses `tests/e2e/prepare-device-vault.mjs`,
  `tests/e2e/cdp-client.mjs` and the selected WebView transport described in
  `docs/testing/device-and-live-jira.md`. For an existing test vault, back up
  first and overlay only explicitly selected runtime/docs files; never replay
  the new-vault generator over its settings. Offline authoring inputs live in
  `tests/e2e/fixtures/mobile-authoring/`; the physical acceptance checklist is
  `docs/testing/mapping-mobile.md`. These small fixtures do not prove scale,
  preview capability, real touch, Timekeep interoperability or cold startup.
  `preview/client.ts` gates exact desktop Linux targets (Obsidian 1.12.7 or
  1.15.1 / Electron 39.8.3; Obsidian 1.15.1 / Electron 43.8.9) and the Android 16 /
  Obsidian 1.15.1 / WebView 158.0.8127.92 or 159.0.8154.58 tuples; every allowed target must still
  initialize the real guest before preview is enabled. Other mobile tuples fail
  closed while editing/Save remain usable. Android failure copy names Android/
  WebView, not Electron. Related success includes a localized trace;
  assert the returned value and considered keys together. Blur the preceding
  editor before scrolling to the source toggle in landscape. A CDP touch can
  reach suggestions behind a system keyboard; inspect native captures separately.
  `tests/e2e/cdp-android-mapping.mjs` reuses the CDP client for exact-artifact
  From/To/error/timeout/recovery and no-write checks in an explicitly named vault.
  Pass `--runtime` pointing to the tested plugin directory. Use
  `--serial` matching the forwarded Obsidian WebView for native Android captures
  when CDP capture stalls. Supply `--obsidian-version` from the installed package
  if the app exposes no version. Wait for stable touch geometry, capture the
  unavailable explanation via `result-source` (the result itself is empty)
  and wait for draft dismissal before starting another run. Use
  `--expect-preview unavailable` only for an explicitly unsupported tuple;
  supported targets require the default success, empty and failed manual
  snapshot checks. Screenshots and dispatched touches need separate real-device
  review; no physical finger assertion is inferred. The native desktop suite
  checks the same fixed expression against both user guides before exercising it.
  It rejects existing drafts and never installs artifacts or touches credentials.
  Do not broaden this allowlist from a host version or successful modal startup.
  Mobile option taps also chain child suggestions in both main direction editors,
  using native CM acceptance plus `startCompletion` (no custom insertion).
  `MappingAuthoringModal.ts` identifies the owning listbox through `aria-controls`
  and only restarts after its `pickedCompletion` transaction; desktop Tab/Enter
  retain their existing semantics. Clear the pointer flag with an owned timeout,
  not a microtask: browsers can run microtasks between capture and target event
  listeners. Dispose cancels that timeout. The device suite checks both touch
  chains, leaf closure and no writes. It waits for stable option/viewport geometry
  before injecting touch so keyboard animations do not tap a different row.

- `src/styles/json-preview.css` bounds the shared raw inspector itself, including
  outside the mapping modal; do not reintroduce a second raw-output wrapper.
- `src/styles/mapping-editor.css` bounds mapping inventory and result outputs.
  The inventory is a named focusable region; Edit/Remove use native
  `ButtonComponent` with the existing `clickable-icon` pattern so keyboard
  activation does not require another copied extra-icon key handler.
  Keep temporary tests in the authoring modal's scroll flow.
- `src/settings/components/TimekeepSettingsComponent.ts` reads real note data.
  Its `.all-periods-display` is one focusable named report region, capped at
  `min(28rem, 50vh)` by `src/styles/timekeep-report.css`. Period/send controls and
  following settings remain outside it. Native `details`/`summary` group toggles
  supply Enter/Space semantics without manually maintained expanded state.
  Do not add a nested scroller per group or a new history filter. Entry paths
  wrap without truncating data; report responsiveness uses the existing
  `jira-sync-settings` container, not the desktop window width.
- `tests/e2e/board/v2-settings-scale.mjs` owns the representative real-note report
  scenario. Its narrow **desktop** settings view includes host navigation.
  A 390 px desktop window leaves almost no plugin content: do not hide the host
  sidebar or label desktop emulation as physical-phone evidence. Physical-mobile
  acceptance remains a separate required pre-publication pass.
- `src/styles/settings.css` owns the shared `.jira-collapse-icon` base and the
  immediate header's `aria-expanded` rotation. The report CSS owns only native
  report-group open/closed state; never move the shared style back to the report
  or use an ancestor `.collapsed` selector that rotates nested section icons.
- Folder refresh rules use their existing bounded inventory in `settings.css`,
  separate from Add and the existing per-result details/search. Its native scale
  suite is `tests/e2e/board/v2-settings-inventory.mjs`.
- Global layout row/preview bounds belong to
  `src/styles/kanban/card-layout-editor.css` and `CardLayoutEditor.ts`.
  `.jira-kanban-layout-rows` is the existing sortable row owner, not another
  layout store. Only global settings cap rows/preview at 28rem/50vh; title,
  add/new-row and Apply/Discard remain outside. The standalone board editor
  retains its actual native modal scroll owner (host-dependent), without another
  bounded row scroller; inspect the overflow ancestor rather than assuming it is
  always `.modal-content`.
  `tests/e2e/board/v2-settings-layout-scale.mjs` owns 24-field/8-row + 100-mapping
  scale, exact source and Apply/reopen checks; `v2-us7` retains the existing
  real drag/draft/persistence regression coverage.
  Mobile field-edit panels stack **within** their original row. This is only
  an editor presentation variant: row membership, saved columns, rendered card/
  preview columns and desktop appearance remain unchanged.
  `tests/e2e/cdp-android-settings-scale.mjs` reuses the physical-device transport
  for 100 mappings, the 260-entry report, global 24-field/8-row editor and no-write
  readback. The report fixture must reside under `global.issuesFolder`.

## Current flow

Persisted custom mappings are trusted JavaScript. `src/main.ts:loadSettings`
passes `extraValidate=false` to the existing transformer, matching record Save:
compile without executing against a mock issue or applying substring bans.
Do not reintroduce sample-based validation at load; it drops valid custom fields,
statement bodies and harmless strings, and can silently restore a builtin.
`tests/__tests__/kanban/settings.test.ts` exercises actual Save→loadSettings,
stable signatures and no execution at load. Native authoring also reloads the
actual host and invokes the persisted custom nested-field mapper afterward.

To Jira note input failures use `MappingTestInputs.describe()` for both the
input description and blocked main/temporary preview labels. Loading, stale,
missing, YAML-invalid, read-error and absent-field states stay distinct.
The native `Setting.addButton` icon button **Reload selected note** rereads the same
selection explicitly; stale values are not automatically reused or saved.
Keep a native HTML button for keyboard focus and activation.
`noteInputs.ts` retains generation/stamp checks and separates read errors from
invalid YAML. Tests: `mappingInputs.test.ts`, `mappingNoteInputs.test.ts` and the
authoring stale→reload/native locale/theme/width captures.

Public operation guides are `docs/how_to_en.md` and `docs/how_to_ru.md`.
Their mapping inventory/editor/catalog/JSON images are captured by the isolated
production `docs-mapping` showcase; the release reference owns commands and
promotion safeguards. Capture the current modal with fictional inputs.

On mobile the two main directions stack in one column, including landscape.
The builtin catalog entry is the first row of the existing scrollable list,
not a height-consuming fixed toolbar. Short/wide mobile windows use a compact
native header and side-by-side footer actions with normal touch target sizes.
Focus/owner-window and visual-viewport resize events reveal the active direction
heading in that same list. CM updates/scroll requests and direction-panel resizes
also reveal it. Android can finish an animated focus scroll after CM's frame:
the native list `scrollend` corrects that until a deliberate pointer scroll.
Frames/listeners/ResizeObserver are cleaned up on modal disposal.
Shared short-window header/footer styling belongs to
`src/styles/kanban/dialogs.css`. Its mapping-only mobile variant (width ≥600px,
height ≤500px) reduces title height and top padding while retaining the native
close target. `src/styles/mapping-editor.css` compacts direction, editor and
completion padding at the same breakpoint. Check a wrapped first suggestion
with the physical keyboard overlay visible, including after rotation.
Expanded JSON's short-window
toolbar/search variant belongs to `src/styles/json-preview.css`: only the duplicate
title disappears; query/actions/status share a row and Find leaves source visible.
A floating OS keyboard can overlay the WebView without resizing it or exposing
its bounds; do not infer occlusion-free keyboard support from DOM geometry alone.
For device-specific results see `specs/005-mapping-authoring/phone-final.md`
and `specs/007-related-issue-mapping/evidence.md`.

1. `src/settings/JiraSettingTab.ts` creates a shared `MappingSampleController`
   for Fetch issue and the authoring entry. It retains captured request/credential,
   source-config and generation guards through actual dispatch and publication.
   `state` revalidates configuration; `currentIssue` returns only a ready sample.
2. `src/settings/components/FetchIssueComponent.ts` debounces reads through that
   controller; `src/settings/inspection/JsonInspector.ts` owns shared readonly CM6
   JSON rendering, local Find, folding and full copy. Filename/rename/fields/expand
   controls remain with Fetch issue.
   `sampleFailure.ts` formats shared localized failures for the raw-view Notice
   and modal status. Only typed scoped transport errors supply bounded HTTP
   status metadata; arbitrary errors/server bodies never enter the UI. HTTP 404
   means missing issue **or** insufficient API-account permission, not proof of
   absence. Browser sessions can use a different account. Authentication failure
   and HTTP 403/429 have actionable messages; unknown failures stay generic.
3. `src/settings/components/FieldMappingsComponent.ts` renders a compact inventory
   with add/edit/confirmed remove. `src/settings/mappings/MappingAuthoringModal.ts`
   edits the selected record: separate field name/Jira tag and both directions.
   Explicit Save persists only this record; there is no global Apply or autosave.
   Restore defaults selectively through the builtin
   catalog. Preserve the inert persisted `enableFieldValidation` key for
   compatibility; do not reconnect it to execution or add an automatic migration.
   Inventory descriptions have separate From/To rows with labelled single-line
   ellipsized code excerpts (at most 160 characters + ellipsis). Whitespace
   flattening is display-only: modal/persistence retain exact multiline source.
   Never save the excerpt back as the expression.
   `mappingRecords.ts` preserves neighbour order/unknown settings/row metadata;
   rename keeps position. A captured full mapping snapshot and runtime identities
   are rechecked through the ownership coordinator inside its serialized commit.
   `completions.ts` indexes own data properties with safe special-key/array paths,
   bounded examples, depth/node/display budgets; it never invokes getters.
   Its `partialRoots` metadata names only namespaces whose index hit depth/node
   bounds; the 100-visible-options cap alone is not an incomplete index.
   Main direction editors show a native-description advisory linked through
   `aria-describedby`, naming affected roots including `issue`, `related`, `value`
   and `data_source`. Indexing is
   still lazy and token-cached on actual completion requests; the advisory itself
   never schedules preview, fetch or persistence. Input/source changes clear old
   advisories; a subsequent request reflects the new context. Manual full paths
   remain usable beyond the index. Native owner:
   `tests/e2e/board/v2-mapping-completion-limits.mjs`; keep the accepted Tab chain
   covered by existing `v2-mapping-authoring`.
4. **Shared preview inputs**: From Jira reads the fetched sample or pasted
   issue JSON and optional related snapshot. To Jira receives manual JSON or
   one field from the note/template **frontmatter** selected by the authored
   Obsidian field name. Only the editor's note input excludes body markers.
   Ordinary create/update commands use `src/file_operations/commonPrepareData.ts`
   to merge body markers and frontmatter before `localToJiraFields`; frontmatter
   takes precedence. Use manual text input to preview a marker-only value.
   Extra values are one JSON object exposed as `data_source` in **both** directions
   (`prepare.ts` and the runtime contract) so a To Jira expression can read
   `data_source.version`. Shared inspector and builtin catalog behavior are
   described below.
   Changing this shared object invalidates/cancels both main direction previews,
   not just From Jira. Note state publication (including delayed read completion)
   notifies value consumers; the path input event alone is not sufficient.
   Note mode preserves frontmatter types verbatim, including JSON-looking strings;
   only the explicit manual JSON mode parses typed JSON.
   `temporaryTests.ts` adds independent rows per direction (own CM6 editor, client,
   revision, result and error, add/remove/reset) that reuse the same resolved inputs
   and never persist; they keep the 450 ms debounce and guest isolation.
   Preserve `collapsedSections.testFieldMappings` in existing settings.
   Every temporary row change advances revision/token and cancels an available
   execution **before** debounce/blocked/empty branches. Cold initialization is
   not cancelled by input changes. Late responses cannot replace a newer blocked
   state; row disposal terminates its client and clears its timer/editor.
   Adding/removing/resetting a row does not invalidate neighbours or the main
   preview: each new row schedules itself after capability check. Only actual
   shared-input changes call the group's `refresh()`.
   Close offers Discard/Continue; Escape first dismisses completion, and dirty
   close prompts can be dismissed/reopened. Forced plugin unload clears the modal.
   `ConfirmModal` has an optional dismiss callback without changing older callers.
   The native lifecycle suite `tests/e2e/board/v2-mapping-drafts.mjs` verifies
   external mapping/ownership conflicts before and inside the real serialized
   callback, dirty Escape/backdrop Continue/Discard, forced unload with a queued
   Save, a dispatched delayed GET and an actual guest result held at delivery.
   Its runner defaults to 1000 ms fake-Jira latency to keep that GET in flight.
   It preserves plugin data and all notes/Bases and checks EN/RU normal/narrow
   light/dark conflict/Discard screens. Check Android Back on a physical device.
   Disposal guards cancel queued writes before `saveData` dispatch, not host
   filesystem writes already dispatched by an explicit Save; never claim rollback
   of such an in-flight write. Late results must not mutate even detached result
   elements or show a success Notice from a closed editor.
   Its optional `title` variant gives mapping removal and Discard a native modal
   title and regular paragraph question, not a document-sized h2.
   `jira-confirm-modal` wraps action buttons within the dialog, including long
   RU Continue labels at narrow width; styles belong to `kanban/dialogs.css`.
   Suggestions update automatically; preview uses a shared 450 ms debounce from
   `preview/policy.ts`. No mandatory Test/suggestion buttons. Input/context changes
   cancel available executions immediately, but do not cancel cold initialization.
   `sampleController.ts` retains even pending/failed key/connection intent across
   editors and captures request authority before its session-owned debounce.
   Automatic preview uses `src/settings/mappings/preview/`: `prepare.ts` copies bounded
   selected plain inputs without getters, `client.ts` owns exact-target checks,
   cold-init/execution deadlines, correlation and fresh Worker disposal.
   The client's optional third constructor argument is the captured owner window
   for paired deadline allocation/cancellation. Modal/temporary rows pass their
   actual document window; injected-window tests verify no main-window deadline.
   `guest.ts` owns QuickJS 0.32.0 execution and tagged output; `worker.ts` is its
   only product entry. Source/input/template edits invalidate/cancel results.
   No preview expression enters the trusted host compiler.

## Persistence, evaluation and safety

### Shared JSON inspector

- `src/settings/inspection/JsonInspector.ts` owns one full readonly CM6 document per
  view; Fetch issue and authoring share source via the existing sample controller,
  not via a second fetch/cache. Native `Setting` controls expose Find, fold/unfold
  and full copy. `src/styles/json-preview.css` owns layout and token/search colors.
  Toolbar actions use native labelled icons: `search`, fold/unfold, `copy`,
  and `maximize-2` / `minimize-2`; `iconAction` supplies tooltips and
  Tab/Enter/Space support, so hiding button text never removes accessible names.
  With an App, `JsonInspectorModal.ts` rehosts the **same** inspector/EditorView
  in the existing wide `inspectorLayout`; no second document/fetch/cache is made.
  Search, folds and the canonical source remain with that view. Expanded CSS
  fills the shared modal's remaining height; only CM6's document scrolls.
  Escape closes focused Find first, then the expanded modal, not the underlying
  mapping editor. Restore icon, native close and footer all return the view to
  its original position and focus its expand control. Clear/destroy close the
  owned expansion; destroying the parent editor must not orphan it.
  Real host callers pass their `App` to the constructor for native Scope handling;
  omission is only for DOM-only unit fixtures without a host keymap.
- JSON grammar is bundled; state/view/language/search and Lezer shared modules
  stay host externals. Root dev dependencies supply types. Preserve singleton CM6
  state/view resolution; Yarn can otherwise install a nested view for search,
  producing incompatible private types even when semver ranges overlap.
- Readonly JSON content explicitly enables native `user-select: text` in
  `src/styles/json-preview.css`; Android host settings otherwise inherit `none`.
  Keep the document non-editable. Native `findNext`/`findPrevious` select the
  focused `[main-field]` search input: `JsonInspector.ts` restores its caret/range
  and direction around navigation, and avoids assigning an unchanged input value.
  Existing unit and `v2-mapping-inspector` regressions cover character-by-character
  input; check long-press selection handles on a physical device.
  Android clipboard can reject large complete writes even while the document is
  fully inspectable. Keep the existing failure Notice and never silently truncate
  JSON or report Copy success after a rejection. No JSON-to-file export exists.
- Find uses literal `SearchQuery`/native cursors across the complete document,
  including keys/values outside the viewport or inside folds. Native selection
  navigation reveals folded ancestors; found/no-match/empty states are
  distinct. Enter/Shift+Enter and previous/next buttons use the same commands.
  Search-panel buttons retain input focus to avoid native DOM-selection resets.
  Keep the native query literal-only (including text selected before Ctrl/Cmd+F);
  do not introduce a regex toggle or reinterpret user input as regex. Preserve
  the metacharacter/Unicode/selected-source unit regressions.
- Fold all applies native fold ranges at every nesting level, not only the root.
  Thus revealing one match leaves unrelated large branches folded and avoids
  rendering the whole document for a single search hit.
- Owner-window capture scopes Ctrl/Cmd+F to inspector focus. An Obsidian `Scope`
  is pushed only while Find is open and inspector focus is active, so Escape is
  handled before the enclosing host modal scope; closing/blurring/disposal pops
  it. Outside focus is not intercepted. Destroy removes the capture listener and
  owned search-panel components. A bubbling DOM handler alone is insufficient:
  the host can close its modal before it receives Escape.
- Keep non-wrapping code lines with bounded scrolling on both axes for accurate
  native scroll-to-match on large documents. In CDP search tests, send a keyup
  after `Input.insertText` before Find-next and reset selection between captures.
- Copy writes the complete canonical pretty JSON from `view.state.doc`, never
  rendered/visible lines or search matches. Result/failure feedback is `Notice`;
  late clipboard feedback is suppressed after source replacement/disposal.
- Source replacement/clear resets view-local search/folds; Fetch hide/rerender and
  mapping modal disposal destroy the EditorView. Browsing/search/folds/copy never
  save settings/mappings, mutate the sample or execute mapping expressions.
- Verify `tests/__tests__/settings/jsonInspector.test.ts`, stylesheet/source-layout
  guards, native `v2-mapping-inspector` (1 MiB/depth-10, full copy, hidden matches,
  scoped keyboard, expanded same-view rehosting/restore/Escape, icon accessible
  names, timings and normal/narrow EN/RU light/dark screenshots), then
  `v2-mapping-authoring` for the unchanged authoring scenario.

### Builtin catalog

- `src/settings/mappings/BuiltinCatalogModal.ts` opens from inventory or the current
  record editor. Reuse native `Setting`, `inspectorLayout`, `ConfirmModal` and the
  shared bounded source/output styling in `src/styles/mapping-editor.css`.
- `src/settings/mappings/builtinCatalog.ts` exposes frozen authored records, not
  saved custom mappings or `Function.toString()` output. The existing
  `scripts/builtin-mapping-provenance.mjs` build plugin extracts both arrows and
  the Jira tag from `src/default/obsidianJiraFieldsMapping.ts`, removes TS syntax
  and embeds the strings before minification. It preserves helper names and
  requires supported entry shapes; don't maintain a second handwritten catalog.
  Unit imports without the build plugin have an empty source marker; production
  catalog coverage/parity is checked by the Node build contract.
- Browsing never evaluates expressions, fetches samples or writes settings.
  Copy creates an independent dirty record draft. A name collision requires
  confirmation; another name adds without replacing. Capture the settings snapshot
  at copy intent, before confirmation; retain it through the eventual Save.
  Changing the name again in the editor cannot silently replace a different row.
  Copy materializes the effective Jira tag (`jiraFieldName || builtin.fieldName`)
  so renaming the Obsidian field never silently retargets Jira writes.
- Import into an already dirty editor additionally requires Discard confirmation;
  cancelling keeps its entire record. Browsing/closing preserves that draft.
  Copy itself does not Save; Save still uses `saveMappingRecord` and the existing
  property-ownership coordinator. Disposal closes owned catalog/confirmation modals.
- Verify `tests/__tests__/settings/builtinCatalog.test.ts`, existing record tests,
  `node --test tests/e2e/builtin-mapping-provenance.test.mjs` (minified/non-minified
  authored source, syntax and fixed builtin/API/helper parity), then native
  `v2-mapping-catalog` and `v2-mapping-authoring` in separate fresh workdirs with
  real `E2E_LOCALE=en|ru`. The catalog suite intentionally saves fixture records;
  comma-composing it before authoring contaminates that suite's empty-list baseline.
  Inspect normal/narrow, light/dark screenshots and replacement/draft confirmations.

- `src/tools/mappingSource.ts` owns pure legacy body normalization and bounded
  syntax diagnostics; authoring input does not call Function/eval. The trusted
  `src/tools/convertFunctionString.ts` compiler reuses the same body logic without
  changing authored identity or sync validation policy.
  Saved custom expressions used by real synchronization remain trusted JS,
  not sandboxed; authoring and temporary previews use the isolated guest.
- `src/default/obsidianJiraFieldsMapping.ts` owns authored builtin expressions/
  helper contracts; `scripts/builtin-mapping-provenance.mjs` preserves authored
  identity through bundling. Keep `src/tools/mappingContract.ts` ordering/salts
  and existing projector/receipt contracts unchanged.
- Production writers consult property ownership. Preserve
  `src/kanban/moves/propertyOwnership.ts` as the mapping-change safety owner;
  record saves/removes use its compatible `applyMappings(next, assertCurrent)`
  precondition callback. Failed Save leaves the form available for retry.
- New suggestions must remain advisory and never evaluate expressions.
  A debounce does not isolate JS. Do not copy the existing
  main-realm evaluator into a purportedly sandboxed/timeout-limited preview.
  `policy.ts` limits the guest stack to 64 KiB (`mapping-preview-policy-v2`)
  so recursion fails inside the guest before exhausting the host stack. Preserve direct and
  mutual-recursion/native-next-Test and constrained-host-stack regressions.
  Do not skip runtime/context disposal, remove `with(context)` or add a deny-list
  to hide a cleanup failure. Keep `Set` for serializer cycle tracking.
  Unavailable explains preview limits, retains editing/Save,
  and has no fallback.
- Sample/account/template switches must not silently save mappings, overwrite
  dirty drafts or grant account authority. A fetched example is not a full Jira
  schema. Never persist/log raw private samples as authoring assistance.

## Reuse and verification

- Reuse native controls and `src/settings/CollapsibleSection.ts`,
  existing `src/settings/components/TemplateSuggest.ts` for file selection,
  `src/kanban/inspectorLayout.ts` for bounded shells and
  `src/styles/settings.css` for settings styling. TemplateSuggest is not path
  completion inside an expression.
- `scripts/mapping-preview-build.mjs` embeds Worker/WASM and authored helpers in
  `main.js` offline, including MIT notices. It rebuilds embedded assets on watched
  source changes. Release assets are `main.js`, `manifest.json` and `styles.css`.
  Runtime preview dependencies are pinned to 0.32.0. Use `approvedPreviewTarget`
  in `src/settings/mappings/preview/client.ts` for desktop and Android eligibility.
- Existing regression owners:
  `tests/__tests__/kanban/compiledMappings.test.ts`,
  `tests/__tests__/kanban/userMappings.test.ts`,
  `tests/__tests__/kanban/propertyOwnership.test.ts`,
  `tests/__tests__/file_operations/jiraNoteProjection.test.ts`,
  `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`,
  `tests/e2e/builtin-mapping-provenance.test.mjs`.
- Current owner checks: `tests/__tests__/settings/{mappingSample,mappingAuthoring,mappingPreview}.test.ts`,
  `tests/__tests__/tools/convertFunctionString.test.ts`.
  `mappingRecords.test.ts` checks persistence/snapshot races and unknown metadata.
  `mappingInputs.test.ts` checks delayed note notifications and runtime value-type
  parity; `mappingTemporaryTests.test.ts` drives actual row editors with deferred
  clients through edits, invalid/empty inputs and disposal races.
  `v2-mapping-authoring` checks automatic fetch/completion/preview, both directions,
  explicit Save/readback/retry/delete, shared session, privacy and timing.
  Its timing report includes index construction; measure human interaction separately.
  `v2-mapping-preview` loads a test-only fixed reference driver, but arbitrary
  source goes through the actual production client and embedded Worker.
  Warm the real modal/settings/sample cache before post-close memory comparison;
  compare 100 backend runs and 20 real production open/automatic-preview/close cycles.
- Keep CM6 completion tooltips attached to the modal container, outside the
  clipped editor shell. Use one CM6 state dependency tree for types. Runtime CM6
  remains externalized. A shared `inspectorLayout({wide:true})` variant owns
  modal width; do not override the dialogs cascade in another style module.
  Use the existing compact inspector variant for content-sized desktop height.
  CM6 `drawSelection({cursorBlinkRate:0})` supplies the visible native caret;
  its `cm-selectionBackground` uses host `--text-selection`, with text in
  `--text-normal`. CM6's default light selection palette makes dark text unreadable.
  Scoped metadata rules explicitly cover native first-child/sibling spacing and
  borders: first-child padding differs from subsequent Setting rows otherwise.
  Completion keymap precedes defaults: Tab accepts, retains focus and calls
  CM6 `startCompletion` on the updated document. `completions.ts` records each
  path's parent: exact accepted paths show only immediate children (objects,
  array indices and quoted keys); leaves end the chain. Never reoffer the
  accepted path or allow one deep branch to hide direct siblings within the
  100-option display limit. Partial prefixes keep the existing prefix matches.
  Enter
  accepts and blurs only on successful acceptance. No popup means ordinary Tab
  navigation and Enter newline. Preserve multi-line authored code.
  tooltip dismissal must precede clicking an editor covered by its suggestions.
  The native runner forces X11 on its owned Xvfb, not the user's Wayland session.
  Theme verification requires a theme manifest as well as CSS and appearance
  selection; the native suite verifies the stylesheet is actually loaded.
  Desktop settings have a fixed host sidebar: inventory narrow checks use an
  800 px window; plugin modals use 390 px. Do not hide host chrome to fake mobile.
  CDP Enter needs `text:'\\r'` on keyDown for native newline input; respect CM6's
  completion interaction delay before asserting acceptance.
