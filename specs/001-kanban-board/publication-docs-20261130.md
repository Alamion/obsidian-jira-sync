# Publication documentation / Kanban showcase

## Publication complete

- Feature/release commit: **9154f40** on testing.
- Merge into existing default **master**: **4495fdd**; annotated tag **1.8.0**
  points to that merge. Master and tag pushed without force.
- Verify plugin **46431883761**, Release Obsidian plugin **46431883591**:
  both success. CI created the draft and its three runtime assets; every downloaded
  hash matches the accepted local payload.
- Published as Latest: https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.8.0
  at 2026-11-30T13:49:53Z. English release notes link both guides and embed the existing
  running-timer Kanban screenshot, also attached as the fourth release asset.
  Public raw image bytes and public versioned manifest download verified.
- Once Obsidian closed, automatically installed the CI payload into dev/r-vision;
  only manifest.json changed. All other 156/1038 vault files remain byte-identical.
  Private backups recorded; no forced close/restart, note/settings or live Jira edits.
- User-owned `specs/003-scheduled-jql-refresh/` remains untracked and unchanged,
  excluded from the feature commit/merge/release.

Evidence: `tmp/release-1.8.0-20261130/{ci-verify,ci-release,ci-artifact-verification,publication-verification,installation}.json`.
This closeout updates documentation only on master after the immutable release tag;
it does not move the tag or replace any published runtime asset.

## Authorized publication

Maintainer authorizes committing the accepted work, merging into the existing
default **master** (explicitly clarified; do not create main), pushing this repo,
tagging **1.8.0**, checking CI's draft release and publishing it with the existing
fictional Kanban screenshot. Preserve/exclude user-owned
`specs/003-scheduled-jql-refresh/`; scheduled refresh is not in this release.

Reuse `.github/workflows/{check,release}.yml`, `version-bump.mjs` and the existing
verified payload/evidence. Clean CI must compile ignored localization outputs before
validation, and draft creation needs explicit contents:write. Add the existing Node
regressions to both pipelines and verify tag/package/manifest/compatibility equality.
No version/source behavior changes or dependency relaxations.
Release notes use `docs/images/kanban-cloud.png` at the immutable tag URL, with the
same image attached as a release asset alongside the three plugin artifacts.
Verify CI runtime artifacts against accepted local hashes before publishing.

Clean staged-tree preflight passed from a fresh frozen-lockfile install: 1105 tests,
2 Node regressions, lint, locale compile/validation, production build and audit
(301 packages, zero vulnerabilities). All three output hashes reproduce the accepted
1.8.0 payload exactly. Authored staged files pass formatting; generated CSS is checked
by build/hash, not prettified. The existing hook's required checks are run explicitly;
skip only its duplicate mutating formatter/lint-fix execution at commit to protect
the excluded user-owned concept. No checks are weakened or omitted.
Evidence: `tmp/release-1.8.0-20261130/clean-*.log`, `staged-tree.json`.

## Selected release version

Maintainer selected **1.8.0**. Reuse `version-bump.mjs` directly after updating
`package.json`, avoiding the `yarn version` wrapper's automatic Git staging.
Keep `minAppVersion: 1.10.1`, append the 1.8.0 compatibility entry and preserve
the historical 1.0.0 entry. Label docs as the unpublished 1.8.0 candidate, not a
completed publication. Verify isolated builds/native startup and install only
differing verified artifacts under the standing closed-vault authorization.
No commit, push, tag or release is authorized by version selection alone.

**1.8.0 metadata complete:** package/manifest version and minimum-app compatibility
entry agree; legacy history preserved. Two isolated production builds match each
other and have byte-identical main/CSS to the accepted changed-only candidate.
Native result-filter smoke passes 3/3 on each host, reporting plugin 1.8.0
(1.10.3/default, 1.15.1/Minimal). Unchanged code reuses the existing 1105-test and
15/15 affected-native evidence; no claim of a new full-suite run.

Exact verified payload: `tmp/release-1.8.0-20261130/artifacts`;
`runtime-manifest.json` records hashes. **Installation blocked:** working Obsidian
is open, not this run's disposable test profile. No hot replacement/forced close.
Resume standing automatic dev/r-vision update after it closes; only manifest differs.
No vault files changed during this step. Earlier release-metadata caveat below is
resolved by this selected version; publication itself remains unauthorized.

## Final shallow consistency pass

