# Path-by-path cleanup acceptance

## Outcome

The separate retirement pass is complete. Decisions and retained callers:
`specs/001-kanban-board/legacy-path-cleanup.md`. The earlier hardening report did
not establish repository cleanup; this pass supplies that missing evidence.

- Retired the unreachable spike, its runner/command, cancelled board migration
  writer, orphan inference/backup helpers, superseded native probe and phantom
  runner entries. Seven reused hierarchy fixtures now belong to the board suite.
- Archived and removed 151 ignored TypeScript JS emits. `noEmit`, source-layout
  and bundle-reachability guards prevent obsolete modules masking deleted sources.
- Replaced CSS monoliths with 19 component-owned modules, documented in
  `src/styles/README.md`; removed verified dead rules and duplicate declarations.
  Generated CSS decreased from 61242 to 55022 bytes (gzip 9686 → 8906).
- Kept active V1 reading/settings/recovery, startup connection migration, old note
  marker compatibility and opaque saved backup data. Pending/uncertain operations
  are preserved and never replayed. Approved prototype/research remain reference.
- Fixed the retained V1 completeness guard for Obsidian 1.15.1's native
  `groupOrder` / `setGroupOrder` API, retaining the older host's option-data path.

## Verification

- Production build, lint, locale validation and 1060 unit tests / 86 files pass.
- A separate CDP regression test verifies genuinely awaited async predicates:
  false/rejection cannot pass as truthy Promise objects; circular truthy results
  are coerced before protocol serialization.
- All **42 native suites / 483 assertions per host** pass on Obsidian
  **1.10.3/default** and **1.15.1/Minimal**, using isolated offline vaults and fake
  Jira. This is a full-matrix run plus affected-suite rechecks, not a claim that
  the original all-suite invocation had no failures.
- Evidence selection and each suite's actual artifact hash:
  `tmp/legacy-path-cleanup-20261129/native-acceptance.json`.
  Original failures/logs remain intact beside the successful rechecks.
- Native harness fixes preserve meaningful coverage: fresh fixture indexing,
  actual persisted config, source-model conservation with bounded DOM rendering,
  current native grouping/close controls, accessible rather than hidden measuring
  selects, current Cloud account IDs, supported collapsed drops and at most 1px
  fractional host-zoom rounding. Operational deadlines were not relaxed.
- Personally inspected post-split settings, mappings, JSON, standalone worklog/JQL,
  reports, board columns, drag insertion, timers, creation and diagnostics in
  normal/narrow, EN/RU and light/dark states. Final diagnostics include EN/RU
  narrow/light and 420px dark/short; results scroll separately from controls/footer.
  Native hidden measuring selects require no product workaround.

Final source and byte-identical artifact reproduction:
`tmp/legacy-path-cleanup-20261129/final-source.tar.gz`,
`tmp/legacy-path-cleanup-20261129/final-manifest.json` and
`tmp/legacy-path-cleanup-20261129/final-reproduction-result.json`.
Final main SHA-256:
`0d028bb6089267e7444e10dc359486dfaa1f8e948a49834f3b13498dcb651cd1`;
CSS: `0778c88dfc95c0c607977076c747200c585acf87bc45d1b70266c87992881cc6`.

Installed only changed `main.js` and `styles.css` into **closed dev/r-vision** after
layout checks and private plugin backups. All other **155/1037 vault files** remain
byte-identical, including notes/settings/journals and neighboring plugins.
Record/private backup locations:
`tmp/legacy-path-cleanup-20261129/installation.json`. No working-host restart.

## Boundaries

No live Jira acceptance, publication, commits or remote Git writes. Exact Obsidian
1.10.1 and physical mobile remain unverified. Scheduled JQL refresh remains deferred;
the maintainer-owned `specs/003-scheduled-jql-refresh/` was preserved.
