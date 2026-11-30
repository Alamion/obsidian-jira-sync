---
name: jira-sync
description: >-
    Project-specific knowledge for the Jira Issue Manager plugin.
    Covers architecture, known bugs, commands, cache, localization,
    field mapping, indicator system, build/test commands, and release process.
    Use this skill when implementing features, fixing bugs, or
    navigating the codebase.
license: MIT
compatibility: opencode
metadata:
    plugin-id: jira-sync
    display-name: Jira Issue Manager
    entry: src/main.ts
---

# Jira Sync — Project-specific knowledge

## When to Use

Load for plugin implementation, bug fixes and repository navigation. For Kanban/Bases work,
read [the current implementation map](references/kanban.md) before searching or editing.

## Steps

1. Read the applicable `AGENTS.md` and the relevant reference only; inspect its pointed-to code.
2. Search existing owners and callers before adding a component, style or service. Extend the
   shared owner instead of copying it; record any genuine gap before implementation.
3. Keep verification isolated from the loaded plugin and working vault. UI acceptance requires
   personally inspected screenshots of the actual host after the last UI edit.
4. Before reporting a feature complete, update this skill's relevant reference with shipped
   behavior, reuse decisions, verification and remaining limitations.

## Architecture

- **Plugin ID**: `jira-sync`, display name: "Jira Issue Manager"
- **Entry**: `src/main.ts` → `JiraPlugin extends Plugin`
- **11 commands** registered via `register*Command` wrappers in `src/commands/`
- **Settings**: `src/settings/default.ts` — `JiraSettingsInterface` with connections, field mappings, cache
- **API layer**: `src/api/base.ts` — `baseRequest(plugin, method, path)` constructs `{jiraUrl}/rest/api/{version}{path}`
- **Multi-connection**: `settings.connections[]`, `currentConnectionIndex`

## Audit findings and logging

- Audit findings and their historical evidence: `docs/testing/pre-release-audit-20261129.md`.
  Current remediation/checkpoint: `specs/001-kanban-board/pre-release-hardening.md`.
  The review source fixes compiler provenance/errors, Cloud defaults, Timekeep copies,
  HTTP debug payload logging and CSS isolation; do not confuse audit reproductions
  that assert bugs with the normal regression tests asserting the corrected behavior.
- Legacy HTTP debug logs now contain method/status only, never request/response
  bodies, headers, query strings or account URLs. Other dev diagnostics can still
  include private note/mapping data: redact logs before sharing. Production esbuild
  minification disables debug logging; it is not “always on in production”.

## Directory structure

```
src/
├── main.ts                 # Plugin lifecycle, cache init, command/settings registration
├── api/                    # Jira REST API (base, auth, issues, projects, self)
├── commands/               # 11 user-facing commands
├── modals/                 # UI dialogs (search, JQL, worklog, project/type/status selectors)
├── settings/               # Settings tab + components (connection, field mapping, timekeep)
├── file_operations/        # File read/write for issue notes
├── tools/                  # Utilities (logging, cache, files, field mapping, sanitizers, etc.)
├── postprocessing/         # Live Preview (CM6) + Reading mode hide-jira-markers
├── default/                # Default template, mock issue, built-in field mappings
├── interfaces/             # TypeScript types
└── localization/           # i18n (en/ru YAML sources → compiled JSON)
```

## Commands

| ID                              | Name                                     |
| ------------------------------- | ---------------------------------------- |
| `get-issue-jira`                | Get current issue from Jira              |
| `get-issue-jira-key`            | Get issue from Jira with custom key      |
| `create-issue-jira`             | Create issue in Jira                     |
| `update-issue-jira`             | Update issue in Jira                     |
| `update-issue-status-jira`      | Update issue status in Jira              |
| `update-work-log-jira-manually` | Update work log manually                 |
| `update-work-log-jira-batch`    | Update work log by batch                 |
| `batch-fetch-issues-jira`       | Batch Fetch Issues by JQL                |
| `add-comment-jira`              | Add comment to Jira                      |
| `rebuild-issue-cache`           | Rebuild issue file cache from filesystem |
| `create-jira-kanban`            | Create Jira Kanban                       |

## Cache system

Ordinary import/API/worklog/statistics contracts and tests:
[ordinary sync reference](references/ordinary-sync.md). Review checkpoint:
`specs/001-kanban-board/review-remediation-20261129.md`.

- Owners: `src/main.ts` lifecycle/persistence; `src/tools/cacheUtils.ts` scope keys,
  provenance and rebuild; `src/file_operations/getIssue.ts` lookup/write checks.
- `settings.issueKeyToFilePathCache` retains old strings; new keys encode captured
  connection ID/base/account/API/key, with `{path,ctime}` values. These durable exact
  file stamps are necessary because the default template has no canonical `self`.
  Strings are hints, not ownership; legacy raw-key entries require current provenance
  verification even for scoped lookup. Every write revalidates identity.
