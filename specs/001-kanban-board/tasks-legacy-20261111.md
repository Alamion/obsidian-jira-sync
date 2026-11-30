---
description: 'Implementation tasks for Jira Kanban Board'
---

# Tasks: Jira Kanban Board

**Historical snapshot, archived 2026-11-12**: This preserves the previous task list and its execution claims. It is not the active implementation queue. Its T001–T106 identifiers belong to the legacy revision; the revised queue is `specs/001-kanban-board/tasks.md`. Linked design documents now describe the newer revision, not necessarily the design used when these tasks were executed. Do not transfer these checkmarks to new work or execute old creation-form requirements.

**Input**: `specs/001-kanban-board/spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/view-config.md`, `contracts/columns-and-cards.md`, `contracts/moves.md`, `quickstart.md`.

**Prerequisites**: Accepted C-001 variant A is synchronized across design artifacts. The constitution is an unratified template, not a source of additional gates. Source paths below are proposed implementation deliverables, not files created by this documentation phase.

**Tests**: Explicitly required: Vitest unit suites plus autonomous isolated Xvfb/CDP e2e per story (SC-010). Write story tests before their implementation; demonstrate failure then pass in the future independent checkout. No application build, tests, e2e, dependency installation or live Jira calls are run by this tasks phase.

**Organization**: Setup → Foundational → US1–US6 in priority order → Polish/validation. Each story has its own acceptance suite and is testable as an increment with earlier shared infrastructure; integration dependencies are explicit below.

## Format: `[ID] [P?] [Story] Description`

- `[P]`: May run in a listed parallel group after its prerequisites; different files, no same-group dependency. This is an execution option, not authorization to start subagents in this documentation phase.
- `[US1]` through `[US6]`: Required only on story tasks. Setup, foundation and polish have no story label.
- `CU:` in a description marks a suitable single Codex run: one file or one coherent use case. Load the referenced contract and prerequisite tasks, complete only that unit, run its focused checks in the independent checkout, and report. Tasks without CU are broader execution/evidence gates.
- All paths are exact repository-relative paths; no globbed implementation destinations. New test files use the existing Vitest discovery under `tests/__tests__/kanban/`.
- Numeric order is the default serial order within a phase. The dependency/parallel table explicitly relaxes it for independent groups. No commits, branches, version bumps or changelogs are authorized by this task list.

## Phase 1: Setup (Shared Infrastructure)

**Goal**: Prepare the yarn dependency and autonomous fixture/harness tools in an independent implementation checkout. No application command is run during this documentation task.

- [x] T001 CU: Add bundled SortableJS and its development types using yarn; record the selected versions in package.json and yarn.lock without changing plugin/manifest versions.
- [x] T002 [P] CU: Extend tests/**mocks**/obsidian.ts with replaceable Bases result generations, native config get/set/order, scoped TFiles, owned Components and failure-capable processFrontMatter mocks.
- [x] T003 [P] CU: Implement loopback-only fake Jira in tests/e2e/fake-jira.mjs with two context-path connections, scoped fixture auth, myself/transitions/editmeta/assignable-user/read/write endpoints, controlled latency, expired-auth/stale-workflow/required-input/204 fixtures, one-shot committed and uncommitted socket loss, canonical-read failure, and sanitized method/path/issue/field request ledger.
- [x] T004 [P] CU: Create tests/e2e/fixtures/board/generate.mjs to emit notes/base/throwaway settings: seven spike cases, empty/unlisted/missing/case-distinct groups, links/long values, duplicate keys, cycles, filtered parents, two connections, a 120-card Me-filter dataset with distinct assignees and deterministic 300-card datasets.
- [x] T005 CU: Generalize tests/e2e/run-spike.sh into tests/e2e/run-board.sh: build only in the independent checkout, seed fresh vault/profile, start fake Jira and private Xvfb/CDP, validate free display/port including overrides, reject non-loopback Jira, preserve report/screenshot/ledger and clean up only owned process groups (including failure paths).
- [x] T006 CU: Create tests/e2e/board/helpers.mjs around tests/e2e/cdp-client.mjs for actual mouse/touch handle gestures, UI waits/clicks, read-only vault/Jira/ledger assertions and isolated-app fault injection; capture external-open destinations inside the isolated app before OS browser launch so actual link clicks cannot interfere with other apps; never add a production debug command.
- [x] T007 CU: Create tests/e2e/cdp-board.mjs as the suite runner with named story selection, timings/artifact collection, same-vault/profile restart coordination and failing exit status on missing assertions; support incremental suites while final default requires US1–US6.
- [x] T008 CU: Add test:e2e:board -> bash tests/e2e/run-board.sh in package.json; keep test:e2e:spike available until the production replacement passes.

**Checkpoint**: Shared setup ready; foundation can begin.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Goal**: Establish shared types, stable identities and lossless settings persistence before any user-story implementation.

- [x] T009 CU: Define BoardConfigV1, column/card snapshots, scoped IssueRef/RequestContext, MoveResult/ReconcileResult and PendingKanbanSyncV1 in src/interfaces/kanban.ts from all three contracts and data-model.md. Include ScopedAuthError, OutdatedStatusDiagnosticV1 and additive RegularSyncEvidence, optional MoveResult/CardRenderInput diagnostic fields and the exact persisted settings connectionId: string reference contract.
- [x] T010 [P] CU: Add Vitest settings-normalization tests in tests/**tests**/kanban/settings.test.ts for legacy missing IDs/journal, repeated load, reordered connections, duplicate IDs, unchanged active index and serialized save preservation of unrelated/auth settings. Cover both empty diagnostic/journal defaults and unsupported versions; ID generation during legacy normalization and Add-connection creation, add → immediate binding/use → save/reload, delete/re-add with a new ID, rename/reorder with unchanged IDs and serialized preservation of both durable stores. Foundation tests cover immediate reference usability; T049 supplies the production HTTP move proof after US3 exists.
- [x] T011 [P] CU: Add a node-environment Vitest suite in tests/**tests**/kanban/fakeJira.test.ts proving scoped auth/context paths, 204 commits, required-field rejection, ledger redaction and zero unintended fields for the shared fake server.
- [x] T012 CU: Add persisted connectionId: string on each connection record and versioned pendingKanbanSync/outdatedKanbanStatus defaults to src/settings/default.ts; missing stores mean empty, unsupported versions preserve data and conservatively disable affected mutations/clearance.
- [x] T013 CU: Normalize additive connectionId: string and both pending/outdated stores in src/tools/migrateSettings.ts; generate IDs for legacy records, retain on rename/reorder/reload, preserve connection records/active selection/cache/secrets and never infer ownership from array index.
- [x] T014 CU: Integrate normalization and serialize concurrent saveSettings calls in src/main.ts so current settings, auth updates and pending journal changes cannot overwrite one another; retain existing callers and lifecycle behavior. Include both pending and outdated diagnostic writes in the same save serialization; do not lose either store during auth/config updates.
- [x] T015 CU: Update the Add-connection handler in src/settings/components/ConnectionSettingsComponent.ts to generate a fresh connectionId: string and persist the newly created record before it is usable for immediate binding/moves. Retain IDs on rename/reorder, assign a new ID on delete/re-add and validate T010 add → immediate use → reload coverage before accepting the foundation checkpoint; the real HTTP move assertion follows in T049 after US3.

