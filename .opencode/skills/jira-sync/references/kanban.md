# Kanban/Bases: current implementation and reuse map

## Entry points and safety

### Testing branch and distribution audit (2026-11-26)

- Maintainer authorizes committing accepted Kanban work and pushing `testing` only,
  not `master`, tags or releases. `origin/testing` is an ancestor of the feature
  branch; use a fast-forward integration, never force-push.
- `.github/workflows/release.yml` is the only workflow: tag pushes build on Node 20
  and create a **draft** with `main.js`, `manifest.json`, `styles.css`. Branch pushes
  do not run CI. Existing successful release runs are not Kanban test evidence.
- No test/lint jobs, explicit token permissions or explicit Yarn setup are present;
  actions use v3. Dependencies currently require at least Node 20.19/22.13
  (Node 22 is appropriate for the CDP harness). Audit only; workflow unchanged.
- Obsidian's directory maps `jira-sync` to `alamion/obsidian-jira-sync`.
  Its documented installation uses the default-branch manifest version and matching
  release tag/assets, not `testing` source commits. Keep that manifest unchanged
  until stable publication is authorized.
- Draft releases are visible only with repository push access, not to external
  testers. For external distribution use a manually shared artifact archive or,
  with separate publication approval, a prerelease/BRAT. Never assume a prerelease
  alone guarantees exclusion from every updater; keep default-branch version stable.
- Working-vault installation is authorized for `r-vision`, but only while Obsidian
  is closed. Back up existing artifacts/settings privately, preserve its `data.json`
  and notes/Base files; do not copy dev settings, credentials or pending journals.
  Installed accepted candidate from `testing` commit `164a8b8` after maintainer
  closed Obsidian: only `main.js` changed, SHA-256 `588cf4513cfa45ec4ebff502795bef52c148106a46d6b905e5c8dbf250044dea`.
  Settings, enabled-plugin list and 385 Markdown/Base files were byte-identical
  before/after. Private backup: `~/.cache/obsidian-jira-sync/r-vision-before-testing-164a8b8-cvyXMx`.
  Installation record: `tmp/kanban-v2/direct-jira-choice-20261126/r-vision-installation.json`.
  Real-workflow acceptance awaits maintainer startup and the requested 1–2 week trial;
  no production UI automation or live Jira mutations were performed for installation.
