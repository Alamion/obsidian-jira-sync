# Metadata hints and transition screen fields — nightly review

## Scope

- Kanban creation metadata: session-only 120-second cache for project/type/fields/
  statuses/initial-status discovery. Shared in-flight reads, cloned values, maximum
  128 resources. Errors are not retained; captured account/host/API/credential guards
  run before and after cache access. Plugin unload disposes the cache.
- Kanban transition hints: issue/account-specific 15-second cache for drag/menu
  eligibility. Modal reads force fresh offers; dispatch always reads current issue
  state and transitions directly. Transition attempts invalidate cached connection
  metadata before POST. No cache result grants mutation authority.
  An out-of-band workflow change can leave a drag hint stale until the TTL expires
  and a new gesture requests hints; reopening the move dialog forces fresh reads.
- A supported transition screen opens in the existing native move modal. Required
  fields are validated before submission. Fresh normalized metadata must match the
  reviewed form; values are sent in the same POST as the selected transition, not
  through a separate field update. Only canonical status is patched into the note.
  Entered values are not persisted in settings, pending journals or activity history.

## Supported first increment

- Custom Jira built-in text/URL/textarea, number, date/datetime and enumerated
  single/multi-option fields; Resolution/Priority with canonical allowed IDs.
- Unsupported required fields (including users, cascading selects and third-party
  field types) remain blocked with Open in Jira. Unsupported optional fields are
  omitted. Existing field values/defaults are not inferred or automatically cleared.
- Hidden workflow validators not advertised in transition metadata can still reject
  a request. This is not a general implementation of Jira's arbitrary screen widgets.
- Applies to Kanban status routing, not the legacy standalone status command.
- An uncertain POST retains the existing pending recovery flow; never retry it.

## Checks and current checkpoint

- `yarn test --maxWorkers=4`: **890/890**.
- `yarn build`: passed (163.91s); final accessibility-label-only change is included
  in the subsequent production bundle used for native acceptance.
- Scoped ESLint: no errors; 13 existing `any` warnings in unrelated legacy API code.
- Locale validator: consistent EN/RU structure; its existing dynamic-key unused
  warnings remain informational.
- Cache contract tests verify expiration, concurrent reuse, eviction, credentials,
  disposal, failures, forced-fresh creation fields and generation-rebound transition
  hints. Dispatch tests verify missing/stale fields, atomic payload and uncertainty.
- Same-bundle native acceptance: Server/Cloud **6/6** on 1.15.1/Minimal and **6/6**
  on 1.10.3/default; additional 1.15.1 **6/6** includes physical required-screen
  drags. Legacy move/recovery **16/16** and creation **9/9** passed on 1.15.1.
  Creation evidence is the successful creation suite extracted from an earlier
  combined run whose other suites failed; it is not reported as a green full run.
- Personally inspected final EN-dark desktop and RU-light 520px forms on both
  hosts, for Server and Cloud: required validation, text wrapping, focused input,
  footer actions and keyboard submission. Tests preserve notes on cancel/stale input,
  reject before POST on changed metadata, and verify one atomic successful POST,
  canonical Done readback and no custom note property.
- Retained reports, screenshots, request ledgers and byte-identical candidate:
  `tmp/kanban-v2/transition-fields-20261126/`.
- Test harness notes: desktop defaults to Obsidian 1.12.7, not the compatibility
  runtime. Use explicit `OBSIDIAN_BIN` for 1.10.3. Parallel native runs need distinct
  CDP/Jira ports and Xvfb displays; automatic free-port selection is not a reservation.
  Fixture workflow resets must honor the new 15-second hint TTL before a fresh drag.

## Installation and review point

- Installed into closed PC dev with maintainer authorization on 2026-11-26.
  Replaced only `main.js`; manifest/styles/settings and all **57** Markdown/Base
  files remained byte-identical. Existing pending journals were not modified.
- Main SHA-256:
  `cba58f3f9336bd3a1d9cbed952a246ed0e97f12a24ec099199fe3b11730bc6da`.
- Previous main backup:
  `~/.cache/obsidian-jira-sync/before-transition-fields-uJU8DQ`.
- Maintainer can now reopen dev to assess repeated creation-dialog responsiveness
  and an existing Jira transition that advertises supported required screen fields.
  Live Jira workflow configuration and live required-screen mutation were not
  performed. Physical Android/iOS and exact Obsidian 1.10.1 remain unverified.
- Stop point: first representative scenario is ready for maintainer acceptance.
  Unsupported widgets, automatic default/current-value handling and legacy standalone
  status commands are outside this first increment. No publication/version bump/commit.
