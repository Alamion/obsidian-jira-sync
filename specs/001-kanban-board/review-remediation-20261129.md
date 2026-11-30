# Follow-up review remediation

Source: OpenCode session `ses_dd72ec75affer9q0ICKHHR0RbE`,
“Code review проекта по важности и сложности”. Revalidate against the current tree;
the review is evidence, not authority to remove data or weaken guards.

## Ordered queue

- [x]   1. P1: isolate ordinary import cache/lookup/write identity by captured account.
    - [x] First representative scenario: current/custom-key commands, scoped cache,
          exact-file stamps, safe legacy lookup, rename/rebuild/restart and recovery compatibility.
    - [x] Maintainer acceptance of the first scenario / conservative ambiguity behavior (2026-11-30).
    - [x] Capture batch/JQL request scope before search and preserve it across pages/imports.
    - [x] Final item-1 source/native acceptance.
    - [x] Verified working-vault deployment after the user closed Obsidian (2026-11-30).
- [x]   2. P1: send the user-entered manual worklog date.
- [x]   3. P2: Cloud JQL completion must not depend on approximate counts.
- [x]   4. P2: offset JQL pagination must make bounded forward progress.
- [x]   5. P2: propagate import write failures to batch result accounting.
- [x]   6. P2: adapt worklog comments to API v3 ADF.
- [x]   7. P2: redact ordinary HTTP errors, not only debug logs.
- [x]   8. P3: persist Timekeep statistics settings changes.

## First scenario / reuse decision

Item 1 first: import the same key from two independently configured Jira servers
through the ordinary command, update/reopen each exact note, rename/delete/rebuild
and restart without crossing scope. Show that working scenario before expanding
to later queue items, per the project's representative-scenario acceptance gate.

Existing owners: `src/main.ts` owns cache persistence/lifecycle;
`src/tools/cacheUtils.ts` owns filesystem rebuild/validation;
`src/file_operations/getIssue.ts` owns lookup/import/rename;
`src/commands/getIssue.ts` already captures `RequestContext` for one GET;
`src/commands/batchFetchIssues.ts` currently captures none.
Reuse `captureRequestContext` / `resolveContextConnection` /
`normalizeJiraBaseUrl` / existing note provenance resolution from
`src/tools/kanbanConnection.ts`. Keep board stores/journals out of ordinary cache.

String cache entries remain lookup hints, never independent write authorization. Legacy
key-only entries survive as historical hints but cannot select a multi-connection
target. Scope includes stable connection ID and its captured destination/account,
so editing/reusing a connection cannot inherit another scope. Validate note key
and provenance before updates and refuse duplicate/ambiguous matches and filename
collisions. Capture batch scope before search and retain it across pages/imports.
Do not borrow the later global selected account.

No new UI, dependency, live Jira test or automatic note-frontmatter migration.
Ambiguous existing notes fail closed rather than receiving guessed ownership.
Explicit current-note refresh and automatic filesystem lookup have distinct intent;
same-host multi-account behavior and existing pending-recovery callers must be
verified, not silently broken.

Verified gap: the default issue template has no `self` property and the existing
mapper only updates declared frontmatter keys. A new scoped string-to-path cache
alone therefore cannot reopen its own imported notes safely. Extend the existing
cache entry with an exact file creation stamp (alongside captured scope in its key),
instead of silently adding ownership frontmatter or a parallel binding store.
Old string entries remain hints; only a durable scoped/stamped entry plus matching
current key/file identity can support a provenance-less imported note. Explicit
canonical `self` disagreement always blocks. Publish new cache entries after save.
Rebuild must inspect existing stamps before replacing the derived index and retain
stamps for unavailable/changed accounts; clearing a derived index must not erase
ownership and silently reassign notes. Rename/delete update all matching scopes.
Canonical REST `self` is authoritative when present; `link`/`openLink` are fallback
display projections and can omit Jira context paths under existing custom mappings.
Supported pending/outdated stores can supply exact captured identity for an explicit
current-note GET sync, using their existing strict readers; this grants no board
membership, cleanup permission or mutation replay. Ordinary writer lifecycle and
mapping semantics stay unchanged while guards recheck account/file/provenance.

## Checkpoint

First scenario implemented and verified in the real ordinary key-search modal on
1.15.1/Minimal and 1.10.3/default: importing shared key from B preserves A byte-for-byte,
returning to A preserves B, B survives rename/rebuild/physical restart with no duplicate
creation, and the journey makes no Jira mutations. Evidence:
`tmp/review-remediation-20261129/modern-first-ordinary-import/` and
`tmp/review-remediation-20261129/minimum-first-ordinary-import/`.
Final source recheck: `tmp/review-remediation-20261129/modern-first-final/`
and `tmp/review-remediation-20261129/minimum-first-final/` (4/4 each).
Native pending/recovery compatibility: 143/143 modern assertions in
`tmp/review-remediation-20261129/modern-first-us3-pending/`, including same-URL
accounts, captured-file replacement, failed writer evidence and zero recovery replay.
The native ordinary-import screenshot was personally inspected; no UI was redesigned.

