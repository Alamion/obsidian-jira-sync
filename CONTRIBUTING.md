# Contributing

## Development setup

Use Node 22+ and Yarn 1.22.22.

```bash
yarn install --frozen-lockfile
```

Keep the checkout outside vault `.obsidian` storage. Before any authorized dev
deployment, run `yarn check:vault-layout /path/to/vault`; preserve notes/settings
and never replace a plugin loaded by the user's running Obsidian.

## Commands

```bash
yarn run dev              # Watch mode (esbuild + localization)
yarn run build            # Production build
yarn run format           # Prettier formatting
yarn run lint:fix         # ESLint autofix
yarn run test             # Unit tests (Vitest)
yarn run test:int         # API integration tests
yarn run validate_locale_once  # Validate translation keys
yarn run compile_locale_once   # Compile YAML -> JSON
```

## Guidelines

### Branches and pull requests

Start a short-lived `feat/<topic>`, `fix/<topic>` or `chore/<topic>` branch from
up-to-date `master`. Open a pull request to `master`; the `checks` and
`dependencies` jobs must pass before merging. A second person's approval is not
required, so a solo maintainer can merge their own verified PR. Keep branches
focused; delete them after merge. There is no permanent `testing` branch.
Never force-push or delete `master`. Release tags/publication are separate from
merging a PR.

- **Source in `src/`**, keep `main.ts` focused on lifecycle
- **No comments** in code unless the logic is non-obvious
- **Bundle everything** — no unbundled runtime dependencies
- **Use `this.register*`** helpers for all listeners and intervals
- **Stable command IDs** — never rename after release
- **Follow existing patterns** — look at similar files first
- **Prefer `checkCallback`** for commands (cleaner UX)
- **Async/await** over promise chains
- **Handle errors gracefully** — no silent failures

## Pre-commit checks

The Husky hook runs the staged version gate, repository-wide formatting/autofix,
tests, build and locale validation. Review its mutation scope before running it
with unrelated work present. `node check-version.js` requires a staged manifest
version change for staged TypeScript changes; it is not a three-file compatibility
validator.

## Versioning

Agree the version first, update `package.json`, then use `version-bump.mjs` with
`npm_package_version` set to that version to sync `manifest.json` and `versions.json`.
The `version` package script also stages the latter two files; do not invoke it
when changes must remain unstaged. Use semantic versioning (x.y.z).

## Release

1. Agree version and explicit Git/publication authority; preparation grants neither.
2. Select reviewed sources, build in a clean checkout and run local gates.
3. Use the existing tag workflow (tag equals version, no leading `v`) to create a
   draft only within that authority. Compare downloaded CI/draft assets with the
   accepted local hashes before publication.
4. Ship `main.js`, `manifest.json` and `styles.css` together. GitHub publication
   alone is not delivery through the Obsidian store; use the
   [exact-version verification workflow](docs/testing/release-delivery.md).

## Testing

- Local gates: `yarn compile_locale_once`, `yarn test --maxWorkers=2`, `yarn lint`, `yarn build`,
  `yarn validate_locale_once`, `yarn audit`.
- Official scanner adapter: `yarn scanner:tools`, then `yarn scanner:preflight`.
  Warnings require review; Error/inconclusive/partial scans block.
- Native tests use fresh isolated profiles and loopback fixtures:
  `E2E_WORKDIR="$PWD/tmp/my-new-run" bash tests/e2e/run-isolated.sh --suite <name>`.
  Inspect actual-host screenshots; DOM/unit checks are supplementary.
- API integration/live Jira testing requires separate exact-target authorization
  and private local credentials. Do not run `test:int` as routine cleanup.
- [Reusable device instructions](docs/testing/device-and-live-jira.md) and
  [mapping touch checklist](docs/testing/mapping-mobile.md).

## Documentation layout

- [`docs/`](docs/README.md): current user/developer instructions and used public media.
- [`specs/`](specs/README.md): feature decisions, dated evidence and approved prototypes.
- `tests/`: executable test harnesses and fixtures, including retained reference tests.
- `.opencode/skills/`: current implementation/reuse guidance for agents.

Do not delete overview media just because it is older than a settings screenshot.
Check callers before removing files, update live links/imports after moves and
preserve approved reference hashes. Generated runtime/locale files, dependency
trees, private configuration and ignored scratch directories are not incidental
cleanup targets.

## Translation / i18n

- Source files: `src/localization/source/{lang}/*.yaml` (one YAML per component)
- Compile: `yarn run compile_locale_once`
- Validate: `yarn run validate_locale_once` (checks all keys exist and are referenced in code)
- Locale uses Obsidian's public `getLanguage()`, falling back to `en`.

## Getting help

Use the GitHub issue chooser for bugs, feature requests, or help/documentation.
English and Russian are welcome. Provide a small reproducible fictional example;
never upload credentials, private Jira URLs, full settings files or work data.
