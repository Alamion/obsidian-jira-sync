# Refresh result discovery — 2026-11-30

## Reopened 106-current / 326-unbound case — current behavior

The previous UI scenario was too narrow: it proved skipping verified fast-path
results but retained genuine full-fetch current outcomes and ordinary-note skips.
Read-only aggregate inspection confirmed one board with 106 explicit bindings and
106 byte-matching baselines. Static Acorn analysis of earlier/current bundles
confirmed description/comments builtin function strings changed with minifier
helper names. The installed contract matched all 106 baselines after the user's run;
unrelated earlier build identities did not. No user expressions were executed for
that diagnosis and no credentials/note bodies were output.

Two corrections:

1. Changed-only results omit **all current outcomes and unbound-note skips**. Real
   note changes, failures and other bound-note problem skips remain visible. Full
   mode still reports everything. Hiding a current row is not proof no GET occurred.
2. `mappingFunctionIdentity` consults stable builtin provenance registered by the
   default mapping module. `scripts/builtin-mapping-provenance.mjs` injects SHA-256
   of authored mapping source plus both conversion helper sources via esbuild onLoad,
   before minification; watched helper edits also recalculate it. Field/direction
   identifies each builtin function without wrappers. Saved expression identities
   retain priority and behavior; unbundled/unknown functions conservatively fall
   back to raw source. No manually maintained semantic revision is needed.

The identity-format change can require **one compatibility full recheck** of old
baselines. There is no guessed migration/re-signing of baselines or recovery
journals. Subsequent unrelated builds keep identical authored identities, rather
than triggering the repeated full fetches caused by renamed helper variables.

Verification:

- **1105/1105** offline; **2/2** Node regressions. The production build test proves
  equal builtin identities with minification on/off while raw description function
  strings differ; changed authored mappings/helpers yield different revisions.
- **15/15 each** native on 1.10.3/default and 1.15.1/Minimal:
  `tmp/changed-only-reopened-20261130/{minimum,modern}/`.
- Exact controlled compatibility case: 432 planned responses, 106 actual current
  outcomes plus 326 unbound skips → **zero changed-only rows/counters**, explained
  empty state. Full-mode 500-result tests remain unchanged. Separate actual service
  native tests verify unchanged searches and changed/local-drift guarded fetches.
- Fresh final EN/dark normal and RU/light 420px empty states personally inspected.
  Builds, full lint, fresh isolated locale compilation/validation and format/diff
  checks pass.
- Automatically installed exact tested **main.js only** into confirmed-closed
  dev/r-vision after layout/hash checks/private backups. Other **156/1038** vault
  files remain byte-identical. Latest evidence:
  `tmp/changed-only-reopened-20261130/installation.json` / `runtime-manifest.json`.
  No working-app restart, live Jira operation, journal/settings/note edits or
  publication. Working-vault acceptance remains the maintainer's next check.

The sections below are historical increments; keep-current behavior described there
is superseded by this reopened correction.

## Follow-up: actual changed-only planning and separator spacing

Changed-only is now two phases within the same modal: stable read-only preparation,
then synchronization over only required targets. Planning reuses the service's exact
identity/account/content/mapping/pending guards and batched version search; it never
fetches an issue or projects a note. Missing baselines, local drift, changed contracts,
metadata gaps and diagnostics still require full fetches. Required targets are
revalidated by the ordinary service on execution. Cancellation stops both phases.

Local checks across the source remain necessary; this does **not** claim zero scanning
or a measured speedup. Identical contract digests share one invocation-local promise;
changed inputs and new invocations cannot reuse it. Verified unchanged/planning-only
outcomes no longer create per-note Activity entries. Result failures/skips remain.

Spacing is applied to bounded controls/list containers, not only native first-child
rows. A first-visible-row border rule avoids a doubled separator after filtering.
Newer native `.modal:not(.mod-settings) .setting-item:not(.setting-item-heading)`
rules have higher specificity than the initial fix: the final modal-scoped owner
explicitly outranks them without global overrides or `!important`.

- **1104/1104** offline tests; full lint passes with existing warnings.
- **15/15** final native on **1.10.3/default** and **1.15.1/Minimal**, after last CSS
  edit: `tmp/refresh-planning-20261130/{minimum,modern}-accepted/`.
- The controlled 500-check case proves only two execution callbacks and a two-note
  progress total. The separate production-service native fixture proves two actual
  issue GETs (one changed Jira issue, one locally dirty note), with the live progress
  captured as `Processed 0 of 2`. Unchanged notes still make no issue GETs/note edits.
- Fresh final confirmation, failed-only, preparation and execution screenshots
  personally inspected; English/dark/normal, Russian/light/420px, both hosts.
  The first visible result retains at least 8px from the list edge and no duplicate
  top border. Native search keyboard/focus and bounded footer checks remain passing.
