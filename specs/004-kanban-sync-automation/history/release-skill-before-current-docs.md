# Archived release skill — before current-documentation reconciliation

Historical snapshot, not current release authority or operating instructions.
Use `.opencode/skills/jira-sync/references/release.md`.

Use when preparing versions/artifacts, authorized Git/CI publication or working
vault installation. Feature implementation/reuse belongs to the development and
area references, not this workflow.

## Current authority and records

- Published: **1.9.0**, tag at `20fca9c`, 2026-12-06.
  Release: https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.9.0.
  Both CI workflows passed; downloaded main/manifest/CSS matched the exact
  clean/native-tested payload. Publication record:
  `specs/004-kanban-sync-automation/release-preparation.md`.
- Previous **1.8.0**, tag at merge `4495fdd`. Historical publication:
  `specs/001-kanban-board/publication-docs-20261130.md`.
- Minimum Obsidian for **1.9.0**: **1.10.1**, selected by maintainer.
- Current gate: `specs/004-kanban-sync-automation/release-preparation.md`;
  additional review: `specs/004-kanban-sync-automation/maintainability-review.md`;
  release notes: `specs/004-kanban-sync-automation/release-notes.md`.
- Preparation is not authorization for commit, merge, push, tag or publication.
  Earlier 1.8.0 consent is not blanket future consent.
- On 2026-12-06 the maintainer explicitly authorized the 1.9.0 commit, push and
  GitHub release. Track execution in
  `specs/004-kanban-sync-automation/release-preparation.md`; retain CI/hash gates.
- Preserve/exclude user-owned `specs/003-scheduled-jql-refresh/`,
  `specs/005-mapping-authoring/` and unrelated 001 spec edits. Never blanket-stage.

## Prepare a reproducible candidate

1. Inspect status/diff/untracked product files; compare against the published tag.
   Record the selected source set and exclusions without staging.
2. Update package/manifest/compatibility metadata only after version selection.
   Keep plugin ID, minimum host and compatibility history intact.
3. Use `version-bump.mjs` directly when appropriate. `yarn run version` also stages
   metadata; do not run the wrapper during uncommitted preparation.
4. Run frozen install, compile/validate locales, lint, full tests with two workers,
   production build, Node regressions and audit. Keep the audit gate enabled.
5. Build from a clean source selection with frozen lockfile; compare runtime hashes.
   Keep `main.js`, `manifest.json` and `styles.css` together with checksums.
6. Verify actual host/plugin versions in native reports. Reuse unchanged evidence
   explicitly; source/runtime changes invalidate previous exact artifact claims.
7. Finalize README/guides/release notes for the selected version without calling
   an unpublished candidate published. Remove candidate/draft notices before the
   authorized release commit/tag, not by retagging an existing release.

Development-tool security updates are bounded lockfile changes, not a dependency
refresh. 1.9.0 preparation fixed cross-spawn 7.1.2 and minimatch 11.0.10; runtime
dependencies stayed unchanged. Record new advisories/fixes in the current gate,
not as permanent assumptions that audit will always be green.

## Authorized Git / CI / publication

- Default branch is **master**; do not invent/rename to main.
- `.github/workflows/check.yml` verifies PRs/master/testing and uploads review runtime.
- `.github/workflows/release.yml` builds pushed tags and creates a **draft** release.
  Its `contents: write` permission is required for draft creation.
- Tag/package/manifest/`versions.json` minimum-host entry must agree. Tags use the
  version string without `v`.
- Only perform the explicitly authorized Git range. Inspect remote refs and protect
  concurrent work; do not force-push, move a release tag or silently include user files.
- Wait for both CI workflows, download assets and compare their hashes against the
  accepted local payload before publishing. CI success alone is not asset verification.
- Upload main/manifest/CSS, not source checkouts or working-vault files. Optional
  screenshots must contain fictional data, not real notes/accounts.
- Do not claim physical mobile, exact minimum host, live Jira or OS sleep acceptance
  from loopback/native or virtual-time tests.

Good: verified clean local payload → authorized Git → green CI → downloaded hash
comparison → authorized publication.
Bad: push a tag as a “test”, auto-publish CI's unverified draft, or weaken audit.

## Standing working-vault deployment authorization

The maintainer authorizes future verified `jira-sync` updates to existing
`/home/JRCD/apps/obsidian/dev` and `/home/JRCD/apps/obsidian/r-vision` without asking
again. This is not authorization for live Jira, note/settings edits, other plugins,
working-app restart, publication or arbitrary deployment targets.

1. Keep source outside vault `.obsidian`; run `yarn check:vault-layout <vault>`.
   Do not replay old relocation-era rollout scripts.
2. Verify Obsidian is closed. Never force-close/restart it or hot-replace a loaded
   plugin. If blocked, record the condition and resume after closure.
3. Back up current plugin files privately under `~/.cache/obsidian-jira-sync/`.
4. Install only differing exact-tested artifacts. Preserve `data.json`, notes/Bases,
   bindings, connections, pending journals, enabled-plugin lists and other plugins.
5. Compare all other vault-file hashes before/after; retain a workspace-relative
   installation record with changed files and exact installed hashes.

Source changes after deployment do not automatically update a loaded working
plugin. Report candidate/installed versions accurately and retain earlier backups.

## Hooks / historical UI showcase

- `node check-version.js` checks staged TS changes have a staged manifest version
  change; it does not validate compatibility history. Do not invoke commit hooks
  merely to inspect metadata; mutating format/lint-fix hooks can touch excluded work.
- The fictional 1.8.0 showcase uses `tests/e2e/docs/kanban-showcase.mjs` through
  `tests/e2e/run-docs-showcase.sh`; it renders real isolated Obsidian without Jira.
  Evidence: `docs/testing/kanban-showcase-20261130.md`. Reuse it for established
  board presentation, not as proof of new runtime behavior.
