# Follow-up: drop lanes, creation defaults and native row spacing

## Task reconciliation — 2026-12-06

This follow-up's implementation/audit queue was subsequently completed for the
accepted release scope. Audit/cleanup dispositions below are reconciled with
`specs/001-kanban-board/pre-release-hardening.md`,
`specs/001-kanban-board/legacy-path-cleanup.md` and the published release records.
Use `specs/001-kanban-board/tasks.md` for current task-by-task remaining scope.
Folder automation/JQL were delivered by 004/006; a separate per-view timer was
not implemented. Do not equate that replacement with every detail of old 003.

## Working-vault follow-up — creation, field presentation and collapsed drops

Maintainer accepts the proposed development cycle, then adds the refinements below.
Earlier entries retain requirements/discovery history; the current ledger below
distinguishes installed behavior from remaining work.

### Execution checkpoint

#### Current follow-up ledger — 2026-11-27

### Latest hardening checkpoint — 2026-11-29

The maintainer subsequently authorized a recorded plan and autonomous item-by-item
remediation, waiving intermediate review. Current queue, implementation and evidence:
`specs/001-kanban-board/pre-release-hardening.md`. Source now fixes the reproduced
mapping/Cloud/Timekeep bugs, narrows JSON highlighting, updates audited tooling,
bundles source CSS, scopes foreign styles and batches optional baselines without
batching safety journals. Latest full offline run: 1070 tests. Final candidate
acceptance/deployment is recorded in that queue; no publication is authorized.
Review candidate completed: `docs/testing/pre-release-hardening-20261129.md`.
Native final 48/48 per host; exact verified main/styles installed into closed
dev/r-vision, preserving every other vault file. Next acceptance point: maintainer review.
The audit-only checkpoint below is historical.

### Audit-only checkpoint (superseded) — 2026-11-29

Maintainer authorized the full post-release audit and expanded CSS scope to **all**
CSS, not just the new diff; source split/nesting is to be assessed pragmatically.
Audit completed in `docs/testing/pre-release-audit-20261129.md`: verified public
baseline 1.7.5 / `c079a40996216035c468abe240271ddae0c7f303`, whole-delta runtime/
tests/tooling inventory and complete static/generated stylesheet analysis.
Build/1050 tests/lint/locales pass, but six audit-only checks reproduce mapping
identity, swallowed converter errors, Cloud user, Timekeep-copy and CSS-scope
defects and quantify baseline write amplification. Size-only JSON highlight
experiment cuts raw bundle 2.20 MB → 1.14 MB; CSS source split does not imply the
same performance saving. Artifacts: `tmp/pre-release-audit-20261129/`.
Release verdict is Blocked pending the report's prioritized fixes, CSS refactor/
acceptance, CI/docs/platform gates and reproducible snapshot. No runtime/CSS edits,
vault deployment, publication or broad cleanup were performed. Existing pending
journals, 180-second metadata TTL, cancelled migration and deferred scheduled-refresh
scope are unchanged. Next implementation scenario should start with A01/A02;
this audit-only task stops with findings, not an unreviewed rewrite.

### Previous implementation checkpoint — 2026-11-27

Maintainer acceptance — 2026-11-29: «Всё работает как надо». The installed
single-entry refresh and changed-only scenario are accepted; the remaining current
checklist items are the mandatory pre-release audit/cleanup and deferred automatic
refresh. This acceptance does not authorize the audit, publication or scope expansion.

Current checkpoint: single-entry board refresh is verified and installed into
closed dev/r-vision. Removed only the redundant global V2 status-refresh menu entry
in `src/kanban/V2BoardSurface.ts:openMenu`; toolbar full/incremental refresh and
diagnostic status-only repair still use their existing shared modal/service.
No new component/style/service or network/write-semantic change. Affected tests
94/94, full offline suite 1050/1050, build, scoped lint, formatting and diff checks
pass. Both native hosts (1.15.1/Minimal, 1.10.3/default) pass 12/12, including EN/RU
menu absence, scoped diagnostic repair and full/incremental refresh after restart.
Source-matched EN normal/dark and RU 420px/dark menu screenshots and final RU 420px/
light switch confirmation were inspected: no blank menu gap, menu fits, toolbar
refresh remains visible, switch first and description/footer readable. Native
keyboard/checked-state and existing light/dark confirmation matrix still pass.
Tested/installed SHA-256:
`636a232b3b6276c390067f36907bc0702357dec6badae27cbd0dc9f74f5e9ab9`.
Evidence/staged bundle: `tmp/kanban-v2/refresh-entrypoint-20261127/`;
installation/private-backup record:
`tmp/kanban-v2/refresh-entrypoint-20261127/dev-and-r-vision-installation.json`.
Only `main.js` changed; other 154/1038 vault files, including notes/settings/journals,
remain byte-identical. Working Obsidian was not launched/restarted. No live Jira
testing, commits or publication. Stop/review point: maintainer can open either vault,
click toolbar refresh and test **Only changed in Jira**; first pull seeds missing
baselines. Full pre-release audit stays queued and is not part of this small fix.
Verified test pitfall: the legacy evidence fixture must always group by `status`,
not inherit the later independent local-stage grouping, or it cannot collect all
status warnings. Native coverage enters repair only through genuine GET-preflight
diagnostics; no production behavior or independent-stage assertion was weakened.

Previous maintainer review (request now implemented above): the option was found, but the two nearly
identical refresh entry points are confusing. Required next UX review: one obvious
board refresh, without a second indistinguishable global status refresh in `…`.
Verified reuse map: toolbar `V2BoardSurface.ts` calls `refreshStatuses(..., 'all')`;
the global menu and filtered diagnostics call the same owner with status scope.
`StatusRefreshModal.ts` is one shared modal, not two copied dialogs; the service
also shares coordinator/identity/pending guards, then branches into full mapper or
status-only writer. Those branches have deliberately different write scopes, so
removing the duplicate menu item must not turn a diagnostic status repair into an
all-field overwrite. Proposed simplification (not implemented): retain toolbar
full/incremental board refresh, remove the redundant global status menu item, and
keep narrowly targeted status repair only in diagnostics with explicit wording.
Only this analysis/backlog update is made in this follow-up; no runtime deployment.

Incremental implementation is now authorized; maintainer reports Obsidian closed.
First complete scenario: checkbox in the existing full-refresh confirmation
(default off, per invocation); full bootstrap seeds private per-note baselines,
then unchanged notes use only bounded account-scoped GET searches for `updated`.
New/dirty/unverified notes still use the existing guarded full GET/writer. Reuse
`StatusRefreshService`, `StatusRefreshModal`, `baseRequest` with captured context,
and `plugin.saveSettings(update)`'s serialized persistence. Add a focused baseline
owner (validated opaque optional settings payload, SHA-256 note/contract hashes).
No existing digest/baseline subsystem was found in `src`; no extra dependency.
Use bounded GET queries rather than broadening POST/mutation transport semantics.
Search failure/429 fails that account's checks without fan-out/retry; omissions
use guarded individual full GETs, never "unchanged". Status-only repair stays intact.
Return the exact guarded writer's committed content for baseline hashing; never
trust a later user-edited read as the content written by refresh. Invalidate an old
baseline before a full attempt; record only after write/readback/diagnostic success.
Unknown future/corrupt baseline payloads are preserved and disable the optimization.
No date windows, polling, concurrency increase, Jira mutations or note creation.

Previous incremental checkpoint: the complete incremental scenario was verified and installed into
closed `dev` and `r-vision`. Both hosts pass 11/11 native assertions (1.15.1/Minimal
and 1.10.3/default), affected checks 92/92 and full offline tests 1050/1050. Build,
locale validation, scoped lint (existing mapper `any` warnings only), formatting and
`git diff --check` pass. Native fixtures cover two accounts, including the same key
on each: full bootstrap → persisted plugin restart → 12 unchanged notes use 5
updated-only search pages/zero full issue GETs/zero note edits; one remote change
plus one dirty local note uses exactly 2 full GETs plus the same 5 metadata pages.
Explicit full refresh still uses 12 full GETs. No Jira mutations or note creation.
Final normal English/dark and 420px Russian/light screenshots on both hosts were
inspected: option visible first, description wraps, footer reachable, expected partial
rows at scroll edges, no new overlap/clipping. Native keyboard/checked semantics pass.
The first pass found Obsidian's native toggle label lacked accessible checked state;
explicit switch semantics now supplement native handling. The option was moved first
after narrow review. Expand options/reserved-property keys participate in the contract.
Evidence, staged bundle and installation record:
`tmp/kanban-v2/refresh-incremental-20261127/`; bundle SHA-256
`83bb305efa67dcc3d23de30c0ecfeb97c5c12252c96d44f84eb78c0f18158c1e`.
Only `main.js` was replaced; every other 154/1038 vault file remains byte-identical,
including settings/bindings/journals. Private backups are named in
`tmp/kanban-v2/refresh-incremental-20261127/dev-and-r-vision-installation.json`.
Working Obsidian was not launched/restarted; no live Jira testing/publication.
Stop/review point: maintainer can open either vault and enable **Only changed in Jira**
in full-refresh confirmation. The first run seeds missing baselines; later runs use
change detection. Next work waits for working-vault acceptance; date windows,
custom-domain Cloud enhanced endpoint detection, polling, concurrency and remaining
backlog are not silently expanded. Exact 1.10.1 and physical mobile remain unverified.

Previous checkpoint — superseded by the authorized incremental implementation:
maintainer accepted the installed lazy/bulk scenario and then newest-first results;
incremental work was initially **planning only**.
Checkpoint: newest-first DOM results and preserved older-result scroll position
are implemented and pass 9/9 native refresh assertions on each host (1.15.1/Minimal,
1.10.3/default), 64/64 affected tests and 1001/1001 full offline tests. The native
suite also rechecks status-only/full modes, exact account/file guards, no-op repeat,
marked sections, ordinary skips and unchanged GET counts. Production build, scoped
lint/format pass. Final dark/default-host and Russian/light 420px results screenshots
are inspected: latest completion is first, paths/reasons wrap, summary/Close footer
remain outside the independent list scroll region, with no new overlap/clipping.
Normal scroll-edge partial rows are expected. Verified bundle:
`cc36322956c09b16156f348b03b56b371947ca278561df1123bd0b03bf655f71`;
evidence/staged `main.js`: `tmp/kanban-v2/refresh-newest-first-20261127/`.
At that checkpoint deployment was blocked by the maintainer's open working Obsidian
(PID 3420563, normal Flatpak profile); maintainer has since reported closure.
Working vaults still have the previous installed lazy/bulk package; install the
verified staged bundle under standing safeguards once the app is closed.
Reuse `src/kanban/StatusRefreshModal.ts`, native `Setting` rows and
`src/kanban/inspectorLayout.ts`'s independently scrolling list. Prepend completed
rows in actual DOM order rather than CSS `column-reverse` (reading/assistive order
must agree). Stay at the top for live results; preserve the visible older content
when the user scrolls down. Do not change request ordering/concurrency, target scope,
mapping semantics, pending recovery or metadata TTL for this UI change.
Regression discovered by the full refresh native suite: a formerly short column
remembered a 1-card prefix and could keep only that prefix when refresh moved more
notes into an off-screen column. `ProgressiveCardColumn.mount` must restore at least
the normal initial batch (within the existing shared new-card budget), not treat
that historical short count as a future cap. Reproduced in a new focused test
(expected 3, previously rendered 1); include this small fix and repeat both hosts.

### Incremental board refresh — original proposal / future expansion boundaries

The first scenario is now authorized and under native acceptance. Its implementation
uses 40-key/1600-key-character batches (not the illustrative 100-key batches below),
sequential GET pages and a captured context per account. `src/kanban/incrementalRefresh.ts`
owns those reads; `src/kanban/refreshBaselines.ts` owns private versioned SHA-256
baselines. Date-window queries, automatic polling, POST read transport, backoff,
read-after-write reconciliation IDs and increased concurrency remain deferred.

- Current cost: `StatusRefreshModal.ts` awaits one target at a time;
  `src/kanban/statusRefresh.ts` captures/guards each file, calls
  `src/api/issues.ts:fetchIssue(..., ['*all'])`, applies normal mappings and marked
  sections through guarded `updateJiraToLocal`, then verifies diagnostics.
  Network round trips therefore grow with N notes even if none changed remotely.
- Recommended first scenario: optional **Only changed in Jira**, keeping explicit
  full refresh available and the existing mode as the initial/default behavior.
  First pull/new binding/missing baseline uses the existing full guarded pull.
  Thereafter group exact existing bound keys by captured connection context; issue
  bounded paginated JQL searches for just `updated` (plus returned id/key), compare
  against the last _successfully applied_ remote version for each exact file/account/
  issue identity, and call the existing full GET/writer only for changed/dirty notes.
  This preserves single-issue payload/expand/converter semantics instead of assuming
  search `*all` is equivalent. With 1000 notes, 100 keys/page and 10 changes, the
  rough network cost is 10 metadata pages + 10 full GETs rather than 1000 GETs;
  actual page sizes/extra requests depend on the Jira deployment.
- Persist verified `fields.updated` and baseline identity/mapping fingerprint in
  versioned private plugin data, not mapped note fields and not a global
  `lastRefreshAt`. Baseline advances only after the guarded write/readback and
  diagnostic persistence succeed. Cancel, failure, busy/pending and missing/
  inaccessible search results must not become a fresh baseline. Existing pending/
  uncertain journals are separate and never replayed.
- A locally changed note or changed mappings can need a refresh even when Jira's
  `updated` is unchanged. Conservatively invalidate on local content drift (initial
  strong whole-note hash; a mapped-content projection could reduce false positives
  later), mapping/template changes, rebound/recreated files and changed account/base.
  Unknown/time-dependent/external-data converters cannot safely use only an issue
  timestamp; keep full refresh as the correctness fallback. No note creation.
  Jira related metadata (e.g. a user/project display name) may also change without
  bumping an issue's `updated`; changed-only mode is not equivalent to a guaranteed
  full reconstruction of every mapped field. Explicit full reconciliation remains.
