# Folder automation — current implementation

Use for scheduling, background pulls, optional JQL creation and rule settings.
For manual refresh use [Kanban architecture](kanban-architecture.md).
Task/acceptance history belongs in `specs/004-kanban-sync-automation/` and
`specs/006-jql-assisted-refresh/`, not this guide.

## Current scheduled refresh and JQL flow

`src/sync/pullService.ts` and `src/sync/folderIssueImport.ts` pass dependency
HTTP observations separately from mapping outcomes. `src/automation/folderRefresh.ts`
halts the affected account on 401/403/429 and persists the longest observed
Retry-After for 429 even for unused aliases. Late physical responses may report
throttling, never commit notes. The report localizes `related-read-failed`.
For dependent notes compare the exact prepared projection before bootstrap;
do not project a second time without snapshots or bypass editor/journal checks.

This is a plugin-owned folder service, **not a board timer**. It runs only while
Obsidian/plugin are running, without an open board.

```text
JiraPlugin → AutomationRuntime.start
  → AutomationScheduler.evaluate → persisted slot claim
  → FolderRefresh.run
      → existing folder descendants → PullService.refresh
      → optional captured JQL sources → runJqlAddition → importFolderIssue
          → shared lease/materializer → exact readback/stamp
  → persisted result and next cursor
```

1. `src/automation/automationRuntime.ts` starts after journal readiness and owns
   registered 30s/focus/visibility checks. Unload invalidates queued work/commits.
2. `src/automation/automationStore.ts` validates opaque optional `jiraAutomation`.
   New disabled rules have `state:null`; enabled rules require an existing folder
   and cursor. Changed edits increment revision. Persist claims/advance cursor
   before I/O, not after successful network work.
   `validAutomationFolder` without configDir checks only normalized syntax for
   persisted decoding; runtime modal/add/edit pass the actual `Vault.configDir`.
   A config-directory relocation never silently deletes or corrupts saved rules.
   Runner/import guards reject the live config root/descendants (also after
   awaits); root enumeration skips config children. Shared comparison belongs to
   `src/tools/filesUtils.ts:isVaultConfigPath`, not a hardcoded directory name.
3. `src/automation/scheduler.ts` evaluates due slots and drains work serially.
   Startup/gaps >=90s coalesce or skip missed slots according to catch-up.
   Already claimed work is not replayed; unfinished startup claims are interrupted.
   Long runs advance from completion. Live timezone changes rebase the cursor.
4. `src/automation/folderRefresh.ts` snapshots segment-aware descendants once,
   not the whole vault on every tick. It processes exact targets sequentially,
   counts local notes separately and yields every 20 operations.
5. Proven Jira notes go through `src/sync/pullService.ts`. JQL never filters this
   existing-note refresh. Pulls retain captured account/file/key/mapping identity,
   pending/outdated/creation exclusion, full-content hash and all-open-editor checks.
6. Explicit opt-in `jqlAddition` then runs `src/sync/jqlAddition.ts` with saved
   account proof and bounded discovery. `src/sync/folderIssueImport.ts` reuses the
   shared lease, persisted vault-wide lookup, full GET/materializer/readback/stamp.
   It uses the exact existing rule folder and current import filename/template
   defaults, without board bindings. It never recreates a deleted folder.
7. Live revision/disable/delete/unload/account guards apply through actual dispatch
   and atomic commit. Existing verified notes anywhere prevent duplicate creation.
   No silent account fallback, remote mutations, note opening, focus changes,
   per-note Notices or rollback of partial created notes.
8. Persist typed counts/details and next state. Partial/interrupted attempts never
   replace Last full success. There is no separate Run now command, global master
   switch or status-bar service; do not document these as existing controls.

## Evidence, transport and persistence

- `src/tools/cacheUtils.ts:automaticNoteIssueResolution` requires exact scoped
  stamps or unique canonical REST provenance. A key, display link or sole account
  is not permission. Default key/status roles only; aliased/ambiguous roles skip.
- `src/tools/mapObsidianJiraFields.ts` owns strict projection/guarded commits;
  `src/tools/mappingContract.ts` owns shared contract calculations;
  `src/sync/pullEvidence.ts` owns verified receipt publication;
  `src/kanban/refreshBaselines.ts` is the evidence store.
- A complete operation-local receipt proves full-fields response provenance,
  complete mapping, expected intermediate bytes and exact committed readback.
  Batch-search/restricted-field/unproven responses and late snapshots cannot seed.
  Ordinary commands without active related properties use separate frontmatter
  and body phases. Related mappings prepare both before one guarded commit.
- No baseline plus differing projection means skip, not overwrite permission.
  Equal-projection read-only bootstrap holds the same lease. Without related
  properties, recheck `requireUnchanged` on converter reevaluation; with them,
  use the single prepared projection. Neither path may turn bootstrap into a
  write. Open editors means any Markdown source leaf, not just focus.
- `src/api/base.ts` / `src/api/auth.ts` carry typed status/deadline and dispatch
  predicates before auth, physical dispatch and session retry. Late cancelled login
  results are discarded. Login 429 must not become an ordinary 401.
- `src/api/retryAfter.ts` accepts one case-insensitive header: delta seconds or a
  canonical future HTTP date. Malformed/duplicate/past/unbounded values retain the
  status and use the 60s fallback. Auth/429 halt that account's remaining work.
- Root account cooldowns merge by max across rules/restart and survive rule deletion.
  Uncertain persistence latches dispatch off for the plugin until reload.
  Future/corrupt settings and recovery payloads stay opaque; no silent reset.
