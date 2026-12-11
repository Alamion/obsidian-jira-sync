# Release review: scanner inventory

Owner route: T050 (gate) → T053 (triage of the remaining warnings). This file records
the official-scanner inventory and every disposition; it is not a general changelog.

Subsequent correction verification: `specs/005-mapping-authoring/code-review.md`
records R1/R6 clean-checkout/schema fixes and the 2026-12-10 exact-candidate scan
(197/197 sources, 22/22 styles, 0 Error, 1276 warnings, 0 inconclusive). The inventory
below retains its original run identity; the new count is not a T053 disposition
or acceptance of the remaining warnings.

## Scanner identity

- Snapshot: `obsidianmd/obsidian-workflows@8167caed39664214d82c86fdfa32e06d8d55f61d`
  (`src/lint.ts`, investigated v1.2.3), MIT — config copy and pins in
  `tools/obsidian-review/UPSTREAM.md`.
- ESLint 9.37.0, eslint-plugin-obsidianmd 0.4.1, typescript-eslint 8.61.1,
  Stylelint 17.6.0, stylelint-no-unsupported-browser-features 8.1.1.
- Runner: `scripts/scanner-preflight.mjs` (`yarn scanner:preflight`), raw severity,
  full candidate coverage, errors/inconclusive/malformed/partial scans block.
- Adapter deviation: `eslint.config.js` is dropped from `allowDefaultProject` because
  this repo's `tsconfig.json` includes `**/*.js` and typescript-estree rejects the
  ambiguous double registration. No rule or severity changed.
- Run: 2026-12-09, Node 22.22.2, TypeScript 6.0.3, repo HEAD `dd23859` + working tree.
  Coverage: ESLint 197/197 candidate sources, Stylelint 22/22 stylesheets, 0
  inconclusive, 0 scan failures. Report: `tmp/obsidian-scanner-report.json`.

## Result

0 Error, 1380 warning, 0 inconclusive.

The gate blocks on Error or an inconclusive/failed/partial scan; warnings alone stay
advisory and visible in the uploaded report so T053 can
fix or take a maintainer-approved risk disposition per rule. Advisory-green is not
accepted as a release signal.

## Errors found and fixed in this slice (19)

| Rule                                 | Sites | Fix                                                                 |
| ------------------------------------ | ----- | ------------------------------------------------------------------- |
| `obsidianmd/no-static-styles-assignment` | 16 | hidden toggles instead of `display`, CSS classes (`is-hidden`, `jira-comment-textarea`, `jql-input-textarea`, `jira-editor-drag-lock`, `jira-kanban-editor-root`), collapsed-only `minHeight`, dropped redundant header color |
| `eslint-comments/require-description` | 2   | descriptions added to the two surviving directives                  |
| `eslint-execution-failure`            | 1   | adapter config ambiguity fixed (see above), not a source finding    |

The two directive descriptions and the new `src/styles/modals.css` owner are recorded
there so future edits keep the scanner green without suppressing rules.

## Warning inventory (T053 input)

| Rule                                              | Count |
| ------------------------------------------------- | ----- |
| `@typescript-eslint/no-unsafe-member-access`       | 360   |
| `obsidianmd/prefer-create-el`                      | 313   |
| `@typescript-eslint/no-unsafe-assignment`          | 189   |
| `@typescript-eslint/no-explicit-any`               | 117   |
| `@typescript-eslint/no-unsafe-call`                | 103   |
| `@typescript-eslint/no-unsafe-argument`            | 87    |
| `@typescript-eslint/no-unsafe-return`              | 45    |
| `obsidianmd/prefer-window-timers`                  | 30    |
| `obsidianmd/rule-custom-message`                   | 29    |
| `@typescript-eslint/no-unnecessary-type-assertion` | 25    |
| `@typescript-eslint/no-misused-promises`           | 14    |
| `obsidianmd/no-global-this`                        | 9     |
| `obsidianmd/no-nodejs-modules`                     | 8     |
| `@typescript-eslint/no-require-imports`            | 8     |
| `obsidianmd/no-tfile-tfolder-cast`                 | 7     |
| `@typescript-eslint/no-floating-promises`          | 6     |
| stylelint `selector-pseudo-class-disallowed-list`  | 6     |
| stylelint `declaration-no-important`               | 6     |
| others (≤3 each)                                   | ~25   |

