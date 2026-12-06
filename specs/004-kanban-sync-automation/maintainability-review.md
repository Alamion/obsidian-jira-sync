# Pre-commit maintainability pass — 2026-12-06

## Scope and evidence

Review current tracked changes against published tag **1.8.0**, plus all untracked
product/test additions for 004/006. Preserve user-owned 003/005 and the unrelated
001 spec edits; no staging, commit, remote writes or working Jira operations.
This additional pass supersedes the previous candidate. Its refreshed verification
and artifact provenance are complete below.

Inspected owners/callers: lifecycle/settings queue, API auth/dispatch guards,
mapper/projection/receipt, import lease/materializer/adapters, scheduler/store/
calendar/runner, refresh preferences and JQL editor/discovery, native UI owners,
source-layout regressions and project skills. The existing two local skills are
canonical under `.opencode/skills/`; no competing skill or new dependency is needed.

## Reuse decisions before code edits

1. **Separate JQL data from execution.** `automationStore.ts` and
   `refreshPreferences.ts` need schema validation, not `api/issues.ts`.
   Move existing unchanged row/draft types, bounds and validator to
   `src/sync/jqlAdditionConfig.ts`. Keep capture/discovery in `jqlAddition.ts`,
   update callers directly, and remove its board-specific default result type.
2. **Remove mapper → evidence publisher dependency.** Currently
   `mapObsidianJiraFields.ts` imports contract calculation from `pullEvidence.ts`,
   which imports mapping helpers back from the mapper. Put the existing mapping
   selection/fingerprint and pull-contract calculations in
   `src/tools/mappingContract.ts`; keep receipt publication in `pullEvidence.ts`.
   Preserve existing public helper imports with re-exports rather than spreading
   a caller migration through unrelated code. Do not change serialized inputs,
   hash versions, ownership reads or the ordinary writer lifecycle.
   This removes the direct new layering cycle, not every historical transitive
   ownership/recovery cycle in the project.
3. **Retire obsolete preference writers.** Repository search finds
   `preferredChangedRefresh` / `rememberChangedRefresh` used only in their tests.
   Remove these exports and exercise persistence through actual table APIs.
   Retain old vault-wide payload as a read-only compatibility fallback.
4. **Make guidance usable.** Shorten `jira-sync/SKILL.md` into current routing,
   owners and invariants; move durable detailed workflows to focused references
   inside the same skill. Keep historical evidence in existing test/spec records.
   Correct the pending T045 statement in ordinary-sync guidance. Preserve special
   cache/binding/receipt/host/deployment pitfalls and link their canonical owners.
5. **Use one folder-rule modal opening path.** `AutomationSettingsComponent`
   duplicates modal construction/cleanup in Add and its existing `openEditor`
   callback. Have the Add button call that same captured-owner callback; retain
   native button markup, labels, placement and layout unchanged.

## Deliberate non-changes

- One settings queue, one issue coordinator and one scheduler; no generic store,
  event bus, service container, new dependency or blanket exception wrapper.
- Board import and background import retain different intent/permission/result
  adapters over the same lease/materializer. Their small readback checks are not
  interchangeable: background includes journal/editor guards; board includes saved
  origin/binding. Do not consolidate them into a boolean-heavy mega-importer.
- Keep native controls/Notice/style owners and the accepted UI unchanged.
- Do not reorganize all existing large Kanban/UI files during release preparation.
  Future extraction should follow a real changed responsibility, not file length.

## Verification plan / checkpoint

- Targeted contract/config/preference, receipt/import/pull and source-boundary tests.
- Full offline, typecheck, lint, build, locales, Node provenance/CDP checks.
- Actual-host affected native JQL/manual/folder/import/pull verification; reuse
  unchanged visual evidence only when there is no UI edit.
- Refresh the 1.9.0 clean-source candidate, checksums and release readiness; preserve
  the previous preflight evidence as history, never overwrite its claims.
- Reconcile skills and this review with actual changes/checks before completion.

## Review results so far

