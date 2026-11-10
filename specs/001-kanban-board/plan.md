# Implementation Plan: Jira Kanban Board

**Branch**: existing checkout `master`; feature identifier `001-kanban-board` (no branch created) | **Date**: 2026-11-10 | **Spec**: [spec.md](spec.md)

**Input**: `specs/001-kanban-board/spec.md` and the authoritative [spike findings](../../docs/research/kanban-spike-results.md).

**Status**: Design synchronized with owner-accepted C-001 variant A (FR-015/FR-015a/SC-005); implementation tasks are in [tasks.md](tasks.md). Explicit rejection restores the card and leaves the note unchanged. Unknown outcomes and confirmed remote changes with failed local synchronization are durably marked pending until read-only Jira reconciliation succeeds. No automatic move retry or reverse transition. This phase changes design documents only.

## Summary

Evolve `jira-kanban-spike` into this plugin's `jira-kanban` custom Bases view over locally synced notes. Merge native `data.groupedData` with our persisted columns, preserving empty columns and putting remaining values into Unlisted or No value. Use native property selection and sort, saved board filters, rich clickable cards, independent nested subtasks, and custom column/color controls.

Use SortableJS for mouse/touch drag and a service that validates current Jira permissions, submits exactly the requested transition or field change through the note's connection, and writes the affected local property only after confirmation. Preserve `minAppVersion: 1.10.1` behind capability checks. Persist pending-sync markers before dispatch; explicit or scheduled refresh reads current Jira status/affected field, patches only the captured note property, and clears the marker after local persistence. Never replay a move during recovery.

## Technical Context

**Language/Version**: TypeScript ^6.0.3 declared in package.json; target ES2018, Node16 module resolution, noImplicitAny/strictNullChecks. Node 22 is required by the existing CDP client, not the mobile plugin.

**Primary Dependencies**: Obsidian runtime and Bases API; installed Obsidian typings 1.12.3 reported by the spike; esbuild 0.25, YAML 2.7, Vitest 4.1/jsdom. Add bundled SortableJS plus its types during implementation, selecting and locking its version with yarn. No dependency installation in this phase.

**Storage**: Markdown frontmatter is the card data source. The `.base` view holds native filters/groupBy/order/sort plus a versioned `jiraKanban` JSON string through `config.set`. Plugin data.json continues to hold connections/credentials; add persisted `connectionId: string` to each connection, a versioned `outdatedKanbanStatus` diagnostic store and a versioned `pendingKanbanSync` journal through additive settings normalization. The journal contains only operation/file/connection/field identifiers and recovery state, never credentials or replay payloads. Serialize settings saves so concurrent journal/auth/config updates are not lost. Credentials, the journal and the separate outdated diagnostic never enter a `.base` file. `pendingSyncStore.ts` owns both durable stores; outdated warnings survive rerender/reopen/restart and clear on verified regular-sync completion, successful move or successful pending reconciliation only after exact-file/mapping/persisted canonical-status agreement and durable diagnostic removal, or on confirmed issue/note disappearance. Failed/ambiguous repair retains them. Diagnostics stay outside the pending scheduler; an independent pending entry may recover and clear both stores under their own rules.

**Testing**: Existing `yarn test`; extend Vitest with board suites. Evolve `yarn test:e2e:spike` into `yarn test:e2e:board`, retaining Xvfb, separate profile/vault, and CDP. Use real mouse/touch gestures, loopback fake Jira with request ledger, full isolated app restarts and 300-card fixtures. See [quickstart.md](quickstart.md).

**Target Platform**: Desktop Obsidian and mobile where Bases is supported/enabled. Keep minimum 1.10.1 and isDesktopOnly false. Guard constructor/method availability before evaluating the Bases subclass; honor registration returning false. Avoid required APIs introduced in 1.10.2/1.14.3.

**Project Type**: Existing Obsidian community plugin, bundled CommonJS; feature modules inside this plugin.

