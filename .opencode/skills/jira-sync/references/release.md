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
  Only added/removed version-key lines count: unchanged diff context and
  formatting-only edits with the same version must not pass.
  A Git failure reading the staged manifest diff also blocks. The Node contract
  `tests/e2e/version-gate.test.mjs` covers this gate without staging real work;
  both workflows run it with the other Node contracts.

## Repository contribution policy

Use for issue intake, branch/ruleset maintenance and contribution guidance.
Reuse `.github/workflows/check.yml` jobs `checks` and `dependencies`; do not
create a second verification workflow. `AGENTS.md` routes agent Git behavior;
`CONTRIBUTING.md` gives contributors the same short-lived-branch/PR model.

- `.github/ISSUE_TEMPLATE/{bug_report,feature_request,question}.yml` own public
  GitHub forms; `config.yml` disables blank issues and links current guides.
  Keep English/Russian submissions welcome and request only redacted fictional
  examples, never full settings/vaults or credentials. Labels are not required.
- `master` is the integration branch. Use `feat/`, `fix/` or `chore/` branches
  from current origin, PRs and passing `checks`/`dependencies`; zero required
  approvals supports a solo maintainer. Worktrees are optional isolation.
- Remote policy belongs to the existing repository ruleset (inspect with
  `gh api repos/Alamion/obsidian-jira-sync/rulesets`), not a newly invented parallel
  protection mechanism. Require PRs and strict GitHub Actions checks; prevent
  deletion and non-fast-forward pushes. Do not retain broad always-bypass roles.
  Require neither signed commits nor approval by a second maintainer.
- Enable automatic merged-branch deletion. Never clean another contributor's
  remote. Releases/tags still follow the separate explicit authorization gates.
- Inspect remote rules/settings with `gh api` before and after authorized changes.
  Validate YAML with the existing `yaml` dependency and format explicit paths.
  A local form is not live until merged into the default branch. Verify the
  remote default-branch files; never create a fake public issue to test a form.

Reuse decision: parent `angelperezasenjo/obsidian-to-jira` and
`obsidianmd/obsidian-sample-plugin` have no `.github/ISSUE_TEMPLATE` at inspection.
Use native GitHub Issue Forms, existing guide links and existing CI job owners.
Good: focused PR, green existing gates, merge, fast-forward and clean merged branch.
Bad: direct master pushes, self-approval deadlock, permanent testing branch or
staging unrelated maintainer edits during repository maintenance.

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
- Public overview media has a separate role from settings acceptance captures:
  retain the basic workflow GIF and Jira ↔ Obsidian comparison in README.
  Keep dated reports and approved design references under the owning `specs/`
  feature; current documentation layout is indexed by `docs/README.md`.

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

`tests/e2e/docs/mapping-showcase.mjs` uses production mapping/settings/catalog/
expanded JSON and Timekeep report controls with fictional manual inputs. Run with
`E2E_DESIGN_PROBE=docs-mapping E2E_LOCALE=en` (then `ru`) and
`E2E_WORKDIR="$PWD/tmp/<unique-run>" bash tests/e2e/run-isolated.sh --suite docs-mapping`.
Inspect the captured images personally before copying to `docs/images/`; update
README and EN/RU guide callers together. Wait for transient notices to disappear.
Concurrent native runs need distinct explicit CDP/Jira ports and displays.

## Standard-store exact-version verification

Use `scripts/verify-obsidian-delivery.mjs` only after accepted published metadata
exists. Input schemas, commands and acquisition limitations:
`docs/testing/release-delivery.md`. Both workflows run its Node contracts in
`tests/e2e/obsidian-delivery.test.mjs`; fixtures do not prove actual store delivery.

The verifier fetches the official native registry and consumes a fresh rendered
official-page observation. The former `/api/v1/plugins/...` endpoint is not a
reliable fallback. Review “Risks” is not rejection; a web card/GitHub release is
not listing or installability proof.

Obtain clean-profile baseline and standard Community Plugins UI installation
evidence separately; the CLI does not automate installation. Keep the plugin
disabled. Native readback uses actual `configDir`, hashes the three files and
checks the enabled-plugin list. Never relabel a sideload as a standard install.
Only exact accepted identity/version/minimum-host/bytes can confirm.

Each invocation is bounded, with transport-only retry, a 30-minute minimum check
interval and 24-hour pending deadline. Retain the append-only history and report
pending/rejected/check-error/blocked honestly. No result authorizes publishing,
resubmission, rollback, polling or working-vault changes.

## Obsidian scanner gate

`yarn scanner:tools` installs the pinned toolchain from `tools/obsidian-review/`
(ESLint 9.37.0 + eslint-plugin-obsidianmd 0.4.1 + Stylelint 17.6.0, snapshot of
`obsidianmd/obsidian-workflows@8167cae`), then `yarn scanner:preflight` lints every
candidate source/stylesheet and writes `tmp/obsidian-scanner-report.json`. Any Error,
fatal/inconclusive message, malformed output, partial coverage or tool failure exits
non-zero; warnings never block and are never downgraded. Both CI workflows run the two
commands before `yarn build`. Triage of remaining warnings and their dispositions live
in `specs/005-mapping-authoring/release-review.md`; do not silence a rule or add an
ignore to go green.

The pinned Yarn runner (`tools/obsidian-review/.yarn/releases/yarn-4.10.0.cjs`)
and `tools/obsidian-review/stylelint.config.scanner.cjs` have narrow exceptions to
the root CJS ignore rule. Both must be in the Git candidate; local file existence
does not prove a clean checkout can run the gate. Do not include
`yarn-stable-temp.cjs`, install-state or node_modules.
The exact Yarn distribution has significant trailing spaces in template literals;
`.gitattributes` exempts only that vendored path from end-of-line whitespace
checks. Do not format/trim the runner; verify its digest against the official
`https://repo.yarnpkg.com/4.10.0/packages/yarnpkg-cli/bin/yarn.js` distribution.
`tests/e2e/scanner-preflight.test.mjs` verifies candidate eligibility and negative
record schemas. Missing/wrong message arrays, unknown severities, inconsistent
error/fatal metadata, ignored CSS and invalid Stylelint options block as
inconclusive rather than being treated as an empty successful scan.
