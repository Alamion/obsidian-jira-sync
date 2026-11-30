# Kanban documentation showcase — 2026-11-30

## Capture and scope

- Generator: `tests/e2e/docs/kanban-showcase.mjs`.
- Entry: `bash tests/e2e/run-docs-showcase.sh`.
- Reuses the isolated native runner, loopback fake Jira, exact note bindings and
  `enableTimekeep`; never copies working account settings or Timekeep user data.
- Real Obsidian **1.15.1/default**, English UI, 1700×1250 normal and 760×950 narrow.
  Light/dark board and light native layout editor captures personally inspected.
- 11 fictional Cloud/API v3 notes, four configured columns (including two statuses
  in Review & QA), one nested child, custom property rows, clickable labels,
  overdue/completed date presentation and three existing Timekeep trackers.
- One `.base` contains Kanban and native table configurations over the same folder.
  Table configuration is generated; table UI was not separately acceptance-tested.
- Native showcase assertion passed. Request ledger unchanged: **zero Jira requests**
  during showcase setup/capture. This is offline presentation evidence, not a live
  Cloud synchronization or workflow-acceptance test.

Retained local evidence:
`tmp/publication-docs-20261130/showcase-v2/` contains the disposable vault, request
ledger, report, screenshot variants and `showcase-data.json`. Published image copies:
`docs/images/kanban-cloud.png` and `docs/images/kanban-cloud-layout.png`.

Follow-up at maintainer request: image copies now come from
`tmp/publication-docs-20261130/showcase-running-final/`. ATLAS-248's tracker is
started with the native button and captured after a nonzero elapsed tick. The
running state is verified in both the actual UI and saved note; no Jira requests.
Related feature/checks: [refresh-result discovery](kanban-refresh-result-filters-20261130.md).

## Reproduce

Use the repository's native-test prerequisites (desktop Obsidian binary, Xvfb and
Node/Yarn). Set `E2E_TIMEKEEP_DIR` to a local Timekeep runtime directory if the
runner's default is unavailable; only runtime artifacts are copied.

```bash
bash tests/e2e/run-docs-showcase.sh
```

For a specific host version, also set `E2E_APP_ASAR` and
`OBSIDIAN_EXPECTED_VERSION` as supported by `tests/e2e/run-board.sh`.
Choose a fresh `E2E_WORKDIR` beneath this checkout's `tmp/` to retain a named run.
The generator uses dates relative to capture day so future captures retain an
overdue example. It switches the disposable host to English before loading the
plugin, avoiding mixed host/plugin languages.

## Documentation checks

- Both language guides retain refresh, mapping, recovery and platform limits from
  the previous `docs/kanban.md`; that URL remains a bilingual entry point.
- Local Markdown links/images resolve; YAML example parses.
- CDP wait regression passes; native capture includes an isolated production build.
- Changed runner files pass Node/Bash syntax checks and Prettier checks.
  The repository ESLint configuration excludes these E2E `.mjs` files; invoking
  ESLint on them reports ignored-file warnings, not lint acceptance.
- The initial documentation task changed no product code. The subsequent result-filter
  feature is recorded separately above; neither task changed working vaults, deployed
  artifacts, live Jira, commits or publication.