Priority for T053 follows the task list: `automationStore.ts`, `getIssue.ts` (fixed
`.obsidian`), `translator.ts` (localStorage language), popout/global timers, async
callbacks and platform compatibility first; the type-safety noise is triaged by owner
module, not mass-refactored. Every disposition lands in this file with file/rule
evidence and either a fix or an explicit accepted reason/risk.

## T053 execution / reuse decision

Priority order approved: W10 configDir → W13 language → W08 popout/timers →
W12 async callbacks. Reuse `src/tools/filesUtils.ts` for segment-aware config
path exclusion; keep `readAutomationStore` structural so a relocated configDir
does not destroy or make saved rules uneditable. Enforce the live vault boundary
in modal/store mutations, runner dispatch and import materialization. Reuse
`translator.ts` with public `getLanguage` (since 1.8.7, below minimum 1.10.1).
UI timers belong to their element's owner window; session/plugin timers retain
their captured main window. Preserve existing deadline/disposal/correlation
contracts and async operation owners; do not introduce a second scheduler or
blanket `void` merely to silence promises.

Native evidence uses the existing CDP harness: extend its target selector with
an optional target ID for an actual owned Obsidian popout, not a second browser
runner. Host language is cached at startup: locale checks must reload the isolated
host after setting its preference; changing localStorage between modal opens no
longer proves locale coverage when the plugin correctly calls `getLanguage()`.

## W01–W21 disposition review

`Fixed` means the concrete defect was changed and checked, not that every
heuristic warning disappeared. **Maintainer acceptance, 2026-12-10:** all residual
risks described below are accepted, with bounded follow-up rather than mass
refactoring. “Proposed retain” in the original disposition rows is now accepted
under this decision. W17 is explicitly closed by preserving compatible manual
settings and deferring migration. T053 is closed for this inventory; future new
findings still require review. Acceptance is not proof of untested platforms.