- `automationPolicy`: 100 rules, 10000 targets, 200 problem details plus omitted
  count. Additive JQL: 10 rows, 1000 matches per source; overflow fails before
  materializing a silently truncated source. Old rules without JQL remain valid.
- Reuse existing issue/property coordination; do not add another limiter, timer
  per rule, store framework or queue. Do not repurpose pending recovery scheduling.

## Calendar owner and editor

- `src/automation/cronSchedule.ts` wraps pinned Croner, paused/unnamed with no
  callbacks/library timers. It is the only preview/runtime evaluator.
- `src/automation/scheduleEditor.ts` projects simple controls to cron, the only
  persisted schedule: minutes 1–60; hours 1–24 + minute; days 1–31 + time;
  selected weekdays + time; months 1–12 + day/time.
- These are calendar steps, not elapsed durations: minute/hour reset at hour/day,
  day steps at month start, month steps in January. Missing month days are skipped.
  Complex cron stays advanced/unchanged until explicit replacement.
- Preview uses device timezone, shown once, with three vertical dates refreshed
  as time passes. Native `input type="time"` remains the host's picker.
- Spring-gap civil minutes are skipped; repeated fall-back civil minutes are
  suppressed by a watermark. Zone changes rebase instead of burst catch-up.
- Only successful fixed-epoch cron validation is cached (100 entries); explicit
  zone formatters are bounded to 8. Mutable rules/state/cooldowns still validate
  on reads and writes; read results are detached clones, not cached permissions.

## Settings UI reuse and behavior

- `src/settings/components/AutomationSettingsComponent.ts` owns the collapsible
  section, Add action, saved-rule cards and shared Add/Edit modal-opening callback.
  Add is inside expanded content, before the list; descriptions remain visible
  when collapsed. Opening/Cancel never persists a placeholder.
  `.jira-automation-rule-list` is a named focusable region bounded at
  `min(28rem, 50vh)` by `src/styles/settings.css`; Add is outside this scroller.
  Every saved rule remains rendered, including last-rule edit/remove actions.
  The existing native extra-icon controls have tab stops and owner-registered
  Enter/Space activation; keep those handlers with the component lifecycle.
- Saved cards show folder, readable schedule, immediate Enabled, native edit/delete
  icons, upcoming dates and labelled persisted result/history. New rules start
  disabled. Transient save/remove feedback uses native `Notice`, not a result strip.
- `src/automation/AutomationRuleModal.ts` uses native Modal/Setting,
  `src/kanban/inspectorLayout.ts` scroll/footer and
  keeps draft help inside its scrolling list. Short-mobile header/footer spacing
  is shared in `src/styles/kanban/dialogs.css`. It also reuses
  `src/settings/components/FolderSuggest.ts`. Folder/schedule/catch-up/JQL are
  Apply-only drafts; an untouched empty field is not an explicit root selection.
  Invalid drafts disable Apply without overwriting the saved rule.
- `src/kanban/JqlAdditionEditor.ts` and scoped
  `src/settings/components/JQLPreview.ts` retain explicit query context.
  `src/sync/jqlAdditionConfig.ts` owns shape/bounds; store reads must not import
  network execution. Changed accounts cannot inherit creation permission.
- Details start collapsed. Native search filters rendered path/localized reason
  case-insensitively without saves/Jira. Only the list scrolls (18rem/45vh);
  summary/search and omitted-count caveat remain visible. Search survives the 1s
  UI sampler for the same result and resets for a new result.
- `src/settings/CollapsibleSection.ts:setDescription`, native controls,
  `src/modals/ConfirmModal.ts` localized labels and `src/styles/settings.css`
  own shared presentation. Preserve keyboard names, portal/focus behavior and
  component-owned interval/modal/suggestion cleanup.

## Verification commands and pitfalls

- Targeted: `yarn test tests/__tests__/automation --maxWorkers=2` and
  `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`.
- Native: `bash tests/e2e/run-board.sh --suite v2-folder-automation`,
  `v2-schedule-editor`, `v2-automation-details`, `v2-automation-safety`,
  `v2-jql-folder`. Use fresh `E2E_WORKDIR` per isolated scenario.
  `v2-settings-inventory` checks 100 disabled persisted rules, PageDown/last
  edit/Add/Cancel, normal/narrow EN/RU theme screenshots and shared section
  chevron transitions/reduced motion without Jira requests. It does not prove
  physical-phone behavior or execute scheduled pulls.
- Workload: `E2E_AUTOMATION_LOAD=1 JIRA_LATENCY_MS=5` with
  `v2-folder-automation`: 1000 notes/20 folders/rules, real minute scheduling,
  HTTP/readback/no-op hashes/mtimes and heartbeat/claim metrics.
- DST: `E2E_AUTOMATION_DST=berlin-gap|berlin-fold|ny-gap|ny-fold` with
  `v2-schedule-editor`, fresh profile per case and actual matching host version.
  DevTools virtual time is not OS sleep/mobile proof. `initialVirtualTime` is
  seconds; budgets are milliseconds. Advance 50ms task turns while screenshots
  or scheduler/IPC promises are pending; do not weaken the 15s guard.
- Calendar tests build the real adapter in fresh Node processes under UTC,
  Europe/Berlin and America/New_York, not the jsdom parent (TextEncoder invariant).
- Progress sampling needs slow folder HTTP; do not apply that latency globally
  to unrelated sequential status suites. Explicit comma suites share fixture state;
  default/all isolate each suite. Never clear working-vault rules to mimic fixtures.
- Host toggle keyboard state may live on the outer control rather than
  `input.checked`. Label both native input and outer control; assert production
  readback/`is-enabled`. Wait for native animations before screenshot inspection.
