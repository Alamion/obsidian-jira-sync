# Autonomous pre-release hardening — 2026-11-29

## Authority and scope

User approved the audit remediation plan and autonomous item-by-item execution;
intermediate acceptance is waived. Final acceptance is a complete review candidate.
Baseline: release `1.7.5` / `c079a40996216035c468abe240271ddae0c7f303`; current
accepted nightly `636a232b3b6276c390067f36907bc0702357dec6badae27cbd0dc9f74f5e9ab9`.
Preserve existing uncommitted work and the user-owned scheduled-refresh concept.
No commit/push/tag/release, live Jira mutation/testing, migration or adjacent-plugin
change. Deployment only through the standing closed-vault safeguards.

## Reuse / implementation contracts

- Compiler: extend `src/tools/convertFunctionString.ts`; record deterministic source/
  direction provenance on compiled functions, compile once, propagate runtime errors.
  Reuse this identity in `src/tools/mapObsidianJiraFields.ts` and full refresh contracts.
  No new evaluator, sandbox claim or weaker pending-journal checks. Old uncertain
  signatures stay inspectable/fail closed; do not rewrite historical evidence.
- Identity: extend built-ins in `src/default/obsidianJiraFieldsMapping.ts`; Data Center
  keeps `name`, Cloud uses `accountId` for stable scalar identity and round-trip.
  Custom mappings remain authoritative. Empty/unassigned user is explicitly empty.
- Trackers: reuse `src/kanban/integrations/timekeepFormat.ts`'s supported validator
  for Timekeep; retain a separate Super Simple Time Tracker shape where appropriate.
- Highlight: existing single JSON caller in `src/settings/components/FetchIssueComponent.ts`
  uses highlight core + JSON, not all languages/chunks.
- CSS: move `styles.css` and `src/kanban/cardLayoutStyles.ts` rules into ordered
  `src/styles/` modules; existing esbuild bundles/lower nesting into one release CSS.
  Remove per-view style copies; scope legacy selectors to existing settings/modal
  roots with a small root-class extension where missing. Do not add Sass/framework.
  Mechanically preserve cascade first; isolate/fix theme/motion rules separately.
- Persistence: extend `src/kanban/refreshBaselines.ts` and the existing manual refresh
  invocation, not pending/creation storage. Pre-invalidate candidate batch evidence
  durably; checkpoint only successful committed baselines; interrupted work stays
  unverified. Reuse serialized settings updates and lifecycle cancellation.
- Cleanup: extract shared full-refresh contract/guards from the service where useful,
  not a second sync pipeline or wholesale rewrite of `V2BoardSurface`.
- CI/docs: add read-only PR/test/build/audit gates, clarify trusted mapping JS/mobile
  limits, preserve current release version pending maintainer release decision.

## Ordered tasks / acceptance

- [x] H00 Record requirements, reuse decisions, autonomous review boundary and tasks.
- [x] H01 Add normal regression tests for actual compiled mapping source changes,
      in-flight edits, error abort/baseline preservation; fix A01/A02 and compile-once.
- [x] H02 Fix/test Cloud user read/write/null contracts and Timekeep local-copy
      interoperability (A03/A04); preserve Data Center/custom mappings and journal guards.
- [x] H03 Restrict highlight to JSON; update vulnerable tooling with bounded versions,
      rerun dependency audit and measure bundle size. No runtime dependency proliferation.
- [x] H04 Mechanical CSS source split/build integration; generated output matches
      current cascade before scoped corrections; remove repeated style injection.
- [x] H05 Scope legacy/hljs/state/keyframe selectors; add theme/reduced-motion policy,
      consolidate true duplicates, moderate lowered nesting. Verify native controls,
      field editor/preview, Timekeep report, JQL, boards/drag/portals, split/narrow panes.
- [x] H06 Fix optional baseline write amplification with durable batch invalidation/
      bounded checkpoints, independent of authoritative journals; benchmark and test
      cancellation, partial failure, restart, settings-save interleaving and accounts.
- [x] H07 Targeted owner/compiler/logging/dead-code cleanup; redact debug transport
      data, remove verified unused locals, preserve V1/recovery/research boundaries.
- [x] H08 Add CI gates and update user docs/skills/current audit dispositions; record
      platform coverage and unresolved release-only acceptance explicitly.
