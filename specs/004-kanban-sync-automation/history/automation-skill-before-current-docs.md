# Archived automation skill — before current-documentation reconciliation

Historical snapshot, not the current implementation guide.
Use `.opencode/skills/jira-sync/references/automation.md` for current behavior.
Content is preserved; relative guide links are adjusted for this archive location.

For current code placement use [the development map](../../../.opencode/skills/jira-sync/references/development.md). Dated test
counts/review/install statements below retain historical evidence, not a new
release readiness claim. Current candidate gate:
`specs/004-kanban-sync-automation/release-preparation.md`.

## Current scheduled refresh and JQL flow

This is a plugin-owned folder service, **not a timer attached to a board**.
It runs only while Obsidian/plugin are running, with no board required.
Manual board refresh has a separate entry/policy:
[current Kanban architecture](../../../.opencode/skills/jira-sync/references/kanban-architecture.md#current-manual-refresh-and-jql-addition-flow).

```text
JiraPlugin → AutomationRuntime.start
  → AutomationScheduler.evaluate → persisted slot claim
  → FolderRefresh.run
      → existing folder descendants → PullService.refresh
      → optional captured JQL sources → runJqlAddition → importFolderIssue
          → shared lease/materializer → exact readback/stamp
  → persisted result and next cursor
```

1. `src/settings/components/AutomationSettingsComponent.ts` uses the same modal
   opening path for Add/Edit. `src/automation/AutomationRuleModal.ts` keeps folder,
   schedule, catch-up and JQL as an Apply-only draft; Cancel discards it.
   New rules start disabled. Existing rules never gain JQL opt-in automatically.
2. `src/automation/scheduleEditor.ts` projects ordinary controls to cron;
   `src/automation/cronSchedule.ts` is the single evaluator for preview/runtime,
   device timezone and DST policy. Only cron is persisted, not a second interval.
3. `src/automation/automationRuntime.ts` starts after journal readiness and owns
   registered 30s/focus/visibility checks. `src/automation/scheduler.ts` evaluates
   due slots, persists a claim/cursor before network work and runs work serially.
   Optional catch-up coalesces missed slots; already claimed work is not replayed.
4. `src/automation/folderRefresh.ts` snapshots existing descendants once. Local or
   unproven notes are counted appropriately; exact proven Jira notes go through
   `src/sync/pullService.ts`. JQL never filters this existing-note refresh.
5. Background pull rechecks account/file/key/mapping, pending journals, active
   editors and local bytes/baseline. No compatible proof plus differing projection
   means skip, not permission to overwrite. Mapping contract calculations are in
   `src/tools/mappingContract.ts`; exact receipts/baselines are verified by their
   existing owners, not reconstructed from late snapshots.
6. If explicitly enabled, persisted JQL rows retain captured account proof.
   `src/sync/jqlAddition.ts` searches/deduplicates; `src/sync/folderIssueImport.ts`
   uses the shared lease/lookup/materializer with the rule's exact existing folder
   and current import template/filename defaults. No board binding is required.
   Existing verified notes anywhere prevent duplicates; folders are not recreated.
7. All dispatch/commit work observes live revision/disable/delete/unload guards.
   Authentication/429 stops that account's work; durable account cooldowns apply
   across rules/restart and survive rule deletion. Uncertain persistence blocks
   further dispatch rather than retrying unsafely.
8. Results distinguish current/updated/skipped/failed/unprocessed and optional
   created counts. Partial/interrupted attempts never replace Last full success.
   The saved rule card owns progress/history/details. Background operations do not
   open notes, change focus, mutate Jira or show per-note Notices.

JQL bounds are shared with manual import (10 rows, 1000 matches per query);
oversize is blocked before materialization. Failed/partial creations are retained,
not rolled back. The global active Jira connection is not a fallback account.
Tests: `tests/__tests__/automation/`, with native `v2-folder-automation`,
`v2-jql-folder`, `v2-automation-safety` and `v2-schedule-editor`.

Maintainer accepted installed behavior on 2026-12-06 and selected 1.9.0 for release
preparation. T045 is closed; historical pending-review statements below describe
earlier checkpoints. Publication remains unauthorized. Current release gate:
`specs/004-kanban-sync-automation/release-preparation.md`.

Use for folder-based background Jira pulls and calendar scheduling. The minimal
004 / US3 first candidate was rejected for settings UX. The approved variant A
and ordinary schedule editor/refinements are implemented, checked, installed in
dev and explicitly accepted on 2026-12-02. Workload T050 and native DST T059 are
verified below. Final engineering acceptance passed on actual 1.15.1/Minimal and
1.10.3/default: **51/51 suites, 562/562 assertions each**, plus 1374 offline tests.
Reports: `tmp/004-final-all-1151-05`, `tmp/004-final-all-real-1103-01`.
Two-host normal/narrow EN/RU dark/light schedule/rules/results/Details captures
were personally inspected. This is separate from pending maintainer manual
review (T045/spec closure); see `docs/testing/kanban-sync-automation-20261201.md`.
No rules exist by default.

**Pre-fix live Server v2 blocker (2026-12-02):** a maintainer-authorized dev sample
imported/bound 150 real issues, but the actual scheduled run skipped all 150 with
`conflicting-provenance`. Real `self` URLs end in numeric IDs; the old
`kanbanConnection.ts:evidenceBase` required the issue key even for stamped notes.
The summary/details UI was inspected, but successful live refresh/performance is
not accepted. Do not remove the identity guard or claim this is workload success.
See the ordinary-sync reference and the testing/checkpoint documents.
The source now separates REST numeric IDs from keys via `jiraIssueIdentity.ts`;
the retained real-server attempt is still pre-fix evidence, not a successful rerun.

## Reopened settings UX — verified reuse map

- Folder input must reuse `src/settings/components/FolderSuggest.ts`.
  Existing callers are `src/settings/components/GeneralSettingsComponent.ts`
  (`Setting.addSearch`) and `src/kanban/settings/CreationSettingsEditor.ts`
  (draft-only change callback and component-owned `suggest.close()` cleanup).
  Reuse suggestion behavior, not General settings' direct autosave callback.
  The rejected cron-only candidate's `addText` was a confirmed reuse miss;
  `src/automation/AutomationRuleModal.ts` now uses the existing suggestion owner.
- Section explanations must not be a nameless `Setting.setDesc` row: that gives
  introductory text the host's tiny secondary-description typography/card.
  Existing normal paragraph precedent:
  `src/settings/components/FieldMappingsComponent.ts` (`p.break-line`).
  Extend the existing shared `src/settings/CollapsibleSection.ts` for optional,
  noticeable short descriptions across the major sections owned by
  `src/settings/JiraSettingTab.ts`. Do not duplicate intro markup/CSS per section.
- Draft/apply/discard precedents:
  `src/kanban/settings/SettingsEditor.ts:renderLayout` and
  `src/kanban/settings/BoardSettingsModal.ts`. These are behavior references,
  not reusable whole board editors for an unrelated rule.
- Compact delete precedent: `src/settings/components/FieldMappingItem.ts` has an
  accessible cross; `src/kanban/settings/ColumnEditor.ts` uses native extra buttons.
  Reuse native icon controls with tooltip/accessible name, not a second large
  Remove button. Native confirmation owner is `src/modals/ConfirmModal.ts`;
  extend its hardcoded labels if used in a localized flow, rather than copying
  FieldMappingsComponent's older hand-built modal.
- Three preview dates must be separate vertical entries, not a concatenated
  sentence. Show timezone once. Present actual saved-rule execution statistics
  as labelled rows within that rule's boundary; do not put a Save/Remove action
  strip between its inputs and statistics.
- Saved state and experimental draft must be visibly distinct. A saved “Vault
  root” heading with a different folder in an unmarked draft and a deferred
  Enabled switch currently suggests behavior that is not actually active.
- The maintainer approved **variant A**: compact saved-rule list plus native
  Apply/Cancel draft editor. Enabled persists immediately from the saved list;
  folder/schedule/catch-up are isolated drafts. Do not autosave experimental cron.
- Re-test real suggestions (mouse/keyboard/portal), field-local errors, vertical
  dates, saved-vs-draft history, descriptions in all major sections, deletion and
  the eventual simple↔cron editor in actual hosts. “No overflow” alone is not
  visual acceptance; inspect hierarchy/readability at normal width too.

## Verified owners and reuse decisions

Review refinement 2026-12-04: Add now lives inside
`AutomationSettingsComponent`'s existing collapsible content, before the rule
list, using native `ButtonComponent` and current action wrapping styles.
`CollapsibleSection` owns visibility/keyboard behavior; descriptions stay visible
when collapsed. The unused description-action slot and intro-only CSS are removed.
This supersedes the earlier always-visible button beside the description.
The maintainer accepted this placement on 2026-12-04; it is now included in the
verified 006 dev/r-vision installation. Authorized follow-up:
`specs/006-jql-assisted-refresh/plan.md` records preparation preferences/reference
disclosure and opt-in JQL addition for boards/folder rules. That new JQL behavior
has an accepted manual-board representative. The 006 continuation adds optional
`jqlAddition` to rules, using `JqlAdditionEditor` as an Apply-only draft.
Its persisted shape and shared limits are owned by `src/sync/jqlAdditionConfig.ts`;
store validation must not import network execution to read a payload.
`src/sync/folderIssueImport.ts` reuses the shared lease/materializer/full GET and
exact readback/stamp without board bindings, opening, Notices or rollback.
`folderRefresh.ts` runs additive searches after existing pulls, shares account
cooldowns/claim/revision guards and records optional created counts.
No opt-in keeps 004's existing-only behavior; historical payloads remain valid.
Final native real-minute creation/repeat/429 persistence passes 4/4 per actual
host in `tmp/006-a11y-v2-jql-folder-{1151,real-1103}-01`, including keyboard
toggle/accessible names, draft Cancel, Apply and physical restart.
The exact live folder must already exist; background materialization never runs
folder-creation helpers. Unknown/future settings remain opaque; saved account proof
cannot silently transfer creation permission to a changed account.
Final matrix: 1396 offline; 53/53 suites and 573/573 assertions per host, followed
by affected-helper 38/38 and final UI/manual/scheduled 11/11 per host.
EN/RU normal/narrow dark/light editor/schedule/result captures inspected.
Installed exact verified artifacts into closed dev/r-vision; only main/CSS changed:
`tmp/006-jql-refresh-install-20261204T155759Z/installation.json`.

Verification: full offline **1374/1374**; native Details **8/8 per actual host**,
modern folder runtime **3/3**, modern schedule editor **6/6**. Captures/reports:
`tmp/004-collapsed-action-1151-02`, `tmp/004-collapsed-action-real-1103-01`,
`tmp/004-collapsed-action-folder-1151-01`; retained first composition's editor
checks in `tmp/004-collapsed-action-1151-01`. The first composition's folder case
failed because Details had seeded a rule; its fresh isolated rerun passes.
Normal/narrow EN/RU dark/light modern captures personally inspected; older normal
dark checked too. Wait for finite native animations before layout screenshots.

Details reuse native `SearchComponent`
(adjacent search/filter precedent: `RoutingEditor.ts`) and the existing
`jira-copyable` text-selection convention. Bound only the problem list, not the
summary/search; filter rendered path/reason text locally without settings writes.
Keep controls and scrolling keyboard-accessible, including no-match/omitted states.

`AutomationSettingsComponent.renderAddAction` mounts the native button into its
own content-owned action container. No Setting/background strip; the button wraps
on narrow views and disappears when collapsed. Opening/cancelling still creates
no persisted placeholder.
Details remain collapsed by default; their native search filters rendered path/
localized reason text case-insensitively. Only the list scrolls (18rem/45vh max),
with native keyboard focus, `jira-copyable` text selection, no-match feedback and
an always-preserved omitted-count caveat. Filtering never writes settings or
calls Jira. Search persists across the existing one-second refresh when the
saved result is unchanged; a new result rebuilds/reset its transient filter.

Verification: 1305 offline tests, 19/19 combined native import/schedule/Details
checks in `tmp/004-final-identity-ui-1151-01`, plus final numeric ordinary/
scheduled pull 8/8 in `tmp/004-identity-final-1151-02` on 1.15.1. Fresh EN/RU,
dark/light, normal/narrow UI captures were personally inspected; success/no-op/
update and restart use the loopback fixture, not the live 150-task dataset.
Installed exact tested runtime into closed dev; only main/styles changed,
other 305 files unchanged. Record:
`tmp/004-identity-details-dev-install-20261202T102735Z/installation.json`.

- `src/main.ts` owns plugin lifecycle and serialized `saveSettings(update)`.
  Reuse its settings queue and registered cleanup; do not attach automation to a
  board view. `src/kanban/pendingSyncStore.ts` owns a separate recovery timer:
  never repurpose it for folder refresh.
- `src/kanban/statusRefresh.ts` owns explicit full pull orchestration;
  `src/tools/mapObsidianJiraFields.ts` owns strict pure projection/guarded write;
  `src/kanban/refreshBaselines.ts` is the only persisted evidence store.
  Extract shared contract helpers without changing existing key/hash semantics.
- `src/file_operations/issueImportCoordinator.ts` and
  `src/kanban/moves/propertyOwnership.ts` own issue/write exclusion. Reuse those
  locks, captured connections and `src/tools/cacheUtils.ts` scope evidence.
  A key-only note must not inherit the selected or sole configured account.
- `src/settings/JiraSettingTab.ts`, `src/settings/CollapsibleSection.ts` and native
  `Setting` rows own settings composition; `src/styles/settings.css` owns its CSS.
  Extend them, never introduce another form/feedback system.
- The calendar evaluator is
  exact `croner@11.0.1`, paused and unnamed, with no callbacks/library timers.
  `src/automation/cronSchedule.ts` owns public grammar and DST filtering.

## Current unpublished review build

- `src/automation/automationRuntime.ts` wires layout-ready startup after creation
  journal hydration, a registered 30s interval and focus/visibility checks. It is
  owned by `JiraPlugin.automation`, not a board. Unload disposes queued work and
  invalidates commits; pending-recovery lifecycle remains untouched.
- `src/automation/automationStore.ts` validates opaque optional `jiraAutomation`.
  Initial disabled rules have `state:null`; enabled rules require a real folder
  and future cursor. Settings edits increment revision/rebase only when changed.
  Claims include their trigger and advance the cursor before network work.
  Root-level account cooldowns merge by max and survive rule deletion. A possibly
  applied save failure blocks all wrappers for the same plugin until reload.
- `src/automation/scheduler.ts` separates heartbeat evaluation from serial work.
  Gaps below 90s are ordinary due checks; startup/gaps >=90s coalesce or skip past
  unclaimed slots according to catch-up. Queued claims are retained. Completed
  long runs advance from completion; unfinished startup claims become interrupted.
- `src/automation/folderRefresh.ts` captures descendants once (segment-aware,
  no whole-vault scan on ticks), sequentially processes exact targets, bounds
  details/targets and yields every 20. Local notes count separately.
- `src/sync/pullService.ts` reuses strict mapper commits with a background policy:
  no open source editor, pending/outdated/creation, scope/role drift or local hash
  drift. Default ordinary key/status roles only; aliased/ambiguous roles skip.
  Exact ownership stamp or unique canonical REST provenance is required through
  `src/tools/cacheUtils.ts:automaticNoteIssueResolution`; no sole-account fallback.
- `src/sync/pullEvidence.ts` owns baseline keys and verified receipt publication;
  `src/tools/mappingContract.ts` owns mapping/contract/signature helpers shared
  with the explicit board adapter. Existing schema/hash semantics are unchanged.
  The mapper's operation-local receipt proves complete mapping, known full-fields
  response, expected intermediate bytes and exact committed readback. Ordinary
  commands keep frontmatter/body phases; unavailable receipts never seed by
  reading a late snapshot. Host serialization that cannot be proven yields no
  receipt, rather than weakening the gate. Independent equal-projection bootstrap
  remains possible.
  `pullEvidence.ts` retains compatibility re-exports. Do not make the mapper import
  its publisher.
- `src/api/issues.ts:isCompletePullResponse` uses ephemeral response provenance,
  not current settings as proof of what was fetched. Restricted-field and
  unproven/batch-search responses do not authorize seeding. Import materialization
  captures its strict create bytes before publishing optional evidence.
- Missing baseline permits only a read-only equal projection under the same
  ownership lock. `requireUnchanged` also guards the second converter evaluation:
  a stateful converter must not turn bootstrap into a write.
- `src/api/base.ts` exposes only typed status/retry-after UTC metadata. The
  background dispatch guard runs after auth and on session retry. Folder runners
  halt auth/429 scopes and check shared cooldown before each target.
- `src/settings/components/AutomationSettingsComponent.ts` renders saved-rule
  cards: folder, readable schedule, immediate Enabled, native edit/delete icons,
  vertical preview and labelled persisted history inside the same boundary.
  `ConfirmModal` accepts optional localized labels while old callers keep Yes/No.
  Save/remove use native Notices; background work does not. The visible component
  owns its interval and open modals.
  Last-result counts use the existing localized `automation.result` inline
  paragraph, following manual board refresh's summary pattern. Counts remain
  visible without expansion; only problem details are collapsible, and a
  never-run rule shows no invented zero counts. Scoped settings CSS balances
  heading padding and adds inset space inside the modal's scroll boundaries;
  do not change unrelated inspector dialogs to tune automation spacing.
- `src/automation/AutomationRuleModal.ts` uses native Modal/Setting, the shared
  `src/kanban/inspectorLayout.ts` bounded scroll/footer, and FolderSuggest.
  New rules persist in one configured `AutomationStore.add` save only on Apply,
  disabled. Cancel/open never creates a placeholder. Empty folder explicitly
  represents root; a new untouched empty input is not a selection.
- `src/automation/scheduleEditor.ts` owns draft controls and the shared vertical
  `SchedulePreview`; both use the same `cronSchedule.ts` adapter as the scheduler.
  Exact simple shapes: minutes 1–60, hours 1–24 with minute, days 1–31 with time,
  weekly selected weekdays with time, months 1–12 with day/time. Cron is the only
  persisted schedule. Minute/hour counters reset at the hour/day, day steps at
  the 1st, month steps in January; nonexistent month days are skipped. These are
  calendar steps, never elapsed-duration or multi-week intervals.
  Complex cron starts in advanced mode and remains unchanged until explicit
  replacement; invalid drafts disable Apply without overwriting the saved rule.
  Preview dates use the device timezone, shown once, and refresh as time passes.
  Time uses the native browser/host `input type="time"`; its popup is not a custom
  plugin picker and is intentionally left to the host.
  The adapter skips nonexistent spring-gap civil minutes and suppresses repeated
  fall-back civil minutes using a watermark; scheduler zone changes rebase its
  cursor. Native gap/fold/device-zone acceptance is verified in T059 (see the
  fixture/evidence section below); OS sleep/mobile acceptance is separate.
  Native toggle focus differs by host: 1.15.1 focuses its label, whereas 1.10.3
  focuses the nested checkbox. Label both outer/native input; do not wrap the
  native control in another label. In native tests assert `is-enabled`/production
  readback, not `input.checked`: modern keyboard changes do not mirror that flag.
- `src/settings/CollapsibleSection.ts:setDescription` owns shared normal-text
  section introductions with `aria-describedby`; `src/settings/JiraSettingTab.ts`
  supplies all eight major descriptions from `settings/sections.yaml`.
  Style ownership remains `src/styles/settings.css`, using host tokens.

## Invariants and checks

### DST owners and test fixtures (T059)

`tests/e2e/board/v2-schedule-editor.mjs` supports isolated calendar mode:
`E2E_AUTOMATION_DST=berlin-gap|berlin-fold|ny-gap|ny-fold`.
Use one fresh vault/profile per case and explicit matching host version.
The spring fixtures use daily 02:30; the fall fixtures use `*/15` so the test
actually exercises the adapter's civil watermark, not merely Croner's fixed-time
behavior. They drive the actual modal, enable its persisted rule and use the
production scheduler/runner/loopback HTTP. Three assertions per case cover
exact preview/cursor dates, skip/dedup/no-op behavior and device-zone rebase to
UTC with preserved history/no catch-up. Captures/JSON sit beside the native report.

The clock is **DevTools renderer virtual time**, not the OS clock, a replaced
`Date`, evaluator, scheduler or runner. `initialVirtualTime` is seconds since
epoch, while `budget` is milliseconds. Keep renderer tasks advancing in 50ms
budgets **while a screenshot or real scheduler promise is pending**, with the
original 15s guard. Merely advancing a frame before starting capture is racy:
the compositor can request its next frame after the clock pauses again.
`requestUrl` IPC completions in old Electron also need those task turns.
No fake response/runner is substituted. Fresh real-minute native
evidence from T050 remains the wall-clock/timer test; this fixture does not
prove OS sleep/resume, physical mobile or a live server's clock behavior.

`tests/__tests__/automation/cronSchedule.test.ts` additionally compiles the real
adapter with the existing esbuild inside fresh Node processes under UTC,
Europe/Berlin and America/New_York. It asserts exact 2027 UTC dates for daily and
interval gap/fold schedules independently of the process zone. Build in the child,
not the jsdom parent (esbuild's TextEncoder/Uint8Array invariant differs there).
No new dependency or Node TypeScript-stripping requirement.

T059 passed **24/24 native assertions** (four transition cases × three checks ×
actual hosts 1.15.1/1.10.3), **51/51 calendar/projection checks** per outer process
zone, and **1347/1347 offline tests (111 files)**. Native reports:
`tmp/004-dst-final-{berlin-gap,berlin-fold,ny-gap,ny-fold}-{1151,real-1103}-02`.
Actual IPC host versions and artifact hashes are verified in
`tmp/004-dst-verification.json`. Preview screenshots for spring/fall were personally
inspected; additional `-03` Berlin-fold/1151 and NY-gap/real-1103 reruns passed
3/3 each with the rebase card scrolled into view and its screenshots inspected.
No product/runtime/UI change was needed: dev already contains the exact tested
T050 runtime, so no reinstall or working-vault write was performed.

### Workload owners (T050)

`tests/__tests__/automation/automationPerformance.test.ts` exercises the real
scheduler/folder runner on 1000 notes with 20 overlapping rules (20,000 target
visits), zero idle file reads/saves, a real 10,000-target boundary plus three
unprocessed targets, 200 persisted details plus omitted counts, and cancellation
after the twentieth scan/pull operation. Pull results are mocked only in the
component bounds tests, not claimed as network/host evidence.

The native `v2-folder-automation` suite has an opt-in workload mode:
`E2E_AUTOMATION_LOAD=1 JIRA_LATENCY_MS=5 ... --suite v2-folder-automation`.
It creates 1000 exact stamped notes in 20 disjoint 50-note folders/rules and waits
for real minute-boundary production scheduling, with actual loopback GETs,
baseline bootstrap and persisted history. It verifies all bytes/mtimes unchanged,
no Jira mutation, no new board/focus/Notice, claim delay <=60s and renderer
heartbeat gaps <2s. Metrics are retained in `004-automation-workload.json` beside
the native report. Default mode still runs the original no-op/positive-update/
restart/UI flow; workload mode is a separate fresh profile.

The workload exposed repeated pure calendar validation in active predicates.
`automationStore.ts` now bounds successful fixed-epoch UTC cron-validation reuse
to `automationPolicy.maxRules` (100 expressions); `cronSchedule.ts` bounds explicit
zone civil formatters to 8. Invalid values never enter either cache. All mutable
rules/state/cooldowns are still structurally revalidated on reads; serialized
updates still revalidate before publishing. Returned data is still cloned.
No cached rules, permission decisions, evidence, second queue or limiter.
The performance regression also checks mutated cron/state and detached read copies.
Native suite isolation: default/all runs each suite in a fresh profile through
`tests/e2e/run-board.sh`. Explicit comma selections intentionally share a host.
The schedule journey now removes preceding disposable fixture rules using the
production store lifecycle before capturing its empty baseline, matching its
calendar branch. Do not remove rules in a working vault to imitate this fixture.
The all-runner uses 2s HTTP latency for folder progress (1s UI sampler), 1s for
pending-import races, and the normal 300ms for other suites unless explicitly
overridden. Applying 2s globally can exceed CDP's 15s call guard when a status
fixture preflights twelve sequential issues; use isolated normal-latency status
profiles rather than weakening the guard.

Workload evidence: actual 1.15.1 (`tmp/004-workload-1151-01`) and 1.10.3
(`tmp/004-workload-real-1103-01`) each passed 1000 unique real issue GETs, all
1000 notes current with identical bytes/mtimes. All 20 claims were within
7.35s/12.88s of the minute slot; last completion ~24.9s after claim, including
queue wait. Max renderer heartbeat gap: 240.6ms/1257.1ms (<2s).
Full offline suite: 1344/1344 (111 files), new bounds tests 6/6; evaluator/
projection 48/48 in each of Berlin/New York/UTC; build and scoped source ESLint.
Safety 15/15 and editor 6/6 per host also passed on the same bundle:
`tmp/004-workload-safety-{1151,real-1103}-01` and
`tmp/004-workload-editor-{1151,real-1103}-01`.
No live-server, physical-mobile or native DST acceptance inferred.

Real-minute no-op/update/restart reruns passed 3/3 per host:
`tmp/004-workload-minute-{1151,real-1103}-01`. Node regressions 3/3.
T050 is verified and installed into closed dev, only plugin main.js changed and
all other 306 files (notes/settings included) remained byte-identical. Exact
runtime hashes/actual host versions were checked against all eight successful
profiles; private backup pointer and record:
`tmp/004-workload-dev-install-20261202T125835Z/installation.json`.
No UI changes, working-app launch, r-vision update or live Jira operation.

### Background safety owners (T046–T049)

Verified safety block: **1338/1338 offline tests (110 files)**, **3/3 Node
regressions**, build and scoped ESLint (only existing legacy `any` warnings).
Native **15/15 safety + 48/48 import/move + 12/12 explicit/incremental refresh**
on each actual **1.15.1 and 1.10.3**; reports:
`tmp/004-safety-1151-04`, `tmp/004-safety-real-1103-01`,
`tmp/004-safety-regression-1151-01`, `tmp/004-safety-regression-real-1103-01`,
`tmp/004-safety-refresh-1151-01`, `tmp/004-safety-refresh-real-1103-01`.
Real minute-boundary no-op/positive update/restart also passed 3/3 per host:
`tmp/004-safety-minute-1151-01`, `tmp/004-safety-minute-real-1103-01`.
Check actual IPC versions, not the older nominal `1103` runs: those used 1.12.7.
No product UI changed; earlier accepted UI evidence is reused, and final native
host screenshots were inspected. Native safety never mutates Jira issues;
regression move mutations are loopback-only.

The verified safety runtime was installed into closed **dev** on 2026-12-02 after
the maintainer closed Obsidian. Only plugin `main.js` changed; all other **306**
files, including notes/settings, remained byte-identical. Reports, actual host
versions and runtime hashes were rechecked; private backup retained. Record:
`tmp/004-safety-dev-install-20261202T123852Z/installation.json`.
No working-app launch, r-vision update or live Jira run was performed.

- `src/api/retryAfter.ts` is the shared total parser (also re-exported by
  `src/api/base.ts`). One case-insensitive header only; delta-seconds or canonical
  future HTTP-date. Malformed types, duplicates, rolled calendar dates, past/
  unbounded values yield no deadline, retaining the HTTP status and the runner's
  `automationPolicy.retryAfterFallbackMs` fallback (60s).
- `src/api/base.ts` checks the existing dispatch callback before auth, before
  physical issue dispatch and before a session retry. `src/api/auth.ts` propagates
  it through scoped header acquisition/login and discards late login cookies on
  cancellation. Session-login 429 carries only typed status/deadline through
  `ScopedAuthenticationError`; it must not become an ordinary 401 and lose the
  shared cooldown. Final bearer 401 is classified without a stale-note callback
  masking the status; no further request is being authorized in that branch.
- `src/automation/folderRefresh.ts` checks the shared persistence-failure latch
  at entry and after a pull, and rechecks the account pause at actual dispatch.
  `src/sync/pullService.ts` accepts this optional dispatch predicate alongside its
  existing atomic active/content/scope checks. `account-cooldown` is a typed skip;
  corrupt pending/outdated stores are a typed `pending-store-unavailable` skip.
  No new queue/limiter, baseline schema, UI or per-note notification is introduced.
- Tests: `tests/__tests__/automation/accountCooldown.test.ts`,
  `tests/__tests__/automation/automationCompatibility.test.ts`, existing scheduler/
  pull/folder suites. Compatibility tests exercise actual plugin load/save, not
  just a synthetic defaults merge. Scheduler cases cover 20 serial durable claims,
  stale queued edits/deletes/disables, uncertain completion saves, live zone/
  backward-clock changes and preservation of the last full success on partial runs.
- Native suite: `tests/e2e/board/v2-automation-safety.mjs`. It uses loopback HTTP
  faults, real files/ordinary command and physical app restarts. Persisted overdue/
  unfinished claim fixtures exercise safety deterministically without replacing
  the production clock/evaluator/runner; actual minute-boundary timing remains
  covered separately by `v2-folder-automation`. No workload/DST/live-server
  acceptance should be inferred from these safety scenarios.

- Disabled/absent settings produce no requests; unknown payloads remain opaque.
- Persist claims before I/O, keep shared account cooldowns outside rule lifecycle.
- No baseline + differing projection means skip, not permission to overwrite.
  Ordinary success alone is not evidence; complete verified receipt is required.
- Final maintainer review remains T045 in `specs/004-kanban-sync-automation/tasks.md`;
  the 2026-12-03 engineering pass T051/T061–T067 does not close it automatically.
  Use the existing isolated native runner; no live Jira tests by implication.
- Checks: `yarn test tests/__tests__/automation`,
  `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`, existing full
  refresh/import regressions and timezone-specific `cronSchedule.test.ts`.
  Native: `bash tests/e2e/run-board.sh --suite v2-schedule-editor,v2-folder-automation`.
  Use `JIRA_LATENCY_MS=1800` to inspect the real in-flight progress state. Keep
  unrelated native regression suites at their standard latency/deadlines instead
  of raising their CDP timeouts to accommodate this deliberately slow profile.
- Current offline result: 1242 tests / 104 files, build and new-module ESLint pass;
  cron passed in Europe/Berlin, America/New_York and UTC. Native working scenario
  passed on both hosts: 3/3 in `tmp/004-auto-first-1151-05` (1.15.1/Minimal) and
  `tmp/004-auto-first-1103-03` (1.10.3/default). Fresh empty/invalid/progress and
  normal/narrow EN/RU light/dark settings/results were personally inspected.
  Preview updates as wall time passes; narrow native button labels wrap.
- Existing ordinary/status/full/incremental native regressions passed 5+12
  assertions per host (`tmp/004-auto-regression-1151-01` and
  `tmp/004-auto-regression-1103-01`); board import reruns passed 7/7 per host
  (`tmp/004-auto-import-regression-1151-01`, `tmp/004-auto-import-regression-1103-01`).
  The earlier combined report's import failure was a fixture filename-template
  leak, corrected in test setup without changing its assertions.
- Installed the byte-identical tested first slice into closed dev; only
  `main.js`/`styles.css` changed, all other 153 vault files unchanged:
  `tmp/004-us3-first-dev-install-20261201T115945Z/installation.json`.
  Settings/notes unchanged; no enabled rule was added to the working vault.
  No live Jira request, r-vision update, app launch, commit or publication.
- Redesign engineering checkpoint: **1274/1274 offline / 106 files**, build,
  scoped ESLint/locales and 2 Node regressions pass; calendar/projection tests
  pass 48 each in Berlin/New York/UTC. Expanded native editor passes 6/6 each:
  `tmp/004-schedule-A-1151-10`, `tmp/004-schedule-A-1103-05`.
  The combined editor/background scenario passed 9/9 on 1.15.1 before the final
  accessible-name-only change (`tmp/004-schedule-A-1151-09`); 1.10.3's unchanged
  background flow passed 3/3 in `tmp/004-schedule-A-1103-03`.
  Final editor/section/list, focus/bottom-scroll, complex/error screenshots
  were personally inspected at normal/narrow EN/RU light/dark.
- Installed the final byte-identical tested artifacts into closed dev; only
  `main.js`/`styles.css` changed, all other 153 files unchanged:
  `tmp/004-schedule-A-dev-install-20261201T142719Z/installation.json`.
  No settings/notes edits, enabled rules, live Jira, app launch or publication.
- Targeted follow-up: balanced header/modal insets and visible last-result counts
  checked with **1277/1277 offline / 107 files**, build/scoped ESLint and both
  combined native suites **9/9** (`tmp/004-schedule-refine-{1151,1103}-01`).
  Capture-only reruns **3/3** per host in the corresponding `-02` directories;
  final modal/header and visible normal/narrow EN/RU counter screenshots inspected.
  Latest closed-dev install:
  `tmp/004-schedule-refine-dev-install-20261201T164146Z/installation.json`;
  only main.js/styles.css changed, other 153 files unchanged. Await maintainer
  review; this does not close pending full safety/DST/workload acceptance.
- Not yet accepted: native restart/fault/cancellation/cooldown matrix, workload
  1000 notes/20 rules, physical mobile/exact minimum host, and redesigned US4 UI.
  See T046–T051 in `specs/004-kanban-sync-automation/tasks.md`.