- Getters return paths for the captured scope (or active scope for settings controls).
  New stamped entries publish after serialized save. Rename/delete update every
  matching account scope and folder descendants. Rebuild clears derived strings but
  preserves stamps—including changed/unavailable accounts—so it cannot reassign notes.
- Existing stamped ownership overrides new automatic inference; wrong key, replacement
  ctime, conflicting canonical `self`, changed account/base, duplicate or ambiguous
  notes block. Legacy canonical `self` can identify a unique configured server;
  display `link`/`openLink` are fallbacks, not overrides of canonical REST identity.
- `src/commands/getIssue.ts` passes its pre-GET captured context through lookup,
  mapping and cache save. Ordinary writer scope guards preserve the existing
  `processFrontMatter`/body/observer lifecycle; strict board refresh keeps its own mode.
  Explicit current-note recovery can use exact account/path/ctime evidence from the
  existing validated pending/outdated readers, never the key cache as cleanup proof.
- Verification: actual functions in
  `tests/__tests__/file_operations/scopedImport.test.ts`; native ordinary command:
  `bash tests/e2e/run-board.sh --suite ordinary-import`. Default/all discovers it too.
  Batch import captures the same context before search and retains it across all
  pages and writes. Native review extends this with real JQL, worklog date validation
  and statistics settings persistence: `--suite ordinary-import,ordinary-review`.

## Localization

- Sources: `src/localization/source/{lang}/*.yaml` → compiled to `src/localization/compiled/{lang}.json`
- Locale auto-detected from `window.localStorage.getItem('language')`, falls back to `en`
- Build commands: `yarn run compile_locale_once`, `yarn run validate_locale_once`

## Field mapping system

- User-defined JS arrow-functions stored as strings in `fieldMappingsStrings`
- Validated via `acorn`, compiled once with `new Function()` and helper context;
  configured expressions are trusted JS, **not a sandbox** or deadline-limited preview.
- `mappingFunctionIdentity` in `src/tools/convertFunctionString.ts` identifies the
  actual expression and direction (including validation-disabled expressions).
  Never fingerprint compiled wrappers with `toString()`. Runtime errors propagate
  to callers; strict board refresh aborts the entire note projection on conversion errors.
- Helpers available: `jiraToMarkdown`, `markdownToJira`, `markdownToAdf`, `adfToMarkdown`, `JSON`, `Math`, `Date`
- Built-in mappings in `src/default/obsidianJiraFieldsMapping.ts`
- Built-in user mappings use API v2 `name` / API v3 `accountId`; null users are empty.
  Saved/custom mappings remain authoritative, including saved copies of old defaults.

## Styles

Documentation: `docs/kanban_en.md` / `docs/kanban_ru.md` own the detailed user guides;
`docs/kanban.md` is the stable bilingual index, README owns the short overview.
General guides: `docs/how_to_en.md` / `docs/how_to_ru.md`. Verify command labels
against registration plus source locales (`quick-create.action` is **Create Jira
Kanban**), not historical test/skill names. Ordinary imports fall back to
`src/default/defaultTemplate.ts`; mappings are trusted JavaScript, not TypeScript
or a sandbox. Basic auth uses the Email field/API token; do not present OAuth scopes
as universal PAT requirements. The shallow documentation consistency checkpoint is
in `specs/001-kanban-board/publication-docs-20261130.md`.
The maintainer selected **1.8.0**: package/manifest and the new `versions.json`
entry agree on 1.8.0 / minimum Obsidian 1.10.1. Historical 1.0.0 → 1.7.5 is preserved.
**1.8.0 is published**: https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.8.0
after explicit maintainer publication authorization. Tag points to merge 4495fdd;
both CI workflows passed and downloaded runtime hashes match the accepted payload.
Notes embed the fictional Kanban screenshot, also attached as the fourth asset.
Verified payload: `tmp/release-1.8.0-20261130/artifacts`; record:
`runtime-manifest.json` there in its parent. Once Obsidian closed, installed the CI
payload into dev/r-vision: only manifest changed; all other 156/1038 files unchanged.
Latest installation record: `tmp/release-1.8.0-20261130/installation.json`.
Showcase generator: `tests/e2e/docs/kanban-showcase.mjs`, launched through
`tests/e2e/run-docs-showcase.sh` using the existing isolated native infrastructure.
It generates fictional explicitly bound Cloud-mode notes and a Base with board/table
views; no Jira requests are needed. Reload after selecting English to align host
and plugin locales. Captures/evidence: `docs/testing/kanban-showcase-20261130.md`;
reuse decision: `specs/001-kanban-board/publication-docs-20261130.md`.
Use real isolated Obsidian rendering, not prototype HTML; never expose working
notes/accounts or label an unreleased feature as already published. The demo proves
presentation, not live Jira acceptance; the table view is configured, not UI-verified.

- Edit `src/styles/index.css`'s ordered modules, never generated root `styles.css`.
  `esbuild.config.mjs` bundles/lowers nesting for Chrome 95/Safari 15 into one stylesheet.
