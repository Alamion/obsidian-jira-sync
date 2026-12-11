# Mapping authoring — current implementation and reuse

Use before changing mapping settings, raw issue inspection or expression testing.
This describes the current checkout, including its explicitly incomplete authoring
stage; do not deploy this incomplete preview stage as a finished replacement. Pending scope is owned by
`specs/005-mapping-authoring/concept.md` and `specs/backlog-reconciliation.md`.
Planning gates are in `specs/005-mapping-authoring/tasks.md`; inherited 001 IDs
are routed there without claiming implementation completion.
Cross-cutting contracts: [development](development.md#mapping-details).

## Growing settings areas

- Physical-device preparation reuses `tests/e2e/prepare-device-vault.mjs`,
  `tests/e2e/cdp-client.mjs` and the selected WebView transport described in
  `docs/testing/device-and-live-jira.md`. For an existing test vault, back up
  first and overlay only explicitly selected runtime/docs files; never replay
  the new-vault generator over its settings. Offline authoring inputs live in
  `tests/e2e/fixtures/mobile-authoring/`; the physical acceptance checklist is
  `docs/testing/mapping-mobile.md`. These small fixtures do not prove scale,
  preview capability, real touch, Timekeep interoperability or cold startup.
  `preview/client.ts` gates exact desktop Linux targets and the Android 16 /
  Obsidian 1.15.1 / WebView 158.0.8127.92 tuple; every allowed target must still
  initialize the real guest before preview is enabled. Other mobile tuples fail
  closed while editing/Save remain usable. Android failure copy names Android/
  WebView, not Electron. The Android branch has real-device Worker and production
  modal evidence for manual From/To/data_source, error/timeout/recursion recovery
  and no settings/note/Base writes. RU portrait/dark From/To screenshots were
  inspected. Maintainer interaction review and the broader phone matrix remain
  separate; do not infer other device/host tuples or a full mobile release gate.
  `tests/e2e/cdp-android-mapping.mjs` reuses the CDP client for exact-artifact
  From/To/error/timeout/recovery and no-write checks in an explicitly named vault.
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
  The standalone Test section has been retired; temporary tests belong to the
  existing authoring-modal scroll flow, not a restored settings section.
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

## Non-product authoring probe

Use `tests/e2e/prototype/mapping-authoring.mjs` with the existing isolated native
runner, not a second browser harness. Its dependency manifest/Yarn lock live in
`tests/e2e/prototype/mapping-authoring/`; install there, never in root settings
or a working vault. `build.mjs` emits to gitignored tmp only. The probe registers
an ephemeral `mapping-authoring-probe` plugin in the throwaway vault so
Obsidian/CM6 imports use the host's scoped require. CDP's global Node require
cannot import `obsidian`; do not solve that by bundling another host API.

```bash
yarn --cwd tests/e2e/prototype/mapping-authoring install --frozen-lockfile --ignore-scripts
node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs
yarn exec tsc -- --noEmit --skipLibCheck -p tests/e2e/prototype/mapping-authoring/tsconfig.json
E2E_DESIGN_PROBE=mapping-authoring E2E_WORKDIR="$PWD/tmp/mapping-probe-fresh" bash tests/e2e/run-isolated.sh --suite mapping-authoring
```

The probe uses native Modal/Setting, the existing inspector shell/styles, host
CM6 externals and test-only layout variants. Completion tooltips must portal to
the modal container: keeping them inside the editor's clipped shell truncates
options even when DOM/keyboard checks pass. Inspect fresh screenshots after edits.
The prototype includes separate editable Obsidian field name and optional Jira
field tag controls in the in-memory draft; metadata-only edits also guard close.
The expandable issue-data section shows the same sample as readonly CM6 JSON,
with fold gutters and a visible Find button. Its literal-search variant uses host
theme tokens and wrapping; keep the search panel at the top for narrow screens.
The prototype lacks JSON syntax colors; this is a known gap, not an accepted
removal. Production tasks T039/T040/T042 require syntax highlighting in both
themes alongside distinguishable search matches (FR-017).
CDP `Input.insertText` alone does not commit the host CM6 search query: send a
keyup before Find-next in native tests. Reset the JSON selection/scroll between
viewport captures so screenshots show the start rather than a prior match.
Build/types use one isolated CM6 dependency tree; mixing root and nested CM6
types causes nominal state/view incompatibilities. Runtime state/view remain
externalized to the host, never bundled duplicates.

Guest execution is QuickJS/WASM in a disposable Worker, with bundled authored
helpers and no host bindings; Worker alone is not the security boundary.
The experimental adapter retains raw canonical-arrow/simple-expression fixtures.
`adoption.ts` drives the production preview client/normalizer on a fixed authored
builtin/API/legacy corpus before comparing reference/guest outputs. Caller-
provided source never enters that host reference path. Apply is deliberately absent.
The template selector contains labelled fixture choices, not a real template
reader. Probe UI is not a substitute for the real production modal.
Desktop capability evidence does not establish minimum-host/physical-mobile
acceptance, full helper corpus parity or a total host-memory security guarantee.
Acceptance and approval status: `specs/005-mapping-authoring/prototype-evidence.md`.
Production planning gates live in `specs/005-mapping-authoring/tasks.md`:
T019 pure normalization precedes T016 preview adoption and T017 native acceptance.
The authoring contract §8–9 owns native parity/memory/disposal and privacy gates;
quickstart §4 owns timing. Read current evidence rather than treating passing
prototype checks as production acceptance.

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
Use the native HTML button here, not an unadorned `ExtraButtonComponent` div:
actual host verification found that the latter was not keyboard-focusable.
`noteInputs.ts` retains generation/stamp checks and separates read errors from
invalid YAML. Tests: `mappingInputs.test.ts`, `mappingNoteInputs.test.ts` and the
authoring stale→reload/native locale/theme/width captures.

Public operation guides are `docs/how_to_en.md` and `docs/how_to_ru.md`.
Their mapping inventory/editor/catalog/JSON images are captured by the isolated
production `docs-mapping` showcase; the release reference owns commands and
promotion safeguards. Do not reuse the retired inline-editor screenshot or
document whole-list Apply/Reset as current controls.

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
`src/styles/kanban/dialogs.css`, not mapping CSS. Expanded JSON's short-window
toolbar/search variant belongs to `src/styles/json-preview.css`: only the duplicate
title disappears; query/actions/status share a row and Find leaves source visible.
A floating OS keyboard can overlay the WebView without resizing it or exposing
its bounds; do not infer occlusion-free keyboard support from DOM geometry alone.
Exact-target acceptance/limitations: `specs/005-mapping-authoring/phone-final.md`.
The inspection runner retains its full-Copy failure despite the accepted limitation.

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
    Legacy whole-list Reset/Load Defaults and the validation toggle are superseded,
    not missing parity controls. Restore defaults selectively through the builtin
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
    `aria-describedby`, naming `issue`, `value` and/or `data_source`. Indexing is
    still lazy and token-cached on actual completion requests; the advisory itself
    never schedules preview, fetch or persistence. Input/source changes clear old
    advisories; a subsequent request reflects the new context. Manual full paths
    remain usable beyond the index. Native owner:
    `tests/e2e/board/v2-mapping-completion-limits.mjs`; keep the accepted Tab chain
    covered by existing `v2-mapping-authoring`.
4. **Review candidate, not full parity**: the modal tests both directions from shared,
   read-only inputs. From Jira reads the fetched sample or pasted issue JSON (`Issue
   source`); To Jira receives manual JSON or one field of a note/template resolved by
   the authored Obsidian field name from the note **frontmatter** (`Look in` was dropped:
   production `localToJiraFields` is called with frontmatter only, while body sections
   are From Jira projections, so there is no body fallback to preview).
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
     and never persist; they keep the 450 ms debounce and guest isolation. The
     redundant standalone `TestFieldMappingsComponent` and its host-thread
     evaluator are removed; all temporary expression tests live in this modal.
     Old persisted `collapsedSections.testFieldMappings` is preserved, not migrated.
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
    light/dark conflict/Discard screens. Physical mobile-back remains unverified.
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
  input; physical long-press handles still require actual-device acceptance.
  Android clipboard can reject large complete writes even while the document is
  fully inspectable. Keep the existing failure Notice and never silently truncate
  JSON or report Copy success after a rejection. Actual device evidence and the
  maintainer-accepted clipboard limitation live in the active acceptance/tasks
  notes. No JSON-to-file export exists.
- Find uses literal `SearchQuery`/native cursors across the complete document,
  including keys/values outside the viewport or inside folds. Native selection
  navigation reveals folded ancestors; found/no-match/empty states are
  distinct. Enter/Shift+Enter and previous/next buttons use the same commands.
  Search-panel buttons retain input focus to avoid native DOM-selection resets.
  Keep the native query literal-only (including text selected before Ctrl/Cmd+F);
  do not introduce a regex toggle or reinterpret user input as regex. Preserve
  the metacharacter/Unicode/selected-source unit regressions.
- Fold all applies native fold ranges at every nesting level, not only the root.
  Thus revealing one match leaves unrelated large branches folded. On older
  hosts, unfolding a root-only 1 MiB fold synchronously rendered unrelated data
  and exceeded the search latency gate. No alternate DOM tree is maintained.
- Owner-window capture scopes Ctrl/Cmd+F to inspector focus. An Obsidian `Scope`
  is pushed only while Find is open and inspector focus is active, so Escape is
  handled before the enclosing host modal scope; closing/blurring/disposal pops
  it. Outside focus is not intercepted. Destroy removes the capture listener and
  owned search-panel components. A bubbling DOM handler alone is insufficient:
  the host can close its modal before it receives Escape.
- Keep non-wrapping code lines with bounded vertical and horizontal scrolling,
  as in the previous raw pre/code renderer. On large documents, wrapped-line
  height estimation made remote search targets slow/inaccurate. Centered native
  scroll-to-match and non-wrapping lines preserve complete values without clipping.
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
  The retired `FieldMappingItem`, DOM collectors and runtime-input validator
   have no callers and are removed, as is the standalone Test section.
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
  QuickJS risk/initial verified-target policy is accepted. `policy.ts` uses a
  64 KiB guest stack (`mapping-preview-policy-v2`): 512 KiB allowed host-stack
  exhaustion before a guest error on the verified desktop. Preserve direct and
  mutual-recursion/native-next-Test and constrained-host-stack regressions.
  Do not skip runtime/context disposal, remove `with(context)` or add a deny-list
  to hide a cleanup failure. Serializer cycle tracking remains a Set; WeakSet
   was not the fix. Unavailable explains preview limits, retains editing/Save,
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
  source changes. The release still has only main/manifest/styles assets.
  Runtime preview dependencies are pinned to 0.32.0. Availability is restricted
   to desktop Linux / Obsidian 1.12.7 or 1.15.1 / Electron 39.8.3,
   exact targets only, not mobile/minimum-host.
- Existing regression owners:
  `tests/__tests__/kanban/compiledMappings.test.ts`,
  `tests/__tests__/kanban/userMappings.test.ts`,
  `tests/__tests__/kanban/propertyOwnership.test.ts`,
  `tests/__tests__/file_operations/jiraNoteProjection.test.ts`,
  `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`,
  `tests/e2e/builtin-mapping-provenance.test.mjs`.
- Current owner checks: `tests/__tests__/settings/{mappingSample,mappingAuthoring,mappingPreview}.test.ts`,
  `tests/__tests__/tools/convertFunctionString.test.ts`. Native
    `mappingRecords.test.ts` checks persistence/snapshot races and unknown metadata.
    `mappingInputs.test.ts` checks delayed note notifications and runtime value-type
    parity; `mappingTemporaryTests.test.ts` drives actual row editors with deferred
    clients through edits, invalid/empty inputs and disposal races.
   `v2-mapping-authoring` checks automatic fetch/completion/preview, both directions,
   explicit Save/readback/retry/delete, shared session, privacy and timing.
   Human SC-001/device approval remain unverified; actual index-build timing is
   included in its timing report.
  `v2-mapping-preview` loads a test-only fixed reference driver, but arbitrary
  source goes through the actual production client and embedded Worker.
  Warm the real modal/settings/sample cache before post-close memory comparison;
   compare 100 backend runs and 20 real production open/automatic-preview/close cycles.
- Root CM6 dev state is resolved consistently across the dependency tree;
  prototype tsconfig routes CM6 types to its own singleton tree. Runtime CM6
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
- Prototype approval, preview adoption and production acceptance remain separate
   gates. Evidence/decision: `specs/005-mapping-authoring/preview-adoption.md`.
