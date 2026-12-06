# Release 1.9.0 preparation — 2026-12-06

## Publication authorization and execution

**Published:** https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.9.0
at **2026-12-06T16:14:20Z**, stable/latest (not draft or prerelease).

- Release commit: `20fca9c9f47d89caec101dc03c979c49abfb015b`, fast-forward pushed
  to `master`; annotated tag `1.9.0` points to that commit.
- Verify CI: https://github.com/Alamion/obsidian-jira-sync/actions/runs/47671558755
  — success, including dependency audit.
- Release CI: https://github.com/Alamion/obsidian-jira-sync/actions/runs/47671573270
  — success; created a draft, not an unchecked public release.
- Downloaded both CI review runtime and draft release assets. All three SHA-256
  values match the clean/native-tested/installed payload before publication.
  Local proof: `tmp/release-1.9.0-maintenance/ci-artifact-verification.json`.
- Published through `gh release edit` with the reviewed English notes; verified
  stable release state and uploaded main/manifest/CSS digests after publication.
- Protected 003/005 and unrelated 001 edits remain outside commits and unchanged.
  No live Jira operations or user-application restart.

The maintainer subsequently explicitly authorized **commit, push and release**
using git/gh on 2026-12-06. Earlier “not authorized” statements below describe
the preparation checkpoint, not the current authority. Exclusions remain intact.
Finalize public docs, commit only the reviewed selection, fast-forward master,
push version tag, wait for both workflows, compare downloaded runtime hashes,
then publish the verified draft. Do not run broad mutating hooks over user work:
run their version/check equivalents explicitly and preserve existing clean/native
evidence for unchanged product sources.

## Additional pre-commit review

The maintainer requested a further consistency/skills pass before committing.
`maintainability-review.md` records the completed additional gate. Its bounded owner
extractions and removal of unused APIs changed runtime bytes: the earlier candidate
below is retained historical evidence, not the current publication payload.
Current verified payload: `tmp/release-1.9.0-maintenance/artifacts/`; provenance:
`tmp/release-1.9.0-maintenance/runtime-manifest.json`.
No Git/publication permission has been added.

## Authority and reuse

The maintainer reports the installed feature looks/works normally and requests
release preparation, then explicitly selects **1.9.0**. Treat this as the combined
manual review acceptance (T045), not as proof of live-server/mobile/minimum-host
tests. Preparation/version metadata are authorized; commit, merge, remote writes,
tag creation and publication are not.

Reuse `.github/workflows/check.yml`, `.github/workflows/release.yml`,
`version-bump.mjs`, current EN/RU guides and the verified 006 payload. No new
release pipeline or UI. Existing skills' Versioning section is the release owner.
The version wrapper stages files: avoid it; update the three metadata files
without staging. Minimum Obsidian remains 1.10.1; preserve compatibility history.

## Scope

- Include 004 unified local/create/import form, import identity/duplicate/partial
  protections, unbound indicator, folder schedules/simple+cron editor and safe pulls.
- Include 006 remembered per-table mode/JQL, collapsed help, additive manual and
  scheduled imports, empty-board/multiple-account support and search safety.
- Include associated runtime fixes, tests, locales, styles and user documentation.
- Exclude user-owned `specs/003-scheduled-jql-refresh/`,
  `specs/005-mapping-authoring/` and unrelated changes in
  `specs/001-kanban-board/spec.md`. Never use blanket staging.
- Publish only `main.js`, `manifest.json`, `styles.css` after explicit authorization,
  CI success and downloaded-asset hash verification.

## Discovery / preflight

- Branch `004-kanban-sync-automation`, HEAD `f5e3b90`; implementation remains
  uncommitted. Last published tag is 1.8.0. Remote refs here are local observations,
  not a fresh remote synchronization.
- Read-only remote preflight subsequently confirmed default **master** at
  `f5e3b90`, published 1.8.0 pointing to `4495fdd`, and no remote 1.9.0 tag.
  No fetch/ref update, push or other remote write was performed.
- 006 baseline: 1396 offline tests, 53/53 native suites and 573/573 assertions per
  actual 1.15.1/Minimal and 1.10.3/default, plus affected-helper and final-UI reruns.
  `tmp/006-final-verification.json` owns exact artifact/delta provenance.