- Component owners/callers: `src/styles/README.md`. Settings, mappings, JSON, reports,
  JQL, cards, drag, creation, dialogs, timers and editor styles have their own modules.
  Adaptations live with their component; only the scoped cross-component motion
  policy is shared in `src/styles/motion.css`. No legacy/presentation/accessibility
  monoliths, full-language highlight palette or per-view stylesheet injection.
- New CSS requires real-host inspection after the last edit, including independently
  opened dialogs, drag portals, foreign class isolation and narrow/light/dark states.

## Retired paths and source guards

- Path-by-path decisions/evidence: `specs/001-kanban-board/legacy-path-cleanup.md`.
  Spike implementation/runner and cancelled board migration writer are retired.
  Do not recreate them from historical specs. V1 read/settings/recovery remains active.
- Seven reused hierarchy fixtures live in `tests/e2e/fixtures/board/hierarchy/`;
  generated dataset/key names remain stable for compatibility assertions.
- `kanbanViewBackups` is optional opaque existing data, not a seeded store or active
  writer. Preserve it on unrelated saves, including unknown schemas.
- TypeScript is non-emitting (`tsconfig.json`). Only the authored localization
  compiler/validator are `.js` under `src/`; stale side-by-side emits can mask deleted
  TS modules. `tests/__tests__/kanban/sourceLayout.test.ts` enforces this and verifies
  product module reachability, with an explicit type-only exception list.
- Production native default/all runs compatibility cases + discovered V2 suites.
  `tests/e2e/run-board.sh` creates a fresh vault/profile per suite; explicit comma
  selections intentionally share a host. `tests/e2e/run-isolated.sh` retains evidence
  in the original checkout's `tmp/` rather than its deleted throwaway copy.
  Large-board assertions check complete model membership with bounded rendered cards,
  not the obsolete requirement that every source note has a DOM card at once.
  Wait for fresh fixture indexing; preserve operation performance deadlines.
  CDP wait regressions: `node --test tests/e2e/cdp-client.test.mjs`. Native hidden
  measuring selects are not user options; select accessible controls explicitly.
  Current acceptance: `docs/testing/legacy-path-cleanup-20261129.md`.
  Approved prototype reference is separate: `bash tests/e2e/run-prototype-review.sh`.
  Retired research commands are historical evidence, not current entry points.

## Indicator system

Three marker types in notes (hidden in both Live Preview and Reading mode):

- **Section**: `` `jira-sync-section-fieldname` `` — content until next heading
- **Line**: `` `jira-sync-line-fieldname` `` — content on same line
- **Inline**: `` `jira-sync-inline-start-fieldname` content `jira-sync-end` ``

## Build commands

```bash
yarn install              # Install
yarn run dev              # Watch mode
yarn run build            # Production (compile_locale → tsc check → esbuild)
yarn run format           # Prettier
yarn run lint:fix         # ESLint autofix
yarn run test             # Vitest unit tests
yarn run test:int         # API integration tests
```

## Pre-commit hooks (husky)

`node check-version.js` guards staged TS changes without a staged manifest version
change; it does not check the compatibility map. The hook also runs format/lint-fix/
tests/build/locales; do not invoke commit hooks merely to inspect metadata.

## Versioning

- Release owners: `.github/workflows/check.yml` verifies master/testing/PRs;
  `.github/workflows/release.yml` builds tag pushes and creates a **draft** with
  main/manifest/CSS. Compile ignored locales before validation, use explicit
  contents:write for draft creation and validate tag/package/manifest/compatibility
  equality. Both workflows run the existing builtin-provenance/CDP Node regressions.
  Download/hash-check CI assets against accepted builds before publishing; include
  the fictional `docs/images/kanban-cloud.png` in 1.8.0 notes/attachments.
- The actual default branch is **master**, confirmed by the maintainer; no main
  branch rename is requested. Session authorization covers pushing and publishing
  1.8.0, not blanket future remote writes. Keep user-owned
  `specs/003-scheduled-jql-refresh/` outside this release commit.
- `yarn run version` bumps via `version-bump.mjs` (syncs `package.json` → `manifest.json` + `versions.json`)
- That wrapper stages metadata; for an authorized metadata-only change with no Git
  staging, update package then use `npm_package_version=<version> yarn node version-bump.mjs`.
- GitHub release tag = version string (no leading `v`)
- Attach: `main.js`, `manifest.json`, `styles.css` (if present)

## Testing

- `yarn run test` — Vitest, config at `tests/vitest.config.ts`
- `yarn run test:int` — API integration tests at `tests/__tests__/api/`
- Kanban preview: `bash tests/e2e/open-v2-preview.sh`; always creates a fresh offline vault/profile.
- The maintainer has granted standing permission to deploy verified `jira-sync` runtime
  artifacts to `dev` and `r-vision` without repeated confirmation. Follow the standing
  deployment safeguards in [the Kanban reference](references/kanban.md).
  Other deployment targets still require explicit permission.