| Area                            | Finding / decision                                                                                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lifecycle, transport, scheduler | Existing registered cleanup, scoped dispatch guards, single queue/coordinator and durable claim patterns are retained. No parallel runtime/framework introduced.                                            |
| Mapping/receipt dependency      | Fixed the direct projector/publisher back-reference by giving contract calculations one owner. Existing helper imports re-export that implementation.                                                       |
| JQL configuration dependency    | Fixed store/preference coupling to execution; persisted validation is standalone and discovery is generic over import result.                                                                               |
| Refresh preference API          | Removed two test-only obsolete production exports; compatibility behavior is tested through actual table APIs, including read-only legacy fallback and save failures.                                       |
| Folder settings UI              | Add/Edit now reuse the same modal opening/cleanup callback; removed the resulting write-only container field. Markup, labels and CSS are unchanged.                                                         |
| Import adapters                 | Shared lease/materializer/evidence owners are reused. Keep caller-specific policy/result adapters instead of a mode-flag abstraction.                                                                       |
| Code/style/localization         | No new formatting convention, CSS framework, notification system, dependency or runtime setting/schema was added. Existing legacy broad types are not a reason for a release-wide rewrite.                  |
| Skills                          | Main entry reduced **316 → 141 lines**, with current architecture/development/release references, explicit owner/caller/check routing and historical-status notices. Cache and baseline pitfalls preserved. |

- Targeted tests: **73/73**. Full working-tree suite:
  **1414/1414 (115 files)**, `tmp/release-1.9.0-maintenance/tests.log`.
- The implementations of six moved functions exactly match the pre-review
  candidate after TypeScript AST normalization (including contract order/version
  and hash algorithm). Proof:
  `tmp/release-1.9.0-maintenance/moved-contract-equivalence.json`.
- New regressions enforce JQL config isolation, projector/receipt ownership,
  malformed/bounded drafts and the table compatibility fallback.
- Skill frontmatter, 14 relative links/anchors and 107 explicit current owner
  paths resolve; evidence: `tmp/release-1.9.0-maintenance/skill-guidance-check.json`.
- Maintainer follow-up: added a focused current `kanban-architecture.md` within
  the existing skill (host → Base/model/surface → persistence/actions → manual
  refresh/JQL), plus an explicit current scheduled-refresh/JQL sequence at the
  top of `automation.md`. These are implementation guides, not another historical
  checkpoint or a separate feature skill.
- Build/typecheck/lint/locales/Node/audit pass. Clean-source preflight also passes.

## Final result

**Ready for the next explicitly authorized release step.** The bounded fixes above
are complete; no further release-blocking practice/ownership findings remain in
this reviewed scope. This is not a claim that every historical dependency cycle
or large UI module has been eliminated.

- Clean-copy checks: **1414/1414 tests, 115 files**, Node regressions **3/3**,
  production build/typecheck/locales, lint **0 errors / 121 existing warnings** and
  audit **zero vulnerabilities**. Logs:
  `tmp/release-1.9.0-maintenance/clean-*.log` and `clean-audit.jsonl` there.
- Fresh full native matrix on the exact new **plugin 1.9.0** payload:
  **53/53 suites, 573/573 assertions per actual 1.15.1/Minimal and 1.10.3/default**.
  Reports: `tmp/release-1.9.0-maintenance/native-all-1151-01/e2e-report.json`
  and `tmp/release-1.9.0-maintenance/native-all-real-1103-01/e2e-report.json`.
- Personally inspected fresh normal EN/dark and narrow RU/light folder-rule
  editor captures on both hosts, modern narrow schedule scrolling/footer, and
  manual JQL-created results on both hosts after the last callback refactor.
  Markup/styles/labels remain unchanged; full native flows also cover rule
  Add/Cancel/Apply/Edit, native keyboard toggle, physical restart and real
  minute-boundary creation/repeat/429 history.
- Root build = clean build = all **106 native suite copies** for main/CSS/manifest.
  New `main.js` hash:
  `86086f1fb9bd0479e41e61b595a6d4b26654e19f2ac0fea98cbe285425ea1b9f`.
  CSS/manifest match the prior 1.9.0 candidate. Current payload/proof/checksums:
  `tmp/release-1.9.0-maintenance/artifacts/`,
  `tmp/release-1.9.0-maintenance/runtime-manifest.json`,
  `tmp/release-1.9.0-maintenance/SHA256SUMS`.
- Obsidian subsequently closed. Under standing authorization installed only the
  differing **main.js and manifest.json** into dev/r-vision; CSS already matched.
  Other **305 / 1038 files** byte-identical, including notes, settings and prior
  automation history. Private backups retained; no app launch/live Jira operation.
  Record: `tmp/release-1.9.0-maintenance/installation-20261206T151000Z/installation.json`.

**Checkpoint:** review/implementation/checks/current skills/candidate installation
are complete. The previous `tmp/release-1.9.0/` payload remains historical; use the
maintenance payload above. No staging, commit, merge, remote write, tag or
publication was performed. Next action requires maintainer authorization for the
desired Git/publication range. Exact minimum host/mobile/OS-sleep/live-server
limitations remain unchanged.