- Scaling beyond that first scenario: optionally add
  `key in (...) AND updated >= <verified cursor minus overlap>` to metadata queries.
  A global client completion time alone is unsafe: partial writes, newly bound old
  issues, changes during the run and search-index lag can be missed. Keep an explicit
  dirty/retry set and coverage identity, use account/JQL timezone and minute precision
  correctly, and do not advance incomplete scans. An overlap (e.g. 5 minutes, to be
  validated) mitigates, but cannot guarantee against unbounded indexing lag; retain
  explicit full reconciliation. Do not enable scheduled polling under this request.
- Cloud enhanced search documents eventual consistency and `reconcileIssues` for
  stronger read-after-write, not universal instantaneous search visibility. API v3
  `/search/jql` uses `nextPageToken`; API v2/Data Center needs its supported search
  pagination. Treat missing keys as unverified, not "unchanged", deleted, or permission
  grants. Clock skew, timezone/DST, boundary timestamps, duplicate pages and changing
  results need tests before adding date-window mode.
- Reuse gap: `fetchIssuesByJQLRaw` currently chooses the globally active connection;
  it cannot be called unchanged for a multi-account board. Extend the existing API
  owner with a captured `RequestContext` and bounded key validation. `base.ts` currently
  treats POST as mutation transport and does not expose `Retry-After`/Date headers;
  a read-only POST search must be designed explicitly, not routed into mutation
  replay or silently remove desktop/mobile transport safeguards.
- Bounded concurrency can be evaluated separately (e.g. 2–3 reads/account, preserving
  existing per-issue coordinator locks); it only reduces the constant factor and is
  not a substitute for batching/change detection. Respect 429/Retry-After with bounded
  read backoff, cancellation and per-account scheduling; no unbounded `Promise.all`.
- Acceptance before implementation expansion: unchanged large board makes only
  metadata-page requests/no writes; one changed issue updates exactly its existing
  note; new binding and failed previous write are retried despite old timestamps;
  changed mapping/local drift forces repair; cancellation leaves baselines intact;
  account isolation, same-key collisions, pagination, 429, search omissions and
  both native hosts preserve existing journals and issue-action behavior.
