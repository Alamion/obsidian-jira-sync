---
name: jira-sync
description: >-
    Develop, review and release the Jira Issue Manager Obsidian plugin.
    Use for its code owners, synchronization safety, Kanban UI, automation,
    project checks and release workflow.
license: MIT
compatibility: opencode
metadata:
    plugin-id: jira-sync
    entry: src/main.ts
---

# Jira Issue Manager — implementation map

## When to Use

Use for work in this repository. Read `AGENTS.md` and the relevant reference;
inspect the actual owner and its callers before editing. General host conventions:
`.opencode/skills/obsidian-plugin/SKILL.md`.

| Work area                                                                      | Load                                                                           |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Cross-cutting change, code review, new feature placement                       | [Development map](references/development.md)                                   |
| Ordinary imports, cache identity, JQL transport, mapping receipts, worklogs    | [Ordinary sync](references/ordinary-sync.md)                                   |
| Current mapping editor/test/sample behavior and safe extension points          | [Mapping authoring](references/mapping-authoring.md)                           |
| Related sources, completions/inspection/tests, prepared writes and role guards | [Related issue mapping](references/mapping-authoring.md#related-issue-mapping) |
| How Jira Kanban works; manual refresh and JQL addition                         | [Current Kanban architecture](references/kanban-architecture.md)               |
| Detailed card/routing/recovery contracts and pitfalls                          | [Kanban reference](references/kanban.md)                                       |
| Folder rules, scheduling, background policy, cooldowns                         | [Automation](references/automation.md)                                         |
| Versioning, clean candidate, Git/CI, deployment                                | [Release workflow](references/release.md)                                      |

Load only affected references and inspect current callers before editing.
Keep README, user guides and skills focused on current behavior and workflows.
Specs own backlog, release notes, approvals, dated test counts and install history.

## Scope and authority

Read version/compatibility from `manifest.json`, `package.json` and `versions.json`.
Use `specs/backlog-reconciliation.md` for current task routing, not stale checkbox
counts in older plans. A task-review request does not authorize implementation.
Preparation alone does not authorize Git remote writes or publication.

## Steps

1. Read the affected owner map and inspect current implementation/callers/tests.
2. Record a short reuse decision in task/design notes before feature code.
3. Extend the existing owner; add a module only for a distinct, verified responsibility.
4. Exercise the real entry point. UI changes require actual Obsidian screenshots
   personally inspected after the last UI edit, not just DOM/unit assertions.
5. Update the affected reference and verification checkpoint with actual behavior,
   limitations and evidence before declaring completion.

## Entry points

- `src/main.ts` owns lifecycle, command registration, settings persistence and cache
  publication. Keep feature orchestration in its existing runtime/service.
- `src/settings/default.ts` owns `JiraSettingsInterface`; use the serialized
  `plugin.saveSettings(update)` queue, not direct `saveData` from feature code.
- `src/commands/*.ts` registers 11 commands through `register*Command(plugin)`;
  verify public command names against registrations/locales and user guides.
- `src/api/base.ts` / `src/api/auth.ts` own transport/auth, captured scope and actual
  dispatch guards; `src/api/issues.ts` owns Jira request/response semantics.
- `src/kanban/kanbanRuntime.ts` and `src/automation/automationRuntime.ts` compose
  existing services and host cleanup. Do not start a parallel scheduler/coordinator.
- `src/styles/README.md` is the style-owner catalog; edit authored modules under
  `src/styles/`, never generated root CSS.

## Invariants for every change

- Capture connection/account/base/API intent before awaits. Never switch global
  account selection to implement a scoped request or preview.
- Key caches are hints unless exact scope/path/ctime evidence proves ownership.
  Numeric REST IDs identify a server, not the textual issue key.
- Reuse `withIssueImport` and the existing coordinator. Pass the opaque lease
  down; never reacquire the non-reentrant lock from a nested helper.
- Preserve unknown/future settings and recovery payloads. Validate before writes;
  no silent resets, account fallback or schema migration from an unrelated save.
- Complete mapping plus operation-local exact readback is required for baseline
  publication. Never manufacture evidence from a late note snapshot.
- Manual and background policies differ intentionally. Background must not
  overwrite local drift, pending work or open source editors, or show per-note toasts.
- Preserve partial created notes. Do not rollback/delete user files to hide failure.
- Register listeners/timers/children through host lifecycle owners; reject stale
  generations after close, rule edit, disable or unload.

## UI and mapping rules

- Reuse native `Setting`, `Notice`, existing modals, `CollapsibleSection`, inspector
  layout and style tokens. Operation feedback is transient Notice; only validation
  and durable actionable recovery belong inline.
- Preserve accepted interaction/scroll/focus behavior. Use real normal/narrow,
  light/dark and EN/RU host checks for affected states.
- Saved mappings run as trusted JavaScript during sync. Editor previews use
  isolated QuickJS on approved targets only. Keep strict conversion
  failures visible, and do not rewrite saved custom mappings without permission.
- `src/tools/mappingContract.ts` owns mapping selection/fingerprints and pull
  contract inputs. Keep signature ordering/version salts stable across refactors.
- `src/sync/jqlAdditionConfig.ts` owns only persisted JQL shape/bounds. Runtime
  account proof and dispatch belong to capture/execution, not structural validation.

## Verification

Use Yarn 1.22.22 / Node 22+, existing test harnesses and isolated loopback fixtures.
These are local smoke checks. `.github/workflows/check.yml` owns the full CI
matrix, including scanner, delivery, version and dependency checks.

```bash
check() { bash tests/e2e/run-isolated.sh --check "$@"; }
check bash -ec 'yarn compile_locale_once; yarn test --maxWorkers=2'
check yarn lint
check yarn build
check bash -e -c 'yarn compile_locale_once; yarn validate_locale_once'
check node --test tests/e2e/isolated-checkout.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs
check yarn audit
git diff --check
```

- Each `check` gets a fresh copy. Compile locales in the same invocation as tests.
  Targeted tests and native suite owners: [development map](references/development.md).
- `tests/__tests__/kanban/sourceLayout.test.ts` checks module reachability,
  deliberate dependency boundaries and retired paths. Keep TS non-emitting;
  only localization compiler/validator are authored `.js` under `src/`.
- Native checks must verify `environment.app.obsidian`, not an ASAR/directory name.
  Older-host tests require an actual older binary when the installed launcher
  otherwise loads a newer bundled app.
- Preserve assertions/deadlines. A fixture failure or concurrency timeout is not
  permission to weaken checks or call a failed run accepted.

## Safety and evidence

- Production disables debug logging; development diagnostics may include private
  notes/mappings. HTTP diagnostics must remain method/status-only. Never publish
  working notes, credentials, raw payloads or account URLs in test evidence.
- Exact minimum-host, physical-mobile, OS-sleep and live-workload acceptance require
  their own evidence. Never relabel a skipped/failed live attempt after a code fix.
- User guides: `docs/how_to_en.md`, `docs/how_to_ru.md`,
  `docs/kanban_en.md`, `docs/kanban_ru.md`. Describe current capabilities and limits,
  not version-by-version additions or historical release candidates.
- Deployment to existing dev/r-vision is standing-authorized only for verified
  artifacts and closed Obsidian. Full safeguards: [release workflow](references/release.md).