- [x] H09 Full build/lint/locales/tests and current isolated native/visual matrix;
      repeat affected checks after last edits. Re-measure bundle/CSS/persistence.
- [x] H10 Stage exact artifact hashes/source manifest, safe dev/r-vision deployment
      if closed; preserve all other files and private backups. Report review scenario,
      evidence and any remaining release-only authorization/platform gates.

## Review scenario

Open existing Board and its full refresh; first changed-only bootstrap, unchanged
repeat, custom mapping edit and failing conversion, local dirty note and cancellation.
No silent partial writes; fields and markers agree, unrelated text/stages persist.
Check Data Center/Cloud fixtures, Timekeep rows/copy, settings/JSON preview, board
settings/drag and modal controls in normal/narrow EN/RU light/dark. Existing accepted
lazy loading, title tabs, bulk bindings and timer behavior must remain intact.

## Checkpoint

H00–H10 complete for the review candidate; final report:
`docs/testing/pre-release-hardening-20261129.md`. Compiler provenance/strict failures,
Cloud users, shared Timekeep validation, JSON-only highlight, tooling updates and
single distributed CSS are in source. CSS stays in two ordered migration modules
(`src/styles/legacy.css`, `src/styles/kanban/presentation.css`) plus a small accessibility
owner rather than fragmenting the original cascade into eleven files at once.
No Sass/framework/layers. Namespaced generic selectors/state/keyframes, scoped motion
policy and container-width mapping editor fixes are implemented, visual review ongoing.

Optional cache batching is implemented: one pre-invalidation, checkpoints every 40,
final flush, cancellation drops uncommitted cache only; standalone service keeps
immediate persistence. 1000-entry unit fixture uses 26 saves, with recovery data intact.
Native incremental restart/full-refresh checks pass on both hosts.

Evidence: `tmp/pre-release-hardening-20261129/`; first full run 1062 tests passes,
subsequent expanded run in `unit.log`; build/lint (120 existing any warnings) and
strict unused TS pass. Dependency audit now zero advisories:
`tmp/pre-release-audit-20261129/dependency-audit-final.jsonl`.
Yarn registry override needed locally (`--registry https://registry.npmjs.org`);
global machine registry points at yarnpkg.com. Vite is explicitly pinned/resolved
to the patched 8.4 line to avoid Yarn Classic's duplicate peer-link invariant.
CodeMirror remains host-external with existing minimum-runtime versions; updated
Obsidian typings report peer-version warnings, not new runtime requirements.

Final native matrix is green: `modern-verified` (1.15.1/Minimal) and
`minimum-recheck` (1.10.3/default), **48/48 assertions each**, across seven suites.
Screenshot contacts and the original frames were personally inspected after the
last UI edit. Settings/report/JSON/JQL/worklog, board/refresh, editor insertion
portal, bindings, native menus, keyboard/focus, narrow EN/RU light/dark and real
two-board Timekeep panes are covered. Foreign warning/code/generic drag state
computed styles remain unchanged; reduced motion and narrow content overflow pass.
JSON literal child spans now inherit readable host text instead of the old yellow.

Fixture fixes preserve physical interaction checks: original settings test now
asserts full-source counts rather than pre-lazy DOM totals; subpixel width uses a
<1px tolerance. Native drag helper scrolls the target into view and recomputes its
coordinates after capturing the actual drag payload. After reload/viewport resize,
the lazy-bindings scenario waits for the full source and real resize event before
opening a menu (resize intentionally dismisses native menus). Earlier failed runs
remain as diagnostic evidence, not final acceptance.

Safe deployment completed into confirmed-closed dev/r-vision: only `main.js` and
`styles.css` changed; **155 / 1037** other files respectively are byte-identical.
Private backups and exact hashes: `tmp/pre-release-hardening-20261129/installation.json`.
No working-app restart, live Jira requests, commits or publication.
Review artifacts/source manifest: `tmp/pre-release-hardening-20261129/review-artifacts/`.
Next action is maintainer review, not more autonomous scope or publication.
Exact 1.10.1, physical mobile and live Jira remain explicitly unverified release-only
acceptance; deadline-limited JS preview remains a separate future design.