**Checkpoint**: Shared types/settings foundation ready, including live connection creation; US1 can begin.

---

## Phase 3: User Story 1 — View synced issues as a board grouped by status (Priority: P1, MVP)

**Goal**: Create/open a local-only jira-kanban Base; preserve every included path, empty columns and live note updates.

**Independent Test**: In a fresh isolated app, use the creation UI over fixtures without hand editing; within 2 minutes all source paths appear exactly once across configured/fallback columns, grouping/collapse changes survive a full restart, and edit/add/rename/delete update the open view.

- [x] T016 [P] [US1] CU: Add Vitest config tests in tests/**tests**/kanban/boardConfig.test.ts for defaults, status/note.status normalization, native-key preservation, invalid/future schema, typed duplicate columns, source roles/tags alias and independent property column definitions.
- [x] T017 [P] [US1] CU: Add Vitest column conservation tests in tests/**tests**/kanban/boardModel.test.ts for empty/fallback groups, typed null versus literal strings, exact case, multi-value deduplication, native sort, collapsed counts and data.data coverage when groupedData is incomplete.
- [x] T018 [P] [US1] CU: Add Vitest lifecycle/guard tests in tests/**tests**/kanban/view.test.ts for absent Bases constructor/method, registration false, guarded subclass loading, new result generations, file events, coalesced updates and cleanup.
- [x] T019 [P] [US1] CU: Add autonomous CDP acceptance in tests/e2e/board/us1.mjs for actual UI creation (<2 minutes), native view selection/grouping/sort, empty/unlisted/no-value/case-distinct columns, conservation, column reorder/collapse, config warnings, edit/add/rename/delete and full restart with zero Jira writes.
- [x] T020 [US1] CU: Implement capability-first registration in src/kanban/registerKanbanView.ts; check constructor/method before defining/loading the Bases subclass, register synchronously during onload before workspace restoration and expose disabled/registration-false reason. Recovery lifecycle remains deferred until layout readiness; see the physical-restart evidence in research.md.
- [x] T021 [US1] CU: Implement validated jiraKanban JSON parsing/defaults and native property/groupBy/order adapters in src/kanban/boardConfig.ts; future schema remains read-only, invalid config warns without losing cards.
- [x] T022 [US1] CU: Implement latest-config field patching in src/kanban/boardConfig.ts; preserve native filters/order/sort, keep property-specific column definitions, reject duplicate/reserved IDs and reset legacy groupOrder with explanation before awaiting fresh complete query data.
- [x] T023 [US1] CU: Implement pure configured/native column merge in src/kanban/boardModel.ts with path coverage, exact scalar identity, stable native order, empty columns and always-present Unlisted/No value buckets.
- [x] T024 [US1] CU: Implement primitive/file-identity snapshots in src/kanban/boardModel.ts without retaining BasesEntry/Value objects across updates; expose source membership and scoped multimaps while keeping unresolved/duplicate issue cards visible.
- [x] T025 [US1] CU: Implement owned disposable card shells in src/kanban/cardRenderer.ts showing key/summary, missing-key warning, exact path/body-open action and baseline read-only capability; remote moves stay unavailable until US3.
- [x] T026 [US1] CU: Implement src/kanban/JiraKanbanView.ts with onDataUpdated snapshots, native order/sort/grouping controls, keyed columns/cards, animation-frame update coalescing, collapsed header/count/expand and registered cleanup; make local opening require no Jira calls.
- [x] T027 [US1] CU: Implement src/modals/kanbanColumns.ts controls for field-specific value/label/order/empty-column creation, collapse/expand and property selection; patch only validated board keys and keep fallback buckets accessible.
- [x] T028 [US1] CU: Implement src/modals/kanbanBoard.ts for base name/location, source folder, grouping/field roles including tags alias, initial columns and optional explicit connection binding; create/open only the new .base via vault APIs.
- [x] T029 [US1] CU: Implement registerCreateKanbanBoardCommand with checkCallback and capability availability in src/commands/createKanbanBoard.ts.
- [x] T030 [US1] CU: Export create-board registration from src/commands/index.ts using existing command conventions.
- [x] T031 [US1] CU: Wire the guarded production view and creation command in src/main.ts without changing unrelated commands, key-only cache or manifest compatibility; remove the unconditional spike import/registration so it cannot bypass the guard; leave unused spike source/harness files for final replacement cleanup.
- [x] T032 [US1] CU: Show localized enable-Bases/upgrade/reload explanation in src/settings/JiraSettingTab.ts when registration is unavailable, including the creation entry-point reason.
- [x] T033 [US1] CU: Add scoped horizontally scrollable column/card/collapse/empty-state styles in styles.css with readable long summaries and touch-sized controls; preserve other plugin styling.
- [x] T034 [US1] CU: Add board/create/column/config/capability strings in src/localization/source/en/kanban.yaml, src/localization/source/ru/kanban.yaml, src/localization/source/en/commands/kanban.yaml and src/localization/source/ru/commands/kanban.yaml; preserve existing settings/kanban.yaml files.

**Checkpoint**: Validate this story independently before accepting the increment.

---

## Phase 4: User Story 2 — Rich cards with clickable data (Priority: P1)

**Goal**: Render user-selected ordered properties and safe interactive links within bounded card layouts.

**Independent Test**: Select type/priority/labels/custom links; actual CDP link clicks open the intended target once, body clicks open the exact note, and missing/long values remain readable without null/undefined or layout overflow.

- [x] T035 [P] [US2] CU: Add Vitest rich-value tests in tests/**tests**/kanban/cardRenderer.test.ts for native property order, missing/list/date values, key/summary deduplication, safe URL/markdown/wikilinks and unsafe protocol text rendering.
- [x] T036 [P] [US2] CU: Add Vitest event-isolation tests in tests/**tests**/kanban/cardInteractions.test.ts proving inner links/buttons do not open the card note, source-relative links open correctly and Components/listeners are disposed.
- [x] T037 [P] [US2] CU: Add autonomous actual-click CDP cases in tests/e2e/board/us2.mjs for property selection/reordering, note/web/markdown/Jira links, exact body-open path, lists, missing fields, long-value layout bounds and full-restart retention of selected property order.
- [x] T038 [US2] CU: Render current-generation ordered Values and explicitly parsed safe http/https/markdown links before Value.renderTo in src/kanban/cardRenderer.ts; use scoped Jira URLs, omit duplicate role properties and never insert raw property HTML.
- [x] T039 [US2] CU: Isolate anchor/control/body interactions in src/kanban/cardRenderer.ts using owned handlers and source-relative wikilinks; expose shared Move to action hook without yet bypassing US3 validation.
- [x] T040 [US2] CU: Constrain summaries/lists/URLs in styles.css with wrapping/truncation and accessible full-value affordances; preserve host theme text/background colors.
- [x] T041 [US2] CU: Add rich-field/missing-key/link/action labels in src/localization/source/en/kanban.yaml and src/localization/source/ru/kanban.yaml.