- Isolated builds, fresh isolated locale compilation/validation, CDP regression and
  format/diff checks pass. `docs/images/kanban-refresh-failures.png` now reflects the
  corrected spacing, copied from the inspected final modern capture.
- Automatically installed exact tested **main.js + styles.css** into closed
  **dev/r-vision** after layout/process/hash checks and private plugin backups.
  Every other **155/1037** vault file remains byte-identical, including settings,
  notes and neighboring plugins. Evidence: `tmp/refresh-planning-20261130/installation.json`;
  `runtime-manifest.json` identifies matching native artifacts. No forced close,
  working-app restart, live Jira changes or publication.

The sections below record the initial filter delivery and its earlier installation.

## Accepted scope and behavior

- `src/kanban/StatusRefreshModal.ts` owns search/outcome controls for both full board
  refresh and diagnostics' status-only repair. The maintainer explicitly retained
  the latter after confirming it still has a production caller.
- Reuses native Setting search/dropdown and the existing bounded inspector/list/
  footer styles. No new CSS or parallel feedback system.
- Search matches path, captured key and displayed/raw reason, case-insensitive
  literal substring. One outcome filter intersects it. Each outcome has a global
  completed-result count; shown/total is the filtered intersection. Filtering never
  changes targets, requests or global result totals.
- Results arrive newest first, including while a filter is active. Existing
  scroll anchoring, Close/Stop and final baseline checkpoint remain intact.
- `StatusRefreshResult.unchangedInJira` is set only by the verified baseline/search
  fast path in `src/kanban/statusRefresh.ts`. Changed-only mode excludes those
  checks from result rows/counts, while progress still checks all captured targets.
  Genuine full-fetch current outcomes, skipped/blocked notes and failures remain.
  All-unchanged runs show an explanation without fabricated result rows.
- Activity already has search/result controls, diagnostics search/cause controls,
  hidden notes search. No redundant rewrites of those dialogs were needed.

## Verification

- Full offline suite: **1096/1096**, 91 files.
- Native `v2-result-filters,v2-status-refresh`: **15/15 each** on Obsidian 1.10.3/
  default and 1.15.1/default. Subsequent keyboard-strengthened result-filter suite:
  **3/3 each** on the same unchanged production source.
- The 500-result UI stress test opens the actual production modal constructor with
  controlled response callbacks: three failures, streaming update, intersection/
  empty/reset cases, all-unchanged cases, native Tab focus and real typed search.
  It is explicitly **not** evidence of 500 real Jira synchronizations.
- Separate production-service native suite exercises exact connections and real
  note writes against the loopback server: 12 unchanged notes after restart produce
  zero unchanged rows, zero full issue GETs and no note edits. One remote change plus
  one locally dirty note still fetches two issues; the ordinary-note skip remains.
- Fresh final screenshots personally inspected: EN/dark/normal and RU/light/420px,
  both hosts, failed-only and empty results. Text wraps, native focus and bounded
  list/footer remain usable. Partially visible third rows are normal scroll edges.
  Calling the native dropdown's `setValue` after changing count labels avoids stale
  measured widths/clipped count text on newer Obsidian.
- `docs/images/kanban-refresh-failures.png` is a byte-identical copy of the inspected
  final English failed-only screenshot in `filter-keyboard-modern/`.
- Isolated production builds, full lint (existing warnings), fresh isolated locale
  compilation/validation and CDP wait regression pass. E2E/unit paths are excluded
  by the repository ESLint config; use native/unit and format/syntax evidence for them.

Evidence: `tmp/publication-docs-20261130/filter-{modern,minimum}-final/`,
`filter-keyboard-{modern,minimum}/`, `unit-final.log`, `lint-final.log`,
`locale-final.log`. Reproduce native cases with:

```bash
bash tests/e2e/run-isolated.sh --suite v2-result-filters,v2-status-refresh
```

Use the existing host-version/environment overrides for the desired installed test
runtime. No live Jira or working-vault data was inspected or changed. The user's
actual three failures in r-vision were **not diagnosed** by this offline UI task.
The exact tested candidate is **installed in dev/r-vision** after confirming
Obsidian was closed and both vault layouts passed. Only `main.js` changed;
all other 156/1038 vault files remain byte-identical. Private backups/hashes:
`tmp/publication-docs-20261130/filter-installation.json`. No working-app restart.
Standing authorization covers automatic future verified updates; do not require
another deployment request. Working-runtime maintainer review remains separate.

## Documentation timer follow-up

The showcase now starts **ATLAS-248** with its actual native Start button, verifies
the saved running interval and waits for nonzero elapsed display before capture.
`docs/images/kanban-cloud.png` and `docs/images/kanban-cloud-layout.png` were replaced
with personally inspected actual-host captures. Evidence:
`tmp/publication-docs-20261130/showcase-running-final/`, **1/1**, zero Jira requests.
No fake running icon or DOM styling was used.
