# Pinned Obsidian scanner toolchain

`tools/obsidian-review` is a tools-only dependency area: nothing here is imported by
the plugin runtime or the esbuild bundle.

- Source: `obsidianmd/obsidian-workflows@8167caed39664214d82c86fdfa32e06d8d55f61d`
  (`src/lint.ts`, investigated v1.2.3), MIT.
- `eslint.config.scanner.mjs` is a snapshot of `buildScannerEslintConfig(true)` from
  that commit, including its ignore list, rule overrides and severity downgrades.
- `stylelint.config.scanner.cjs` is a snapshot of `SCANNER_STYLELINT_CONFIG` from the
  same commit with `browsers: ['electron >= 39']` (manifest `minAppVersion` 1.10.1).
- Pins: ESLint 9.37.0, eslint-plugin-obsidianmd 0.4.1, typescript-eslint 8.61.1,
  Stylelint 17.6.0, stylelint-no-unsupported-browser-features 8.1.1, TypeScript 6.0.3
  (explicit so typescript-eslint's peer is satisfied inside this workspace instead of
  silently resolving the root install).

Updating a pin means: change `package.json`, refresh `yarn.lock` with
`yarn install`, re-diff the upstream config snapshot, and keep
`tests/e2e/scanner-preflight.test.mjs` green. Never weaken the gate to hide a finding:
raw severities are preserved and every Error blocks the release.

The root project keeps its own ESLint 10 config; this area is installed separately
with `yarn scanner:tools` from the repository root (the pinned Yarn 4 runner and
`--immutable`). The runner and Stylelint CJS snapshot must be Git-visible despite
the repository's default `*.cjs` ignore; temporary Yarn downloads/install-state
and node_modules are not candidate sources.