| ID | Owner / scanner evidence | Disposition and residual risk |
| --- | --- | --- |
| W01 | `src/kanban/boardActivity.ts:publish`; `no-nodejs-modules` | **Proposed retain** desktop atomic temp/write/compare/rename through a constrained vault-relative path. Added explicit `Platform.isDesktopApp` before late Node loading. Mobile uses the Vault adapter; unit test proves no fs write even if a base-path capability exists. Replacing desktop atomic publication with ordinary adapter.write would weaken restart guarantees. |
| W02 | `src/api/nodeMutationRequest.ts`, `src/api/nodeMutationTransport.ts`, activity publisher; `no-nodejs-modules` | **Proposed retain** type-only `http` imports (erased from runtime), late desktop-guarded http/https capability loading and activity fs/path loading. There is no new unconditional runtime Node import. `check-version.js`, compiler and validator are Node tools, not plugin entry dependencies. Physical mobile remains unverified. |
| W03 | `check-version.js`, `src/localization/{compiler,validator}.js`; `no-require-imports` | **Proposed retain** standalone CommonJS Node tools; migrating module format does not improve mobile runtime, where these files are not loaded. Runtime late-require guards remain with their current owners. |
| W04 | `check-version.js`; `no-empty` | **Fixed**: Git failure while reading the staged manifest diff now exits 1 instead of silently passing. `tests/e2e/version-gate.test.mjs` verifies negative/success fixtures without changing a real index or committing. Both CI workflows run it. Version-bump policy itself is unchanged. |
| W05 | compiler/validator, `src/tools/debugLogging.ts`; console recommendations | **Proposed retain** build CLI progress and development-only debug diagnostics. Production bundle folds the debug flag off. This is not a blanket privacy approval for all existing command error logs: their messages can still contain note/Jira data and must be redacted before sharing. New async rejection feedback does not log raw failures. |
| W06 | `esbuild.config.mjs`, compiler/validator, `FetchIssueComponent.ts`, legacy test component | **Proposed retain** `builtin-modules`/`fs-extra` as build tooling and the existing narrow lodash/debounce imports. No new runtime dependency or graph refresh. Native debounce replacement/legacy retirement should not be mixed into this warning pass. Audit evidence is separate from semantic dependency review. |
| W07 | API/settings/mapping/tool owners; `no-explicit-any`, `no-unsafe-*` | **Proposed bounded follow-up / needs acceptance**. These dominate the inventory; they are not all proven harmless. Existing typed scope/lease/persistence boundaries and affected owner tests were retained. No automated cast insertion, rule suppression or wholesale rewrite; review API payload and persisted-settings typing by owner if this residual risk is not accepted. |
| W08 | authoring client/modal/rows/sample, board rendering/activity, Node transport/tools; `prefer-window-timers`, `no-global-this` | **Fixed UI timer sites**: explicit captured owner-window deadlines and frames, same-owner cancellation, popout focus checks. Remaining unqualified timers are Node-only deadlines/CLI watchers, not DOM scheduling. `globalThis.crypto` is capability data; symbol writer registries coordinate same-realm persistence, not UI. Replacing them with changing activeWindow would split lock ownership. `settings/default.ts` warning is the persisted property named `global`, not use of a global object. **Proposed retain** these non-UI cases; full popout interaction coverage is not claimed. |
| W09 | UI components/renderers; `prefer-create-el` | **Proposed retain** ordinary DOM construction rather than mass-converting hundreds of nodes. Owner-window rendering/focus was fixed where relevant. A real popout render check is not proof every legacy gesture/modal is correct; further UI changes still require their own native checks. |
| W10 | `filesUtils.ts`, automation modal/store/runner, `getIssue.ts`, `folderIssueImport.ts` | **Fixed**: actual `Vault.configDir`, case-conservative segment boundaries, root enumeration excludes config children, dispatch/materialization revalidate the live directory. Structural store decoding deliberately does not treat a relocated config path as corrupt data; saved rules remain removable. Similar prefixes and same-named nested ordinary folders are not mistaken for the config root. No `.obsidian` assumption remains in these runtime guards. |
| W11 | `kanbanRuntime.ts`, `pendingSyncStore.ts`; `no-tfile-tfolder-cast`, unnecessary assertions | **Fixed seven TFile casts** with `instanceof TFile`, including folder events. **Proposed retain / further typing review** for the separate general assertion inventory; no claim that every asserted external shape has been audited. |
| W12 | commands, presets/general settings, Fetch issue, preview worker/legacy tests, Timekeep initialization; floating/misused promises | **Fixed reported sites**: synchronous selection callbacks no longer return accidental promises; operations with async work have explicit rejection handlers or retain an existing operation-owned catch. Worklog submit and JQL preset failure have behavioral unit coverage; native preset rejection shows Notice. Worker completion/rejection is explicit. No fake `.catch(() => {})` was added to hide save failures. |
| W13 | `translator.ts`, `BoardActivityModal.ts`, `cardRenderer.ts`; `prefer-get-language` | **Fixed** all runtime language reads to public getLanguage (since 1.8.7, below minimum 1.10.1). Unknown plugin locale falls back to English; date formatting still follows host language. Legacy array translations for Worklog months remain intact. Native locale fixtures now reload the throwaway host before checks. |
| W14 | existing documented ESLint directives; `require-description` | **Fixed by prior T050**; no missing-description Error in the current gate. No new suppression added here. |
| W15 | `StatusRefreshModal.ts`; `unbound-method` | **Fixed**: JQL import callback is bound to its captured additions owner, preserving this if the supplied callback is a method. |
| W16 | authored CSS / runtime dynamic styles; `no-static-styles-assignment` | **Fixed by prior T050**. Static values live in CSS; actual runtime geometry/user color/CSS-variable updates remain dynamic. No new styling system or appearance change in this slice. |
| W17 | `JiraSettingTab.ts`, public PluginSettingTab API | **Accepted by maintainer, 2026-12-10**: retain the current manual/native settings renderer on 1.10.1+; missing modern settings-search metadata is accepted and migration deferred. getSettingDefinitions is a newer API (1.13+); a nonempty definitions tree replaces the manual display path. Future migration must preserve custom controls and older-host compatibility, not silently raise minimum host. |
| W18 | `convertFunctionString.ts`, `mappingSource.ts`, preview guest; `no-new-func` | **Retained existing approved contract**: saved custom JS is trusted production code, not sandboxed. Save compiles without testing the body; automatic preview uses the disposable budgeted QuickJS Worker, with no host fallback. Do not remove trusted JS or label it safe because a deny-list exists. |
| W19 | `mapping-editor.css:165`, `kanban/dialogs.css:77`; `plugin/no-unsupported-browser-features` | **Proposed retain**: both “multicolumn” warnings refer to `column-gap` on explicitly `display:grid` rows, not a CSS multicolumn layout. The gap is visible in native screenshots. No CSS replacement just to hide a feature-classification warning. This does not certify minimum/mobile CSS targets; T064 remains the platform gate. |
| W20 | `markers.css`, `motion.css`, `kanban/{controls,dialogs}.css`; six `declaration-no-important` findings | **Proposed retain** narrow marker-padding override, reduced-motion accessibility override (three declarations), and plugin-scoped [hidden] enforcement. Removing them mechanically would re-expose hidden controls or let theme motion win. No global catch-all important rule was introduced. |
| W21 | `markers.css`, `kanban/{creation,dialogs}.css`, non-runtime `docs/prototypes/kanban-v2/prototype.css`; six `:has` findings | **Proposed retain** five runtime selectors anchored to plugin-owned marker/modal/form classes, mostly direct-child checks; the sixth is non-shipped prototype CSS. No body/root `:has` invalidation. Unsupported engines can lose cosmetic row compaction/marker padding; exact minimum/mobile acceptance remains unverified, not inferred from desktop. |