- Sources checked 2026-11-27:
  [Cloud enhanced search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/#api-rest-api-3-search-jql-post),
  [JQL Updated/timezone/date formats](https://support.atlassian.com/jira-software-cloud/docs/jql-fields/#Updated).
  The separate user-owned scheduled-refresh concept remains unchanged at
  `specs/003-scheduled-jql-refresh/concept.md`.

Previous installed increment: progressive lazy cards and Jira bindings `Accept all`.
Checkpoint: verified and installed in dev/r-vision. Final native pipelines pass
7/7 on 1.15.1/Minimal/Timekeep 4.0.4 and 7/7 on 1.10.3/default/Timekeep 1.16.0:
300-note flat/nested source, no initial collapsed cards, keyboard load-more,
complete 200-root rank persistence, fresh deferred Values/full-source search,
bulk all-pages acceptance, stale URL rejection, Apply/Cancel, and collapsed-drop
regressions. Full offline suite 1000/1000; final affected checks 63/63; build,
locales, scoped lint/format pass. Visual inspection confirms dark/native controls,
520px Russian wrapping, centered bulk-help row, native keyboard focus and visible
primary Apply/secondary Cancel; existing narrow select/placeholder truncation and
partial rows at scroll edges are native/scroll behavior, not overlapping new UI.

Native 120-note × 32-period performance: only 40 initial reads/cards, 362ms cold
(modern) / 384ms (minimum); warm remounts 233–411ms with no new reads; scrolling
then reads every remaining note once. These exclude fixture creation and are not
working-vault timings. Phase diagnostics identified the earlier pipeline RPC
timeout in bulk fixture creation, not board loading. Setup now uses explicit
completion/error state; performance budgets remain 8s cold/5s warm. Native enable
also awaits real completion, and locale is restored by reload between suites.
Additional final modern timer/hierarchy regression passed 8/8. Replaced only
`main.js` with Obsidian confirmed closed; all other 154 dev and 1038 r-vision files
remain byte-identical. Private backups and installation hashes:
`tmp/kanban-v2/lazy-bindings-20261127/dev-and-r-vision-installation.json`.
Neither working vault was launched/restarted. Stop/review point: maintainer can
exercise the complete lazy-card/Accept all scenario in either working vault.
Already-visited cards are retained; constant-memory window eviction is not shipped.
Automatic refresh remains deferred. No publication or live Jira testing was done.
Evidence: `tmp/kanban-v2/lazy-bindings-20261127/`, bundle SHA-256
`3af8e4bd4e2e0deddcd813e40e652693b879bdc91106540a4872b5efbd41be07`.
Reuse map/decision: keep `boardModel.ts` and `capturePosition` as the full-order/
hierarchy owners, `BoardDrag` as gesture owner, `KanbanCard` as the only live card
renderer, and native `Setting`/buttons/Notice for feedback. No lazy-list/observer/
load-more component existed in `src` at discovery (targeted search). Added the small progressive
sibling-list owner, not a second card renderer or dependency: initial bounded
materialization, viewport-driven batches plus keyboard-accessible native load-more,
retained loaded prefixes for scroll/focus. This first scenario is progressive lazy
creation, not constant-memory window virtualization. Collapsed columns start empty.
Freeze materialization during gestures and keep unloaded siblings in all rank scopes.
Resolve Values synchronously through the current native view generation, never
retain query entries/Values in lazy queues. Verify flat/nested large columns, full-
model search/ranks, collapsed drops, repeated query generations and actual host UI.
Native pipeline discovery: Bases also republishes an unchanged 300-note result
while unrelated files are created. Extend the existing `nativeDataStamp` fast path,
not a second snapshot cache: include grouping/order, configured layout/title/Jira
fields, native types, metadata/file stamps, defaults and connection bases. Equal
primitive state may reuse the full model/DOM while the native view still replaces
its entry index; deferred cards must read the new generation. Operation marks and
local eligibility still refresh. This avoids repeated full snapshot/card-context
work, not merely a higher test timeout.

Bindings reuse `connectionSuggestion.ts`, `bindingReview.ts` and
`JiraBindingsEditor.ts`: URL evidence comes from whole URL/Markdown-link property
values (including custom fields), with exact origin/context path and issue identity,
never key-only/single-account heuristics or arbitrary prose. Conflicting URL/account
evidence yields no recommendation. `Accept all` covers all source rows regardless
of pager/search, adds only unbound uniquely suggested/non-duplicate scopes, preserves
existing bindings/manual choices, edits the existing modal draft, and still requires
Apply. Symmetric duplicate proposals are all skipped, not first-wins.

Previous accepted increment (superseded installation, behavior retained): Ctrl/Cmd title navigation,
per-file coalesced `cachedRead` with 128 inactive normal states, all-tracker rows,
absent-layout omission and original-style h/m/s/current-period display are in source.
Focused provider/format/title tests: 50/50; final full suite 991/991, production
build, scoped lint/formatting and locale validation pass. First isolated
120-card/32-period native measurements: cold 777ms (4.0.4/1.15.1) and 646.5ms
(1.16.0/1.10.3), one cached read per note; three warm remounts 620–743ms with no
further reads. These are controlled fixtures, not timings from the working vaults.
Final native card suite passes 5/5 on both host/version pairs; Jira/lost-ack and
120-card performance scenarios also pass on both (unchanged logic after CSS refinement).
Final screenshot review refined Play from the old runtime's green to `--text-muted`
and total weight from 500 to normal to match the user's image; both final native
suites also assert these computed styles.
Uncertain-state screenshot inspection confirms wrapped actionable feedback and
icon-only refresh without card overlap/clipping; native tests confirm recovery is
enabled and no duplicate write occurs. Minimum-host final dark screenshot confirms
ordinary total, muted current period/Play, outlined Stop, absent omission and separate
multiple rows. Modern final normal/narrow/focus screenshots also inspected: muted
Play, pink/red Stop, normal totals, separate current periods, separate tracker rows,
Russian wrapping and visible keyboard focus ring; no timer text overlap. Lower
cards are normally clipped at the column scroll viewport, not missing model entries.
Installation completed with Obsidian confirmed closed, replacing only `main.js`.
All other 154 dev and 1038 r-vision files remained byte-identical; private plugin
backups and exact hashes are recorded in
`tmp/kanban-v2/timekeep-followup-20261127/dev-and-r-vision-installation.json`.
The assistant did not launch/restart either working vault.
Maintainer accepted this timer/title scenario and authorized the current lazy/bulk
increment above. Automatic refresh remains later; no live Jira testing/publication
was performed.
Evidence: `tmp/kanban-v2/timekeep-followup-20261127/`; final tested bundle SHA-256
`89be8b4d97953e6c6f2e7fee4ceb668f31d2ef45a06f20675da0992a0510a783`.
The current installed lazy/bulk checkpoint supersedes this earlier review gate.

This checklist records the follow-up's completed work and replaced schedule design.
Current incomplete original-scope gates are in `specs/001-kanban-board/tasks.md`.

- [x] **Installed:** Ctrl/Cmd-click on the card title opens a new native tab; ordinary
      click remains in the current tab. Preserve keyboard activation and drag suppression.
- [x] **Installed:** remove Timekeep read/remount storms behind the reported 10–20 second
      loading delay. Measure cold reads and warm remounts; do not merely hide loading text.
- [x] **Installed:** match the original Kanban timer (user image 1): compact total
      `10h 9m 24s`, running period separately in muted parentheses, no `Running` prefix;
      ordinary total weight, muted Play and outlined pink/red Stop using theme tokens.
- [x] **Installed:** no tracker means no timer UI or initialization button. Render every
      fenced tracker separately, including identical ones; target its exact ordinal/raw
      block transactionally. Replace textual Refresh with a small accessible Lucide icon.
- [x] **Installed, working-vault review:** progressive lazy creation for large columns,
      preserving hierarchy, full ordering scopes, scrolling/focus and collapsed drops.
      Not constant-memory window virtualization; already-visited cards are retained.
- [x] **Installed, working-vault review:** Jira bindings `Accept all` for all safe URL-based recommendations,
      regardless of filters/pages; retain Apply/Cancel and preserve existing bindings.
- [x] **Installed, working-vault review:** newest-first refresh
      results and preservation of an older-result scroll anchor; includes small-column
      growing-prefix regression fix.
- [x] **Installed, working-vault review:** incremental manual board
      refresh with batched remote-version checks and verified per-note baselines.
- [x] **Installed, working-vault review:** consolidated refresh entry points.
      Toolbar board refresh keeps its changed-only option; redundant global
      `… → Refresh statuses from Jira` is removed. Diagnostic status-only repair remains
      scoped, using the shared modal/service. Native menu/switch and full/diagnostic/
      incremental scenarios pass on both hosts; no settings or notes changed at deployment.
- [x] **Completed audit and cleanup for the accepted release scope:** first
      identify the actual last published release/tag/commit, then audit everything
      changed since it, including current uncommitted work, not only the latest feature.
      Cover architecture and functional overlap, repeated validation/request/state flows,
      lifecycle/listener cleanup, unused/dead code, transitional/debug paths, obsolete
      helpers/dependencies/localization/tests and documentation drift. Optimize code,
      startup/render/read/network hot paths and bundle size using measured evidence.
      Audit CSS in both static and TS-generated style owners: duplicate/conflicting/
      obsolete selectors and overrides, repeated rules, specificity, native controls/
      tokens and light/dark/responsive accessibility. Consolidate styles with their
      existing owners rather than adding a new layer.
      Deliver a prioritized findings/disposition list, small reviewed refactors and
      before/after evidence; do not silently remove legacy/config/journal compatibility
      or accepted behavior as "unused". Keep necessary duplication where contracts
      differ and document why. Gate release on build/typecheck/lint/locales/full tests,
      representative native user scenarios and fresh inspected screenshots after the
      last UI/CSS edit; reconcile project skills/backlog with the shipped code.
      Scheduling this gate does not authorize running the broad cleanup or publishing now.
      **2026-11-29 update:** the audit itself is authorized and completed; report:
      `docs/testing/pre-release-audit-20261129.md`. The parent gate remains open for
      fixes/refactoring/final acceptance. Prioritized queue:
    - [x] A01/A02: compiled-mapping identity and explicit strict error propagation;
          invalidate optimization baselines safely without rewriting/replaying journals.
    - [x] A03/A04: Cloud user contracts and shared Timekeep parsing for local copies.
    - [x] P01/Q02: JSON-only highlight import, patch vulnerable tooling and recheck.
    - [x] C01–C03: full CSS source organization, namespace isolation, scoped theme/
          motion/responsive cleanup; one generated release stylesheet and real-host visuals.
    - [x] P02/Q03/Q04: baseline persistence amplification, targeted ownership/compiler
          cleanup, verified dead-code/doc corrections; preserve supported V1/recovery paths.
    - [x] Q01: CI gates, bounded platform/docs acceptance, approved reproducible version/snapshot;
          commit/push/tag/publication still require their separate authorizations.
- **Replaced schedule direction:** plugin-owned folder refresh/JQL delivered by
  004/006. No independent per-board timer was added. Differences/deferred choices:
  `specs/003-scheduled-jql-refresh/concept.md`.
- Completion evidence: H00–H10/R01–R07 in the hardening/cleanup records and
  `specs/001-kanban-board/publication-docs-20261130.md`; full original
  performance/live/exact-minimum/physical gates remain explicit in T118/T121–T125,
  not silently closed by this audit checklist.
- [x] Installed: quick creation, configurable fields/tags/dates and overdue prefix,
      collapsed-column first-position drops, Timekeep 1.16.0/4.0.4 compatibility, manual
      all-synchronized-field board refresh without note creation or Jira mutations.
- Standing invariants: metadata cache stays 180 seconds; migration remains cancelled;
  preserve notes/settings/bindings/uncertain journals, never replay Jira mutations.
  Deploy verified updates to dev/r-vision without another confirmation, using the
  existing safe-deployment policy. No publication or live Jira test authorization.

Reuse decision for this increment: `cardRenderer.ts` delegates modified title opens
to native `workspace.openLinkText(..., 'tab')`, matching `noteActions.ts`. Extend
`integrations/timekeep.ts` and its strict `timekeepFormat.ts` writer, with styles in
`cardLayoutStyles.ts`; do not use the old add-on's unsafe read/modify writer.
The actual installed `obsidian-kanban/main.js`/`styles.css` confirm the reference:
`time-tracker-total/current`, `h/m/s` formatting, latest active-period duration,
6px gaps, `--text-normal`/`--text-muted`, Play `--text-success`, Stop `--text-error`,
transparent 4px-padded buttons at .7 opacity (1 on hover). The sibling legacy
Timekeep-injection project's older textual Start/Stop implementation is not this UI.
The pre-increment provider reread on every mount and dropped state on unmount,
including reads still in flight. The shared owner now coalesces reads and retains
bounded inactive normal states. Final presentation intentionally uses normal weight
and muted Play instead of the reference runtime's 500 weight/green, per user image.

- 2026-11-27 resumed checkpoint: Timekeep compatibility/styling scenario passed
  23/23 focused tests and 5/5 native on each version (4.0.4/1.15.1-Minimal,
  1.16.0/1.10.3-default); archived evidence:
  `tmp/kanban-v2/timekeep-compatibility-20261127/`.
  Manual all-fields board refresh is connected through the existing modal,
  scoped repair service and guarded atomic normal-sync writer. Final native suite
  passed 7/7 on 1.15.1/Minimal and 7/7 on 1.10.3/default, including keyboard Tab,
  hover, cancellation, 12 mapped-note updates, an unchanged ordinary note, retained
  independent text/stages, no new files/Jira mutations and exact diagnostic clearance.
  Fresh dark EN/narrow-light RU/bottom-list screenshots inspected via ModLens.
  Visual review caught misleading ordinary-note skip copy; corrected and repeated
  both host suites. Evidence and matching tested artifacts:
  `tmp/kanban-v2/full-refresh-20261127/final/`. Bundle:
  `73a51bf66c6a08f8076e94dfe315010e7c8f7aee4f0f78e94c75251dcc1ce2c0`.
  Final full offline suite 981/981. Build/locales/affected-source lint/format pass;
  archived `tmp/` bundles
  and generated root `main.js` are now excluded from TypeScript inputs.
  Review point: completed compatibility/manual-refresh candidate before changing card
  mounting/lifecycle for lazy columns. Lazy rendering remains unimplemented.
  Maintainer subsequently requested installation and granted standing permission for
  future verified `jira-sync` updates to the same vaults without repeated confirmation.
  Installed into confirmed-closed `dev` and `r-vision`: only `main.js` replaced;
  all other files byte-identical (156/1038), including notes, settings, bindings,
  journals and Timekeep. All artifact hashes match the tested candidate.
  Record: `tmp/kanban-v2/full-refresh-20261127/final/dev-and-r-vision-installation.json`.
  Working runtime was not launched. No live Jira tests or publication authorized.

- 2026-11-27: maintainer accepted custom overdue/collapsed drops, reported Timekeep
  4.0.4 incompatibility and asked for updated timer styling, lazy large-column
  rendering and a board refresh button. Clarification: refresh ALL synchronized
  fields of existing board-bound notes from Jira via current mappings; create no
  notes and make no Jira changes. Automatic refresh settings come later.
  Verified reuse/discovery map is at the top of
  `.opencode/skills/jira-sync/references/kanban.md`.
  First scenario: 4.0.4/native timer interop + compact native styling, with 1.16.0
  regression. Large-column rendering and inbound board refresh remain authorized
  next units; no new working-vault deployment or live Jira testing yet.

- Historical installed follow-up (2026-11-26), implemented and native-verified: configurable
  overdue prefix (including empty/color-only), collapsed-rail first-position drops
  without expansion, and optional Timekeep card block. Full offline suite 960/960,
  production build, locale validation, changed-source formatting and final affected
  lint passed. Native combined 17/17 1.15.1/Minimal and 13/13
  1.10.3/default, followed by 5/5 on each host after Markdown boundary hardening.
  Fresh actual editor/card/choice/uncertain/RU-light-narrow screenshots personally
  inspected. Timekeep start/stop, native already-open tracker, two board views,
  malformed/missing/multiple identical/nested records, lost-ack read-only Refresh,
  disable/hide cleanup and restart were verified without timer Jira calls.
  Frontmatter/comment examples are not writable trackers; indentation and unrelated
  note bytes are preserved. Search now creates a new sidebar leaf instead of replacing
  File explorer, verified together with subsequent folder-menu board creation.
  Evidence/candidate: `tmp/kanban-v2/followups-20261126/`; all three final artifacts
  match both final native installations byte-for-byte. Main SHA-256:
  `b0f87cf710bc6d90d08f381f4b4c4e08cf54ac63745497e16f237a9f087067d3`.
  Subsequently installed at maintainer request into confirmed-closed dev/r-vision:
  only `main.js` changed; all other vault files remained byte-identical (152/1036),
  including notes/Bases, plugin settings/lists and Timekeep. Private backups and
  installation hashes: `tmp/kanban-v2/followups-20261126/dev-and-r-vision-installation.json`.
  Await maintainer working-runtime review; no live Jira testing or git publication.
  Current task stops at installed follow-ups, not bulk JQL/mapping work.
  Exact 1.10.1 and physical mobile remain unverified. That installed build supported
  Timekeep 1.16.0 only; the newer uninstalled compatibility candidate supersedes the gate.

- Maintainer accepted installed fields with one refinement: editable overdue prefix,
  defaulting to existing localized text, with explicit empty/color-only support.
  Implemented through existing date block/codec/editor/renderer owners; focused
  render/helper tests passed 23/23 before the final extra strict-prefix codec case.
  Production build, scoped lint and locale validation passed; native prefix checks
  pending. Initial reload checks raced saves: CDP `waitFor` wraps expressions in
  Boolean, so an async IIFE becomes a truthy Promise instead of an awaited predicate.
  Prefix suite now waits synchronously on the saved origin raw JSON before reopening/
  reloading. Do not infer persistence from an optimistic rendered value.
  Corrected native suite passed 4/4 on both 1.15.1/Minimal and 1.10.3/default;
  custom/empty prefix and restart screenshots personally inspected. Evidence:
  `tmp/kanban-v2/overdue-prefix-20261126/`.
  Maintainer waived subsequent review
  pauses and authorized continuing to collapsed-column drops, then Timekeep timer;
  verification gates remain mandatory. No fresh working-vault deployment authorized.
- Collapsed-drop discovery: `src/kanban/boardDrag.ts:targetZone` rejects collapsed
  columns and computes insertion from visible geometry; `V2BoardSurface.paintLocalPermissions`
  suppresses their preflight feedback. Reuse the existing drag resolver, permissions,
  move coordinator and persisted ordering owner; do not expand columns or bypass
  Jira preflight/choice/recovery. Inspect ordering for both local and Jira moves before
  implementation; old collapsed-cancel tests must become explicit supported-target cases.
  Collapsed candidate verified through shared drag/placement owners: 26/26 affected
  unit tests; 12/12 native 1.15.1/Minimal including local-drag/direct-choice regressions,
  3/3 1.10.3/default including Jira choices, Cancel, one confirmed mutation and
  first-rank restart. Type/scoped lint passed. Native screenshot caught clipped rail
  feedback; fixed with existing border/native tooltip and personally inspected fresh
  dark/choice/light-narrow screenshots. Evidence:
  `tmp/kanban-v2/collapsed-drop-20261126/`. No working-vault redeployment.
- Timekeep is now the active authorized feature. Existing reporting parser is not a
  mutation boundary; new `src/kanban/integrations/timekeepFormat.ts` revalidates exact
  selected fenced data inside `vault.process`, preserves surrounding Markdown/unknown
  fields and traverses nested running leaves. `timekeep.ts` owns native controls,
  shared file locks/cache and a single service clock, lazy through
  `KanbanRuntime.getTimekeepCards()`. Existing layout editor adds/hides/reorders the
  integration block; preview has no provider/writer.
  Native feasibility passed with already-open Timekeep 1.16.0: external start/native
  stop/native start retain periods. Pure/service tests 17/17 passed, earlier full
  suite 949/949; final full/build reruns pending. Native linked-Jira note timer/
  lost-ack/Refresh/hide-clock cleanup passed on 1.10.3 with no timer Jira calls or
  unrelated note changes. Full card/two-view/native-store/restart/native visuals on
  both hosts are running. Work directly; no additional maintainer review pause.

- Maintainer accepted installed quick creation in dev/r-vision; proceed to field
  presentation. Reuse/implementation contract is recorded at the top of
  `.opencode/skills/jira-sync/references/kanban.md`. Current scenario: one representative
  configurable card with clickable tags/property-correct board/vault search and
  date emphasis, verified in isolated hosts before expanding to collapsed drops.
  No migration and no production-vault edits for development.
- Field-presentation implementation checkpoint (not yet accepted/installed):
  shared `src/kanban/fieldPresentation.ts` owns type evidence, exact tag/list
  matching, escaped native property/tag queries and calendar-only overdue logic;
  `src/kanban/fieldSearch.ts` uses native workspace Search view-state/readback.
  Existing layout schema/editor/renderer/model remain the owners. Legacy layouts
  stay unchanged; new auto/date/tag-search options are opt-in and strictly validated.
  Only explicitly selected boolean-true completion suppresses overdue emphasis.
  One lazy per-board minute clock refreshes date text/classes without rebuilding
  cards, and disposes with the board. Native type evidence also participates in
  card/data signatures, so auto presentation does not stay stale after type changes.
  Preview carries primitive type evidence only, never live Bases Values or raw Jira.
  Native color control/reset and contrast warning reuse the extracted existing
  `cssHex`/`contrastRatio` owner in `src/kanban/config/columnPresentation.ts`.
  Final full tests **938/938** passed; lint passed (0 errors, 120 existing warnings)
  and changed source/test formatting, locale validation and production build passed.
  Field native suite passed **4/4** on 1.15.1/Minimal and **4/4** on 1.10.3/default,
  including strengthened positive/negative native property-search verification.
  Fresh screenshots personally inspected. One later 1.10.3 attempt timed out waiting
  for host indexing before assertions; unchanged retry passed.
  Screenshots/evidence retained at `tmp/kanban-v2/field-presentation-20261126/`.
  Real-host preview must use `NullValue.value`; quoted native tag queries failed,
  while `tag:#alpha` correctly includes nested tags. Working vaults unchanged.
  Stop for field-scenario maintainer acceptance before collapsed drops/Timekeep/JQL.
  Review candidate: `tmp/kanban-v2/field-presentation-20261126/candidate/`; all three
  artifacts match both successful native hosts byte-for-byte. Main SHA-256:
  `fd2cb27de93188827a13ba15632e82aa0bd99a2d86e24d64f8fa81f259d6b6a5`.
  Subsequently installed into confirmed-closed `dev` and `r-vision` at maintainer
  request: only `main.js` replaced, all artifact hashes verified; protected notes,
  Bases, plugin settings and enabled-plugin lists unchanged. Private backups and
  installation evidence: `tmp/kanban-v2/field-presentation-20261126/dev-and-r-vision-installation.json`.
  Await maintainer runtime review; agent did not open production UI or mutate Jira.
  Nothing committed, pushed, tagged or released.

- Maintainer approved sequential implementation. First representative scenario is
  quick creation from ribbon/command/folder menu into a real native `.base`, opening
  existing board settings and preserving existing notes, plugin settings and Jira.
- Shared owner: `src/kanban/creation/createBoard.ts`; entry points:
  `src/commands/createKanbanBoard.ts`. Follow native new-file folder for ribbon/
  command; context menu uses the exact selected folder and scopes its Markdown source.
  Leave mode unconfigured and connections unbound until explicit settings Apply.
- Current work is under isolated verification, not installed into dev or `r-vision`.
  Acceptance point: show the completed quick-creation flow before expanding to the
  remaining features. Migration stays cancelled; production vault remains untouched.
- Seven focused creation/entry-point regressions were added (six passed on the
  first run; one assertion incorrectly expected omitted rather than explicit undefined
  arguments and was corrected). Initial full run: 858 passed, four worker startup
  timeouts under severe system load; not a green run. Retrying serially without
  weakening assertions. First build exceeded 300 seconds, retrying with a longer
  process timeout. Scoped lint found a missing cause on the open-failure wrapper;
  corrected using the existing `Object.assign(Error, { cause })` pattern.
- First actual-host run proved ribbon creation/automatic settings/Cancel and the
  existing direct-choice regression, but failed automatic setup for the second board.
  Two initial views with the same name and absent config are ambiguous to the strict
  saved-origin resolver. Fix: persist `emptyBoardConfigV2` with `createConnectionId`
  and `encodeBoardConfigV2` at file creation. Preserve unconfigured mode/empty bindings;
  do not weaken saved-origin resolution or infer identity from active focus. Added
  regression for distinct IDs and native multi-board creation. Final verification pending.
- Follow-up native run exposed an additional cause: `relatedView` treated matching
  names as related even for two valid distinct V2 IDs. Refined the existing resolver,
  not a creation-only bypass: valid nonempty IDs determine relatedness; invalid/
  unidentified same-name configs stay conservative, copied IDs still collide regardless
  of name. Added independent-same-name and opaque-same-name origin regressions.
  Prior **913/913** pass predates this refinement; final full/native checks are rerunning.
- Origin refinement passed **915/915** offline and **22/22** native
  1.15.1/Minimal (quick creation, direct choices, source/recovery, local-source
  boundaries), plus **4/4** quick-creation assertions on 1.10.3/default.
  Personal screenshot inspection nevertheless found narrow native Setting rows
  compressing their labels. Extend `src/kanban/cardLayoutStyles.ts`, the existing
  settings style owner, to stack only the modal's top-level non-footer rows at
  <=600px. Add a native readability/containment assertion; repeat fresh visual
  acceptance after this last UI correction. Do not report previous green assertions
  as final visual acceptance.
- **Final checkpoint:** after that last UI edit, **915/915** offline, build/scoped
  lint/format/locales pass; native **22/22** 1.15.1/Minimal and **4/4** 1.10.3/default.
  Fresh EN-dark desktop settings/folder-menu/keyboard-palette and RU-light 520px
  settings screenshots personally inspected on both hosts: labels readable, controls
  contained, footer visible. Final evidence and exact tested artifact hashes:
  `tmp/kanban-v2/quick-create-20261126/candidate-artifacts.json`.
  Main `2d74575f8bfe253a2e166a97478d2d1e0787afd158a13a67203d03a2436cb592`.
  Subsequently installed into confirmed-closed `dev` and `r-vision` on explicit
  maintainer request. Only `main.js` differed; all three artifacts independently
  verified. Settings/enabled-plugin lists and 57 dev/386 r-vision Markdown/Base
  files stayed byte-identical. Private backups:
  `~/.cache/obsidian-jira-sync/dev-before-quick-create-JjeeJJ` and
  `~/.cache/obsidian-jira-sync/r-vision-before-quick-create-UZqEyB`.
  Record: `tmp/kanban-v2/quick-create-20261126/dev-and-r-vision-installation.json`.
  No commit/push/tag/release. Await maintainer review of quick creation before
  field presentation/collapsed drops/Timekeep/JQL/mapping.
  Migration remains cancelled; exact 1.10.1/mobile not verified.

- Migration work is cancelled: the dynamic Bases source already includes the
  maintainer's existing notes correctly. Do not add an importer or modify old boards.
- Add quick creation entry points (ribbon, command and folder context menu), sharing
  one `.base` creation flow with the existing `jira-kanban` view/`columns-3` icon.
- Extend the existing per-block card layout rather than create a second field editor.
  Preserve the current appearance as an option; support clickable tag-style display
  and search, using property type information where supported with explicit overrides.
  Distinguish actual Obsidian tags from arbitrary Jira label/list values so a search
  does not silently query the wrong field. Search target (board/vault) remains to settle.
- Add date presentation with configurable overdue emphasis. Date-only due dates
  should be compared as calendar dates, not UTC instants; today is not already overdue.
  Missing/invalid values must not acquire an overdue badge. Whether completed cards
  suppress emphasis remains to settle. Display rules do not modify note/Jira values.
- Verified mapping owners: `src/default/obsidianJiraFieldsMapping.ts` has no built-in
  `duedate` or end-date mapping. `applyJiraDataToLocal` in
  `src/tools/mapObsidianJiraFields.ts` can pull an existing `duedate` property directly
  from `issue.fields.duedate`; outbound sync requires a configured mapping.
  `src/default/defaultIssue.ts` includes `duedate: null`, which is not a mapping.
  Do not assume a universal end-date field/custom-field ID across Jira connections.
- Allow dropping into collapsed columns; place the moved card first in the target
  column's saved manual order, without expanding it during hover, completion or reopen.
  Preserve existing Jira transition/choice/recovery validation and local-only semantics.
  `src/kanban/boardDrag.ts:targetZone` currently explicitly rejects collapsed columns;
  extend its shared hover/release owner and existing placement/rank persistence rather
  than implement an unrelated drop handler or mutate collapse state for hit-testing.
- Existing original Kanban 2.0.51 code supports tag click → board search or global
  `tag:` search according to its `tag-action` setting. Current
  `src/kanban/cardRenderer.ts` renders `kind: tags` as inert spans; this is a real gap.
- Remaining agreed work: quick creation, field/collapsed-drop refinements, Timekeep
  (US8, still unimplemented), board-scoped batch JQL addition, mapping modernization
  and separately specified related-issue field fetching. No working-vault edits or
  production UI changes were made for this discovery.

## 2026-11-26 — accepted nightly integration and working-vault trial

- Maintainer accepts cache/direct-choice behavior and authorizes commit, integration
  into `testing` and push to origin. No `master`, tags, release creation or publication.
- Integrate accepted Kanban source, regressions, fixtures, prototype and evidence.
  Leave unrelated `specs/003-scheduled-jql-refresh/concept.md` outside this commit.
- Fresh pre-commit offline suite **904/904**; full lint **0 errors, 120 warnings**;
  locale validation and production build passed. Rebuilt artifacts exactly match
  the accepted native-tested candidate hashes. Existing final native evidence remains applicable because
  no production source was changed during integration.
- Full formatting check identified documentation formatting, now normalized, and
  two deliberately untouched inputs: the literal realistic template fixture
  `tests/fixtures/kanban/main-creation-template.md` and unrelated untracked
  `specs/003-scheduled-jql-refresh/concept.md`. Do not rewrite the fixture's original
  whitespace just to satisfy the formatter. Staged `git diff --check` likewise
  reports only its three literal trailing-space lines (18–20).
- Existing pre-commit hook requires a release version bump and runs mutating
  repository-wide format/lint fixes. This non-release checkpoint deliberately keeps
  version 1.7.5; run checks explicitly rather than invoking those mutating hook steps.
- Distribution audit and safety boundaries are recorded in
  `.opencode/skills/jira-sync/references/kanban.md`.
- `r-vision` contains an enabled 1.7.5 plugin with its own settings. Layout check
  passed (28 directories). Following maintainer closure confirmation, installed the
  accepted `testing` candidate (`164a8b8`), replacing only `main.js`. Hash readback
  matches native-tested `588cf451…`; settings, enabled-plugin list and all 385
  Markdown/Base files remained byte-identical. Private artifact/settings backup:
  `~/.cache/obsidian-jira-sync/r-vision-before-testing-164a8b8-cvyXMx`.
  Stop for maintainer startup and 1–2 week real-case trial. No automated production
  UI actions or live Jira mutations; no release/tag/master changes.

## Reuse decision

- Extend `src/kanban/boardDrag.ts` (existing Sortable adapter), not a second drag engine.
  Before this correction, release hit-testing accepted only `.jira-kanban-column-body`;
  header/footer and the lane below a short content-height column were excluded. Sortable
  moved its provisional card independently of final pointer hit-testing. Use one resolver for hover/release,
  preserve same-column sibling ranking, and keep cross-column feedback non-layout-changing.
  Expanded columns own their horizontal lane down to the visible board bottom; gaps,
  collapsed columns, overlays and outside-board release are not implicit targets.
- Reuse `CreationSettingsDraftV2`, global Issues folder, existing source path validation,
  and native Vault folder APIs. Built-in creation folder follows the configured Issues folder,
  falling back to the plugin's existing global default when unset; explicit blank creation
  override still deliberately means vault root. No source-filter expansion.
  Source-constrained boards must configure a compatible folder in settings, not in a modal.
- Remove the Jira modal folder control and folder submission argument: capture settings in
  `boardJiraCreation`, so no modal can override the destination. Create missing directories
  before POST; reject file/folder collisions and stale settings/origin before any note/remote write.
- Reporter is Jira-managed at creation: do not render or send it, and do not require manual
  lookup merely because create metadata marks it required. Other required fields retain their
  normal validation. Test authenticated-creator defaulting at the fake-Jira boundary, without
  claiming that mock behavior proves every custom Jira workflow.
- Reuse `cardLayoutStyles` and native Setting rows. Override first/last-row padding explicitly:
  native edge-row rules can remove padding despite generic inspector spacing. Test Issue type,
  last Priority and the single local-name row with rendered geometry and personally inspected
  actual-host screenshots, not only form alignment.

## Required evidence

Physical releases on column header, footer, cards, short-column lane, gaps and outside board;
matching hover feedback and target dispatch; same-column ordering, zero-request ordinary moves,
uncertain-save safety. Name-only local/Jira form defaults, absent Reporter/destination input,
missing Issues folder creation and collisions. Normal/narrow/short EN/RU light/dark host UI.

## Implementation details

- Cross-column hover does not reparent Sortable's placeholder. The floating drag ghost remains;
  the column target outline is driven by the same resolver used at release. Header hint space
  is reserved permanently to prevent label overlap and drag-dependent layout shifts.
- Coordinate hit-testing uses the board's owner document. Missing `elementFromPoint` hits
  outside the viewport mean cancellation, not a fallback to the source that could reorder it.
- Missing directories are created only after source-path validation. Jira directory failures
  are pre-send blocked results, not an incorrectly reported unknown POST outcome.
- Reporter omission relies on Jira's standard authenticated-creator default. Custom Jira
  validators can still reject a creation; the existing definite-rejection handling applies.
- Initial checks: 852 units, TypeScript/scoped ESLint. A first native pass exposed insufficient
  short-viewport field space with padded controls; redundant technical scope help was removed
  instead of shrinking padding again. The next native pass passed 30/30 assertions.
- Final edge tests additionally cover 1px-inset column boundaries and explicitly scroll the
  final Priority into view in the short RU/light dialog. Final evidence is recorded after
  personally inspecting those fresh screenshots.

## Передача в новую сессию — актуальный checkpoint, 2026-11-24

### Ветка, worktree и сохранность работы

- Ветка: `001-kanban-board`; HEAD: `e781deb721691246ab2c882cb2befdc27c2d0ed6`.
- Единственный зарегистрированный Git worktree — текущий checkout:
  `/home/JRCD/apps/obsidian/dev/.obsidian/plugins/obsidian-jira-sync`.
  Отдельный implementation worktree не создавался.
- Большой накопленный dirty diff **не закоммичен**, существенные файлы ещё untracked:
  `src/kanban/V2BoardSurface.ts`, `src/kanban/creation/`,
  `src/kanban/config/creationSettings.ts`, `tests/e2e/board/v2-onboarding.mjs`,
  этот checkpoint и отчёты. HEAD не описывает текущую реализацию.
  Не выполнять reset/clean/checkout и не терять untracked-файлы при переносе.
- Исходники находятся в текущем checkout; установленный плагин — соседний
  `../jira-sync/`. Не собирать поверх загруженных артефактов.
  Версия осталась `1.7.5`; commit/push/release не выполнялись.

### Принятые решения и владельцы

- Drag: один `BoardDrag` и один resolver hover/release; шапка, тело, футер, карточки и
  вертикальная полоса под короткой развёрнутой колонкой принимают сброс. Промежутки,
  свёрнутые колонки и внешний hit не являются целью. Cross-column placeholder не
  переподчиняется Sortable; остаются плавающий ghost и подсветка реальной цели.
  Same-column sibling ranking сохранён. Владельцы: `src/kanban/boardDrag.ts`,
  `src/kanban/cardLayoutStyles.ts`, `src/kanban/V2BoardSurface.ts`.
- Обычные карточки в Jira-режиме меняют только placement доски, без Jira/заметки.
  Очередь `src/kanban/moves/viewPlacementQueue.ts` не блокирует следующий жест ожиданием
  собственного сохранения; origin/CAS, внешние изменения и uncertainty остаются барьерами.
- Создание: локальная форма — только имя; имя заметки Jira необязательно, иначе берётся
  из Summary. Destination folder отсутствует и в Jira UI, и в контракте submit.
  Reporter не отображается/не отправляется: назначает Jira; Assignee и прочие user-поля
  сохраняют scoped lookup. Владельцы: `src/kanban/creation/JiraCardModal.ts`,
  `src/kanban/creation/createFields.ts`, `src/kanban/creation/boardJiraCreation.ts`.
- Папка: view override → global creation override → глобальный Issues folder.
  Явный пустой creation override по-прежнему означает корень vault.
  `src/kanban/config/creationSettings.ts` и `src/tools/filesUtils.ts:ensureVaultFolder`
  создают отсутствующие родители, но не перезаписывают файл/не расширяют Base filters.
- Jira выбирает начальный статус; ручная initial-status policy не нужна для новых scope.
  Workflow metadata используется, когда доступна, иначе фактический статус читается GET.
  Никаких create-then-transition, автоматического replay/удаления remote issue.
  Неопределённые создания остаются в отдельном durable creation journal.
- Отступы общие для форм: 12px у первой/последней строки; проверены Issue type, последний
  Priority и единственный local-name input. Место под drag hint зарезервировано постоянно.
  История остаётся отдельным bounded store с независимым outcome-фильтром.

### Реально работающий законченный сценарий

- Пустая конфигурация Kanban / настройка подключения → native Base → Kanban → первый
  local card с одним именем → создание отсутствующей inherited Issues folder → переносы
  по границам/шапке/футеру/под короткой колонкой → Jira creation без Reporter/folder.
- Проверены Cancel на gap/collapsed/outside, сброс на Jira title другой колонки без
  открытия/изменения этой заметки, same-column порядок и два быстрых cross-column
  переноса при удержанном disk acknowledgement; note bytes и Jira не меняются.
- Jira required fields, canonical note/binding, потерянный ответ, физический restart и
  явное GET-only recovery также прошли. Это actual Obsidian с mock Jira.
- Отдельно **на настоящей Server Jira** из изолированного Obsidian создана
  **TEAMTEST-14 / To Do**: **один POST, ноль transitions**, Reporter == creator по GET,
  папка создана автоматически, заметка привязана, creation journal очищен.
  Это не новая проверка Cloud и не разрешение повторять POST при старте новой сессии.

### Актуальные проверки и доказательства

- Последние сохранённые результаты: **852/852** units, TypeScript, scoped ESLint,
  `git diff --check`, **30/30** native assertions на Obsidian **1.10.3**.
  При этой передаче кодовые тесты не запускались заново; проверены текущие файлы,
  Git/worktree, сохранённые отчёты, package state и установленные hashes.
- Native command (только безопасная disposable copy):
  `OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian OBSIDIAN_EXPECTED_VERSION=1.10.3 bash tests/e2e/run-isolated.sh --suite v2-creation,v2-jira-creation,v2-us3,v2-onboarding`.
  Offline: `yarn test`, `yarn tsc --noEmit --skipLibCheck`.
  Не использовать `yarn exec tsc --...`: в этом окружении аргументы терялись и возникал emit.
- Финальные EN-dark/RU-light normal/narrow/short screenshots лично просмотрены:
  Priority у нижнего края короткого окна, local input и hover edge/lane в том числе.
- Отчёт: `docs/testing/kanban-v2-interaction-defaults.md`.
  Сохранённые screenshots/reports: `tmp/kanban-v2/interaction-evidence-20261124/`;
  native run: `/tmp/obsidian-board-e2e.ZmJ4Qe` (temporary, может исчезнуть).
  `live-reporter-check.json` содержит нормализованный результат реального GET.
  Guarded updater прошёл isolated hot reload с byte-identical settings
  (`updater-smoke.json`).
- Не копировать в handoff содержимое `data.json`, credentials, заголовки запросов,
  raw private reports или API bodies. Старый live runner одноразовый и печатает
  hard-coded totals для двух scope; верный результат этого запуска — один POST,
  установлен по фактическому report и GET, а не по строке stdout.

### Установка: обнаружено расхождение состояния

- `tmp/kanban-v2/dev-rollout/followup-package.json` пока сообщает
  `accepted: true`, `phase: ready`, `installed: false`, `updaterVerified: true`.
- **При передаче файлы установленного `../jira-sync/` уже совпадают с новым пакетом**:
    - `main.js`: `2be7ad973ccadd8ea1de964bcb9dffa395ec7e8ffd4b745a4e5e1795f3f06ee7`;
    - `manifest.json`: `4d2521ad60a29948a090c064046ed11d823632936de1a814e4eb993351dc888e`;
    - `styles.css`: `51d0d4743418b2d94c9f0e2bcd95e31d201735ca8ca02c8ba6e71a32f448bd7e`.
- Это подтверждает установленный файл, **не** исполнение нового bundle в уже открытом
  Obsidian и **не** maintainer acceptance. Причина расхождения с package state не установлена.
  Не менять state на `applied` только по hash и не запускать updater повторно вслепую.
  В этой задаче подготовки handoff не выполнялись установка, reload или Jira mutations.

### Незавершённое и блокеры

- **Ближайшая незакрытая точка — проверка загруженного рабочего dev и приёмка последнего
  инкремента пользователем.** Новый defect после этой сборки пока не заявлен.
  Реального runtime-readback открытого рабочего Obsidian нет; тестовый host не заменяет его.
- Пять замечаний 24 ноября реализованы и проверены в описанных границах; весь большой
  Kanban/settings roadmap **не** объявлен завершённым. `specs/001-kanban-board/tasks.md`
  хранит частично устаревшие чекбоксы: не отмечать их массово на основании 30 проверок.
- По current implementation map отдельно остаются fallback-destination placement,
  cross-column rank insertion, физические mobile / exact-minimum 1.10.1 и полная
  story/performance/accessibility acceptance. 1.10.3/emulation не доказывают эти gates.
- T008 (Timekeep interoperability) и T009 (preview isolation), расширенные US9/US10 и
  общий T117–T125 acceptance остаются отдельными задачами/гейтами общего плана.
  Этот follow-up их не выполнял; перед продолжением сверять соответствующие код/отчёты.
- Ограничения, не обходить: несовместимый Base source/folder блокирует создание;
  custom Jira validators могут отклонить POST; unknown outcome требует explicit recovery,
  не retry. Не менять workflow/schema или соседние плагины ради прохождения проверки.

### Ближайший сценарий для приёмки и следующий шаг

1. Сначала проверить текущий рабочий Obsidian: загружена ли новая реализация (не только
   файл на диске). Открыть Jira create form: нет Reporter/Destination folder; у Issue type
   и последнего Priority виден отступ. Не перезагружать приложение автоматически.
2. На тестовой доске создать local card с одним именем, перенести за шапку/футер/край/
   пустую полосу короткой колонки; проверить gap/collapsed Cancel, same-column порядок
   и открытие точной заметки по заголовку. Missing-folder проверять в изолированном vault
   или новой тестовой папке, **не удалять** рабочую `Jira Issues`.
3. Backend создания уже подтверждён TEAMTEST-14; не создавать ещё issue только ради
   восстановления контекста. Если нужны дополнительные live действия — сохранять
   исходную ограниченную авторизацию, one-shot journal и точный счёт запросов.
4. Записать фактический пользовательский verdict/defect и loaded/runtime state здесь.
   Если остался старый runtime, применить существующий guarded
   `tmp/kanban-v2/dev-rollout/apply-followup-update.js` только в безопасной точке
   (нет active/pending/uncertain операций), затем повторить этот сценарий.
5. После приёмки согласовать следующий bounded scenario из открытого roadmap.
   Не переходить к новым каталогам/Timekeep/mappings автоматически вместо приёмки текущего.

### Повторная проверка при продолжении — 2026-11-24

- Более новое наблюдение, заменяющее только filesystem/package-state сведения выше:
  `tmp/kanban-v2/dev-rollout/followup-package.json` теперь содержит
  `phase: applied`, `installed: true` и путь `before-followup-update-1795506411855`.
  В этой сессии updater не запускался и package state не менялся. Кто и когда выполнил
  обновление, независимо не проверено; наличие этих полей не равно текущему runtime-readback.
- Повторный SHA-256 установленного `../jira-sync/{main.js,manifest.json,styles.css}`
  совпал со всеми тремя hashes из раздела установки и текущего package state.
- Работающий Flatpak Obsidian обнаружен, но доступного CDP listener нет
  (`ss -ltnp`); desktop-control tools в текущей сессии отсутствуют. Проверить загруженный
  рабочий runtime и лично осмотреть его UI пока невозможно. Приложение не перезапускалось,
  plugin reload, установка, изменения заметок и Jira-запросы не выполнялись.
- **Checkpoint:** установленный пакет подтверждён; текущий loaded runtime и maintainer
  acceptance **не проверены**. Следующий шаг — доступ к текущему host либо совместная
  проверка пользователем Jira create form (без submit): нет Reporter/Destination folder,
  есть отступы Issue type/последнего Priority; затем local-card/drag сценарий из п. 2 выше.
  Не запускать guarded updater повторно: он рассчитан на `ready`, а текущий state уже
  `applied`. При доказанном старом runtime сначала отдельно решить безопасный reload,
  а не подменять state ради повторной установки.

### Maintainer verdict и повторное открытие — 2026-11-24

- **Не принято.** Пользователь подтвердил отсутствие Reporter/Destination folder, но
  сообщил: local creation блокируется сообщением про source/folder; Note name,
  Issue type и Priority визуально касаются разделителей; cross-column drag потерял
  preview места вставки и кладёт карточку наверх; ordinary card в Done не удаётся
  переставить относительно Jira card. Три приложенных скриншота просмотрены.
- Read-only discovery рабочего dev: `global.issuesFolder = "Jira Issues"`, global
  creation override отсутствует; `Kanban Dev Review 2026-11-20/03 Both accounts.base`
  ограничена `file.inFolder("Kanban Dev Review 2026-11-20/Cards")`.
  Это реальная несовместимость destination/source, а не доказанная потеря наследования.
  Не расширять фильтр и не заменять destination молча. Показать effective folder
  и различить несовместимую папку и неподдерживаемый фильтр до создания.
- Reuse decision: продолжить существующие `CreationSettingsDraftV2`, `localCardPath`,
  `sourceAllowsNotePath`, `LocalCardModal`/`boardJiraCreation`; не добавлять folder input.
  Стили форм принадлежат `cardLayoutStyles` и `inspectorLayout`; проверить native
  cascade и Minimal (активная тема dev), границы scrolling regions, а не только row padding.
- Drag reuse: `BoardDrag`, `positionCardV2`, `ViewPlacementQueueV2` и
  `V2BoardSurface.performLocalMove`/`capturePosition`. Добавить видимое место вставки
  и сохранить ordinary destination rank атомарно с view-local column assignment.
  Проверить смешанную Done с двумя карточками и возврат в уже ранжированную колонку.
  Jira/local property mutations остаются guarded; preview не даёт write authority.
- Следующий законченный сценарий: в isolated native host воспроизвести source conflict
  и формы с Minimal, затем ordinary card до/после Jira card внутри короткой Done и
  между колонками с preview и durable order; ноль Jira/note writes для reorder/ordinary.
  Рабочие заметки, фильтры, настройки и установленный пакет пока не изменять.

#### Уточнение причины native CSS

- Read-only осмотр установленного Flatpak показал installer 1.12.7 и локальный app
  package `obsidian-1.15.1.asar`. Это ещё не CDP-readback рабочего окна.
- В `app.css` пакета 1.15.1 нативные
  `.modal:not(.mod-settings) .setting-item:not(.setting-item-heading):where(:not(.setting-group *)):first-child`
  / `:last-child` обнуляют edge padding и имеют specificity 0,5,0. Прежний
  `.jira-kanban-inspector .jira-kanban-creation-form > .setting-item:is(:first-child,:last-child)`
  имел 0,4,0 и проигрывал независимо от порядка загрузки.
- Текущий scoped selector включает `.modal.jira-kanban-inspector-modal` и creation-modal
  class: specificity 0,6,0 для edge rows, physical `padding: 12px 0`, без row separators.
  У creation list также сняты border-разделители. Folder description Jira находится
  в scrolling region, чтобы не вытеснять final Priority в коротком окне.
- Native runner теперь умеет копировать theme через `E2E_THEME_CSS` и app-only update
  через `E2E_APP_ASAR` в новый disposable profile. Рабочий профиль только читается;
  настройки, cookies и credentials в тестовый профиль не копируются.

#### Текущий review checkpoint после исправлений

- Завершён первый bounded scenario: local/Jira формы с корректными native edge styles,
  явный inherited-folder/source conflict до создания, ordinary insertion до/после Jira
  card между configured columns и порядок смешанной двухкарточной Done без provisional
  reparenting. Ordinary assignment/rank сохраняются одним view-local edit; старые ranks
  этой карточки в других колонках удаляются. Source/target sibling guards сохранены.
- **862/862 units**, TypeScript, scoped ESLint, `git diff --check`, `bash -n` runner;
  **584** EN/RU source keys/placeholders совпадают. На **Obsidian 1.15.1 / Minimal**
  прошли **32/32** native checks с restart. Это isolated host с loopback mock Jira.
- Версия app проверена через read-only Electron `version` IPC, как в самом Obsidian:
  user agent показывает installer **1.12.7**, а не app-only update **1.15.1**.
  Нативный close button 1.15.1 имеет `.modal-header-button`; в affected suites селектор
  поддерживает его и старый `.modal-close-button`, без подмены DOM.
- Лично просмотрены свежие EN-dark/RU-light normal/narrow/short screenshots после
  последней UI-правки: Note name, Issue type, целиком видимый Priority, before/after
  preview, порядок двух карточек, compact history. Не использовать старые screenshots
  1.10.3 как доказательство текущего native каскада.
- Отчёт: `docs/testing/kanban-v2-maintainer-corrections.md`. Evidence:
  `tmp/kanban-v2/maintainer-corrections-20261124/minimal-1.15.1/`.
  Candidate bundle сохранён отдельно в
  `tmp/kanban-v2/maintainer-corrections-20261124/candidate-build/`;
  hashes/граница review — в соседнем `candidate-artifacts.json`.
- **Рабочий dev не обновлялся и не перезагружался.** Установленные hashes всё ещё
  совпадают с прежним `followup-package.json / applied`. State не переназначен новому
  кандидату; новые реальные Jira POST/transition, commit/version bump/release не выполнялись.
- **Точка остановки — maintainer review первого сценария и отдельное разрешение на
  guarded dev activation.** При необходимости настроить создание на текущей review Base:
  явно выбрать `Kanban Dev Review 2026-11-20/Cards` в её creation settings; не менять
  глобальную `Jira Issues` и не расширять фильтры без отдельного решения.
- Точная cross-column вставка в этом сценарии поддержана **только для ordinary cards
  Jira-mode**. Jira transitions/local-property moves остаются guarded, но insertion rank
  для них пока не сохраняется; UI не рекламирует такой preview. Это следующий отдельный
  bounded scenario после приёмки, не основание отметить весь drag/roadmap завершённым.
- Финальный targeted repeat на **1.15.1 / Minimal: 16/16**, включая лично просмотренный
  RU-light narrow insertion preview и физический Escape без смены порядка/запросов.
  Evidence: `tmp/kanban-v2/maintainer-corrections-20261124/minimal-1.15.1-repeat/`.
  Hashes всех трёх артефактов повторно совпали с сохранённым candidate bundle.
- Финальный compatibility run **1.10.3 / default theme: 33/33**. Свежие normal/narrow/
  short EN-dark/RU-light формы и insertion screenshots лично просмотрены; hashes
  candidate bundle совпали. Evidence:
  `tmp/kanban-v2/maintainer-corrections-20261124/default-1.10.3/`.

#### Авторизованная установка в dev

- Пользователь разрешил обновить рабочее тестовое пространство и отдельно подтвердил,
  что окно vault dev закрыто. Это важно: в dev включён `hot-reload`; без закрытия
  замена bundle могла бы сама перезагрузить активный плагин.
- Проверены target dev, plugin ID, hashes прежнего установленного пакета и нового
  кандидата; оба persisted journals пусты. Сохранён private backup трёх артефактов,
  `data.json`, activity и предыдущего package state.
- Заменён только изменившийся `../jira-sync/main.js`, атомарным rename. Все три
  установленных hashes совпали с кандидатом; `data.json` byte-identical до/после.
  Новый main SHA-256: `0c3855280ec8691ad311389d4b184ce61280a898a84fa0ac2e70799443bdc5f1`.
  Manifest/styles не изменились, версия осталась 1.7.5. Настройки досок/папок и заметки
  не менялись, приложение не запускалось и reload явно не вызывался.
- Новый `candidate-artifacts.json`: `installed: true`,
  `phase: installed-awaiting-runtime`, `runtimeVerified: false`.
  Предыдущий `followup-package.json` помечен `superseded / installed: false` со ссылкой
  на новый пакет; его hashes и история сохранены, updater повторно не запускался.
- Backup:
  `/home/JRCD/.cache/obsidian-jira-sync/dev-rollout-20261120T075957Z/before-maintainer-correction-1795512830800`.
- **Следующий шаг принадлежит пользователю:** открыть dev и повторить приёмку форм,
  folder/source feedback и ordinary drag. Loaded working runtime и maintainer verdict
  пока не подтверждены; установленный файл сам по себе не означает приёмку.

### Следующий maintainer review — global settings, creation и Backlog

- Пользователь подтвердил улучшение drag и решение прежних перестановок. Новые дефекты:
  creation на **03 Both accounts** всё ещё сообщает unsupported filters при правильной
  effective folder; ordinary cards иногда нельзя перенести в Backlog, хотя Jira cards
  и другие destinations работают. Screenshot Console с parent_key/mapping warning сам
  по себе не доказывает связь с ordinary drag. Оба скриншота лично просмотрены.
- Read-only текущих файлов: 03 имеет поддерживаемый `and: [file.inFolder(.../Cards)]`,
  view filters отсутствуют; global creation folder уже `.../Cards`.
  `global.templatePath = templates/Kanban task.md`, creation template override отсутствует.
  Нужен реальный sourceRevision из loaded host, не повторный вывод по одному YAML.
- Reuse decision: источник — `boardSourceRevision`/`sourceAllowsNotePath`/creation guard;
  Backlog — `BoardDrag`, `capturePosition`, `validPlacement`, `placeOrdinaryCardV2` и
  `ViewPlacementQueueV2`. Проверить partial destination ranks, несколько ordinary cards
  и prior Jira regrouping; не ослаблять identity/CAS/uncertainty guards наугад.
- Global settings: сохранить общие native Setting/CollapsibleSection редакторы,
  `KanbanDefaultsStore` и plugin settings serialization. Остальные global changes
  autosave; Apply/Discard остаются только для card-layout draft. Card-layout save не
  должен перезаписывать более свежие auto-saved appearance/creation changes.
- Creation template inheritance: view override → Kanban global override →
  основной `global.templatePath`; explicit blank по-прежнему означает отсутствие шаблона.
  Пользовательские названия/описания без V2, display-only и внутреннего устройства.
- Кратковременные результаты/ошибки операций показывать через native `Notice`, не
  добавлять результат Apply открытым текстом. Field validation и durable recovery UI
  сохраняют свою отдельную роль. Правило добавлено в `AGENTS.md`.
- Рабочий vault пока не менять и не переустанавливать: сначала reproduction и первый
  законченный review-сценарий. Предыдущая install authorization была для прошлого кандидата.

#### Уточнение по runtime и reproduction

- Пользователь перепроверил: ошибка создания была на **01/02**, не 03. Read-only Console
  readback показал `01 Server v2.base` с `or` из точных `file.path` существующих файлов,
  без view filters; capture/valid всех показанных карточек true. Это ограничение источника,
  не потеря правильной папки. Текст ошибки уточняется; реальные filters не меняются.
- Найден воспроизводимый дефект Backlog: schema требует уникального note path во всём
  `manualOrder[property]`. Jira regrouping оставляет старый rank в прежней колонке;
  ordinary insertion ранжирует текущих соседей в новой, создавая duplicate path.
  Исправление в `positionCardV2` переносит ranks verified visible sibling scope из других
  колонок и сохраняет скрытые/не относящиеся к scope записи. Никакой связи с parent_key
  warning для этого объяснения не требуется. Unit regression проверяет strict encode;
  native fixture теперь сохраняет прежний rank перед реальным Jira regrouping.
- Global autosave применяет только изменённый presentation/creation key к последнему
  подтверждённому snapshot через существующий `KanbanDefaultsStore`/settings queue.
  Отдельный card-layout draft не попадает в autosaves; Apply layout меняет только layout,
  Discard не сбрасывает уже autosaved appearance/creation. Unconfirmed storage по-прежнему
  блокирует запись до read-only Refresh; успешные/blocked результаты идут через Notice.
- Main template наследуется во всех product callers, включая настройки доски и обе формы
  создания; opening-time checks учитывают изменение `global.templatePath`.
  Explicit blank override не меняет своего значения.

#### Source checkpoint: global settings / Backlog

- Полный текущий native pass на **1.15.1 / Minimal: 40/40** (`v2-us7,v2-creation,
v2-jira-creation,v2-us3,v2-onboarding`). Autosave appearance/creation во время layout
  draft, layout-only Apply/Discard и external-layout conflict, lost-ack/read-only Refresh,
  native local creation из основного template, stale destination ranks после Jira move,
  ordinary быстрые жесты/сортировка и физический restart прошли.
- **864/864 units**, TypeScript/scoped ESLint, source EN/RU **585** keys/placeholders;
  после последней layout guard правки дополнительно **43/43** affected checks.
- Свежие EN-dark/narrow-light global settings, расположение layout-only Apply/Discard,
  native success toasts вне настроек/формы и RU-light local form лично просмотрены.
  Детали и границы: `docs/testing/kanban-v2-settings-backlog-review.md`.
- Evidence/candidate:
  `tmp/kanban-v2/settings-backlog-review-20261124/`.
  Новый main hash:
  `b89e8ea131acc78f855f906f7e40fc564e9cbdf6f6f6bc0c632532ea79052fec`.
  Новый candidate state `ready-for-maintainer-review / installed: false`, отдельный
  от уже установленного прежнего `0c3855…` bundle. Ничего в рабочем dev не заменено.
- Следующий review point: финальные RU global/compatibility screenshots и maintainer
  приёмка исправленного сценария; затем отдельная авторизация на установку кандидата.
- Дополнительный RU visual pass выявил обрезание подписи title-property в узком Card
  layout. Исправляется общий `CardLayoutEditor`/`cardLayoutStyles`: существующая native
  Setting row с полноширинной подписью над controls и wrapping длинных кнопок. Это
  расширение общего редактора, не отдельная разметка для global settings. Повторить
  affected native screenshots после этой последней UI-правки; прежний candidate hash
  `b89e8e…` относится к сборке до неё.
- Тот же narrow RU visual pass показал native ellipsis у name/description в creation
  settings. Используется тот же shared stacked native-row style для title-property и
  `CreationSettingsEditor` rows; full labels/descriptions и длинные кнопки переносятся,
  field controls остаются нативными. После этой правки повторяются global/creation
  native suites на 1.15.1 / Minimal и 1.10.3 / default.
- После последней UI-правки: **864/864** offline, TypeScript/affected ESLint и
  **14/14 native на 1.15.1 / Minimal**. Свежие RU light narrow/normal creation и layout,
  EN dark layout лично просмотрены: подписи и controls читаемы. Финальный candidate
  `tmp/kanban-v2/settings-backlog-review-20261124/candidate-final-build/`,
  main `1e3818ff11aa1f025dac570b096ae603213654594e59ee69d07c9b8081a84f94`,
  **не установлен**. 1.10.3 повторяется: предыдущий прогон упал при незавершённой
  индексации, fixture теперь ждёт своего status block до layout assertions.
- Финальный compatibility rerun **1.10.3 / default: 14/14**. Bundle hashes совпали
  с финальным 1.15.1 candidate. Свежие RU-light narrow creation/layout и EN-dark layout
  screenshots лично просмотрены; evidence сохранено в
  `tmp/kanban-v2/settings-backlog-review-20261124/default-1.10.3-final/`.
  Текущий статус: **ready-for-maintainer-review, installed: false**.
  Следующий шаг — maintainer review/отдельное разрешение на установку; текущая
  проверка завершена, dev, заметки и фильтры 01/02 не изменены.

#### Установка settings/Backlog candidate в dev

#### Повторный maintainer review: layout footer spacing и 01/02 creation

- Остальные изменения пользователь предварительно принимает; открыты два замечания.
- Reuse decision: `SettingsEditor.renderLayout` создаёт native `Setting` actions сразу
  после общего `CardLayoutEditor`. У actions нет отдельного внешнего отступа, поэтому
  themed background примыкает к Add field. Добавить scoped class этой существующей row
  и margin-block-start в `cardLayoutStyles`, не новый footer/component. Проверить
  normal/narrow dark/light в изолированном Obsidian и расстояние между row rectangles.
- Read-only проверка текущих `01 Server v2.base` и переименованного пользователем
  `02 Cloud v3.base`: оба по-прежнему перечисляют четыре exact file.path. Новый путь
  не может войти в этот набор. Фильтры/папки рабочего vault не менять без выбора
  пользователя: общий folder-based source покажет карточки обоих аккаунтов.
- Пользователь выбрал подготовку раздельных папок. Предлагаемая migration scope:
  `Cards/Server/` для TEAMTEST-10/11/12 и ordinary-0; `Cards/Cloud/` для
  KBSMOKE-3/4/5 и ordinary-1. Во всех views 01/02 — соответствующий folder source
  и sparse `creation.folder`; template продолжает наследоваться.
  В 01/02/03 обновить exact paths во всех bindings/placement/ranks с сохранением
  file identity; 03 остаётся на общей рекурсивной Cards, `Cards/asd.md` не трогать.
  Проверить cache/links и сохранить backup; не менять Jira/содержимое карточек.
  До согласования конкретного переноса и безопасного закрытия dev migration не запускать.
- Spacing-only correction: native 1.15.1 / Minimal **7/7**, affected offline **11/11**,
  Prettier pass; fresh normal-dark/narrow-RU-light screenshots лично просмотрены.
  Между editor и action panel теперь внешний margin 16px; geometry regression проверяет
    > =15px. Evidence пока `/tmp/obsidian-board-e2e.aOLCLN/`; 1.10.3 rerun выполняется.
- Spacing compatibility **1.10.3 / default: 7/7**, свежие dark normal/RU-light narrow
  screenshots лично просмотрены. Обе сборки byte-identical; evidence/candidate:
  `tmp/kanban-v2/layout-spacing-20261124/`,
  main `684c39b7c571efee6f293a2d9ab583e35343a0fdbb50f2877b07e52587c19d21`.
  Spacing candidate пока не установлен.
- Пользователь согласовал предложенный перенос восьми карточек и изменение 01/02/03.
  Согласие на перенос получено; перед рабочей migration требуется подтверждение,
  что dev снова закрыт (предыдущее закрытие относилось к прошлой установке).
- Пользователь подтвердил закрытие dev и разрешил обновлять. Выполнена согласованная
  migration: восемь notes перемещены rename в `Cards/Server` / `Cards/Cloud`,
  содержимое, birthtime и mtime сохранены. `Cards/asd.md` не изменён.
- В 01/02 заменены exact-file sources на соответствующие folder conjunctions,
  во всех четырёх Kanban views задан только sparse `creation.folder`. Template
  inheritance сохранён. В 01/02/03 обновлены exact paths в bindings/placement/ranks,
  03 сохранил общий recursive Cards source; сохранённые workspace paths также обновлены.
  Settings/cache не содержали старых путей, `data.json` оставлен byte-identical.
- Независимая проверка после записи: **8** content-identical notes, **18** Jira
  bindings и **16** placement/rank identities совпадают с реальными файлами/ctime;
  strict codec принимает все пять configs. Source checks допускают новую заметку
  в обеих account folders и исключают противоположную папку. Это offline guard
  verification с test-host property parser, не runtime acceptance рабочего vault.
- Установлен spacing candidate: атомарно заменён только `../jira-sync/main.js`,
  main `684c39b7c571efee6f293a2d9ab583e35343a0fdbb50f2877b07e52587c19d21`;
  все artifact hashes проверены. Предыдущий package помечен superseded.
- Backup артефактов, settings/activity, трёх Base, workspace, восьми notes и asd:
  `/home/JRCD/.cache/obsidian-jira-sync/before-separate-review-folders-1795523191888`.
  Migration plan/result: `tmp/kanban-v2/layout-spacing-20261124/`.
  Приложение не запускалось, Jira не вызывался. Статус installed-awaiting-runtime;
  следующий шаг — пользователь открывает 01/02, создаёт обычную карточку на каждой,
  проверяет разделение аккаунтов/общую 03 и layout action gap.

#### Reopened: startup latency and creation recovery softlock

- Maintainer reports ~15s dev startup, local creation generic failure, Jira partial
  creation TEAMTEST-15, ineffective GET-only recovery and Open in Jira.
- Read-only evidence: durable record is `created`, issueKey TEAMTEST-15, no noteCtime,
  destination `Cards/Server/sasdasd.md`. Do not erase it or send another POST.
  Actual main template includes empty timekeep, description block marker and comments
  section marker. `localCardContent` only allows summary/description markers, so comments
  causes `note-copy-unsupported`; local feedback omits that reason, and Jira discovers
  this deterministic template failure only after POST. Duplicate summary is not evidence
  of Jira rejecting a duplicate; the journal says the remote creation returned a key.
- Reuse decision: extend creation-specific template handling (not duplicate-note copying),
  preflight the same rendering before POST, preserve normalized local failure reasons in
  `createService`, and expose same-dialog recovery instead of leaving a disabled form.
  Reuse native Notice for transient results and inline current actionable recovery details.
  The existing scoped external-open callback needs a host-compatible opener with verified
  dispatch; never redirect a stale account.
- Startup discovery: loadSettings validates each mapping by creating/removing a hidden
  iframe per function. Measure actual native loadSettings/plugin-enable before changing
  this path; retain security validation and do not blame another plugin without evidence.
- Add real-template regression, pre-POST rejection/edit-and-retry, known-key partial
  recovery across reopen/restart with zero repeat POST, external-open dispatch and startup
  measurements. No working-dev mutation/deployment or live Jira write is authorized here.
- Native first expanded pass on 1.15.1: creation/recovery/source scenarios passed,
  but later history assertion exposed an empty activity file after physical restart.
  Do not count the overall 43/44 run as passing. Current core adapter `process` can
  truncate the activity file if the process exits mid-write. Extend the existing
  BoardActivityStore publication path with desktop atomic file replacement when the
  adapter exposes getBasePath; retain guarded adapter fallback for non-filesystem hosts.
  Add interruption/conflict regression, rather than skipping the history check.
- Startup proved on actual working dev (authorized separate diagnostic app profile):
  plugin loading ~0.34s, vault.load/watchHiddenRecursive ~19.3s, total ~21.7s.
  Obsidian recursively watches real directories inside `.obsidian`, including dependency/
  source trees. Full source copies are therefore an environment defect, not plugin onload.
- User authorized moving this repository to
  `/home/JRCD/apps/public_projects/WebstormProjects/obsidian-jira-sync`, without a
  symlink, and moving this active session too. Both done; HEAD/status/root inode preserved.
  Installed Jira bundle unchanged. User separately approved moving the other dev copies
  to `obsidian-kanban-dev-vault` and `obsidian-kanban-timekeep-dev-vault` in the same
  public_projects parent, with symlinks at their former plugin paths. Existing public
  repositories were not merged/overwritten; all 14 timekeep changes preserved.
- After all three moves: actual dev load ~2.3s, vault.load ~0.097s, all ten plugins
  loaded and TEAMTEST-15 journal preserved. Private profile/evidence:
  `/home/JRCD/.cache/obsidian-jira-sync/dev-startup-1795528586817/`.
  Add a read-only development layout guard (new `scripts/check-vault-layout.mjs`;
  no existing filesystem-layout checker was found). Mirror Obsidian's no-symlink-follow
  hidden-directory traversal, budget real directories, and regression-test before/after
  source relocation. Do not put actual checkouts back inside `.obsidian/plugins`.
- Final offline gate after production changes: **872/872**, 71 files, with
  `RUN_INTEGRATION_TESTS=false yarn test --maxWorkers=4`. The initial unconstrained run
  under concurrent native jobs timed out one unchanged fixture-generation test at 5s;
  no test timeout/assertion was weakened. TypeScript, affected ESLint and whitespace pass;
  EN/RU **587** keys/placeholders match.
- Expanded native post-atomic-history runs passed **47/47 on 1.15.1 / Minimal** and
  **41/41 on 1.10.3 / default**, covering all previous settings, placement, activity,
  creation, two-account review-source and onboarding scenarios. Separate HTTP-400
  regression passed on both versions: one rejected POST, cleared rejected intent,
  editable fields and no false unresolved record.
- Personal RU narrow visual review then found a recovery action row horizontal scroller
  missed by the old root-only assertion. Reused native Setting row, scoped marker
  `.jira-kanban-creation-recovery-actions`, wrapping controls/buttons in existing shared
  `cardLayoutStyles`; removed raw operation UUID/POST jargon from recovery copy.
  The test now checks the actual inspector list width too. Final affected repeat on
  1.15.1 / Minimal **12/12**, with fresh EN-dark/RU-light 520px recovery images personally
  inspected; buttons are reachable without horizontal scrolling. 1.10.3 final repeat
  remains in progress at this checkpoint.
- Working dev received only the explicitly authorized source-layout moves, not the new
  creation bundle. Diagnostic app/profile is closed; local debugging port is no longer
  open. TEAMTEST-15 remains in its durable `created` journal for native GET-only repair
  after installation; no new live Jira POST or manual journal clearing was performed.
- Cold-process follow-up after moves: renderer ready sample ~3.1s, end-to-end launch
  ~4.3s including process launch/driver attachment; all ten plugins loaded. Do not confuse
  this with the ~2.3s renderer-reload measurement. Guard now reports **35** real hidden
  directories, against budget **250**.
- Evidence/candidate staging: `tmp/kanban-v2/startup-creation-review-20261124/`.
  Next: final compatibility image/hash reconciliation, then maintainer installation/
  working-runtime review. Initial staging bundle predates the narrow recovery refinement.
- The final 1.10.3 narrow-recovery repeat passed its nine creation checks but failed
  the later physical restart: fresh diagnostic capture identified a truncated **core**
  `.obsidian/community-plugins.json`, not a failed creation/binding. The restart fixture
  had interrupted Obsidian's deferred plugin-enablement writer. `helpers.mjs` now runs
  the existing core `requestSaveConfig` debouncer and verifies its enabled-ID readback
  before Page.reload/physical restart. It does not flush, repair or replay any plugin
  safety/recovery store. Both final affected suites are repeated with this fixture fix.
- Core readiness correction refined: the core debouncer `.run()` does not await its
  async writer. Cancel it and await the actual `plugins.saveConfig()` Promise, then
  verify readback. No raw core-file rewriting, safety-store flush or relaxed timeout.
  Final repeated suites now pass **12/12 on each host**, including the formerly failing
  physical restart; bundle hashes are byte-identical across both.
- Final fresh normal EN-dark and narrow RU-light recovery screenshots were personally
  inspected on both hosts after the last UI edit. No horizontal recovery-action scroller;
  primary repair and footer Close/Open actions remain accessible.
- Final candidate:
  `tmp/kanban-v2/startup-creation-review-20261124/candidate-final-build/`,
  main `f15f8a396bc5d5981467d8cd6e3a9140fc6daaa34556c8e1796096759e9e2c95`.
  State **ready-for-maintainer-review / installed: false / runtimeVerified: false**.
  Evidence `minimal-final-1.15.1/` and `default-final-1.10.3/` under the same review root;
  broad 47/41 evidence is retained separately for unchanged behavior.
- Stop/review point: source/session relocations and startup environment fix are applied
  and verified; creation/recovery candidate is verified but not installed. Need explicit
  authorization to replace the working bundle and, separately/as approved, finish the
  existing TEAMTEST-15 local note/binding through native GET-only recovery. No further
  live Jira issue creation is required or authorized.

#### Authorized installation and actual TEAMTEST-15 recovery

- User authorized installation and finishing the existing binding. With all normal
  Obsidian windows closed, backed up the installed artifacts, settings/activity,
  workspace and 01/02/03 Base files to
  `/home/JRCD/.cache/obsidian-jira-sync/before-creation-recovery-1795531933977`.
- Installed only the verified `main.js` (`f15f8a…` above); manifest/styles unchanged.
  All hashes match the final candidate; settings were byte-identical across installation,
  including the existing creation record. Previous spacing package is superseded.
- Opened actual dev in the authorized separate diagnostic app profile, verified
  Obsidian 1.15.1 and the installed plugin directory. Through native controls selected
  the recorded Server/project/type and clicked only **Check and finish local binding**.
  Scoped Node mutation transport was guarded against remote non-GET/HEAD requests;
  no blocked write attempts or new issue POST occurred.
- Actual native recovery succeeded: existing **TEAMTEST-15 / To Do**, note
  `Kanban Dev Review 2026-11-20/Cards/Server/sasdasd.md`, ctime `1795532113971`,
  exact originating view binding and original connection. Persisted creation journal is
  empty. 02/03 remain byte-identical; 01 changed only by that exact new binding.
- Closed/reopened the creation dialog and reselected the same scope: no recovery screen,
  Summary editable and Create enabled. Did not submit a new issue. Fresh real-host
  recovery/success/form screenshots personally inspected; diagnostic app/port then closed.
- Runtime save also normalized the derived `fieldMapping.fieldMappings.parent_key`
  cache entry; authoritative `fieldMappingsStrings`, credentials and other user settings
  stayed unchanged. Do not claim post-recovery settings are byte-identical or restore
  the old whole settings backup and resurrect the completed journal.
- Candidate state now **installed-runtime-verified / installed: true**. Live result,
  persistence verification and fresh-form evidence are in
  `tmp/kanban-v2/startup-creation-review-20261124/`.
- Diagnostic safety incident: an overly broad deep-equality assertion printed full
  settings, including Jira credentials, to tool output. User was informed immediately
  and advised to rotate Server PAT / Cloud API token. No tokens are copied into these
  notes. Subsequent verification uses path-only differences and safe scalar checks;
  credential invalidation/rotation was not performed by the agent.

#### 2026-11-25 dev follow-up

- Reuse `NoteActions` and Obsidian's FileManager for deletion; the actual dev OS
  journal reports a Flatpak trash-portal failure from core Obsidian as well as
  the board. Files and their parent are user-owned and writable. Cover explicit
  native rejection without bypassing the host's trash policy or auto-retrying.
- Reuse `localCardPath` and the existing Jira preflight in `boardJiraCreation`;
  `01`'s configured folder exists and matches its source. Filename validation
  and folder I/O need independent diagnostics; cover dotted Summary-derived names
  and invalid explicitly entered names before dispatch.
- Reuse the card heading and native link in `cardRenderer` / `cardLayoutStyles`;
  put flex sizing on a noninteractive wrapper so wrapped link fragments, not the
  whole title area, are hit targets. Keep the menu and existing drag owner.
- Recovery checkpoint: 874 offline tests passed, then 27 focused tests passed after
  the final type/markup assertions. Formatting, production-source scoped ESLint and
  588 EN/RU Kanban keys/placeholders checked. Creation/recovery passed 12/12 on
  each real Obsidian runtime (loopback Jira). The local suites now wait for exact
  fixture frontmatter before opening the Base and assert native Notice for the
  deliberately invalid pending store; pending-store injection always restores it.
  Final local note actions and drag passed **15/15 on both hosts**. Personally
  inspected normal dark and narrow light card-title and trash refusal screenshots.
  All artifact hashes match both runs. Verified candidate and evidence:
  `tmp/kanban-v2/dev-regressions-20261125/`, main
  `65492221dd81ab68e51ca2ed6e7a5588deed564d8356fe7d3c1e27dcd24d0246`.
  Subsequently authorized and installed into closed dev. Replaced only `main.js`;
  verified all installed hashes and byte-identical settings. Previous `main.js`
  backed up under `~/.cache/obsidian-jira-sync/before-dev-regressions-20261125-EVqHRH`.
  Working-vault smoke test is left to the user. No note deletion, preference change
  or live Jira POST.
- Read-only dev evidence: `01`'s folder and source filter matched, the folder
  existed, and the persisted pending-creation journal was empty. Both persisted
  dev connection tokens matched the already verified test configuration without
  exposing values. The original Summary/optional name was not captured, so the
  demonstrated false-folder-message path is a regression reproduction, not proof
  of the exact input used in the live report.
- System trash follow-up: host `gio` could trash a probe beside the Server notes
  but the Obsidian Flatpak sandbox could not. The installed portal requires mode
  `0700` on the user trash's `info` and `files` subdirectories; both were `0755`.
  Tightened only those two owned directories. Verified from the actual Flatpak
  sandbox that a disposable Markdown file reached system trash with intact
  contents and correct restore path. No real note or Obsidian setting was changed.

#### Pre-release Card layout review

- Reuse the existing `CardLayoutEditor` title container and `cardLayoutStyles`
  for one shared vertical gap before the first editor row. Both global and
  per-view settings instantiate this editor. Extend `v2-us7` real-host coverage;
  no new setting or layout component.
- Audit against `docs/research/kanban-spike-results.md`: product keeps native Base
  views, grouping, empty/ordered columns, links and values, colors and per-view
  persistence. It adds actual scoped Jira transitions, recovery, local/Jira
  creation and global/per-view presentation. The spike's cascade helper only
  changed local frontmatter; the product has no equivalent Jira bulk action.
- Existing subtasks render nested/flat and preserve their own status. Relations
  resolve only in one Jira connection and the visible source; missing/ambiguous
  parents and cycles don't silently remove notes. Useful coverage: unit model,
  nested-card click/drag isolation and legacy native nested recovery. Dedicated
  current `v2-us4` end-to-end coverage is not present. Creation metadata excludes
  Jira subtask issue types; creating subtasks and changing parents from the board
  are not supported. `01`'s bound notes have no populated `parent_key`, so that
  board is not hierarchy verification data. No live Jira write was used.
- The title-to-Row gap is implemented and native `v2-us7` passed 7/7 on both
  Obsidian 1.15.1/Minimal and 1.10.3/default. Inspected global/view dark and
  narrow light (including RU) screenshots. Focused layout/hierarchy tests:
  51/51. Candidate and evidence: `tmp/kanban-v2/pre-release-layout-review-20261125/`.
  No deployment or release; the next decision is whether the first release
  ships without explicit cascade, after a targeted current hierarchy smoke,
  and what minimum host and mobile scope the release promises.
- Follow-up audit: the old spike's plugin-specific Group by override became native
  Bases Group by; no separate duplicate control. One-click color cycling, diagnostic
  log/probe and hard-coded simulated move commands were spike tools, not missing
  product functions. `src/main.ts` does not register the spike. WIP/swimlanes and
  board re-parenting were not implemented in that spike; they are not parity gaps.
- Maintainer asked for a local nightly, not publication, with 1–2 weeks of manual
  testing. Physical Android will be a separate smoke once a debug device is supplied.
  Live hierarchy scope is the dedicated new TEAMTEST family only, in a disposable
  Obsidian vault; don't mutate earlier issues or dev Base files/retry uncertain writes.
- Live nightly smoke on real Obsidian 1.15.1 and Jira Server: parent TEAMTEST-17
  (`In Progress`), children TEAMTEST-18 (`Done`) and TEAMTEST-19 (`To Do`). Native
  click opened only the child; physical child/parent drags dispatched one scoped
  transition each and preserved both relations and unrelated statuses on live
  Jira readback. Flat mode showed each in its own column; physical restart kept
  flat mode and statuses, switching back restored nesting. No writes to `01` or
  earlier issues. The initial synthetic binding stamp rounded differently from
  native `TFile.stat.ctime`; the host capture corrected only the test fixture.
- Five live checks passed, screenshots reviewed. Local only archive
  `tmp/kanban-v2/hierarchy-nightly-20261125/jira-sync-nightly-20261125.zip`
  contains only the three byte-verified plugin artifacts (no settings/credentials).
  `smoke.json` and screenshots are alongside it; the private test vault is not
  part of the archive. No install, version bump, publication or physical Android test.

#### Android and dev follow-up

- Physical Android 16 / Obsidian 1.15.1 (CPH2653): user opened the new, credential-free
  `JiraSync-Nightly-Test-20261125` vault. On-device bundle hash equals the nightly.
  Legacy compatibility passed 19/19; current V2 checks passed 6/6, including nesting,
  missing parent, exact child navigation, flat placement and no Jira mutation intent
  or observed Jira request. Only the test vault was inspected or modified.
- Old `Jira-Kanban-Smoke-20261111` was verified as a fixture, copied to a private
  PC backup and removed from the phone at the user's request. Local-only test board
  `Nightly Local` is ready for the user's physical long-press drag and readback.
- User approved nightly install and adding the TEAMTEST family on PC. Verified
  canonical statuses/relations by Jira GET. User closed desktop Obsidian; installed
  the verified nightly `eefbc9b58fca737c…` by replacing only `main.js`, with backup
  `~/.cache/obsidian-jira-sync/before-hierarchy-nightly-20261125-1S79kc`. Added
  `Nightly TEAMTEST hierarchy.base` and its three bound notes. Existing `01` and
  plugin settings stayed byte-identical; no Jira write during installation.
- User physically long-pressed and dragged `Touch test` on Android. Readback from
  disk and Android WebView confirmed `stage: Done`, preserved body and no pending
  Jira sync. Removed the test's own ADB port forwarding. Desktop manual review of
  the new dev board is now available; no publication.

#### Nested sibling order and visual separation

- `v2-hierarchy` reproduced the maintainer's preview/commit mismatch: real drag
  wrote the reversed rank to `.base`, but the surface's structure key omitted
  ordered child lists. Extend `V2BoardSurface`'s existing structure, not drag
  dispatch, to invalidate only changed content.
- Reuse the native note menu, scoped relation model and `ViewPlacementQueueV2`
  for a per-view visual separation override. Match exact child/parent identities;
  keep canonical `parent_key`, Jira identity, status, filters and note bytes intact.
  Respect whole-board flat mode; do not implement actual Jira re-parenting.
- 875/875 offline tests, TypeScript and scoped ESLint passed. Physical desktop
  native tests: **10/10** on Obsidian 1.15.1/Minimal (hierarchy + note menu),
  **3/3** hierarchy on 1.10.3/default. The old host needs a fresh saved origin
  before opening the menu after restart. Verified durable child ranks, per-view
  separation and regrouping, and an unchanged Jira ledger and note bytes.
  Reviewed normal dark and narrow RU light screenshots on both hosts.
- Verified byte-identical candidate and evidence:
  `tmp/kanban-v2/hierarchy-followup-20261125/`.
- Installed with explicit user authorization into closed dev on 2026-11-26.
  Replaced only `main.js` with verified `45b9c14e840d5798…`; settings unchanged,
  no note/Base edits or Jira writes. Previous bundle backed up at
  `~/.cache/obsidian-jira-sync/before-hierarchy-followup-75uC8y`.
  Awaiting user review; no publication.

- Пользователь разрешил установку и отдельно подтвердил закрытие dev.
- Проверены target `../jira-sync`, plugin ID, hashes прежнего пакета и финального
  candidate; pending sync пуст, pending creation отсутствует.
- Сохранён private backup:
  `/home/JRCD/.cache/obsidian-jira-sync/before-settings-backlog-1795519905564`.
  Он содержит прежние артефакты, настройки/activity и package-state records.
- Атомарно заменён только `../jira-sync/main.js`; manifest/styles не менялись.
  Все установленные hashes совпали с final candidate, `data.json` byte-identical.
  Main: `1e3818ff11aa1f025dac570b096ae603213654594e59ee69d07c9b8081a84f94`.
- Final package state: `installed-awaiting-runtime / installed: true`,
  `runtimeVerified: false`. Прежний candidate помечен superseded.
  Приложение не запускалось; заметки и Base filters не редактировались.
- Следующий шаг — пользователь открывает dev и проверяет autosave, layout-only
  Apply/Discard, наследование template, Notice и обычный перенос в Backlog после
  Jira-перегруппировки. Runtime/maintainer acceptance пока не подтверждены.

### 2026-11-26 — metadata hints and transition screen fields

#### Reopened: direct Jira action visibility after physical drop

- Maintainer accepts TTL/grouped caching, but cannot see multiple choices in dev.
  Installed main hash exactly matches the verified `1d72a131…` package; live Cloud
  continues offering actions 41 and 51, with no v3 action-pinning routing rule.
- Actual physical drag on a copy of the current user board/notes reproduces an
  intermediate modal showing only the already-chosen Done column; action choices
  are one click deeper. Prior screenshot was from the second step, not initial drop.
- Reuse `KanbanMoveModal.initial`, existing `chooseAction`/inspector rows. Exact
  drop target now opens multiple named actions directly, never auto-submits. Full
  menu target descriptions show all available action labels. Do not alter accepted
  cache logic, routing, user Base/settings/notes or Jira workflow.
- **904/904** offline, production build/scoped lint/format pass. Final **26/26**
  native 1.15.1/Minimal and **10/10** 1.10.3/default; additional **1/1** same-status
  direct-choice/full-menu/narrow regression. Actual current-user-board physical
  drops for KBSMOKE-3/4 show both actions immediately, with no intermediate target
  row; forms and canonical read-only preservation verified. Fresh screenshots
  personally inspected.
  Details/evidence: `docs/testing/kanban-direct-jira-choice-20261126.md`.
  Installed final bundle into closed dev, only `main.js`:
  `588cf4513cfa45ec4ebff502795bef52c148106a46d6b905e5c8dbf250044dea`.
  Settings and 57 Markdown/Base files unchanged; backup
  `~/.cache/obsidian-jira-sync/before-direct-jira-choice-yEV2sc`.
  Maintainer confirmed the physical-drop scenario works in PC dev. Accepted cache
  logic remains unchanged. Desktop nightly review accepted; no publication authorized.

#### Latest: three-minute shared definitions, current values and v3 action diagnosis

- Authorized request: increase TTL to 3 minutes, reuse project/type metadata across
  tasks, distinguish already-populated required fields, and inspect current v3 Base.
  Reuse `MetadataCache`, status hint API, existing field validators/native controls.
- Shipped: 180 seconds from successful response for creation, common definitions and
  per-issue hints. Definition catalog includes account/project/type/source-status;
  concurrent cold issues share expansion. New issues still read their own identity/
  available action IDs, never another issue's permissions or values. Unknown action
  definitions and explicit selection/dispatch use full metadata. Mutation invalidation
  affects only that issue, preserving common definitions.
- Existing supported field values are prefilled per issue. Only user edits are sent;
  untouched required values are re-read before dispatch, so a remotely cleared value
  blocks before POST instead of overwriting it with a stale form value.
- Exact current v3 Base/notes copied into isolated host without altering the original.
  First view adds action name as a represented status, but both actions target Done.
  Native Done → action picker exposes 41 and 51 for KBSMOKE-3 and KBSMOKE-4.
  Form 3 prefilled “Dev review / текст”; form 4 stayed empty. Cancel/readback verified
  original Base/notes/live values unchanged. No new Jira mutation.
- **900/900** offline, production build/scoped lint, **26/26** native 1.15.1/Minimal
  and **10/10** 1.10.3/default. Fresh final prefilled/dark/narrow-light and current
  v3 action/form screenshots personally inspected.
- Installed verified candidate into closed dev: only `main.js`,
  `1d72a131d5d31022a349664efb6c760c3cc832464f34b9c0dacd3142d0fe6993`;
  settings and all 57 Markdown/Base files unchanged. Backup
  `~/.cache/obsidian-jira-sync/before-shared-transition-metadata-ALFBT6`.
- Next action belongs to maintainer: reopen dev, review cached metadata/prefilled vs
  empty fields, then select Done followed by “Done — Done with required test field”.
  Evidence/limits: `docs/testing/kanban-shared-metadata-20261126.md`.

#### Reopened: visible hint caching and live Cloud transition

- Maintainer observed repeat loading on modal reopen and repeated drags. Root cause:
  modal always passed `fresh: true`, while the hint cache covered transitions but not
  the separate status/issue-type GET. Correct the complete UI hint, not dispatch.
- Reuse `MetadataCache`, `fetchIssueFields` and `fetchDetailedTransitions` through
  `fetchStatusHints`. Cache the complete issue status/type + transitions for 15s;
  rebind generation and rerun local guards on every access. Modal opening uses the
  same cached bundle as drag; explicit action selection and dispatch force current data.
- New actual-host regression measures zero additional Jira requests across dialog
  reopen/cancel and cancelled physical drag. Existing fresh-dispatch tests retained.
- Authorized Cloud discovery found no active transition screens in KBSMOKE/SCRUM.
  Added only transition 51, “Done with required test field”, to the workflow used
  exclusively by KBSMOKE. All five existing transitions/actions/statuses verified
  unchanged. Dedicated screen 10038 reuses customfield_10046 and native Resolution.
  No global field-required configuration or shared workflow assignment changed.
- Existing text field is required by a workflow validator, but Cloud transition
  metadata reports `required: false`. Resolution reports `required: true`.
  This discrepancy must remain explicit; ordinary users cannot infer admin-only
  validators from transition metadata.
- Dedicated live test issue KBSMOKE-7 created once with a durable provisioning ledger.
  No existing issue status/field changed. Evidence and workflow-before/update snapshots:
  `tmp/kanban-v2/caching-followup-20261126/`. Full offline **890/890**, build and
  scoped lint passed; native request-count/live-form acceptance is running.
- Final acceptance: native cache-count/forms **8/8** on 1.15.1/Minimal and **8/8**
  on 1.10.3/default, legacy move/recovery **16/16**. Fresh final dark/narrow-light
  screenshots personally inspected. Real native Cloud KBSMOKE-7 completed with
  text and Resolution; canonical Done and field value verified, no pending record.
- Installed into verified-closed dev with continuing authorization: only `main.js`,
  `f59d53633e3136aa2074d4a2e16deea9c06063c47b5bfe03f36ec19451721e3f`.
  Settings and 57 Markdown/Base files unchanged. Backup
  `~/.cache/obsidian-jira-sync/before-complete-status-cache-jsyZtx`.
- Next action belongs to maintainer: reopen dev, check immediate reopen/cancelled
  drag cache, then select “Done with required test field” on an existing KBSMOKE
  card and fill text + Resolution. Stop for this representative live review.
  Evidence/limitations: `docs/testing/kanban-cache-followup-20261126.md`.

- Maintainer confirmed hierarchy ordering/separation works. New authorized scope:
  bounded metadata caching and required fields during Jira transitions. Dev is closed;
  maintainer permits installing a verified representative scenario without another prompt.
  No publication, live workflow configuration changes or new Jira issue creation.
- Reuse: `createMetadata.ts` + `createFields.ts`, native `KanbanMoveModal` /
  `inspectorLayout` / `Setting`, canonical status routing and existing one-shot durable
  move journal/transport/readback. Extend these owners, not a second form/POST service.
- First scenario: Done transition requires a custom commit URL; empty input and
  cancellation write nothing, changed screen metadata blocks before the journal/POST,
  successful confirmation sends transition + fields in one POST and reads status back.
- Session-only creation metadata TTL 120 seconds; transition hints 15 seconds.
  Cache bounded to 128 resources, shares in-flight reads, clones results and guards
  connection/account/credentials before/after awaits. Unload clears it; no settings file.
  Dialog preflight and dispatch use fresh offers, creation submission uses fresh fields.
- Current checkpoint: **890/890** offline, production build/scoped lint passed.
  Native Server/Cloud screens **6/6** on 1.15.1/Minimal and **6/6** on 1.10.3/default,
  additional **6/6** 1.15.1 includes physical drag opening the screen. Legacy
  move/recovery **16/16**, creation **9/9** on the same bundle. Final normal-dark/
  RU-light narrow screenshots personally inspected; evidence and supported limits:
  `docs/testing/kanban-transition-fields-20261126.md`.
- Installed with existing authorization into closed PC dev: only `main.js`,
  `cba58f3f9336bd3a1d9cbed952a246ed0e97f12a24ec099199fe3b11730bc6da`.
  Settings and 57 Markdown/Base files byte-identical; no live Jira changes.
  Backup `~/.cache/obsidian-jira-sync/before-transition-fields-uJU8DQ`.
- First representative scenario is now awaiting maintainer review. Next action:
  reopen dev, assess repeated creation-form responsiveness and a configured required
  transition screen. Unsupported widgets and old standalone commands are not covered;
  no publication or physical Android verification of this increment.