Scope: README, EN/RU user/Kanban guides, stable docs index, template example and
manifest/package facts. Reuse existing document owners; no runtime/source/UI edits.
Verified against command registrations/localization, ordinary template fallback,
auth header construction, worklog commands, mapping compiler and current Kanban
refresh implementation. Correct only obvious stale claims, command labels and
local links; do not rewrite historical test reports or expand into a code audit.

Corrected EN/RU command labels/list, builtin-template fallback, misleading TypeScript/
sandbox wording, universal OAuth-scope claim, Basic auth credential labels, stale
worklog promise, frontmatter terminology/precedence and GitHub-incompatible template
links. README now distinguishes optional Timekeep controls from tracker-data parsing.
Template example uses the canonical ending and explicitly labels custom mappings/
display names. Kanban changed-only/creation/timer/mobile limits and package/manifest
version facts remain consistent; no version bump or publication.

Release-metadata caveat found by the shallow pass: `manifest.json` and `package.json`
both say 1.7.5 / manifest minimum Obsidian 1.10.1, but `versions.json` only records
historical plugin 1.0.0 → Obsidian 1.7.5. Do not rewrite release history or assign
review-build compatibility to a published tag without the maintainer's chosen new
release version. Before publication, update the release version/minimum-app entry
through the normal version workflow and verify it matches the release artifacts.
This is a remaining publication-preflight item, not a runtime deployment blocker.

Shallow-pass checks complete: 7 user-facing documents, 37 resolving local links/
images, both YAML examples and all 11 command labels in both general guides.
Evidence: `tmp/publication-docs-20261130/docs-consistency-final.json`.
Documentation formatting/diff checks pass. No runtime code/artifacts changed;
no new native/full-suite run or vault redeployment is necessary for text-only fixes.

## Request and verified reuse

Add a real working-board screenshot and compact feature overview to `README.md`,
plus detailed English/Russian guides. Maintainer clarified “claude” means **Jira Cloud**.
Use fictional notes and a disposable host only; no live Jira, working-vault edits,
publication or runtime deployment.

Existing owners: `README.md` feature/docs index, `docs/kanban.md` review-build guide,
`docs/how_to_en.md` / `docs/how_to_ru.md` general guides. Extend these routes:
new `docs/kanban_en.md` / `docs/kanban_ru.md`, retain `docs/kanban.md` as a bilingual
entry point instead of breaking links or maintaining three full copies.
Existing actual-host infrastructure: `tests/e2e/run-board.sh`, CDP helpers and
prototype-specific probe routing in `tests/e2e/cdp-board.mjs`. Add an explicit docs
showcase route, not a production board fixture or a mocked HTML screenshot.
Reuse `enableTimekeep` for an actual isolated provider if showing timers.

## Scenario and content contract

Real `.base` with Kanban and table views; fictional Jira Cloud/API v3 connection
on the existing loopback fake server. Bind exact note paths/creation stamps, set
custom layout/column colors and fields, and generate coherent release-planning
notes. Capture actual rendered board and its existing native settings after visual
inspection. No DOM/CSS edits to make fictional features appear implemented.
No request to fake or real Jira is necessary for the publication screenshot.
Keep source generator and evidence so the image can be reproduced.

Guides must distinguish ordinary board placement, reserved local-property writes,
explicit Jira changes and read-only refresh. Cover current native source/grouping,
independent views, draft/apply semantics, real card fields/dates/tags, hierarchy,
creation, note actions, explicit bindings/routing, timers, progressive rendering,
diagnostics/recovery and verified compatibility limits. Mark unreleased functionality
honestly until publication, and do not advertise scheduled refresh, mobile Jira
mutations, automatic binding from key/URL or sandboxed mapping code.

## Checkpoint

Completed README showcase and detailed `docs/kanban_en.md` / `docs/kanban_ru.md`.
Retained `docs/kanban.md` as bilingual index and linked the guides from the existing
general documentation. Real final board/layout images are in `docs/images/`.

Actual host showcase passed on 1.15.1/default with zero Jira requests; inspected
normal light/dark, narrow light and native card-layout editor captures. Mixed
host/plugin locale in the first attempt was corrected by reloading the disposable
host after selecting English. The table view is configured, not separately tested.
Evidence/reproduction and check scope:
`docs/testing/kanban-showcase-20261130.md`.

Documentation is ready for maintainer review. No product code, runtime deployment,
working-vault data, live Jira, commits or publication changed. Scheduled-refresh
work remains deferred; `specs/003-scheduled-jql-refresh/` was not edited.