**Checkpoint**: Validate this story independently before accepting the increment.

---

## Phase 5: User Story 3 — Move cards between columns and update Jira (Priority: P1)

**Goal**: Perform only explicit scoped validated Jira moves and targeted note writes; preserve accepted C-001 pending state across restart and recover through GET-only refresh.

**Independent Test**: Actual mouse/touch moves use production HTTP requests to the fake Jira. DOM/note/remote state agree after success (<3 seconds). Blocked/no-op moves do not mutate. Explicit rejections preserve note bytes; pre-existing stale rejection retains a separate persistent outdated warning until verified regular sync, successful move or pending reconciliation repairs status, or confirmed disappearance; lost responses and local-write failures remain visibly pending until one reachable, writable, identity-safe refresh clears the durable marker, with no replay/rollback in the ledger.

- [x] T042 [P] [US3] CU: Add Vitest request-context tests in tests/**tests**/kanban/requestContext.test.ts for two same-key connections, global-selection changes mid-flight, scoped headers/auth/explicit 401 handling, connection removal and ambiguous transport non-retry. Spy on production console/log output for bearer/basic/session success, rejection and auth retry: no headers, secrets, raw request/response bodies or unsafe error text. Assert typed scoped auth reasons and one localized board message for missing credentials, expired sessions and failed authentication in en/ru; suppress helper-side legacy English Notices while preserving unscoped behavior.
- [x] T043 [P] [US3] CU: Add Vitest provenance tests in tests/**tests**/kanban/kanbanConnection.test.ts for explicit binding, exact URL/context path, single-connection legacy fallback, ambiguous accounts, duplicate keys, rename and key/path reuse.
- [x] T044 [P] [US3] CU: Add Vitest metadata/target tests in tests/**tests**/kanban/movePermissions.test.ts for exact action IDs, required fields versus optional screens, multiple actions, stale offers, supported edit schemas/clearability and canonical Cloud/server assignee identities.
- [x] T045 [P] [US3] CU: Add Vitest service tests in tests/**tests**/kanban/moveService.test.ts for same-value zero calls, permission loading, latest revalidation, one-field payloads, rejection bytes, canonical read-before-write, per-issue locks and different-issue interleaving. Retain aligned rejection; add note To Do / scoped Jira In Progress / rejected Done: original bytes, local-model position and Jira reason remain, comparison returns/persists a separate outdated diagnostic, no pending enrollment/replay, and no rejection-time note write occurs. Then allow a status move to Done: canonical readback, exact-file/mapping/persisted-status verification and durable diagnostic removal clear the warning; failed/ambiguous repair or diagnostic-removal failure retains it. Cover verified regular-sync completion and confirmed issue/note disappearance too. Assert failed/ambiguous comparison never erases retained diagnostics.
- [x] T046 [P] [US3] CU: Add Vitest conversion/write-scope tests in tests/**tests**/kanban/kanbanMove.test.ts for mapping throws/null/different-field output, null clearing, exact TFile/key/provenance, unrelated body/properties, foreign drops and renamed/deleted/rebound notes.
- [x] T047 [P] [US3] CU: Add Vitest durable-recovery tests in tests/**tests**/kanban/pendingSync.test.ts for save-before-send failure, committed/uncommitted lost response, readback/write/cleanup failure, crash/restart, explicit and 60-second scheduled GET-only reconciliation, changed Jira current state, concurrent entries/auth saves and retained guards after delete/rebind. Also test the separately stored outdated diagnostic owner: serialized persistence, rehydration, exact identity/rename/deletion guards, no pending-scheduler enrollment, failed-sync retention and verified regular-sync agreement/disappearance clearance; arbitrary local edits or metadata reads must not clear it. Exercise the real normal-sync fetchAndOpenIssue → fetchIssue → createOrUpdateIssueNote → updateJiraToLocal → observer chain using a controlled HTTP response and real writer integration: change selection mid-flight, include two accounts at the same URL/key, and omit status via configured field selection. Assert only fetch-captured connection/exact-file/mapping plus actually returned canonical status can authorize clearance; missing/ambiguous evidence, wrong account/file or caught mapping failure retains the warning despite a completed writer call. Add diagnostic + pending → successful GET-only recovery: verify status persistence and durable removal of both stores before their UI clears; read/identity/mapping/write failures retain both, and journal-cleanup failure retains both, while diagnostic-cleanup failure after journal clearance retains its warning without recreating pending state.
- [x] T048 [P] [US3] CU: Add Vitest drag adapter tests in tests/**tests**/kanban/boardDrag.test.ts for synchronous reject while checking, target reasons, stale generations, authoritative DOM restoration, no re-parent zone, gesture cancellation and Sortable.destroy/listener cleanup.
- [x] T049 [P] [US3] CU: Add CDP service/gesture acceptance in tests/e2e/board/us3.mjs for allowed/blocked/loading/no-op/stale/required-input/action-choice/non-status/read-only moves, mouse/touch handles, scoped concurrent connections and <3-second normal move latency; assert DOM + note + Jira + exact ledger payload. Use the [quickstart acceptance profile](quickstart.md#performance-acceptance-profile): 300 ms per fake-Jira request, strict <3 seconds. Include add-connection → immediate binding/move without reload → save/reload, delete/re-add and rename/reorder identity routing. Retain aligned rejection and assert note To Do / Jira In Progress / rejected Done preserves bytes/local column/Jira reason with a separate visible outdated warning and zero pending enrollment/replay; lifecycle retention/regular-sync clearance is asserted in T050. Add stale diagnostic → successful status move to Done: verified exact-file/mapping/canonical readback and durable removal clear the warning across views, and it stays cleared after restart; failed/ambiguous repair retains it.
- [x] T050 [P] [US3] CU: Add CDP fault cases in tests/e2e/board/us3-pending.mjs for commit-and-disconnect, no-commit disconnect, 204/read failure, one-shot local-write failure, pre-send save failure, cleanup failure and full restart; assert badge/reason/notices, disabled repeat moves, explicit/scheduled GET-only recovery and zero replay/rollback transition POST/issue PUT. Assert both SC-005 exceptions: (a) unreachable Jira or unwritable/unsafe exact note retains pending and reason across failed explicit/scheduled refresh/restart, then the first eligible refresh with reachable Jira, a writable identity-safe note, validated current source membership and successful persistence restores agreement and durably clears in one pass; (b) note To Do / Jira In Progress / rejected Done retains original bytes/local column/Jira reason and a non-color outdated warning through rerender/reopen/restart, has no pending enrollment or scheduled recovery GETs, and clears after verified regular sync repairs the exact note (or confirmed issue/note disappearance), with successful-move clearance covered in T049. Run the real normal-sync command through production fetch → normal writer → observer with selection changed mid-flight, two same-URL accounts sharing a key, and configured fields omitting status; assert captured identity/canonical-status provenance, no wrong-account clearance and retention when evidence/status is absent or ambiguous. Add an overlapping diagnostic + pending entry: successful explicit/scheduled recovery durably clears both stores/UI, while failed/ambiguous repair retains them under their own rules. Include diagnostic-cleanup failure/retention and later successful cleanup. Failed regular sync retains the warning; recovery/sync add no issue mutation. Keep initially aligned rejection as a separate passing case. Cover accepted T071 closed-view recovery: supported `file.ext == "md"`, `file.inFolder(...)` and `and`/`or` source filters without a source `limit` recover through scheduled GET-only refresh; unsupported native source filters/formulas or any source `limit` retain pending/reason through refresh/restart until the originating view is reopened and its current Bases query validates membership, then an eligible refresh can recover. Assert no stale-snapshot authorization, source expansion, replacement-note write or mutation replay.
- [x] T051 [US3] CU: Thread optional captured request context through src/api/base.ts, preserving existing default callers and 204/null success while exposing explicit rejection versus potentially-sent transport uncertainty. On this scoped path also suppress inherited unsafe logging: log only bounded allowlisted metadata, never headers/secrets/raw request/response bodies/unsafe error text, including bearer/basic/session success/rejection/auth retry; no logger-wide refactor. Accepted transport follow-up: scoped issue POST/PUT use src/api/nodeMutationTransport.ts and src/api/nodeMutationRequest.ts with isolated desktop Node connections, no implicit retry/redirect/fallback, strict TLS/deadline/body limits and lifecycle initialization before auth awaits. Mobile mutations are blocked with localized service/UI guards while viewing/GET refresh and legacy commands remain available. The real-HTTP/HTTPS tests and independent us3-transport gate supplement full T049/T050 acceptance; they do not mark either story gate complete.
- [x] T052 [US3] CU: Carry explicit context through headers/session auth and retries in src/api/auth.ts; resolve credentials by stable ID, reject changed identity and never replay a possibly-applied request after transport failure. Return typed localizable scoped errors for missing credentials, expired session and failed authentication, suppress legacy helper-side hardcoded English Notices on the scoped path and preserve unscoped callers; the board renders one en/ru message.
- [x] T053 [US3] CU: Add scoped current-field reads and detailed transitions with expand=transitions.fields in src/api/issues.ts while preserving fetchIssueTransitions callers; retain action/destination/category/screen/required-field metadata.
- [x] T054 [US3] CU: Add scoped editmeta and assignable-user lookup in src/api/issues.ts with supported schema/set/allowed-target/clearability data; validate configured outbound origin and canonical accountId/server identity.
- [x] T055 [US3] CU: Add scoped transition-ID POST and exactly-one-field PUT helpers in src/api/issues.ts with classified outcomes; never send status PUT, parent, rank, full exported fields or implicit child writes.
- [x] T056 [US3] CU: Add a scoped single-user fetch in src/api/self.ts compatible with existing callers; return canonical Cloud/server user identity without using active connection during a scoped request.
- [x] T057 [US3] CU: Implement stable-ID provenance resolution in src/tools/kanbanConnection.ts using exact configured URL/context path, guarded explicit bindings and scoped duplicate detection; ambiguous/deleted bindings block moves with a reason.
- [x] T058 [US3] CU: Add per-file connection and supported canonical field-target binding controls to src/modals/kanbanColumns.ts; validate current key/property/account and never copy credentials into .base.
- [x] T059 [US3] CU: Add strict single-property bidirectional conversion to src/tools/mapObsidianJiraFields.ts without changing broad-sync defaults; validate exactly one permitted Jira field and explicit clear semantics, surfacing mapping failures. Add optional RegularSyncEvidence and the plugin-owned completion callback after both normal updateJiraToLocal frontmatter/body updates finish. Integrate the minimal producer/call chain: fetchAndOpenIssue in src/commands/getIssue.ts captures request connectionId/base/account/API version, issue key, existing exact TFile identity and status mapping before await; fetchIssue in src/api/issues.ts accepts/forwards optional captured RequestContext through the scoped API/auth chain while preserving configurable fields and JiraIssue return shape. Attach canonicalStatus only from actually returned issue.fields.status, check the response key, then thread evidence through createOrUpdateIssueNote in src/file_operations/getIssue.ts to both updateJiraToLocal branches; evidence-bearing mapping uses the captured API version. Preserve existing callers/defaults and normal sync behavior; no general sync/cache refactor. No pre-captured existing file, substituted target, missing/ambiguous evidence or omitted status means no diagnostic clearance; never infer the account from active selection or URL alone. The state owner verifies persisted agreement rather than inferring success from a caught mapping error.
- [x] T060 [US3] CU: Implement src/file_operations/kanbanMove.ts to recheck captured exact TFile/key/connection/membership and patch only confirmed mapped properties via processFrontMatter; null clears, rename follows identity, delete/reuse never selects a replacement or writes body markers.
- [x] T061 [US3] CU: Implement plugin-owned per-issue locking and bounded different-issue concurrency in src/kanban/moveService.ts; capture current view membership/connection/mapping, reject malformed or duplicate same-issue submissions and pending issues.
- [x] T062 [US3] CU: Implement durable journal load/save/update/remove in src/kanban/pendingSyncStore.ts using serialized settings persistence, schema validation, conservative crash state, unique scoped issue entries, durable file-creation-stamp/origin and mapping/connection identity guards and no credential/replay payload storage. Own the separate versioned outdatedKanbanStatus store next to pendingKanbanSync: persist scoped exact-file diagnostic/status observations without credentials or .base writes, rehydrate before rendering, follow rename and share across views/restart. Consume the plugin-owned updateJiraToLocal regular-sync completion callback and validate additive RegularSyncEvidence from the fetchAndOpenIssue/fetchIssue/createOrUpdateIssueNote chain assigned to T059, including fetch-captured connection/account, key, exact file/mapping and actually returned canonical status. Missing/ambiguous evidence or omitted status retains the warning; current selection and URL alone never establish an account. Use owned metadata/vault events for readiness/identity changes, never as sync proof alone. For regular-sync completion and successful move/reconciliation repairs, require the pending-clearance checks: canonical-status readback, exact file/key/connection/account/provenance/mapping, persisted mapped-status agreement and durable diagnostic removal before warning clearance; confirmed issue/note disappearance also clears only the diagnostic. Handle diagnostic + pending → successful recovery by durably removing both stores before their respective UI clears, and retain both on failed/ambiguous repair or journal cleanup failure; diagnostic-cleanup failure after journal clearance retains its warning without recreating pending state. Swallowed mapping errors must not falsely clear. Retain on failed sync/ordinary edits/metadata GET, report save failure, and never enroll outdated entries in pending recovery.
- [x] T063 [US3] CU: Implement explicit/scheduled reconciliation in src/kanban/pendingSyncStore.ts: under shared locks GET current status/affected field, validate identity/mapping, use guarded note writer, verify persisted agreement, then durably clear the pending marker and any overlapping outdated diagnostic through T062 verification/removal rules; retain reasons and each affected store/UI on failures, never transition POST/issue PUT/replay/rollback.
- [x] T064 [US3] CU: Implement status preflight/drop flow in src/kanban/moveService.ts with checking/allowed/blocked reasons, exact current transition selection, required-input blocking, refreshed permissions, zero-call local same-value no-op and canonical sync without mutation if Jira already equals target. Compare captured local status against scoped current canonical Jira status via mapping, persist confirmed mismatch through the state owner and return optional outdatedStatus for blocked/rejected results; unavailable/ambiguous comparison cannot invent or erase a diagnostic.
- [x] T065 [US3] CU: Implement non-status move flow in src/kanban/moveService.ts using supported writable frontmatter mapping/edit metadata, canonical scoped targets and explicit nullable clearing; formula/unmapped/multi-value/body-only fields remain read-only.
- [x] T066 [US3] CU: Integrate durable dispatch-before-send and result classification in src/kanban/moveService.ts: rejection returns unchanged note/reason; uncertain send or confirmed-remote/local-sync failure returns pending-sync; success requires canonical note persistence plus marker clearance; no automatic move retry/rollback. On confirmed stale rejection retain the independent outdated diagnostic when removing dispatch state, preserve local bytes/position and Jira reason, and retain it until verified regular sync or a later successful move/reconciliation repair (or confirmed disappearance). On successful moves, ask T062 to verify canonical-status/exact-file/mapping/persisted agreement and durably remove the diagnostic before clearing its warning; non-status success without status agreement retains it and still writes only its affected property. Do not introduce a pending cause, rejection-time note write, replay or reverse transition.
- [x] T067 [US3] CU: Implement SortableJS forceFallback cross-column handles in src/kanban/boardDrag.ts with synchronous permission checks, invalid-target rejection, sort false, provisional DOM restoration and generation-safe asynchronous preflight/drop service calls.
- [x] T068 [US3] CU: Add delayed touch activation (200 ms/5 px threshold/4 px fallback tolerance), scroll-versus-drag cancellation, excluded links/controls and synthetic-click suppression in src/kanban/boardDrag.ts; dispose instances on rebuild/unload without losing a pending snapshot.
- [x] T069 [US3] CU: Implement src/modals/kanbanMove.ts for choosing among valid actions and Move to targets, required-field explanation/Open in Jira and bounded per-issue results; all moves go through the shared service.
- [x] T070 [US3] CU: Connect permission styling, per-card pending badge/reason/Refresh and issue notices surviving filters to src/kanban/JiraKanbanView.ts; load journal state before first render, preserve authoritative positions and disable pending-issue repeat moves across views. Restore separate outdatedStatus before first render, pass it to src/kanban/cardRenderer.ts for a localized non-color warning on top-level/nested cards and retain through rerender/reopen/restart; subscribe to verified regular-sync, successful-move/reconciliation repair or confirmed-disappearance clearance from the state owner, independently of pending badges/scheduler and only after each durable store removal. Rejection alone must not label a card pending.
- [x] T071 [US3] CU: Initialize the shared move service/journal and plugin-level issue-notice callbacks after settings load in src/main.ts; register owned rename/delete handling and the 60-second pending-only refresh interval after layout readiness; restore marks without startup mutation and tear down timers/listeners safely. Initialize the separate outdated diagnostic store and its owned regular-sync completion/identity listeners; do not add outdated entries to the pending-only interval. In src/kanban/kanbanRuntime.ts enforce the accepted closed-view limit: only `file.ext == "md"`, `file.inFolder(...)` and `and`/`or` source filters without a source `limit` permit background GET-only recovery. Unsupported native source filters/formulas or any source `limit` retain pending with a reason until the originating view is reopened and its current Bases query validates membership. Never treat a saved snapshot as permanent authorization, expand the source or replay the move. Acceptance requires real isolated-app checks of supported closed-view recovery and unsupported-source retention/reopen/query-validation recovery, including restart and zero mutation replay; leave this task unchecked until those checks pass.
- [x] T072 [US3] CU: Add checking/allowed/blocked/pending non-color indicators, handle focus and accessible touch targets in styles.css; unknown outcomes must remain visibly pending rather than looking successful or rejected.
- [x] T073 [US3] CU: Localize permissions, binding/action dialogs, all rejection/uncertainty/confirmed-remote-local-failure reasons and explicit Refresh text in src/localization/source/en/kanban.yaml and src/localization/source/ru/kanban.yaml. Include the persistent “local status is outdated” warning and typed scoped auth reasons (missing credentials, expired session, failed authentication); render one localized board message with no helper-side hardcoded English duplicate.

**Checkpoint**: US3 desktop acceptance passed on 2026-11-11: service/gestures 43/43, pending 143/143, source/restart 35/35, transport 19/19, with US1/US2 regression 31/31. See [the implementation report](../../docs/research/kanban-us3-followup.txt). Mobile mutations remain unavailable under the accepted desktop-first scope; later-story and physical/minimum-host gates remain separate.

---

## Phase 6: User Story 4 — Subtasks grouped under their parent (Priority: P2)

**Goal**: Nest subtasks safely by scoped parent identity, preserve their own values and offer only an explicitly confirmed per-issue cascade.

**US3 prerequisite delivered**: T074/T077/T078 provide the graph, renderer and event boundaries required by existing US3 nested-repair acceptance. US4 remains unaccepted until its controls, cascade and dedicated physical-gesture suite are complete.

**Independent Test**: With a parent and two children in different statuses, click/drag affects only the selected child; parent-only moves leave children unchanged, flat/orphan/cycle cases conserve cards, and explicit cascade reports success/rejection/pending per issue.

- [x] T074 [P] [US4] CU: Add Vitest post-filter graph tests in tests/**tests**/kanban/subtasks.test.ts for nested/flat defaults, scoped duplicate parents, missing/filtered parents, self/cycles, exact one-path conservation and each child own status.
- [ ] T075 [P] [US4] CU: Add Vitest child propagation/cascade tests in tests/**tests**/kanban/subtaskActions.test.ts for nearest-card click/pointer/drag isolation, parent-only default, explicit child list, separate validation and mixed per-issue outcomes without rollback.
- [ ] T076 [P] [US4] CU: Add CDP child/parent actual click and mouse/touch drag cases in tests/e2e/board/us4.mjs, checking zero ancestor actions, nested own-value badge, orphan/flat mode and its full-restart retention, denied re-parent drops and explicitly confirmed mixed-result cascade ledger.
- [x] T077 [US4] CU: Build same-connection post-filter parent multimaps/cycle detection in src/kanban/boardModel.ts; nested and flat placement must conserve every path, with missing/ambiguous/self/cyclic parents top-level and visibly explained.
- [x] T078 [US4] CU: Render owned nested child Components with their own value/pending badges and parent indicators in src/kanban/cardRenderer.ts; connect child handles through src/kanban/boardDrag.ts, isolate nearest-card click/pointer/drag initiation and prohibit ancestor initiation/re-parent drop zones.
- [ ] T079 [US4] CU: Add persisted nested/flat display controls to src/kanban/JiraKanbanView.ts using config patching and a coalesced model rebuild, preserving each child actual grouping value.
- [ ] T080 [US4] CU: Implement moveWithSubtasks in src/kanban/moveService.ts using only explicitly confirmed current board-member child identities; validate/lock each issue independently, return every success/rejection/pending result and never fail-fast or reverse successful siblings.
- [ ] T081 [US4] CU: Add explicit parent/child selection confirmation and per-issue mixed-results display to src/modals/kanbanMove.ts; ordinary parent drag stays parent-only and hidden/foreign descendants are excluded.
- [ ] T082 [US4] CU: Localize nested/flat, parent warnings, child cascade confirmation and per-issue results in src/localization/source/en/kanban.yaml and src/localization/source/ru/kanban.yaml.

**Checkpoint**: Validate this story independently before accepting the increment.

---

## Phase 7: User Story 5 — Filter cards (Priority: P2)

**Goal**: Persist discoverable local assignee/Me/type/label/text controls, applying predicates before nesting and retaining all configured columns.

**US3 prerequisite delivered**: Saved literal text projection runs before nesting and keeps raw source membership and pending notices intact. T083/T086/T088 and US5 remain incomplete: the remaining predicates, toolbar, identity resolution and dedicated acceptance are still required.

**Independent Test**: On 100+ fixtures, find My issues in <10 seconds; each field predicate composes correctly, no-match state is explicit, a matching child of a hidden parent remains top-level, and filters survive a full restart.

- [ ] T083 [P] [US5] CU: Add Vitest filter tests in tests/**tests**/kanban/boardFilters.test.ts for OR-within/AND-across composition with native source filters, literal case-insensitive text over displayed fields, missing values, no matches and filter-before-nesting.
- [ ] T084 [P] [US5] CU: Add Vitest Me tests in tests/**tests**/kanban/meIdentity.test.ts for Cloud accountId/server name/key, scoped alias binding, offline saved aliases, missing/unassigned users, two same-name accounts and invalidated connection/account cache.
- [ ] T085 [P] [US5] CU: Add CDP actual filter-control cases in tests/e2e/board/us5.mjs for assignee/Me/type/label/text/clear, unresolved Me binding explanation, preserved native source constraints/columns, no matches, filtered-parent child, full restart and <10-second My issues discovery on 100+ cards.
- [ ] T086 [US5] CU: Implement local saved predicates in src/kanban/boardFilters.ts with native source AND composition, exact assignee/type/label matching and literal text over key/summary/displayed values; run before graph building.
- [ ] T087 [US5] CU: Implement per-connection scoped /myself resolution and explicit saved alias matching in src/kanban/boardFilters.ts; cache by connection/account, retain offline aliases, never treat unresolved Me as All or match unassigned.
- [ ] T088 [US5] CU: Add saved toolbar assignee/Me/type/label/text/clear controls, explicit no-cards-match state and connection-aware binding action to src/kanban/JiraKanbanView.ts; preserve columns and pending notices across filtering.
- [ ] T089 [US5] CU: Add selected-assignee-property alias binding UI in src/modals/kanbanBoard.ts using actual local values per stable connection; store only aliases/connection IDs and preserve existing native filters.
- [ ] T090 [US5] CU: Localize filter controls, unresolved Me/alias actions and no-cards-match state in src/localization/source/en/kanban.yaml and src/localization/source/ru/kanban.yaml.

**Checkpoint**: Validate this story independently before accepting the increment.

---

## Phase 8: User Story 6 — Column colors (Priority: P3)

**Goal**: Persist set/clear color controls and category/neutral defaults with readable light/dark and unsupported-color-mix rendering.

**Independent Test**: Use the actual color control, set and clear an accent, restart, switch light/dark and disable color-mix; header/accent persist or fall back correctly while text remains legible.

- [ ] T091 [P] [US6] CU: Add Vitest color tests in tests/**tests**/kanban/columnColors.test.ts for safe six-digit hex, per-property/fallback column persistence, clear semantics and known category versus neutral defaults.
- [ ] T092 [P] [US6] CU: Add CDP actual color-picker/set/clear cases in tests/e2e/board/us6.mjs with full restart, light/dark screenshots, default/category/neutral cases and forced unsupported-color-mix fallback.
- [ ] T093 [US6] CU: Resolve explicit/category(new/indeterminate/done)/neutral colors in src/kanban/boardModel.ts from already-known scoped status metadata; never fetch Jira per card just for colors.
- [ ] T094 [US6] CU: Add validated set/clear controls for configured and fallback columns in src/modals/kanbanColumns.ts; patch current property config and clear only the chosen accent override.
- [ ] T095 [US6] CU: Apply header/accent solid border/dot fallback and feature-detected optional color-mix tint in styles.css; essential text/background use host theme colors in light/dark.
- [ ] T096 [US6] CU: Localize color set/clear/default labels in src/localization/source/en/kanban.yaml and src/localization/source/ru/kanban.yaml.

**Checkpoint**: Validate this story independently before accepting the increment.

---

## Phase 9: Polish & Cross-Cutting Validation

**Goal**: Close safety/compatibility/performance gates, replace the spike and record actual isolated-checkout results. No builds/tests/e2e run in the documentation checkout.

- [ ] T097 [P] CU: Add cross-story CDP safety checks in tests/e2e/board/safety.mjs for foreign/malformed drops, deleted/reused paths, duplicate keys, missing/expired auth and filtered pending notices; compare unrelated note bytes and assert ledger has only explicit permitted moves.
- [ ] T098 [P] CU: Add isolated capability/e2e checks in tests/e2e/board/compatibility.mjs for missing method/constructor and disabled Bases, localized settings explanation, en/ru UI, touch swipe/scroll versus long-press drag and lifecycle reload cleanup with no stray Jira writes. Assert en/ru missing credentials, expired sessions and failed-authentication outcomes on the scoped path: one localized message and zero legacy helper English Notices; retain unscoped behavior.
- [ ] T099 [P] CU: Add repeated 300-card open/scroll measurements in tests/e2e/board/performance.mjs: time ready-app open through complete painted model (<2 seconds each acceptance run), record environment/field/nesting counts and frame timings, inspect layout and reject per-card opening Jira hydration. Apply the [quickstart acceptance profile](quickstart.md#performance-acceptance-profile) in the isolated Xvfb profile on the deterministic 300-card fixture: prescribed vertical/horizontal scroll traversal, zero main-thread long tasks >100 ms and p95 frame time <=33 ms on every acceptance run; collect rAF/long-task evidence and fail on threshold violations.
- [ ] T100 CU: Use the measured 300-card trace to bound src/kanban/JiraKanbanView.ts rendering/coalescing and stale-session cancellation; preserve conservation/gesture state and record before/after timings if changes are needed.
- [ ] T101 Execute the isolated minimum Obsidian 1.10.1/current desktop matrix using tests/e2e/run-board.sh and record host versions, unavailable capability behavior and results in specs/001-kanban-board/quickstart.md; keep manifest minimum/isDesktopOnly unchanged.
- [ ] T102 Run supported physical Android/iOS test-vault checks from specs/001-kanban-board/quickstart.md for rendering, finger drag/scroll, links, filters, colors, persistence and blocked moves; record device/app/results or explicitly unverified hardware gates, never substitute CDP emulation evidence.
- [ ] T103 CU: After production story suites pass in the isolated checkout, delete src/spike/kanbanSpike.ts and remove its import/unconditional registration/debug commands/local-only write path from src/main.ts; retain only production jira-kanban registration and instance state.
- [ ] T104 CU: Retire tests/e2e/run-spike.sh and tests/e2e/cdp-spike.mjs plus test:e2e:spike in package.json once the board runner replaces their coverage; keep reusable CDP/trust helpers and source fixture lessons, and require the default board runner to execute all story, fault, safety, compatibility and performance suites.
- [ ] T105 In the independent checkout run yarn run build (including locale compilation/type check/bundle), then yarn run validate_locale_once; inspect validator output for en/ru key parity and missing translations even on exit 0, and record results in specs/001-kanban-board/quickstart.md.
- [ ] T106 In the independent checkout run yarn test, yarn run lint and yarn test:e2e:board after spike removal; require real UI/gesture, ledger, fault, full-restart and performance evidence, report unrelated lint failures without weakening checks, and record command/results/artifact locations in specs/001-kanban-board/quickstart.md.

**Checkpoint**: All implementation acceptance evidence recorded; unexecuted hardware/host gates remain explicitly unverified.

---

## Dependencies & Execution Order

Setup and Foundational block all story work. Deliver US1 first as the read-only MVP. US2 and US3 depend on the US1 card/view shell; US3 also uses US2's link exclusion contract for final gesture acceptance. US4 uses the US1 model and US3 move service; its own fixed fixture proves subtask independence without US5. US5 uses US1 plus scoped self/ownership from US3 and US4 for the filtered-child acceptance; its pure predicates do not depend on UI work. US6 uses US1 column controls and optional known metadata from US3, and is independently tested without active filters/cascade. Full acceptance includes all six. Do not describe UI stories as freely parallel: they share view, renderer, modal, styles and localization files.

| Ordered stage / prerequisite                   | Safe parallel group or subsequent chain                                                                                                                                                                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Setup: T001 first                              | T002, T003, T004 in parallel; then T005, T006, T007, T008 serially. Harness requires fake server and fixture generator; runner requires helpers                                                                                                                                            |
| Foundation: T009 after Setup                   | T010, T011 in parallel; then T012, T013, T014, T015 serially. Both foundation suites, including immediate new-connection use, pass before US1; production move proof follows in T049                                                                                                       |
| US1: previous shared/story prerequisites above | Tests T016, T017, T018, T019 in parallel; then T020, T021, T022, T023, T024, T025, T026, T027, T028, T029, T030, T031, T032, T033, T034 serially; execute that story's Vitest/CDP suite after implementation                                                                               |
| US2: previous shared/story prerequisites above | Tests T035, T036, T037 in parallel; then T038, T039, T040, T041 serially; execute that story's Vitest/CDP suite after implementation                                                                                                                                                       |
| US3: previous shared/story prerequisites above | Tests T042, T043, T044, T045, T046, T047, T048, T049, T050 in parallel; then T051, T052, T053, T054, T055, T056, T057, T058, T059, T060, T061, T062, T063, T064, T065, T066, T067, T068, T069, T070, T071, T072, T073 serially; execute that story's Vitest/CDP suite after implementation |
| US4: previous shared/story prerequisites above | Tests T074, T075, T076 in parallel; then T077, T078, T079, T080, T081, T082 serially; execute that story's Vitest/CDP suite after implementation                                                                                                                                           |
| US5: previous shared/story prerequisites above | Tests T083, T084, T085 in parallel; then T086, T087, T088, T089, T090 serially; execute that story's Vitest/CDP suite after implementation                                                                                                                                                 |
| US6: previous shared/story prerequisites above | Tests T091, T092 in parallel; then T093, T094, T095, T096 serially; execute that story's Vitest/CDP suite after implementation                                                                                                                                                             |
| Polish: all stories accepted                   | T097, T098, T099 in parallel; T100 follows measured benchmark. Then T101, T102 evidence gates, T103, T104, T105, T106 serially; missing hardware is reported, not a silent pass                                                                                                            |

Within US3 the serial chain is deliberate: context before auth/API helpers; metadata before mapping/target validation; writer and durable store before move dispatch; shared service before drag/view lifecycle wiring. Journal reconciliation and new moves use the same plugin-scoped locks to prevent a refresh overwriting a concurrent move. Rename/delete handling never substitutes a global key-cache file. Full app restart tests use the same temporary vault/profile only within that run.

## Parallel Examples Per Story

These are future implementation execution options. Test authoring is independent across files; running assertions waits for that increment's implementation and fixtures. Shared-file edits stay serial.

- US1: T016 (`tests/__tests__/kanban/boardConfig.test.ts`); T017 (`tests/__tests__/kanban/boardModel.test.ts`); T018 (`tests/__tests__/kanban/view.test.ts`); T019 (`tests/e2e/board/us1.mjs`).
- US2: T035 (`tests/__tests__/kanban/cardRenderer.test.ts`); T036 (`tests/__tests__/kanban/cardInteractions.test.ts`); T037 (`tests/e2e/board/us2.mjs`).
- US3: T042 (`tests/__tests__/kanban/requestContext.test.ts`); T043 (`tests/__tests__/kanban/kanbanConnection.test.ts`); T044 (`tests/__tests__/kanban/movePermissions.test.ts`); T045 (`tests/__tests__/kanban/moveService.test.ts`); T046 (`tests/__tests__/kanban/kanbanMove.test.ts`); T047 (`tests/__tests__/kanban/pendingSync.test.ts`); T048 (`tests/__tests__/kanban/boardDrag.test.ts`); T049 (`tests/e2e/board/us3.mjs`); T050 (`tests/e2e/board/us3-pending.mjs`).
- US4: T074 (`tests/__tests__/kanban/subtasks.test.ts`); T075 (`tests/__tests__/kanban/subtaskActions.test.ts`); T076 (`tests/e2e/board/us4.mjs`).
- US5: T083 (`tests/__tests__/kanban/boardFilters.test.ts`); T084 (`tests/__tests__/kanban/meIdentity.test.ts`); T085 (`tests/e2e/board/us5.mjs`).
- US6: T091 (`tests/__tests__/kanban/columnColors.test.ts`); T092 (`tests/e2e/board/us6.mjs`).

## Implementation Strategy

1. Use a dedicated implementation checkout; keep the user's active Obsidian plugin directory and screen untouched. Install with yarn only and keep manifest minimum 1.10.1/mobile support.
2. Finish Setup/Foundation and US1. Validate UI creation, conservation, live notes, grouping and restart as a useful read-only MVP. No Jira request is required to open it.
3. Add US2 then US3. Fault and ledger tests are required acceptance for writes, including durable state before sending and zero automatic replay after restart. Preserve explicit-rejection note bytes.
4. Add US4, US5 and US6 as individually verified increments. Use fixed fixtures for each suite so filtering/cascade/colors do not mask another story's failures.
5. Complete safety/compatibility/performance gates, retire the spike only after replacement proof, then rerun full unit/build/locale/lint/board acceptance. Record missing physical devices or old host binaries as unverified, not passed.

## Consistency Self-Check

Names are `jira-kanban`, `jiraKanban`, persisted connection-record `connectionId: string`, plugin `pendingKanbanSync`, `pending-sync` result and `Pending synchronization` user state. Separate `outdatedKanbanStatus` holds OutdatedStatusDiagnosticV1 and optional MoveResult/CardRenderInput outdatedStatus; it is never a pending cause or scheduled recovery entry. FR-015a and accepted C-001 variant A are synchronized. Source paths are existing integration points or concrete proposed files; no production debug command is a test dependency.

Current SC-005 requires both exception branches to pass:

- Pending remains visibly marked with an actionable reason while Jira is unreachable, the exact note is unwritable/identity-unsafe or current source membership cannot be validated; the first eligible refresh with reachable Jira, a writable identity-safe note, validated current source membership and successful persistence synchronizes in one pass and durably clears without issue mutation replay. A closed originating view with unsupported native source filters/formulas or any source `limit` remains pending until reopening supplies current Bases query validation; supported folder/extension/and/or sources without a source `limit` can recover in the background.
- An already stale note rejected by Jira remains byte-identical in its local-model column, with Jira's reason and a separate durable outdated warning through rerender/reopen/restart. Verified regular-sync completion with usable fetch-captured evidence, successful move or pending reconciliation clears it only after exact-file/mapping/persisted canonical-status agreement and durable removal; confirmed issue/note disappearance also clears it; no rejection-time note write or pending enrollment.

T045/T049 assert stale diagnostic → successful status move clearance; T047/T050 assert both SC-005 branches, real normal-sync fetch/writer/observer provenance and diagnostic + pending → successful recovery, with failed/ambiguous repair retention. US3 desktop runtime evidence is recorded in the checkpoint and implementation report above. Physical mobile and minimum-host gates remain unverified.

## Requirements Coverage

Every FR and SC has task traceability below. Mapping alone does not prove execution; completed tasks and the story checkpoint record executed checks. Both current SC-005 branches passed the isolated desktop acceptance; later-story and hardware gates remain separate.

| Requirement | Implementation / proof task IDs                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| FR-001      | T028, T029, T030, T031, T019                                                                         |
| FR-002      | T021, T022, T023, T026, T019, T016                                                                   |
| FR-003      | T027, T026, T017, T019                                                                               |
| FR-004      | T023, T024, T017, T019                                                                               |
| FR-005      | T021, T022, T027, T088, T094, T019, T085, T092, T009, T016                                           |
| FR-006      | T024, T026, T018, T019, T002                                                                         |
| FR-007      | T038, T035, T037                                                                                     |
| FR-008      | T038, T039, T036, T037                                                                               |
| FR-009      | T025, T039, T036, T037                                                                               |
| FR-010      | T021, T023, T038, T035, T037, T016                                                                   |
| FR-011      | T033, T040, T037                                                                                     |
| FR-012      | T067, T068, T069, T049, T001                                                                         |
| FR-013      | T053, T055, T064, T044, T049                                                                         |
| FR-014      | T067, T070, T072, T048, T049                                                                         |
| FR-015      | T066, T045, T049, T050                                                                               |
| FR-015a     | T062, T063, T066, T070, T071, T047, T050, T009, T010                                                 |
| FR-016      | T054, T059, T060, T065, T046, T049                                                                   |
| FR-017      | T065, T064, T044, T049                                                                               |
| FR-018      | T064, T045, T049                                                                                     |
| FR-019      | T012, T013, T051, T052, T057, T058, T042, T043, T049, T009, T010, T014, T015                         |
| FR-020      | T014, T061, T071, T042, T045, T047, T049, T010                                                       |
| FR-021      | T053, T064, T045, T049                                                                               |
| FR-022      | T077, T078, T079, T074, T076                                                                         |
| FR-023      | T078, T080, T081, T075, T076                                                                         |
| FR-024      | T078, T075, T076                                                                                     |
| FR-025      | T077, T078, T074, T076                                                                               |
| FR-026      | T080, T081, T075, T076                                                                               |
| FR-027      | T067, T078, T055, T075, T076, T097                                                                   |
| FR-028      | T056, T086, T087, T088, T089, T083, T084, T085                                                       |
| FR-029      | T088, T083, T085                                                                                     |
| FR-030      | T077, T086, T074, T083, T085                                                                         |
| FR-031      | T094, T091, T092                                                                                     |
| FR-032      | T093, T095, T091, T092                                                                               |
| FR-033      | T095, T092                                                                                           |
| FR-034      | T020, T032, T018, T098, T101, T103                                                                   |
| FR-035      | T033, T068, T069, T098, T102, T001                                                                   |
| FR-036      | T059, T060, T061, T055, T063, T046, T097, T050, T002, T103, T042, T051                               |
| FR-037      | T034, T041, T073, T082, T090, T096, T098, T105, T042, T052                                           |
| SC-001      | T028, T029, T019                                                                                     |
| SC-002      | T023, T024, T077, T017, T074, T019, T076                                                             |
| SC-003      | T064, T066, T049                                                                                     |
| SC-004      | T064, T067, T044, T045, T049                                                                         |
| SC-005      | T066, T062, T063, T070, T047, T050, T009, T045, T049, T064, T071, T073, T059                         |
| SC-006      | T004, T024, T026, T099, T100, T106                                                                   |
| SC-007      | T078, T075, T076                                                                                     |
| SC-008      | T022, T019, T037, T076, T085, T092, T106                                                             |
| SC-009      | T004, T087, T088, T085                                                                               |
| SC-010      | T003, T005, T006, T007, T008, T019, T037, T049, T050, T076, T085, T092, T104, T106, T002, T011, T103 |

### Explicit reverse mappings added from the analysis

| Task | Supported requirements          |
| ---- | ------------------------------- |
| T001 | FR-012, FR-035                  |
| T002 | FR-006, FR-036, SC-010          |
| T009 | FR-005, FR-019, FR-015a, SC-005 |
| T010 | FR-019, FR-020, FR-015a         |
| T011 | SC-010                          |
| T016 | FR-002, FR-005, FR-010          |
| T103 | FR-034, FR-036, SC-010          |

## Task Totals

| Phase / story                                                                      |   Tasks |
| ---------------------------------------------------------------------------------- | ------: |
| Setup (Shared Infrastructure)                                                      |       8 |
| Foundational (Blocking Prerequisites)                                              |       7 |
| User Story 1 — View synced issues as a board grouped by status (Priority: P1, MVP) |      19 |
| User Story 2 — Rich cards with clickable data (Priority: P1)                       |       7 |
| User Story 3 — Move cards between columns and update Jira (Priority: P1)           |      32 |
| User Story 4 — Subtasks grouped under their parent (Priority: P2)                  |       9 |
| User Story 5 — Filter cards (Priority: P2)                                         |       8 |
| User Story 6 — Column colors (Priority: P3)                                        |       6 |
| Polish & Cross-Cutting Validation                                                  |      10 |
| **Total**                                                                          | **106** |

Coverage: **38/38 FRs** (including FR-015a) and **10/10 SCs** mapped to valid task IDs. Parallel groups: Setup, Foundation, US1, US2, US3, US4, US5, US6, Polish (nine groups). All 106 task lines have sequential IDs and concrete paths.