### Remaining inventory after priority corrections

Latest full scan: **197/197 sources, 22/22 styles, 0 Error, 1216 warnings,
0 inconclusive**, `tmp/005-t053-scanner-final2.log` and
`tmp/obsidian-scanner-report.json`. No rules/severities/coverage were weakened.
The decrease from the R1–R6 snapshot (1276) is not automatic approval of the rest.

- Reported `no-floating-promises`, `no-misused-promises`, `unbound-method`,
  `no-tfile-tfolder-cast`, `prefer-get-language`, `no-empty`: no remaining findings.
- The ten remaining timer findings are Node transport (2) and Node locale
  compiler/validator watchers (8). No browser/UI timer finding remains.
- Type warnings: unsafe member 315, assignment 169, call 88, argument 66, return
  39, explicit-any 116, unnecessary assertions 26. These need acceptance or
  owner-bounded follow-up, not a fabricated all-sites safety claim.
- DOM helpers 313; console/Function custom-message 29; Node imports 8, require 8,
  global-this 8; CSS :has 6, important 6, grid-gap feature warnings 2.
- Modern settings definitions: 1. Deprecated APIs: 2 (`noteActions.setWarning`,
  `TimekeepSettingsComponent.setDynamicTooltip`), retained pending supported-host
  compatibility review; unused validator locals: 2 (non-runtime recommendation).
  Function/no-implied-eval: 2, the approved trusted-mapping contract, not preview.
