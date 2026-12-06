# Release and deployment workflow

Use for versioning, reproducible artifacts, authorized Git/CI publication and
working-vault installation. Read version metadata from `package.json`,
`manifest.json` and `versions.json`; don't maintain a second release-status list
in skills. Publication history/evidence belongs in the relevant `specs/` record.

## Authority and source selection

- Preparation is not authorization for commit, merge, push, tag or publication.
  Obtain consent for the session/repository/range; prior release consent is not
  blanket authorization for another release or unrelated follow-up.
- Inspect status/diff/untracked files and remote refs. Stage explicit reviewed
  paths; never blanket-stage user work. No force pushes, moved release tags or
  silent concurrent-work inclusion. Default branch is `master`, not `main`.
- Run hooks only when their mutation scope is safe. `.husky/pre-commit` performs
  repository-wide format/lint-fix; don't let it modify excluded work. If using a
  hook-free commit, explicitly run its version/check equivalents and retain proof.
- `node check-version.js` checks staged TS changes have a staged manifest version
  change; it is not a compatibility-history validator.

## Reproducible candidate

1. Search current owner/callers/tests and review the full delta from published
   tag. Keep plugin ID, minimum host and compatibility history intact.
2. Reuse `version-bump.mjs` and existing metadata conventions. Tag is version string
   without `v`; package/manifest/versions minimum-host entry must agree.
3. Keep README, user guides and skills about **current behavior**, not “new in”
   version lists, old candidate statuses or chronological install/test counts.
   Release notes, dates, approvals, hashes and superseded decisions live in specs.
   Clearly separate current compatibility limits from historical release claims.
4. Select only intended tracked/untracked product sources in an isolated copy;
   preserve excluded user edits. Use frozen Yarn/Node and existing
   lint/test/build/locales/Node/audit checks from the main skill.
   Security fixes stay bounded; don't refresh unrelated dependencies.
5. Verify the actual host/version, affected flows and screenshots after final UI
   edit; keep exact artifact hashes and limitations in the spec checkpoint.
   A changed payload invalidates prior equivalence; repeat affected checks.
6. Package `main.js`, `manifest.json`, `styles.css` only. Compare clean build,
   root build and tested native copies before publication/installation.

## Git / CI / publication

- `.github/workflows/check.yml` verifies PR/master/testing and uploads review runtime.
- `.github/workflows/release.yml` builds pushed tags and creates a **draft** release.
  Its `contents: write` permission is required for draft creation.
- Wait for both workflows, download review runtime and draft assets and compare
  all hashes against the exact accepted local payload. Green CI alone is not
  artifact verification.
- Publish the verified draft only within explicit authorization, with reviewed
  release notes. Verify stable/prerelease/latest state, tag commit and asset
  names/digests after publication; record results in specs.
- Optional screenshots must use fictional data, not working notes/accounts.
  Never infer exact minimum host, physical mobile, live Jira or OS sleep acceptance.

Good: verified clean payload → authorized Git → green CI → downloaded hash
comparison → authorized publication.
Bad: tag push as a test, auto-publish unchecked draft, weaken audit, or replace
current docs with a changelog.

## Standing working-vault deployment authorization

The maintainer authorizes verified plugin updates to existing
`/home/JRCD/apps/obsidian/dev` and `/home/JRCD/apps/obsidian/r-vision` without asking
again. This is not authorization for live Jira, notes/settings/other-plugin edits,
working-app restart, publication or arbitrary targets.

1. Keep source outside vault `.obsidian`; run `yarn check:vault-layout <vault>`.
   Do not replay relocation-era scripts.
2. Verify Obsidian is closed. Never force-close/restart or hot-replace a loaded plugin.
3. Back up files privately under `~/.cache/obsidian-jira-sync/`.
4. Install only differing exact-tested artifacts. Preserve `data.json`, notes/Bases,
   bindings, connections, pending journals and enabled-plugin lists.
5. Compare all other vault-file hashes before/after. Record exact changed files,
   installed hashes and private backup pointer in the spec/evidence checkpoint.

Source changes do not update a loaded working plugin automatically.

## Fictional UI showcase

`tests/e2e/docs/kanban-showcase.mjs` through
`tests/e2e/run-docs-showcase.sh` renders isolated Obsidian without live Jira.
Reuse its established board presentation, not as proof of unrelated feature behavior.