- Sources: [Obsidian submission and installation](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Releasing/Submit%20your%20plugin.md),
  [official beta guidance](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Releasing/Beta-testing%20plugins.md),
  [GitHub draft visibility](https://docs.github.com/en/rest/releases/releases#list-releases).

### Metadata hints and transition screens (2026-11-26; installed, maintainer accepted)

- Maintainer confirmed the three-minute grouped cache and, after the direct-choice
  correction, confirmed the physical-drop action chooser works in PC dev. Acceptance
  applies to this desktop nightly; it does not authorize publication or imply mobile acceptance.

- Direct-choice correction is installed: `V2BoardSurface.openJiraMove` passes an
  exact dropped column through `KanbanMoveModal.initial`. Once multiple permitted
  actions are known, the existing `chooseAction` renderer opens immediately, without
  the redundant one-column Done step. Full-menu target descriptions name all actions.
  A singleton is not auto-submitted by this UI preset; stale action/cancel guards
  remain unchanged. This correction does not change accepted cache TTL/grouping,
  routing, Base values, Jira workflow or note data.

- Current shared metadata contract: **180-second TTL** after successful response.
  `fetchStatusHints` catalogs only definitions by account/project/type/source status;
  concurrent different issues coalesce expanded metadata. Each issue supplies its own
  status and available action IDs; known definitions use lightweight transitions
  without `transitions.fields`. Unknown/changed actions fall back to full metadata.
  Never share task values/permissions. Explicit selection/dispatch read full metadata
  and the selected issue's screen values. Prefill supported values, send only user
  edits, and validate untouched required fields against fresh readback.
- Current v3 board verified in a read-only native copy: first view has the action name
  added as a represented status value, but transition 51 and 41 both target Done/10004.
  In the full menu choose Done, then its action; after a physical drop, both actions
  now appear directly. Verified for KBSMOKE-3/4; form
  prefilled the former's existing text and left the latter empty. Do not modify the
  user's Base/note data merely to expose an action; redundant represented value remains.

- Reopened caching correction is installed: the previous version forced fresh modal
  reads and cached only transition offers, not the accompanying issue GET.
  `src/api/issues.ts:fetchStatusHints` now caches the complete status/type/offer bundle.
  Local guards run on every access. Opening/reopening and cancelled drag use cached
  hints; `KanbanMoveModal` explicit action selection and dispatch request fresh reads.
  Native counts prove zero additional Jira GETs for reopen/cancel and cancelled drag
  within TTL. Scoped transition/field attempts invalidate only that issue's facts.

- Reuse decision: extend `src/kanban/creation/createMetadata.ts` for session-only
  metadata caching, `src/kanban/moves/statusRouting.ts` and `src/kanban/moveService.ts`
  for scoped transition fields, and `src/modals/kanbanMove.ts` with native `Setting`
  rows/`inspectorLayout`. Reuse `createFields.ts` validation/encoding; no second
  mutation transport or recovery journal.
- `src/kanban/metadataCache.ts`: plugin-owned session-only cache, 128 resources,
  in-flight coalescing, cloned results, context/credential guards before/after awaits,
  error eviction and unload disposal. Creation, shared definitions and per-issue facts
  use the same 180-second TTL. Out-of-band workflow changes can leave
  drag hints stale until expiry/new gesture; explicit action selection forces freshness.
- `src/kanban/transitionFields.ts`: conservative canonical screen adapter and payload
  validator. Built-in custom text/URL/textarea/number/date/datetime/enumerated fields
  and Resolution/Priority are supported. Unsupported required inputs remain blocked
  with Open in Jira; unsupported optional inputs are omitted. Existing supported
  values are issue-specific prefills, not inferred defaults; no explicit clearing,
  users/cascading/third-party widgets.
- `MoveService` dispatch always reads fresh issue/transitions and compares normalized
  screen metadata with the reviewed form before its existing durable one-shot journal.
  Transition and fields share one POST; canonical status readback updates only status
  in the note. Do not journal/log form values or replay an uncertain submission.
  Creation submission bypasses cached fields; mutation attempts invalidate only the
  affected issue facts, not shared metadata. Legacy standalone status commands are not extended.
- Current verification: complete-cache/native Server/Cloud prefill/forms 10/10 on both
  1.15.1/Minimal and 1.10.3/default; legacy move/recovery 16/16 on the same bundle.
  Additional 1/1 native direct-choice/menu-label regression plus actual current-board
  physical drops on a read-only live copy. Offline 904/904, build/scoped lint pass.
  Fresh EN-dark desktop/RU-light narrow
  screenshots personally inspected; creation's unchanged code retains previous evidence.
- Live Cloud: KBSMOKE-only transition 51, “Done with required test field”, uses screen
  10038 with existing customfield_10046 and Resolution. All original transitions/rules/
  statuses preserved. Real isolated Obsidian completed KBSMOKE-7 with both fields and
  canonical Done readback, no custom note properties/pending record. Workflow validator
  requires text, but Cloud metadata reports `required: false`; only Resolution is
  explicitly required. Never infer admin-only validator rules for ordinary users.
- Installed only `main.js` into closed PC dev with maintainer authorization.
  Settings and all 57 Markdown/Base files remained byte-identical. Live changes are
  limited to the documented KBSMOKE test transition/screen/issue. No publication or
  latest-feature Android/iOS verification.
  Evidence, supported limits and next acceptance point:
  `docs/testing/kanban-direct-jira-choice-20261126.md`; shared metadata:
  `docs/testing/kanban-shared-metadata-20261126.md`; earlier cache correction:
  `docs/testing/kanban-cache-followup-20261126.md`; original increment history:
  `docs/testing/kanban-transition-fields-20261126.md`.

- Active maintainer follow-up: ordering, activity modal, responsive
  move persistence, content-height columns and local/Jira card creation with separate templates.
  Reuse decisions and contracts: `specs/001-kanban-board/review-followup-20261120.md`.
  Current usability correction/acceptance: `specs/001-kanban-board/usability-review-20261120.md`.
  Newer interaction/defaults correction and reopened maintainer acceptance:
  `specs/001-kanban-board/interaction-review-20261124.md`.
  Existing create commands are not complete dynamic forms and use active-account state; do not
  call them unchanged from an async board dialog. The new unknown-key journal is separate from keyed move recovery.
  Jira creation policy: initial status only; no automatic post-create transitions.
  `src/kanban/moves/manualOrder.ts` is the tested pure rank-edit foundation (12 unit cases);
  it is connected to card-body drag and note-menu rank actions through `ViewPlacementQueueV2`.

### Current follow-up owners (verified increment; dev activation pending)

- `src/kanban/moves/viewPlacementQueue.ts`: immediate own placement projection, coalesced/
  serialized raw-origin saves, cross-instance lease and explicit uncertainty barrier. Only its
  acknowledged placement-only raws may reconcile an older captured intent. Idle historical raws
  confer no ownership. Preserve original CAS values and original request-context object references.
- `src/kanban/boardDrag.ts`: same-column ranking has no Jira preflight; cross-column preflight is
  lazy. Restore provisional DOM before guarded rank/move callbacks. Target hints overlay headers
  and must not shift cards while sorting. Menu up/down/top/bottom and reset reuse manualOrder.
  Ordinary cross-column eligibility uses exact current note/source and projected configured
  columns, not `waitForIdle`; Jira and property mutations retain their original waits/guards.
  `tests/e2e/board/v2-us3.mjs` holds disk acknowledgement while exercising two physical
  cross-column ordinary gestures, each projecting under 250ms, with zero note/Jira writes.
  The V2 target resolver is shared by hover and release: expanded column header/body/footer,
  cards (including targets with links), and the horizontal lane below short columns to the
  visible board bottom. Gaps, collapsed columns, overlays and outside/off-viewport release
  cancel rather than reusing Sortable's last destination. Cross-column Sortable reparenting
  is disabled; its floating ghost remains, while `is-drag-target` marks the actual target
  without resizing columns. The reopened maintainer correction below supersedes the
  original same-column Sortable placeholder behavior.
  Header hint space is permanently reserved, never added only during a drag.
- `src/kanban/boardActivity.ts`, `src/kanban/BoardActivityModal.ts`: separate bounded 500-event
  `kanban-activity.json`, severity/action/outcome/time/search filters and eight-event pages. Exact-note
  opening requires path/ctime. Only normalized reasons are retained, not exception/API/form bodies.
  `KanbanRuntime` owns disposal. V2 legacy notice stream is hidden; live pending/outdated and create
  records remain visible with GET-only pending Refresh, separate local-unconfirmed feedback and
  diagnostics. Activity failure must never turn a successful operation into failure.
- Real-host pitfall: adapter `rename` is not replace-over-existing publication, and adapter
  `process` can leave truncated JSON on abrupt desktop restart. Filesystem history now stages
  a complete sibling temporary file and uses Node atomic rename after raw comparison.
  Non-filesystem adapters retain guarded `DataAdapter.process` fallback. Preserve malformed/
  future/externally edited files and serialize reload readers/writers through the existing lease.
- `src/kanban/config/creationSettings.ts`, `src/kanban/settings/CreationSettingsEditor.ts`:
  optional `creation` on global defaults and saved views, separate from presentation.
  Inheritance is view override → Kanban global override → main plugin `global.templatePath`
  / `global.issuesFolder`. Each setting inherits/resets independently; explicit blank means blank
  template/vault root. Built-in folder follows `settings.global.issuesFolder`, falling back
  to the plugin's existing global default; do not silently replace it with a Base source folder.
  Source constraints must still admit the configured destination. Reuse native Setting,
  CollapsibleSection, `TemplateSuggest` and `FolderSuggest`.
- `src/kanban/creation/localCard.ts`, `src/kanban/creation/LocalCardModal.ts`: ordinary/local
  creation. Reuse `sourceAllowsNotePath`, `sourceCreationFolder`, `noteActionPath`, `localNoteCopy`
  and property ownership; unsupported filters fail before creation. Folder/Markdown conjunctions
  are supported, not arbitrary formula/OR filters. Existing notes are never overwritten. Local
  mode requires a reservation; aggregate initialization uses its first configured value.
  The modal asks only for a name; folder/template come from independently inherited settings.
  Both creation paths reuse `src/tools/filesUtils.ts:ensureVaultFolder` to create missing
  directories before note/remote creation, never overwrite file collisions, and recheck origin/
  settings after awaiting. The Jira modal has no destination-folder input or submission argument.
  Jira mode uses board placement,
  never Jira calls or synthetic status. Template summary/description markers are allowed only by
  the creation caller; duplicate-note safety still rejects markers by default.
  Creation now also permits the main template's comments marker. The normalized real
  template fixture is `tests/fixtures/kanban/main-creation-template.md` (empty tracker,
  description block and comments section). Keep this in creation tests: earlier simplified
  templates missed a real failure. Unsafe template errors are
  `creation-template-unsupported`, not an unexplained generic operation error.
- Jira preflight treats filename/source checks separately from folder creation. A
  Summary-derived filename keeps internal dots (e.g. `Release 1.2.md`); an invalid
  explicit filename reports the existing Markdown-name validation message, with
  no Jira POST, pending record, or frozen form.
  `boardJiraCreation.renderTemplate` preflights the same rendering before any POST; a
  missing/invalid template or existing note path must leave fields editable and no journal.
- V2 columns fit contents, cap at the host viewport and scroll only their card bodies. An Add a
  card footer stays outside body scrolling and disappears when collapsed. Local creation is compact.
- `src/kanban/creation/createMetadata.ts`, `src/kanban/creation/createFields.ts`,
  `src/kanban/creation/JiraCardModal.ts`: explicitly scoped
  Server/Cloud metadata, complete field pagination, required/optional field search, canonical
  options/user identities and API-specific text conversion. Unsupported required fields block
  submit, unsupported optional fields are explained. No active-account async fallbacks.
  Reporter is Jira-managed: omit it from form/payload even when metadata marks it required;
  reject attempted explicit reporter overrides. Do not confuse Reporter with editable Assignee
  or other user fields, which retain their scoped lookup and API-specific identities.
  Native first/last-row padding is explicitly overridden for creation forms (12px top/bottom),
  including scope selectors, final Priority and the single local-name row.
- `src/kanban/creation/creationJournal.ts`, `src/kanban/creation/createService.ts`,
  `src/kanban/creation/boardJiraCreation.ts`:
  `pendingKanbanCreation` is a distinct versioned unknown-key journal. Verify durability before
  the one POST; keep key then exact note stamp before binding. Lost/partial outcomes retain records
  and block fresh creation on that board; no replay, rollback or remote deletion. Initial-status
  mismatch is an actual partial creation, never repaired by a transition.
  Journal writes/reload hydration share a vault-adapter lease; disposed-owner settings writes are
  rejected. All settings serialization waits for journal hydration and blocks on uncertain journal
  persistence so a later unrelated setting cannot erase a possibly durable create record.
  Definite HTTP rejections may clear their pre-send record; transport/5xx/ambiguous outcomes may not.
  Known-key local failures preserve their normalized cause through create/recover. A partial
  result offers same-dialog recovery rather than keeping a frozen creation form; the POST
  button remains unavailable while scope selection and local recovery remain usable.
  Desktop Open in Jira dispatches through Electron's external opener after revalidating
  the captured account; failures use Notice, and account changes never redirect to a new host.
  Explicit lost-key recovery requires the user's association confirmation, GET-only canonical
  project/type/status checks and the current saved source/policy. Existing local notes require the
  recorded creation stamp and matching key/link; no overwrite or inferred replacement identity.
- `jira.creationInitialStatuses` preserves legacy reviewed policies; new scopes require no manual
  initial-status configuration. Cloud discovery resolves the project/type workflow and unique
  initial transition; inaccessible/unsupported/ambiguous metadata means unknown, not list-order
  inference. The form explains that Jira selects status, and canonical GET assigns the actual
  configured status column even when creation began elsewhere. Status bindings are not a
  prerequisite for creation. Known initiality is a readback guard, never a status override.
  No automatic transition follows creation. A separate note name is optional and otherwise
  derives from Summary through the existing filename sanitizer.
  Missing canonical status or unrepresentable local status retains partial-creation recovery.
  Policy staleness is detected by canonical post-create readback, not repaired with a transition.
- `src/api/base.ts:postScopedIssueCreation` alone retains a successful POST body to obtain the
  new key; ordinary scoped moves/updates still discard mutation bodies and rely on canonical GET.
- Previous increment verification (not acceptance of the newer usability correction):
  **841/841** offline units, TypeScript/scoped ESLint and **60/60** broad
  Obsidian 1.10.3 native assertions. Fresh EN dark/RU light normal/narrow/short screenshots were
  personally inspected after the last UI edit. Evidence: `docs/testing/kanban-v2-followup.md` and
  `tmp/kanban-v2/followup-evidence/`. Real Server/Cloud native forms separately created
  TEAMTEST-13 / KBSMOKE-6 in initial status with exactly two POSTs and zero transitions.
  No final-bundle dev activation, commit, version bump or release is implied.
  The guarded Console updater also passed an actual isolated-host hot reload with byte-identical
  settings; its smoke vault is distinct from the user's dev vault.

### 2026-11-20 usability correction acceptance (historical)

- That increment: **846/846** units, TypeScript/scoped ESLint, **28/28** actual-host assertions,
  then **9/9** final Jira/onboarding repeat. Fresh EN-dark/RU-light normal/narrow/short forms and
  history were personally inspected. Evidence and exact boundaries:
  `docs/testing/kanban-v2-usability.md`, `tmp/kanban-v2/usability-evidence/`.
- `tests/e2e/board/v2-onboarding.mjs` verifies blank account settings → native plugin settings →
  empty native Table Base → Kanban picker → one board settings Apply → first name-only ordinary
  card/move → first Summary-only Jira creation. No plugin board JSON, policy, status binding or
  issue binding is seeded. This is real Obsidian with mock Jira, not a new live-Jira creation.
- A ready staged dev package does not mean the working vault loaded it. Check installed hashes/
  updater state before reporting activation; no version bump or commit belongs to this increment.

### 2026-11-24 interaction/defaults correction

- **852/852** offline tests, TypeScript/scoped ESLint and **30/30** actual Obsidian 1.10.3
  assertions. Physical hover/drop tests cover header/footer, 1px-inset edges, below short columns,
  another column's Jira title, gaps, collapsed columns and outside-board cancellation.
- Fresh final EN-dark/RU-light normal/narrow/short screenshots were personally inspected,
  including final Priority scrolled to the footer and both sides of the local-name input.
- Actual isolated-host Server form created **TEAMTEST-14 / To Do** with one POST/no transitions;
  canonical GET confirmed Reporter equals creator, and the missing inherited folder was created.
- Current acceptance/limitations: `docs/testing/kanban-v2-interaction-defaults.md`.
  Retained normalized evidence: `tmp/kanban-v2/interaction-evidence-20261124/`.
- The guarded new-package updater passed actual isolated hot reload with byte-identical
  settings. A working-vault activation remains a separate action; check hashes/state.

### Reopened maintainer correction (2026-11-24; installed, working runtime review pending)

- Maintainer rejected the preceding interaction increment. After the checks below, the user
  authorized dev installation and confirmed its window was closed because hot-reload is enabled.
  Candidate state is now `installed-awaiting-runtime / runtimeVerified: false`; the preceding
  package is `superseded`. Do not reset/reapply the previous updater.
- `creation/localCard.ts:creationSourceProblem` distinguishes an incompatible folder from
  unsupported native filters. `LocalCardModal` and `JiraCardModal` show the effective folder
  read-only and block before creation. Keep inheritance and Base filters unchanged.
  The dev review Base uses `Kanban Dev Review 2026-11-20/Cards`, whereas the global Issues
  folder is `Jira Issues`; this is a real source conflict, not a missing inherited default.
- Native app package 1.15.1 has modal first/last-row CSS with specificity 0,5,0, which beat
  the previous 0,4,0 rule. `cardLayoutStyles` now uses creation-scoped 0,6,0 edge selectors,
  physical padding and no form/list dividers. Jira destination text scrolls with fields
  rather than reducing the short viewport's field region. Activity filter/footer rows
  also need their scoped native-cascade override to retain the intended compact layout.
- `BoardDrag` keeps all V2 provisional card geometry stable, including same-column drags.
  Sortable still owns activation and the floating ghost; the existing target resolver owns
  a body-mounted, inert insertion line and the exact before/after release anchor. It removes
  the line on cancel/end/destroy and updates it on internal scroll.
- `moves/manualOrder.ts:placeOrdinaryCardV2` publishes ordinary column assignment and
  destination rank in one placement-queue edit. It removes that source's stale ranks in other
  columns and defaults non-positional menu moves to append, not old-rank reuse.
  `V2BoardSurface.performLocalMove` validates captured exact source and target siblings.
  Same-column ranking supports Jira/ordinary siblings without note/Jira writes.
- Precise **cross-column** insertion is currently for ordinary Jira-mode cards only:
  `position.crossColumn` explicitly gates its preview. Jira transitions and local-property
  moves retain their existing guarded dispatch; do not advertise a rank that they cannot yet
  persist. Fallback destinations and physical mobile/minimum-host acceptance remain separate.
- Native runner supports `E2E_THEME_CSS` (copy only theme CSS) and `E2E_APP_ASAR`
  (copy only `obsidian-x.y.z.asar` into the fresh profile). No user profile/settings copy.
  Version checks must use Electron's read-only `version` IPC, as the host does: the user agent
  reports the installer version, not an app-only update. Keep both in the report.
- Current source checkpoint: **862/862** offline units, TypeScript/scoped ESLint and
  **32/32** native checks plus a **16/16** final drag/Jira repeat on app **1.15.1 / Minimal**,
  and **33/33** final compatibility checks on **1.10.3 / default theme**. Fresh
  EN-dark/RU-light normal/narrow/short forms, insertion and history screenshots were inspected.
  Evidence/limits: `docs/testing/kanban-v2-maintainer-corrections.md`; separate candidate
  bundle and normalized reports: `tmp/kanban-v2/maintainer-corrections-20261124/`.
  Candidate `main.js` is installed with verified hashes, private backups and unchanged settings;
  user startup, working-runtime verification and maintainer acceptance remain pending. Do not substitute
  previous 1.10.3 screenshots or the installed bundle for this increment's acceptance.

### Global settings / stale destination rank correction (current source, review pending)

- User clarified through read-only runtime inspection that the unsupported creation dialog
  was on 01/02, whose source is an OR of exact existing file paths, not on folder-based 03.
  A correct destination cannot admit a new note into a fixed existing-file list. Keep those
  filters unchanged and explain the source limitation; do not silently expand it.
- `positionCardV2` reconciles verified visible siblings' obsolete ranks in other columns.
  Schema uniqueness is per grouping property, not per column: Jira regrouping can leave an
  old rank elsewhere, and ordinary insertion must not duplicate that sibling's path.
  Preserve hidden/out-of-scope ranks and all exact-note/source/CAS checks.
- Ordered child lists are part of `V2BoardSurface`'s rendered structure signature,
  not just the root lists and counts. Nested rank edits already saved via
  `positionCardV2`; omitting child order made the persisted change invisible.
- In nested mode, the native note menu can separate one resolved child or a
  parent's visible immediate children, then restore nesting. `separatedSubtasks`
  is sparse view-local data stored through `ViewPlacementQueueV2` with exact
  current endpoints. `boardModel.ts` suppresses presentation of the matched edge
  after resolving actual relations; the separate child stays in its own status
  column and retains its parent indicator and its own nested descendants.
  Missing/hidden/ambiguous parents and replaced endpoints do not get a new
  relation. Whole-board flat mode takes precedence. There are no note or Jira writes.
  Native `v2-hierarchy` exercises drag, one/all visible immediate children, restart
  and preserved prior order; after restart wait for `saveHost.readOrigin()` before
  opening the edit menu. Evidence: `tmp/kanban-v2/hierarchy-followup-20261125/`.
- Global settings owner: `src/settings/components/KanbanSettingsComponent.ts`, with existing
  `KanbanDefaultsStore` and plugin serialization. Appearance/creation changes autosave
  individual keys into the latest confirmed snapshot. Never serialize a live card-layout
  draft with an unrelated width/folder change. Pending writes survive the settings UI closing.
- `SettingsEditor.commitLayout` isolates a global card-layout draft; Apply/Discard live only
  in that section. Apply patches layout alone and rejects a concurrently changed saved layout.
  Discard rebuilds only the layout editor and disposes its prior owner; it does not undo
  autosaved appearance/creation. Per-board settings still use one guarded configuration draft.
- `CreationSettingsEditor.onChange` reports valid edits and resets. All product callers pass
  the main template fallback; creation lifetime guards also compare `global.templatePath`.
  Blank overrides remain intentional. Reuse native TemplateSuggest/FolderSuggest.
- RU narrow settings need full-width native Setting labels/descriptions for the title-property
  and creation rows. `CardLayoutEditor`/`CreationSettingsEditor` mark those rows; their shared
  rules in `cardLayoutStyles` stack labels above wrapping controls. Do not solve ellipsis by
  shortening meaningful labels or adding a second form implementation.
- Global layout Apply/Discard reuse a native Setting marked `.jira-kanban-layout-actions`.
  Its theme-token external top margin separates the themed action panel from Add field;
  native `v2-us7` checks the gap at normal and narrow widths. Control padding alone does
  not separate the panel background.
  Spacing correction verified 7/7 on 1.15.1 / Minimal and 1.10.3 / default with fresh
  personally inspected screenshots, then installed with explicit closed-dev approval.
- The shared `CardLayoutEditor` title wrapper (`.jira-kanban-layout-title`) owns
  the theme-token gap before the first Row; this is separate from the global
  footer gap. `v2-us7` measures both settings scopes and captures dark/760px light
  evidence. Verified 7/7 on 1.15.1 and 1.10.3; newer spacing candidate not deployed.
  Evidence: `tmp/kanban-v2/pre-release-layout-review-20261125/`.
- Dev review vault sources were explicitly migrated to `Cards/Server` and `Cards/Cloud`
  for 01/02 (including per-view creation folder); 03 still includes recursive `Cards`.
  Eight existing cards moved with contents/birthtime/mtime preserved, bindings/ranks and
  workspace paths remapped; settings stayed byte-identical. This is review-vault setup,
  not automatic plugin filter migration. New card creation still requires a matching
  supported source; never silently broaden arbitrary user Base filters. Runtime review
  of this migration remains pending; see the 20261124 interaction checkpoint.

### Startup diagnostics and latest creation softlock

- Maintainer reported TEAMTEST-15 in `created` state without a local note. A read-only
  canonical GET confirmed the key/project/type and To Do; no POST, journal deletion or
  working-vault repair has been performed by the agent for this reopened issue.
- `tests/e2e/board/v2-startup.mjs` profiles native loadSettings and plugin enable with
  the dev-shaped five mappings. Optional `E2E_PROFILE_PLUGINS` copies only other enabled
  plugin artifacts into the isolated vault (not their settings); `E2E_PROFILE_REVIEW`
  additionally copies review notes/templates/layout and physically restarts that isolated
  host. These are diagnostic comparisons, not proof of working-vault startup performance.
- `tests/e2e/enable-plugins.mjs` waits for core layout and, in trusted vaults, waits for
  plugin loading instead of forcing a renderer reload. The former artificial reload
  distorted restart wall times. Physical restart wall time also includes process shutdown
  and launch; do not present it as plugin onload time or a user startup fix.
  Before reload/restart, `helpers.mjs` cancels the core plugin-enablement debouncer,
  awaits `plugins.saveConfig()` and checks `.obsidian/community-plugins.json` readback.
  Debouncer `.run()` does not await that async writer. Without settling it, an
  abrupt fixture restart could truncate core preferences and falsely disable the plugin.
  Do not replace this with blind config rewriting, sleeps, or flushing safety journals.
- Latest full offline suite: 872 tests (71 files, four workers; no relaxed timeouts).
  Broad native creation/recovery, two-account source, settings/history/drag checks passed
  47/47 on 1.15.1 Minimal and 41/41 on 1.10.3 default. Final recovery-layout refinement
  has its own affected repeat; final evidence belongs in the 20261124 interaction checkpoint.
- Recovery action rows use `.jira-kanban-creation-recovery-actions` on the existing native
  Setting, with wrapping controls/buttons in `cardLayoutStyles`. Check the inspector
  list's actual scroll width, not only modal/root width: the latter missed a clipped
  secondary action in RU narrow. Recovery copy describes local repair without raw UUIDs
  or POST terminology.
- Actual dev startup was then profiled with explicit authorization: plugins finished in
  about 2s, but `vault.load` spent ~19.3s recursively watching source/dependency trees in
  `.obsidian`. Moving the three approved source checkouts outside the vault reduced this
  stage to ~0.097s and total readiness from ~21.7s to ~2.3s, with all ten plugins loaded.
  This was a working-vault measurement, not a synthetic onload-time inference.
- Current source/session root:
  `/home/JRCD/apps/public_projects/WebstormProjects/obsidian-jira-sync`.
  Actual installed target remains
  `/home/JRCD/apps/obsidian/dev/.obsidian/plugins/jira-sync`.
  Do not run historical `../jira-sync` deployment scripts from this relocated workspace.
  Other approved moved dev checkouts (`obsidian-kanban-dev-vault`,
  `obsidian-kanban-timekeep-dev-vault`) have symlinks at their old plugin paths; this
  repository has no old-path symlink. HEAD, dirty state and installed artifacts survived.
- `yarn check:vault-layout <vault-path>` is a read-only development guard mirroring
  Obsidian's real-directory-only hidden traversal. Default budget is 250 directories;
  dev now has 35. Its unit regressions cover a dependency tree inside plugins, moving it
  out, and a plugin symlink that must not be followed. Optional startup profiling runs this
  guard against its source vault too. The checker is not part of plugin startup.
- Final affected creation/recovery/source repeat: **12/12 on each host** after the last
  UI edit and the core fixture-readiness correction. Fresh normal EN dark / narrow RU
  light screenshots personally inspected on both. Candidate/evidence:
  `tmp/kanban-v2/startup-creation-review-20261124/`; final main
  `f15f8a396bc5d5981467d8cd6e3a9140fc6daaa34556c8e1796096759e9e2c95`.
  Startup relocation is applied. The final creation bundle was subsequently installed
  with explicit authorization, and actual native GET-only recovery finished TEAMTEST-15:
  `Cards/Server/sasdasd.md`, exact original view/connection binding, persisted journal
  empty. Reopening the same creation scope shows editable Summary/Create with no pending
  recovery. No new remote issue POST; working-runtime verification is complete, with
  maintainer follow-up still available. See the interaction checkpoint for backup/evidence.
- Live settings verification must never deep-assert or log full settings objects: failure
  messages can expose credentials. Compare hashes at installation and sanitized changed
  paths after runtime operations. Runtime-derived mapping cache normalization is distinct
  from authoritative mapping strings; do not restore whole pre-recovery settings after
  successful completion and reintroduce a finished journal.
- Feedback owner is native Obsidian `Notice`, as required by `AGENTS.md`. Temporary save/
  create/move/note-action results are not board/settings/dialog text. Keep inline field
  validation and durable pending/unconfirmed recovery with its actions; do not toast away
  those barriers. Global layout success must appear outside the settings section as a toast.
- User-facing strings avoid V2/display-only/implementation explanations. Testing and current
  review checkpoint are maintained in `specs/001-kanban-board/interaction-review-20261124.md`.
  Evidence/limits: `docs/testing/kanban-v2-settings-backlog-review.md`.
  Latest settings/template/rank correction: 864 offline tests; final affected native
  settings/creation checks 14/14 on both 1.15.1 / Minimal and 1.10.3 / default, with
  personally inspected fresh RU narrow and EN dark screenshots. Final candidate was
  installed into dev after explicit authorization and confirmation dev was closed;
  working-runtime/maintainer acceptance remains pending. Future installation still
  requires explicit authorization.

### Whole-card drag and ordinary moves (bounded desktop increment)

- Reuse `BoardDrag`, `cardRenderer`, `MoveCoordinatorV2`, the existing local-property worker,
  `cardPlacement[property].ordinaryColumns`, and `saveBoardDraftV2` rather than introducing a
  second drag implementation or treating unbound notes as Jira issues.
- Requested interaction: V2 card body initiates drag; the note title is an internal link, and
  buttons/links keep their own activation. Drops over top-level cards target their column,
  never establish a parent/child relationship. DOM restoration precedes guarded dispatch.
- Ordinary notes in Jira mode need view-local placement only (no note/Jira writes); independent
  property changes remain explicit local mode with a reserved property. Broken bindings do not
  downgrade. Configured-column ordinary placement is implemented; fallback destinations,
  cross-column rank insertion and physical-mobile/minimum-host acceptance remain open.
- Verified pitfalls found during review: `flushCollapse` must refresh movement eligibility after
  clearing `collapseSaving`; otherwise native save updates can leave every card disabled and no
  Sortable adapter installed. A fast drop must wait for the captured preflight's scoped busy/pin
  slot to release before fresh validation, and use the pointer's actual column when Sortable's
  dragover throttle still reports the old parent. Never solve either race by recapturing intent.
- Evidence: `docs/testing/kanban-v2-whole-card-drag.md`, 765 offline units and 50/50 isolated
  Obsidian 1.10.3 native assertions plus a final 10/10 repeat. Fresh EN dark/RU light narrow
  screenshots were personally inspected. Actual dev-host/Jira review of the updated bundle remains
  a separate maintainer step; the previous real-stand fixtures do not prove this new build.

- `src/kanban/registerKanbanView.ts` / `src/kanban/JiraKanbanView.ts`: capability-checked native
  Bases view registration and live query/Values adapter. No create-board wizard is registered.
- `src/kanban/V2BoardSurface.ts`: current V2 composition, toolbar, columns, search, owned note
  actions, diagnostic projection and native-result invalidation.
- `src/kanban/boardModel.ts` / `src/kanban/cardLayout.ts`: pure membership/hidden/nesting and
  title/row/field projection. Native filters remain authoritative; never expand the source.
- `src/kanban/config/boardCodec.ts`: strict V2 config and opaque-version preservation.
  `src/kanban/config/jiraMembership.ts` requires confirmed path/creation stamp/key/connection identity.
  Ordinary Jira-looking keys/links/sole accounts grant no authority.
- `src/kanban/kanbanRuntime.ts`: unique persisted raw origins, source pins and plugin-wide state.
  `src/kanban/moves/propertyOwnership.ts`: property leases, reserve/release and mapping/sync guards.
  Never bypass these from UI callbacks.
- **Confirmed Jira-bound V2 notes use the captured coordinator/service path** through their
  native note menu or card body on supported desktop hosts. Never dispatch directly from renderer callbacks.
  Genuine ordinary notes use the separate view-local placement path described above.
  Precise cross-column Jira/local-property placement,
  arbitrary/global reservation management, full migration UI and timer writes are not shipped.
  Ordinary configured-column insertion is described in the reopened correction above.
  Do not infer completion from an existing file, mock test or old task checkbox.

## UI reuse owners

| Need                                             | Existing implementation to extend                                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Global and per-view presentation forms           | `src/kanban/settings/SettingsEditor.ts`, `src/kanban/config/settingsDraft.ts`                                                 |
| Column/value rows, appearance and widths         | `src/kanban/settings/ColumnEditor.ts`, `src/kanban/settings/ColumnAppearanceEditor.ts`, `src/kanban/settings/widthControl.ts` |
| Configurable card rows/cells and preview         | `src/kanban/settings/CardLayoutEditor.ts`, `src/kanban/cardLayout.ts`                                                         |
| Grips, insertion gaps and keyboard reorder       | `src/kanban/settings/editorDrag.ts`                                                                                           |
| Sections and native controls                     | `src/settings/CollapsibleSection.ts`, Obsidian `Setting`, `Modal`, `Menu`                                                     |
| Shared styles/theme tokens                       | `src/kanban/cardLayoutStyles.ts`, `styles.css`; no parallel UI framework                                                      |
| Bounded inspector shell                          | `src/kanban/inspectorLayout.ts`: fixed controls/footer, one flexible scrolling list                                           |
| Whole-row accessible note opening                | `src/kanban/inspectorNoteRow.ts`: title/path/key/local status, owned Enter/Space                                              |
| Note menu and guarded note mutations             | `src/kanban/noteActions.ts`, `src/file_operations/kanbanNoteActions.ts`                                                       |
| Current-offer transition permission/input guards | `src/kanban/movePermissions.ts`, `evaluateStatusTarget`                                                                       |
| Existing scoped issue locking and V1 moves       | `src/kanban/moveService.ts`, `getKanbanCoordinator`                                                                           |
| Aggregated status candidate resolution           | `src/kanban/moves/statusRouting.ts`, reuses `evaluateStatusTarget`; consumed by guarded `MoveService` preflight/dispatch      |
| View-local status bindings and routing rules     | `src/kanban/settings/RoutingEditor.ts`, `src/kanban/settings/routingDraft.ts`; composed by `BoardSettingsModal.ts`            |

Global appearance defaults are the **last** plugin settings section, after Timekeep/statistics.
`src/settings/components/KanbanSettingsComponent.ts` and `src/kanban/settings/BoardSettingsModal.ts` compose
the same editor. Sparse named overrides inherit independently; layouts/fallback color maps replace
atomically. Membership, columns, placements and collapse state stay view-local.

## Diagnostics and accepted status refresh

- `src/kanban/boardDiagnostics.ts`, `src/kanban/diagnosticMessages.ts`, `src/kanban/BoardDiagnosticsModal.ts`: grouped causes,
  independent pending/outdated evidence, exact-note opening, search/group filtering and eight-row
  pagination. Policy-hidden notes are excluded from visible accounting, not from diagnostics.
- `src/kanban/HiddenNotesModal.ts` uses native whole-row opening and search. Both inspectors close on a new
  native result generation, preventing stale row callbacks from targeting replacement data.
- `src/kanban/statusRefresh.ts` is explicit inbound **status-only** repair: scoped GET of `status`, current
  configured mapping, one frontmatter property, atomic compare against a concurrent local edit.
  It reuses exact-note capture/writer/coordinator/property ownership and verified durable warning
  clearance in `src/kanban/pendingSyncStore.ts`. No full-note synchronization or outbound Jira mutation.
- `src/kanban/StatusRefreshModal.ts` freezes all diagnostic filter/search matches (not just one page), or
  current native source notes from the board menu. It survives its own metadata updates, but
  stops on close/unload. Unsafe bindings/pending notes are skipped, never automatically rebound.
- The accepted confirmation is compact, content-sized and uses three native Setting rows:
  replacement, preservation, skipped cases; a small caution, secondary Cancel and native primary
  action. Progress removes explanatory rows; Stop becomes Close at completion.
- Bases does not poll Jira. A remote-only change may have no badge; board-menu refresh repairs
  it manually. Status grouping recomputes; independent local `stage` values remain unchanged.

## Pure routing (T058/T062)

`src/kanban/moves/statusRouting.ts` resolves type-sensitive scalar no-op, explicit connection-scoped
status membership, exact-type-over-general rules and current connection/issue/generation offers.
One safe candidate is allowed; multiple require a choice. Unknown/required transition input remains
blocked by the existing permission evaluator. Duplicate rule/binding/action scopes fail closed.
Captured choices include connection, issue, generation, destination and action; a stale choice
cannot silently select a substitute. Cancellation and no-op inspect no offers.

`tests/__tests__/kanban/statusRoutingV2.test.ts` has 37 pure cases; the full suite passed 584 tests.
See `docs/testing/kanban-v2-status-routing.md`. This pure resolver is not an authorization service;
the guarded service composition below owns source identity, fresh offers, ownership and journalling.

### Aggregated Jira service (T064)

- `MoveService.preflightV2` composes the pure resolver for exactly bound V2 Jira/status
  sources. Do not use the V1 facade's single-value column list for aggregation.
- Persisted local scalar membership in the requested column is a no-op permission with zero
  remote requests. Other targets share one scoped status/issue-type GET and one transition GET.
  Explicit status bindings and exact-type-over-general rules select canonical candidates.
- `TargetPermission.candidates` carries named connection/status/action descriptors. Multiple
  candidates remain **blocked** with `action-choice-required`, preserving existing UI semantics;
  a descriptor is not a dispatch authorization and must not be silently selected.
- Freeze operational config, generation and local value, then recheck exact source/identity,
  account, mapping, ownership and pending state before publishing. Presentation-only changes do
  not invalidate operational permissions. Singleton non-status V2 targets reuse the existing
  supported one-field validator; non-status aggregates remain read-only.
- `MoveService.target` retains the aggregated column, explicit bindings/rules and operational
  revision. `validate` resolves fresh status/issue-type/offers at execution, requiring a paired
  `chosenDestinationStatusId`/`chosenTransitionId` for explicit choices. No silent substitute.
- `resolveStatusCandidates` can return `already-current` for canonical remote membership:
  only journalled local repair is allowed, never a synthetic transition. It must respect explicit
  binding/rule/choice destination; action-only unresolved rules cannot borrow remote membership.
- The existing issue lock, transport capability, latest-source checks and journal-before-send
  sequence remain the only dispatcher. Status uses POST only; non-status updates exactly one field.
  Readback/local/cleanup failure uses existing pending recovery; the journal schema contains no target.
  No-op makes zero network calls; no service outcome changes `cardPlacement` or ranking.
- `KanbanRuntime.resolveSource` rejects unpinned requests with multiple candidates when any is V2;
  matching field roles cannot choose view-local routing. Use `runtime.run(view, ...)` for current
  view dispatch and the captured explicit origin for recovery. Do not restore first-match fallback.
- `MoveCoordinatorV2` composes this service through a verified originating-view host (next section).
  This service checkpoint did not implement ordinary placement or ranking; the current
  ordinary-placement/ranking refinements are described above.
- Tests/evidence: `tests/__tests__/kanban/jiraPreflightV2.test.ts`,
  `tests/e2e/board/v2-origin.mjs`, `docs/testing/kanban-v2-jira-preflight.md`.
- Accepted 2026-11-19: **22** new preflight cases, **713/713** full offline units,
  TypeScript/scoped ESLint and **31/31** isolated Obsidian 1.10.3 assertions.
  Native/unit reports: `tmp/kanban-v2/jira-preflight-evidence/`.
  This was the preflight-only checkpoint; T064 dispatch acceptance is recorded in the same testing doc.
- T064 service completion: **742/742** offline units, TypeScript/scoped ESLint; **187/187** broad
  Obsidian 1.10.3 assertions plus **26/26** final-source origin/local-drag/ownership assertions after
  the ambiguity guard. Reports: `tmp/kanban-v2/jira-dispatch-evidence/`. No V2 UI transition
  enablement, ranking or real-stand acceptance is implied.

### Named choices and native Jira UI (T065, bounded T063/T066)

- `src/modals/kanbanMove.ts` extends its existing compact picker with the named-Jira variant.
  Reuse `inspectorLayout`, `inspectorActionRow`, native footer buttons and shared theme styles.
  Names and separate canonical IDs distinguish actions; the configured safe Jira link has a
  44px footer hit area. Do not add a parallel modal/form design.
- Before submitting a canonical pair, re-fetch permissions through the captured coordinator intent.
  Missing/required-input actions show fresh options/explanation, never select an alternative.
  Cancel/native close stays effective during GET; revision/lifetime guards reject late responses.
- `JiraMoveHostV2` pins `runtime.run(sourceView, ref)` and the original frozen request context.
  Preserve that object reference: `captureRequestContext` keeps a private WeakMap credential guard
  that a structured clone would lose. Account/URL/API/credential changes invalidate old choices
  before reads/writes; global connection selection never redirects them.
- `V2BoardSurface` captures Jira intents only for exact, non-pending, writable, explicitly bound notes.
  Ordinary/broken bindings, unavailable ownership and unsupported desktop transport grant no Jira
  intent. Genuine ordinary notes have a separate placement intent; local mode uses its independent
  worker and requires no Jira transport.
- Menu and `BoardDrag` share coordinator dispatch. The adapter may paint an ambiguous target
  eligible only to open the chooser; it does not grant mutation permission. Drop restores
  provisional DOM before fresh preflight/choice/dispatch and never recaptures the source value.
- Consume native result values through `runtime.consume` on state updates to clear only a
  genuinely displayed outcome. Existing compact card diagnostics/inspector own pending Refresh;
  local-unconfirmed retains its separate local warning/action.
- Reject broken Jira notes before expensive native-origin capture. Eligibility batches share one
  synchronous origin read and ordinary-note eligibility does not allocate operation intents.
  Capture a fresh original intent only on gesture/menu activation. Install Sortable only when
  an eligible body exists; V2 empty child containers need no adapter. The 429-note diagnostics
  fixture covers this boundary. Reinstall after eligibility returns, including collapse-save completion.
- Tests: `tests/__tests__/kanban/jiraMoveModalV2.test.ts`,
  `tests/__tests__/kanban/jiraCoordinatorV2.test.ts`, `tests/e2e/board/v2-us3.mjs`.
  Current evidence/limits: `docs/testing/kanban-v2-jira-ui.md`.
- Review checkpoint: **757/757** offline units, TypeScript/scoped ESLint; **59/59** broad Obsidian
  1.10.3 assertions and **8/8** final-source Jira UI assertions after link/title-spacing edits.
  Fresh EN dark/RU light narrow screenshots personally inspected. Reports and 9 screenshots:
  `tmp/kanban-v2/jira-ui-evidence/`. T065 is accepted. This historical checkpoint lacked ordinary
  placement/ranking; the newer follow-up owners and their acceptance are above.

## View-local routing editor (T053)

- Reuse `src/kanban/settings/RoutingEditor.ts` inside the existing board settings draft. It uses
  native Setting/CollapsibleSection and existing theme styles, not global routing settings.
- Select the connection explicitly. Search scalar local values and saved records; never infer
  canonical Jira IDs from names. Add forms start collapsed; saved records remain visible.
- `src/kanban/settings/routingDraft.ts` owns atomic adds and Apply validation: reject duplicate
  value/account bindings, column memberships and column/account/type rule scopes, and destinations
  outside that column's canonical bindings. General and exact-type rules may coexist.
- `src/kanban/settings/ColumnEditor.ts` shortcuts focus the same editor; label/value changes refresh
  it, removal cleans only matching draft rules. No status columns means an explanation and disabled
  rule creation, not implicit column creation. Cancel/close discards; verified Apply saves one view.
- `src/kanban/V2BoardSurface.ts` offers explicit reference metadata only for an already saved,
  exactly bound current-source note in Jira mode. Reuse scoped issue/transition GET APIs and runtime
  pins; check base origin, source generation, exact file/key, account and modal lifetime around reads.
  This read must not require writer authority. Unsaved draft bindings cannot grant lookup authority.
- Metadata is a session hint, not transition permission. Account/note changes and repeated loads
  clear hints; failed/stale responses cannot restore them. Outbound V2 movement stays gated.
- Tests: `tests/__tests__/kanban/routingDraftV2.test.ts`,
  `tests/__tests__/kanban/routingEditorV2.test.ts`, `tests/e2e/board/v2-routing-editor.mjs`.
  Final checkpoint: 606 unit tests and 49 native regression assertions passed on Obsidian 1.10.3;
  fresh EN dark desktop/RU light narrow and empty-state screenshots were personally inspected.
  See `docs/testing/kanban-v2-routing-editor.md` for evidence and unverified boundaries.

## Verification and known host pitfalls

### Captured recovery and hydrated journals (T059/T067)

- `PendingSyncStore` and `KanbanRuntime.withRecovery` remain the recovery owners. A temporary
  scope requires the exact already-durable record and is removed in `finally`; it cannot grant
  fresh V2 membership. Local/Jira/unconfigured modes and presentation changes do not reclassify
  captured recovery. Unsupported closed filters, changed file/key/account/mapping stay blocked.
- `readPendingKanbanEntries` validates both unique connection/issue scope **and unique operation
  ID**. All pending mutations/rename handling reuse that reader. Duplicate IDs across distinct
  issues must preserve the opaque journal: removal by ID would otherwise erase unrelated recovery.
- Affected-property and status-repair ownership is checked before and after GET. Unreadable or
  reserved ownership retains the note and pending identity/reason. Restoring valid policy allows
  the first eligible refresh to repair current observed values; never replay the stored operation.
- Failed pending cleanup retains pending for another GET; failed independent diagnostic cleanup
  does not resurrect pending or silently discard outdated evidence.
- Tests: `tests/__tests__/kanban/recoveryV2.test.ts` plus existing `pendingSync.test.ts`,
  `closedSource.test.ts` and `originV2.test.ts`; native checkpoint extends
  `tests/e2e/board/v2-origin.mjs`. Evidence and limitations: `docs/testing/kanban-v2-recovery.md`.
- Accepted checkpoint: **18** new recovery cases, **691/691** full offline units, TypeScript/scoped
  ESLint and **164/164** isolated Obsidian 1.10.3 origin/ownership/pending/restart assertions.
  Reports: `tmp/kanban-v2/recovery-evidence/`. No new UI or outbound V2 dispatch is implied.

### Local-move worker checkpoint (T057/T061)

Reuse `getPropertyOwnership` leases/assertLocalWrite, `noteProperty` and persisted frontmatter
reading from `src/file_operations/kanbanMove.ts`, plus `boardRevisionsV2` for operational identity.
Do not reuse Jira capture, request contexts, key locks, journals or mapping converters for local moves.
`src/file_operations/localKanbanMove.ts` now owns tagged source comparison and the exact-file,
one-property atomic writer/readback. `src/kanban/moves/localMoveService.ts` owns saved-column target
resolution, guarded local-mode requests, property leases through verification and bounded
local-unconfirmed barriers; `src/main.ts` initializes the plugin-scoped `localMoves`.

The source/origin adapter uses native current membership
and verified persisted origin; no closed-source filter evaluator. Missing/null/empty-string remain
distinct expected values. No value, formula/file and ambiguous/multi-value targets are read-only.
Assignment followed by any failure blocks repeats until coalesced read-only `refresh` observes current
source/target/external value. Never replay or roll back; do not evict an uncertain slot at capacity.
Ordinary notes without frontmatter use the existing reader's explicit `allowAbsent` option;
strict Jira callers are unchanged. No request/account/key/journal lookup is needed.

The initial worker checkpoint alone did not enable user-facing movement; current menu wiring is below.
Initial verification: 639 units (33 local cases),
TypeScript/scoped ESLint and 17 real-host worker/ownership/status-refresh assertions on Obsidian
1.10.3. Native worker tests use a fixture source adapter, not product membership evidence.
See `docs/testing/kanban-v2-local-worker.md`; physical mobile and real-stand acceptance remain open.

### Production native-source/coordinator checkpoint

- `src/kanban/config/savedOrigin.ts` is the shared source fingerprint/persisted-origin owner,
  reused by `kanbanRuntime.ts`, `noteActions.ts` and the local adapter. Verify exact base creation
  stamp, unique view, raw config and native source fingerprint, not workspace focus/cached ack.
- `src/kanban/moves/nativeLocalSource.ts` accepts tagged frontmatter only when it agrees with the
  native grouping Value. `src/kanban/V2BoardSurface.ts` captures this at native update time and
  supplies current membership/config/origin through `moveCoordinator`. Do not read a newer value
  at execution time and substitute it for the originally captured CAS expectation.
  Require the displayed grouping to match the saved native grouping before capture/reservation;
  a transient controller grouping is not persisted authority.
- `src/kanban/moves/moveCoordinator.ts` captures isolated local intents and delegates only explicit
  local mode. Source tokens identify view/filter/grouping/file scope; tagged CAS guards values.
  Recheck membership at use. A disposed view cannot become a closed-source filter evaluator.
  Jira identity/account/duplicate-key reasons do not gate independent local-stage moves.
- Both explicit local and confirmed Jira mode use captured current-view intents. Ordinary-note
  placement now has its own view-local coordinator path above, never either property/Jira writer.
- Follow-up verification: 660 units (21 new coordinator/source/origin cases), TypeScript/scoped
  ESLint and **30/30** native source/worker/note-action/origin/ownership assertions on Obsidian
  1.10.3. Six native-source cases use the production adapter and physical restart.
  See `docs/testing/kanban-v2-local-source.md`; no menu/drag or mobile acceptance is implied.

### Current local reservation/menu UI

- `src/kanban/settings/LocalPropertyModal.ts` composes native Setting rows with the shared compact
  inspector/confirmation styles. The board menu reserves/releases the current saved local view's
  grouping property only. Explain plugin-wide sync protection, the last-owner release effect and
  independent other owners. Never reserve implicitly when opening, changing mode or moving a note.
  Use separate copy for reservation, last-owner release (global protection ends) and shared release
  (protection remains, this view loses local-write permission). `V2BoardSurface` freezes the reviewed
  owner set; any concurrent change requires fresh confirmation.
- `src/kanban/moves/propertyOwnership.ts` rechecks the optional confirmation scope after queued
  lease acquisition and inside settings serialization. Closed/stale queued dialogs cannot grant
  permission. Failed saves publish no new permission; release removes only the selected owner.
- `src/kanban/noteActions.ts` composes optional local items supplied by `V2BoardSurface.ts`.
  Reuse `src/modals/kanbanMove.ts` for scalar target selection/preflight. Opening/cancelling does
  not write; captured intents still undergo fresh service guards. Explicit Enter/Space activation
  matches inspector rows because native modal scopes can suppress default button activation.
  The supported local-note picker variant uses `inspectorLayout`/`inspectorActionRow`: separate
  subject/path, whole-row destinations, blocked explanations, trailing arrow/lock and native Cancel.
  Keep the legacy Jira action-choice path separate. Grid overrides must outrank the base row's
  display rule; property-modal headings leave space for the native close control.
- `src/kanban/moves/localMoveService.ts` owns active/unconfirmed state/subscriptions and coalesced
  read-only observations on later vault modify events. `src/kanban/cardRenderer.ts` projects a
  separate local badge/Refresh; never create a Jira pending entry. The surface retains a last outcome
  and read-only Refresh even if a native filter hides the card or the grouping/mode changes.
- `kanbanRuntime.ts` rejects note rename/duplicate/trash while the exact file has active/uncertain
  local work. Reading/opening remains allowed. Subscriber errors cannot change worker outcomes.
- `NoteActions` honors Obsidian's configured trash mode. A native `false` result together
  with verified unchanged identity/content is a refusal, not an uncertain write. Keep the
  note actionable and explain how to use Obsidian trash if the OS trash fails. Exceptions
  and inconsistent postconditions still trigger the uncertainty guard. No automatic retry,
  fallback deletion or change of vault settings.
- Local movement supports the note menu and cross-column card-body drag. Precise cross-column placement
  and arbitrary/global ownership management remain separate. Jira/ordinary dispatch has its own
  mode-specific coordinator path above.
  Menu evidence: `docs/testing/kanban-v2-local-menu.md`; current drag evidence is below.
- Initial menu checkpoint: **666 units**, TypeScript/scoped ESLint, **49/49 native assertions**
  on Obsidian 1.10.3. Fresh EN dark desktop/RU light narrow reserve/selection/uncertain states,
  release and failed-read screenshots were personally inspected. Source EN/RU keys/placeholders
  match (455 keys); the legacy validator reads stale checkout compiled locales, not source YAML.
- Maintainer review: **668 units**, TypeScript/scoped ESLint, **27/27** native local-menu/
  preview-diagnostics/diagnostics/origin assertions after the final UI edit. Fresh EN/RU,
  dark/light/narrow screenshots were personally inspected, including real Tab/Enter focus,
  three distinct reservation consequences and lost-ack/failed-Refresh states. Source parity is
  now 460 keys. See the review evidence in `docs/testing/kanban-v2-local-menu.md`.

### Local drag and shared uncertainty warnings

- `src/kanban/localMoveFeedback.ts` owns the card and retained-outcome warning: icon/title,
  separate exact metadata, explanation and read-only Refresh. Reuse native icons/buttons and
  theme tokens; no parallel notification state or Jira pending journal.
- `V2BoardSurface.installLocalDrag` reuses `BoardDrag` with a captured coordinator intent from
  gesture start. `performLocalMove` is shared with the menu. Never recapture CAS at drop.
  Native data/config updates invalidate the gesture; the local worker rechecks ownership.
- `cardRenderer.setLocalDrag` marks V2 body eligibility without a visible grip. The title slot
  owns flex width; the inline anchor owns only its text fragments. The title is an
  internal note link, other controls retain ownership, and the note-menu picker is the keyboard
  move path. Jira-looking keys grant no Jira authority and do not prevent independent local movement.
- Regression verification: `v2-local-drag` checks hit targets for short/wrapped titles
  and persists a physical drag from a title gap. `v2-note-actions` checks explicit
  system trash refusal and a separate, successful native vault-trash action.
  Open Bases only after fixture frontmatter has indexed; assert note-action
  preflight failures through native Notice. Both suites passed 15/15 combined
  on each supported test host; creation/recovery passed 12/12 on each.
- `BoardDrag` restores provisional DOM before dispatch. Window-level Escape handles toolbar
  focus; destroy unregisters it. A deliberate new control press clears release-click suppression,
  including after native adapter replacement, without allowing the synthetic release click.
- Mount fallback ghosts on the body to avoid host containing-block offsets. Share V2 card styling
  through `jira-kanban-drag-ghost`; destroy must remove only its own ghost because Sortable's
  eventless teardown can leave it behind. Check both pointer alignment and post-gesture absence.
- This local worker supports only scalar cross-column property moves. Separate confirmed-Jira
  and ordinary view-placement paths are above. Cross-column precise insertion and ordinary fallback
  destinations remain open; simulated touch is not physical-mobile acceptance.
- Verification and inspected screenshots: `docs/testing/kanban-v2-local-drag.md`.
- Final checkpoint: **673/673** offline units, TypeScript/scoped ESLint, **42/42** isolated
  Obsidian 1.10.3 assertions after ghost cleanup. Fresh EN dark/RU light narrow warnings and
  drag-state screenshots personally inspected; evidence: `tmp/kanban-v2/local-drag-evidence/`.
  Source EN/RU parity: 463 keys. Physical mobile/minimum-host remain unverified.

Use yarn. Never build in the checkout loaded by Obsidian: it would overwrite `main.js`/compiled
locales. Run actual-host suites from the disposable source copy:

```bash
RUN_INTEGRATION_TESTS=false yarn test
yarn tsc -noEmit -skipLibCheck
OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian \
OBSIDIAN_EXPECTED_VERSION=1.10.3 \
bash tests/e2e/run-isolated.sh --suite v2-preview-diagnostics,v2-diagnostics,v2-us1,v2-status-refresh
```

- `--suite` accepts comma-separated names, not repeated flags. Do not run competing GUI suites
  concurrently against the same display/ports. Use fresh isolated preview directories.
- Wait for imported metadata and stable query generation before opening an inspector.
- A note's `view.file` can change before `openLinkText` completes. Navigation tests must await
  the real opening promise before navigating elsewhere; do not mask this race with longer sleeps.
- CDP awaits returned promises; stash held test leases inside a wrapper returning null. Wait for
  native grouping/visible cards and stable resize/sidebar geometry before driving note menus.
  Bases can reformat folded YAML strings on native switch/restart; compare full parsed configuration
  rather than the original fixture formatting when proving no configuration change.
- Native modal keyboard scopes can suppress default Enter behavior; whole-row buttons have
  explicit owned Enter/Space handlers, verified with actual CDP key input.
- Inspect UI after the last edit: light/dark, narrow/normal and EN/RU where text length differs.
  Unit/geometry checks do not replace viewing screenshots.
- Current accepted evidence: `docs/testing/kanban-v2-diagnostics.md`,
  `docs/testing/kanban-v2-status-refresh.md`, `docs/testing/kanban-v2-us7.md`,
  `docs/testing/kanban-v2-routing-editor.md`, `docs/testing/kanban-v2-local-menu.md`,
  `docs/testing/kanban-v2-local-drag.md`, `docs/testing/kanban-v2-recovery.md`,
  `docs/testing/kanban-v2-jira-preflight.md`, `docs/testing/kanban-v2-jira-ui.md`.
  Physical mobile/minimum-host, Timekeep interoperability and executable mapping-preview isolation
  remain separate gates. No real Jira experiments, commits, releases or working-vault deployment
  without explicit authorization.