**Performance Goals**: SC-006: 300-card board ready <2 seconds from open in an already-running isolated app; scrolling requires zero main-thread long tasks >100 ms and p95 frame time <=33 ms on the [quickstart workload](quickstart.md#performance-acceptance-profile). SC-003: permitted Jira move and local confirmation <3 seconds with the quickstart fake-Jira profile of 300 ms per request. SC-001: UI creation <2 minutes; SC-009: Me filter <10 seconds. These are targets, not spike measurements.

**Constraints**: No live JQL source, separate plugin, standalone ItemView, Catalyst dependency, linked-issue resolution, rank writes, re-parenting, swimlanes or WIP enforcement. Cascade is explicit and reports per-issue outcomes. Move writes affect only board-member notes. Tests never use the user's display/profile.

**Scale/Scope**: Six user stories, 38 functional requirements (FR-001–037 plus FR-015a), hundreds of cards, multiple Jira connections, English/Russian YAML localization. Reserve a disabled WIP field only.

## Constitution Check

The constitution is an unfilled template: **no ratified principles yet**. Sample principles are not rules; leave the constitution unchanged.

| Gate                               | Before research                | After design                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ratified constitutional principles | None; no applicable violations | None; no applicable violations                                                                                                                                                                                                                                                                                                                                                        |
| Brief scope/fixed decisions        | Pass                           | Pass: design documents only; fixed Bases/columns/transitions/subtask/version choices retained                                                                                                                                                                                                                                                                                         |
| Evidence for host behavior         | Spike available                | Pass with limits: 1.15.0 spike and 1.10.0 API annotations; minimum-version/mobile runtime execution unverified                                                                                                                                                                                                                                                                        |
| Consistent acceptance criteria     | Investigate SC-005             | Accepted C-001 variant A implemented in design: rejection unchanged; uncertainty/local-sync failure marked pending; refresh reads only. SC-005 explicitly retains pending until reachable/writable safe recovery and a separate outdated warning until verified regular sync, successful move or pending reconciliation repairs pre-existing staleness, or disappearance is confirmed |

**Recorded decision C-001 (variant A)**: The owner narrowed FR-015 to explicit Jira rejections and accepted FR-015a plus the pending exception in SC-005. Unknown transport outcomes and confirmed changes with failed local synchronization remain visibly pending across restarts; explicit or scheduled refresh reads current Jira state, updates the exact note and clears the marker after success. No automatic retry or rollback transition. See [recorded reasoning](research.md#recorded-decision-c-001-variant-a).

### Technical gates

- Persist a minimal pending journal entry before any POST/PUT. If persistence fails, do not send the move. On restart an incomplete entry is conservatively pending, with no write dispatch.
- Classify pre-send failure, explicit Jira rejection, ambiguous send outcome, and remote-confirmed/local-sync failure separately. Preserve FR-015's unchanged-note rejection behavior.
- Explicit Refresh and a plugin-owned 60-second scheduler reconcile only pending entries through scoped GETs and targeted local writes; no transition/PUT retry, rollback or startup mutation. Resume scheduling after layout readiness; reconnect failures retain the marker and reason.
- Keep the pending badge, accessible issue notice and blocked repeat moves visible across views, filters and restart. Remove a pending recovery marker only after canonical read, guarded local patch and persisted journal clearance. Definite rejection/cancellation removes the pre-dispatch entry without writing the note.
- Compare captured local status with scoped current Jira status during preflight/drop. Persist confirmed mismatches in `outdatedKanbanStatus`, return optional diagnostic data and render localized warnings across rerender/reopen/restart. The state owner consumes the normal updateJiraToLocal completion callback with additive RegularSyncEvidence: fetch-captured connectionId/account, key, exact file/mapping and actually returned canonical Jira status. Missing/ambiguous evidence or omitted status retains the warning; never infer the account from current selection or URL alone. Verify persisted status through the same exact-file/mapping/canonical-read checks as pending clearance, then durably remove the diagnostic before UI clearance. Apply the same checks to successful moves and successful pending reconciliation, including diagnostic + pending → successful recovery; failed/ambiguous repairs retain diagnostics and any pending markers under independent rules. Confirmed issue/note disappearance also clears only the diagnostic. Ordinary edits/metadata reads never clear it; never enroll rejected stale notes in the pending scheduler. Prove the To Do/In Progress/rejected Done fixture separately from aligned rejection.
- Scoped API calls omit inherited headers/secrets/raw bodies/unsafe error logs. Scoped auth returns typed reasons for one localized board message, suppressing helper-side English Notices while retaining unscoped behavior.
- Validate native Bases capability before subclass evaluation; run 1.10.1/current-host and physical mobile gates in isolated profiles. Generalize Xvfb/CDP tests and measure 300-card performance before release.

**SC-005 acceptance**: Pending recovery retains its visible marker and actionable reason while Jira is unreachable or the exact note is unsafe/unwritable; the first reachable, writable, identity-safe refresh restores agreement in one pass. An already stale note rejected by Jira remains byte-identical and displays a separate persistent “local status is outdated” warning until verified regular sync, successful move or pending reconciliation repairs status and durably removes the diagnostic (or confirmed issue/note disappearance). These are the current two exceptions, with no rejection-time note write, extra pending cause, replay or reverse transition.

## Project Structure

### Documentation (this feature)

```text
specs/001-kanban-board/
├── spec.md                         # Assumptions corrected; timing-definition pointers added
├── checklists/requirements.md      # Existing, unchanged
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── view-config.md
│   ├── columns-and-cards.md
│   └── moves.md
├── quickstart.md
└── tasks.md                        # Story-organized implementation/validation checklist
```

`tasks.md` now covers Setup, Foundational, US1–US6 and final validation with FR/SC traceability.

### Source Code (repository root, proposed implementation)

```text
src/
├── main.ts                          # Replace spike registration; initialize shared move service
├── kanban/
│   ├── registerKanbanView.ts         # Runtime guard; load/define subclass only after guard
│   ├── JiraKanbanView.ts             # Bases lifecycle, snapshots, toolbar
│   ├── boardConfig.ts               # Validation/versioning/native grouping adapter
│   ├── boardModel.ts                # Column merge, indexes, parent graph
│   ├── boardFilters.ts              # Saved assignee/me/type/label/text filters
│   ├── cardRenderer.ts              # Ordered Values/links/nesting/owned Components
│   ├── boardDrag.ts                 # Sortable adapter, permissions, touch, teardown
│   ├── moveService.ts               # Scoped validation/write/confirmation and per-issue locks
│   └── pendingSyncStore.ts          # Pending journal/recovery; separate outdated store and regular-sync observer
├── interfaces/kanban.ts             # Types described in contracts/
├── commands/createKanbanBoard.ts    # register*Command with checkCallback
├── commands/index.ts               # Export registration
├── modals/kanbanBoard.ts            # Source/base name/connection, UI creation
├── modals/kanbanColumns.ts          # Column order/collapse/color/target bindings
├── modals/kanbanMove.ts             # Action choice and explicit cascade confirmation
├── api/base.ts                     # Explicit request context and sanitized scoped logging
├── api/auth.ts                     # Scoped headers/auth/401 retry; typed localized outcomes, no helper Notices
├── api/issues.ts                   # Detailed transitions/edit metadata/scoped reads and writes; fetchIssue captured context
├── api/self.ts                     # Scoped single-user result
├── tools/kanbanConnection.ts        # Resolve note provenance to stable connection IDs
├── commands/getIssue.ts            # fetchAndOpenIssue captures fetch-time sync evidence
├── file_operations/getIssue.ts     # createOrUpdateIssueNote threads optional evidence to the normal writer
├── tools/mapObsidianJiraFields.ts   # Single-field conversion; updateJiraToLocal evidence/completion callback
├── file_operations/kanbanMove.ts    # Exact file/property write after confirmation
├── settings/default.ts             # connectionId: string; pending journal and outdated diagnostic defaults
├── settings/components/ConnectionSettingsComponent.ts # Generate/persist new connectionId in Add handler before use
├── settings/JiraSettingTab.ts       # Localized unavailable-Bases explanation
├── tools/migrateSettings.ts         # Normalize IDs, preserve existing active connection
└── localization/source/{en,ru}/
    ├── kanban.yaml                 # View/filter/column/move messages
    └── commands/kanban.yaml         # Creation command and capability text

tests/
├── __tests__/kanban/                # Config/model/filter/move/renderer/guard suites
├── __mocks__/obsidian.ts            # Bases/file mocks for unit behavior only
└── e2e/
    ├── run-board.sh                 # Evolve run-spike.sh
    ├── cdp-board.mjs                # Evolve cdp-spike.mjs, isolated suite runner
    ├── board/                      # helpers.mjs and one actual-gesture suite per story
    ├── fake-jira.mjs                # Loopback state and request ledger
    ├── cdp-client.mjs               # Reuse
    ├── enable-plugins.mjs           # Reuse isolated trust setup
    └── fixtures/board/              # Notes/base/API fixtures, 300-card generator
styles.css                          # Scoped styles/themes/color-mix fallback
package.json / yarn.lock             # Sortable dependency and board e2e command
```

**Structure Decision**: Keep feature view/model/drag code in src/kanban, integrating through existing commands/modals/api/tools/file_operations patterns. Views never call requestUrl or write frontmatter directly. Shared API changes remain limited and backward compatible. Remove src/spike/kanbanSpike.ts, its import/unconditional registration, debug commands, singleton active-view state and local-only write path as the real feature replaces them. The minimal regular-sync integration is fetchAndOpenIssue (src/commands/getIssue.ts) → fetchIssue (src/api/issues.ts, optional captured RequestContext) → createOrUpdateIssueNote (src/file_operations/getIssue.ts) → updateJiraToLocal (src/tools/mapObsidianJiraFields.ts) → pendingSyncStore.ts observer. Capture connection/account/API version, key, existing exact file and mapping before await; attach status only from the actual response, preserve configured fields and existing caller defaults, and retain the warning when evidence is unusable. See [sync evidence](data-model.md#regular-sync-evidence). No general sync/cache refactor. Do not refactor the global key-only cache; the board owns scoped connection/key/path indexes and exact file references.

## Phase 0 — Research decisions

[research.md](research.md) records evidence, rationale and alternatives for all eight open points. Native filters define the source; saved board filters supply FR-028 shortcuts/text. SortableJS supplies touch-capable drag. Required transition inputs block with a reason/Jira link in v1. Request-scoped per-note connections and targeted frontmatter writes follow Jira write/readback confirmation. Minimum host/mobile execution remain validation gates. C-001 variant A is recorded with durable pending state and GET-only refresh recovery; both current SC-005 branches have required acceptance coverage, including the independently durable outdated warning.

## Phase 1 — Design and implementation sequence

1. **US1**: Capability wrapper, UI creation, versioned config, native grouping adapter, column merge/fallback buckets, onDataUpdated handling. Default grouping is mapped note.status; no native groupOrder.
2. **US2**: File identities, key/summary, config.getOrder fields, typed missing values, explicit safe URL/markdown links before Value.renderTo, link/body isolation and layout bounds.
3. **US3**: Scoped API/auth, ownership bindings, detailed transitions, editable fields, checking/blocked drag states, no-op, per-issue serialization and confirmation-before-write. Implement accepted C-001 classification, durable pending markers, explicit/scheduled reconciliation, separate persistent outdated warnings cleared by verified regular-sync or successful move/reconciliation status repair with durable removal, sanitized scoped logs, typed localized auth and fault injection; never retry or roll back a move.
4. **US4**: Filtered parent index, cycles/duplicate guards, nested/flat modes, child propagation isolation, confirmed cascade and per-issue results.
5. **US5/6**: Saved toolbar filters and connection-aware Me binding; column order/collapse/color controls, category defaults, theme-safe fallback CSS.
6. **Validation**: Generalize the autonomous harness; cover every story/edge case, benchmark 300 cards, verify minimum host/physical mobile, remove spike code and retain unrelated behavior.

| Requirements                             | Planned proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-001–006, SC-001/002/006/008           | Unit merge/config/update tests; UI create/restart, grouping switch, empty/unlisted/null, file events, 300-card timing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| FR-007–011                               | Renderer tests; CDP actual link/body clicks, property order, long/missing values                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| FR-012–021 including FR-015a, SC-003/004 | Fake Jira ledger and CDP mouse/touch drags: allowed/blocked/loading/no-op/stale/non-status, scoped concurrent moves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| FR-022–027, SC-007                       | Filter-before-nesting/cycles/duplicates; child/parent drag/click, flat/orphan, confirmed cascade mixed results                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| FR-028–030, SC-009                       | Me per connection, type/label/text, no matches, filtered parent, restart persistence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| FR-031–033                               | Actual color UI set/clear, light/dark, unsupported color-mix fallback, full restart                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| FR-034–037, SC-010                       | Missing/disabled Bases, touch/physical mobile, write scope, en/ru UI and autonomous process isolation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| FR-015a, SC-005                          | Lost-response commit/no-commit, canonical-read failure and local-write failure injection; badge/notice + journal survive full restart; reachable refresh with a writable identity-safe note restores agreement, clears marker, and ledger proves zero replay/rollback. Explicit rejection preserves bytes; aligned rejection agrees immediately, while To Do/In Progress/rejected Done retains the outdated warning through rerender/reopen/restart until verified regular-sync or successful move/reconciliation status repair (or confirmed disappearance), with no diagnostic-only pending scheduling. Prove real normal-sync fetch → writer → observer under mid-flight selection change, same-URL accounts and omitted status; stale diagnostic → successful status move; diagnostic + pending → successful recovery; failed/ambiguous repair retains the warning |

## Complexity Tracking

No constitutional violations need justification. Scoped request context is required by FR-019/020; temporarily switching the global connection races. SortableJS is the sole proposed runtime dependency and addresses mobile drag. No new backend or storage system.

## Planning validation and limits

Inspected mandatory inputs, setup scripts/template/constitution, auth/self/import helpers and local project skill references. Public sources are linked in research. Reported spike 20/20 is prior evidence, not a run from this phase.

Validate artifact links/sections/references/write scope. Do not build/run application suites from this planning checkout: builds rewrite compiled locales/main.js; e2e creates files outside the brief's permitted directory. No feature implementation exists to validate. Tests/performance/mobile evidence belong to implementation. Accepted C-001 and both SC-005 exception branches are synchronized across artifacts; all implementation/runtime acceptance remains unverified in this documentation phase.