- Fresh `yarn audit` found cross-spawn critical/high Windows command-injection
  advisories and minimatch low cache-key bypass in dev tooling. Both are transitive
  lint dependencies, not runtime imports. Existing CI runs audit as a blocking step.
  Verify targeted compatible fixes without a broad dependency update; never lower
  the audit severity gate or remove audit.

## Local candidate result before maintainability pass (historical)

- Package, manifest and compatibility entry agree on **1.9.0 / Obsidian 1.10.1**.
  Published history is preserved; no automatic staging/version wrapper was used.
- The isolated Yarn resolution changed only cross-spawn **7.0.6 → 7.1.2** and
  minimatch **11.0.9 → 11.0.10**. No direct dependency or runtime version changed.
  Fresh audit and clean-copy audit both report zero vulnerabilities.
- Frozen install, locale compile/validation, full lint (0 errors, 121 existing
  warnings), **1396/1396 tests (114 files)**, Node regressions **3/3** and production
  build pass in a separate clean source copy as well as the working tree.
- Clean build main/CSS hashes reproduce accepted 006 exactly; only manifest's
  plugin version differs. Native startup checks pass **1/1 per actual host**,
  reporting plugin 1.9.0 on Obsidian 1.10.3 and 1.15.1. Existing full functional/
  visual/delta evidence is reused, not mislabelled as a new full 1.9.0 native run.
- Candidate payload: `tmp/release-1.9.0/artifacts/`; checksums:
  `tmp/release-1.9.0/SHA256SUMS`; provenance/check record:
  `tmp/release-1.9.0/runtime-manifest.json`. Clean source selection excludes the
  user-owned material above and retains HEAD's original 001 spec.
- README and EN/RU guides describe the **unpublished 1.9.0 candidate**, including
  JQL additions (the general guides' stale existing-only wording was corrected).
- Vault metadata installation is **blocked: working Obsidian is open**. No vault
  files were changed; the already-installed accepted functionality remains in
  place under its prior manifest. Do not hot-replace or force-close the app.

## Release gates

- [x] Reconcile accepted manual-review status and draft English release notes.
- [x] Set package/manifest/compatibility metadata to 1.9.0.
- [x] Resolve the dev-tool audit blocker and verify frozen install/build/test/lint.
- [x] Verify the initial candidate's runtime equivalence and native plugin-1.9.0 startup.
- [x] Complete additional maintainability/skills review and refreshed runtime/native
      verification; use its current payload rather than the historical one above.
- [x] Package local artifacts/checksums and record final evidence/limitations.
- [x] After Obsidian closes, resume standing verified vault installation.
- [x] Maintainer explicitly authorized commit/push/tag/publication; recorded above.
- [x] Authorized Git/CI/draft/download verification/publication completed; published
      1.9.0 state, commit and asset hashes are recorded above.

**Checkpoint before additional review:** initial local 1.9.0 candidate was ready
for release-note review and new publication authorization. No staging, commit, merge, remote write or release
was performed. CI has not run on the uncommitted candidate; after authorization,
use the source selection above, then verify both workflows and downloaded assets
against the local payload before publishing.
Before the authorized release commit/tag, finalize candidate-labelled guide/README
headings and remove the release body's draft notice; do not publish notes that
still describe the release as unpublished. The clean-copy source manifest records
the preflight snapshot before this documentation-only evidence closeout.

Unverified limitations remain explicit: exact 1.10.1, physical mobile, OS sleep,
live-server JQL behavior and successful post-fix live 150-task refresh. Preserve
the original skipped automatic attempt; never relabel it as success.

## Current checkpoint after maintainability pass

Local 1.9.0 candidate is ready for release-note review and new publication
authorization. Fresh clean-copy **1414/1414** and exact-payload full native
**53/53 suites, 573/573 assertions per actual host** pass; skills now include
current Kanban architecture, both refresh/JQL flows and owner/check routing.
See `maintainability-review.md` for changes, preserved boundaries and evidence.

Verified current artifacts were installed into subsequently closed dev/r-vision;
only main/manifest changed and all other 305/1038 files remained byte-identical:
`tmp/release-1.9.0-maintenance/installation-20261206T151000Z/installation.json`.
The earlier app-open blocker is resolved. No app launch, live Jira, Git staging,
commit, merge, push, tag or publication. Stop at the required new authorization.