- Verified production bundle has none of `[DEBUG]`, `[DEBUG WARNING]`,
  `[DEBUG ERROR]`; this does not certify arbitrary command error messages.

### Native verification pitfalls found in this pass

- The first authoring attempt failed because its English-only provenance assertion
  ran against a real Russian host locale. Fixed the fixture, not the public API:
  isolated host reload plus actual translated-label assertion, one locale per run.
- The native opener capture originally blocked Obsidian's own about:blank popout
  bootstrap. Only an explicit short-lived test opt-in delegates that exact URL;
  HTTP/file opens remain captured. A Node contract proves this restriction.
- A Bases element can be adopted after its view constructor: caching the window
  there was insufficient. Resolve current document for every scheduled frame,
  retain that window for cancellation; progressive columns also transfer a pending
  frame and resize subscription. Real popout and iframe-adoption unit regressions
  cover the owner transition.
- The older-host JQL keyboard fixture focused the focusable `<label>` wrapper,
  not its native checkbox input. The fixture now targets the input when present,
  asserts actual focus, and sends a physical Space character; both enabled/disabled
  assertions remain. Failed attempts are not counted as acceptance.

## Final T053 evidence / maintainer review point

Priority corrections and warning dispositions are verified; **T053 is closed**
following the maintainer's explicit acceptance of residual risks on 2026-12-10.

- Full unit suite: **1507/1507**, 123 files,
  `tmp/005-t053-unit-final3.log`. Adoption/cancellation regressions separately
  rerun: 16/16. Node provenance/CDP/scanner/version contracts: **18/18**.
- Build/types: `tmp/005-t053-build4.log`; lint: 0 errors / 118 advisory warnings,
  `tmp/005-t053-lint-final2.log`. Locale validation and audit pass
  (`tmp/005-t053-locales.log`, `tmp/005-t053-audit.log`).
  `git diff --check` passes. Scanner coverage/counts are recorded above.
- Native authoring EN, actual 1.15.1: **80/80** including platform checks,
  `tmp/005-t053-final-en2/e2e-report.json`.
- Native authoring RU, actual 1.12.7: **76/76**,
  `tmp/005-t053-final-ru112/e2e-report.json`.
- Native folder checkbox physical Space/disabled behavior, 1.12.7: **5/5**,
  `tmp/005-t053-final-folder112-fixed/e2e-report.json`. The subsequent filename-only
  correction uses the actual locale in the final screenshot name; it does not
  change the tested interaction.
- Final standalone popout/preset rejection run, 1.15.1: **4/4**,
  `tmp/005-t053-final-platform-visual/e2e-report.json`. Personally inspected
  `platform-preset-save-failure.png`: native Notice is fully on-screen, readable,
  not appended to the modal. Also inspected the real popout board: cards and
  columns render, intended horizontal/vertical scroll remains available.
- Personally inspected final EN/RU normal light/dark and narrow light/dark
  authoring screenshots in the two authoring directories, plus folder/schedule
  normal/narrow screenshots. Save/Close remain reachable, long content wraps,
  narrow content scrolls inside the modal. This is affected-flow acceptance on
  Linux/Electron 39.8.3, not complete popout, minimum-host or physical-mobile proof.

All four final native vault copies match the root runtime bytes:

| Artifact | SHA-256 |
| --- | --- |
| `main.js` | `d42ec391f2150343a75550e03b6a5d4b7ed0bc15522a62c5804c5ced551574ab` |
| `manifest.json` | `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245` |
| `styles.css` | `a0b5008f81356d3195f01bf965bb6d319b833041bd756dacf1712d5624b0ac71` |

These are local tested artifacts, not a refreshed clean-export/CI/release identity.
The R1–R6 111-path inventory and runtime hashes predate T053 and must not be used
as the current candidate. Before any authorized commit, refresh explicit selection
(excluding the preserved user edit `specs/001-kanban-board/spec.md`) and resolve the
unchanged manifest-version gate; do not bypass it.