Final full unit run: 1070 passing / 87 files, including 10 real-function scoped
import regressions. Build/lint pass. The final ordinary-import screenshot was
personally inspected. Response `self`, when supplied, is also checked against the
captured destination before selecting or creating any file; missing `self` may use
the captured HTTP context, never a later global selection.

Maintainer accepted the first scenario and requested continuation. Extend the same
captured context through batch search and every import before moving to item 2.
Transport gap: scoped POST currently discards response JSON and treats all POSTs as
mutations. Extend that existing owner with a restricted read-only search mode, not
a separate auth/client implementation; preserve mutation isolation/readback semantics.
Search pagination items 3/4 reuse the bounded-progress approach already verified in
`src/kanban/incrementalRefresh.ts`, while staying with the ordinary JQL owner.
Worklog owner: `src/modals/IssueWorkLogModal.ts` parser/submit; API comment payload
owner: `src/api/issues.ts:addWorkLog`, reusing its adjacent `addComment` ADF converter.
HTTP errors: `src/api/base.ts` owns redaction; statistics settings reuse the existing
`SettingsComponentProps.onSettingsChange` callback from `src/settings/JiraSettingTab.ts`.
No new UI system, dependency or live Jira test. No working-vault update yet.

### Continuation (2026-11-30)

All eight corrections are verified and installed (see final checkpoint).
Batch scoped search extends the existing base request owner with
allowlisted search POST reads; no issue mutation is rerouted to host transport.
Cloud pagination ignores approximate count; Server pagination checks current total
and forward progress, with page/cursor/result validation and bounded requests.
Actual import failures now reject, batch owns correct counts/summary (without per-note
success spam), and custom-key callback owns failure Notice. Existing failure tests
now assert rejection as well as preserved stores/notes rather than swallowed errors.

Manual worklog converts its validated entered local instant to API UTC and rejects
calendar rollover/invalid hours. ADF worklog comments reuse the existing converter.
Ordinary HTTP/transport errors and legacy auth notices cannot echo arbitrary server
text or payloads. Statistics controls persist via the existing callback/fallback.

Build/lint/locales and full unit suite pass: **1090 / 90 files**. New regression tests
call actual API/import/modal/component owners, not copied helpers. Native
`next-modern` and `next-minimum` passed 7/7 each: native batch with mid-request account
selection change, two-server note isolation, entered worklog date and immediate
statistics persistence across restart. Worklog callback is captured offline, no
remote worklog dispatch; v2/v3 payload shape separately verified by actual API tests.

Fresh final native matrices passed **177/177 each**:
`tmp/review-remediation-20261129/final-modern` and
`tmp/review-remediation-20261129/final-minimum`, selected ordinary-import,
ordinary-review, us3-pending, us3-transport and v2-ownership. This is an affected-flow
matrix, not a rerun of every unrelated native suite. Full offline suite is green.
Includes real account routing, opaque stores, crash/restart, exact-file recovery,
isolated mutation transport and strict 3s checks without replay.
Fresh form/settings captures were additionally inspected in `visual-modern` /
`visual-minimum` after allowing native result toasts to expire; entered historical
date, invalid narrow/light form and persisted statistics controls remain usable.
Worklog parser tests cover real EN/RU month tokens, leap dates and midnight/noon.

Final source snapshot:
`tmp/review-remediation-20261129/final-source.tar.gz`; artifact/source hashes:
`tmp/review-remediation-20261129/final-manifest.json`. All 3 runtime artifacts
reproduce byte-for-byte (`reproduction-result.json`). Both native hosts used exactly
this main SHA-256: `80eb15d48690c975cf7b44ec52fe94f87ec98672dc6a026f0a12e103a731a282`.
Styles/manifest are unchanged from the installed cleanup candidate.

The first installation attempt was correctly blocked while working Flatpak Obsidian
was open. After the maintainer closed it and requested installation, rechecked process
absence, both vault layouts and exact accepted artifact hashes. Privately backed up
each plugin, then replaced **only `main.js`** in dev/r-vision. All other **156/1038**
vault files remain byte-identical, including settings, notes, journals, CSS/manifest
and neighboring plugins. No forced close, hot replacement or application restart.
Installation/backups: `tmp/review-remediation-20261129/installation.json`;
`deployment-status.json` now records successful deployment.

**Completion:** all eight corrections and installation are complete. The maintainer
can open either vault. Visible behavior changes: edited worklog dates are honored,
invalid calendar dates block submit, statistics preferences survive restart, batch
counts reflect write failures with fewer per-note notices, HTTP notices no longer
echo private payloads, and ambiguous same-key note ownership is refused instead of
overwriting another account. Layout/design is unchanged. No live Jira, publication,
commits/remote writes. Exact 1.10.1/physical mobile remain release limits.