W17 decision accepted by maintainer on 2026-12-10: keep the compatible manual
settings UI and defer settings-search migration. The subsequent maintainer message
accepts all other residual risks described in this review and requests release-gap
assessment. Next action is the remaining release scope below, not W17 migration.
No commit/push/tag/publication, live Jira, working-vault update or app restart was
performed in this pass.

## Remaining work before release — assessed 2026-12-10

The approved release scope remains all US1–US7. Closing T053 does not reduce it.
This is a bounded current-source check against convergence tasks, not another full
feature acceptance run.

| Area | Remaining work / current evidence | Tasks |
| --- | --- | --- |
| Builtin catalog | Implemented and accepted by maintainer after dev review on 2026-12-10: frozen authored records, inventory/editor entry, readonly browsing, selective copy/rename, confirmed replacement and explicit record Save. Native evidence/checkpoint is in `tasks.md`. | T057 closed |
| JSON inspection | Shared readonly CM6 inspector in Fetch issue and authoring, icon controls and expanded same-view window are implemented and accepted by maintainer after dev review. Engineering/visual evidence and acceptance are in the T058 checkpoint in `tasks.md`. | T058 closed |
| Timekeep | Tooltip-only refinement and tolerant history/new timer scenario accepted by maintainer. Strict copy guards preserved. Exact Timekeep + JQL-tested payload installed in dev; payload identity and regression matrix: `tasks.md`, `acceptance.md`. | T059 closed |
| Authoring polish/parity | T062 partial-index advisory accepted. Maintainer confirmed T063: old reset/defaults/validation controls are superseded by accepted per-record editing and selective builtin copy. Preserve the inert persisted flag, do not restore whole-list Apply/Reset or host-evaluated Test. | T062/T063 closed |
| Lifecycle / scale | Desktop T060/T061 accepted. Listed Android engineering scenarios, including EN/RU/orientation/scale, board-local layout, 100 disabled rules, native Timekeep and actual cold startup/readback, are verified in `phone-final.md`. Earlier human mobile-layout/keyboard approvals retained; final screenshot-found short-dialog/focus fixes verified. Large Copy remains a failed assertion with an explicitly accepted platform limitation, not a fully green inspection suite. Desktop human clarity/speed is explicitly accepted: ~30–60s familiar use, acceptable 4–5min first-time learning; this is a maintainer timing disposition, not three measured ≤180s runs. Exact technical timings, minimum-host/other-platform and feature-wide final gates remain. | T061 accepted; phone engineering pass and desktop human review complete; T064 partial |
| Delivery verifier | Bounded read-only status/exact-version verification with positive/negative fixtures. Neither `scripts/verify-obsidian-delivery.mjs` nor `tests/e2e/obsidian-delivery.test.mjs` exists. Actual delivery readback is post-publication, not a local pre-release pass. | T051 / T029; T030 conditional |
| Documentation / acceptance | Reconcile historical stale checkpoints (including `acceptance.md`), current EN/RU guides and skills; preserve accepted scenario and record missing timings/platform limits honestly. Accepted warning risk does not convert unavailable minimum-host/mobile checks into passes. | T065, T047–T049, T064 |
| Exact release candidate | Choose version, refresh explicit inventory excluding user work, clean export/build and artifact identity, run final required suite/native checks, then authorized Git/CI/draft hash comparison. Existing version gate still needs a version decision. | T049 / release workflow |

Suggested implementation order: T057 → T058 + T061 → T059 → authoring parity/
lifecycle (remaining T056, T060, T062–T063) → T051 → docs/full acceptance/clean
candidate. Each substantial user flow keeps its native review point. The verifier
can be built earlier; it does not depend on catalog/inspector code.

No new implementation, version bump or publication is authorized merely by this
assessment. Publication and external delivery actions retain their separate consent.
