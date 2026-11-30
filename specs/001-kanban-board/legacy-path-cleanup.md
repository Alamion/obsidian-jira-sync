# Old-path retirement / ownership pass — 2026-11-29

The maintainer explicitly requested a separate pass over every remaining old path.
This corrects the previous hardening report's overly broad cleanup-complete claim.
Keep accepted behavior, user settings/data, V1 read/recovery, uncertain journals and
the user-owned scheduled-refresh concept. No publication or Git remote writes.

## Verified reuse map and decisions

| Path / family                                                         | Evidence / caller                                                                                                                                     | Decision                                                                                                                                                     |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/spike/kanbanSpike.ts`                                            | Absent from `src/main.ts` bundle; only obsolete unit mock remains                                                                                     | Remove implementation + mock, not production V1 view                                                                                                         |
| `tests/e2e/run-spike.sh`, `tests/e2e/cdp-spike.mjs`, `test:e2e:spike` | Replaced by board runner; old T103/T104 retirement was never completed                                                                                | Remove; preserve shared CDP/trust helpers                                                                                                                    |
| `tests/e2e/fixtures/spike-cards/`                                     | `tests/e2e/fixtures/board/generate.mjs` still reads all seven notes                                                                                   | Move to `tests/e2e/fixtures/board/hierarchy/`; keep equivalent fixture content/coverage                                                                      |
| `tests/e2e/fixtures/spike-kanban.base`                                | Spike runner only                                                                                                                                     | Remove                                                                                                                                                       |
| `src/kanban/config/migrateBoard.ts`                                   | No runtime caller; cancelled migration; tests exercise unreachable writer                                                                             | Remove cancelled writer/tests; inspect its helpers separately                                                                                                |
| `src/interfaces/*.ts`                                                 | Absent from JS graph because type-only, not dead                                                                                                      | Keep                                                                                                                                                         |
| V1 view/config/status/recovery paths                                  | Reachable from `src/main.ts` and current native suites                                                                                                | Keep with explicit compatibility rationale                                                                                                                   |
| `src/tools/migrateSettings.ts`                                        | Reachable startup connection normalization                                                                                                            | Keep, unrelated to cancelled board migration                                                                                                                 |
| `src/styles/legacy.css`                                               | Mixed settings/mappings/JSON/report/JQL/markers/board rules                                                                                           | Replace with component-owned CSS modules, not a renamed monolith                                                                                             |
| `src/styles/kanban/presentation.css`                                  | Mixed board/cards/timers/settings/editors/dialogs/drag                                                                                                | Split by current owner; preserve cascade, shared declarations have one owner                                                                                 |
| `src/styles/accessibility.css`                                        | Overrides unrelated component owners                                                                                                                  | Move component-specific rules to their owner; retain a focused motion policy                                                                                 |
| `docs/prototypes/kanban-v2/` + prototype checks                       | Approved/pinned reference, not product code                                                                                                           | Retain approved reference, clearly separate from runtime                                                                                                     |
| `docs/research/` + historical specs                                   | Evidence, not production implementation                                                                                                               | Keep historical evidence; mark retired commands/paths rather than pretend runnable                                                                           |
| Ignored `src/**/*.js` (151)                                           | 2026-11-26 TypeScript CJS emits beside source; all TS twins except retired styles                                                                     | Archive exact artifacts, remove stale emits; add a non-emitting TS config guard                                                                              |
| Design probes / runner placeholders                                   | Only approved prototype is still a reference; native probe superseded, timekeep/preview probes absent, default runner names non-existent us4/us5/us6  | Retire temporary/phantom routes; retain explicit prototype review and actual compatibility/V2 suites                                                         |
| Package ownership / sample metadata                                   | `chokidar` + `fs-extra` used by localization compiler only; `lodash` contributes to shipped graph; package still calls itself a sample                | Reclassify existing dependencies without version changes; replace stale template metadata                                                                    |
| Marker legacy endings                                                 | `src/tools/sectionTools.ts` reads existing note markers                                                                                               | Keep compatibility; remove obsolete time-based deletion TODO, not supported note syntax                                                                      |
| Zero-byte bundle inputs                                               | API/modal/command `index.ts` are reachable re-export/registration barrels                                                                             | Keep; zero byte contribution does not make a public import owner dead                                                                                        |
| Native `all` shared vault/profile                                     | Real all run leaks onboarding accounts, pending state, files and locale between scenarios; 22 failures include missing fixture account/file conflicts | Reuse `run-board.sh` per suite with fresh vault/profile, aggregate every result; do not discard suites or waive failures                                     |
| Diagnostic scope explanation                                          | EN/RU copy still pointed to the retired above-board notice stream                                                                                     | Point to the existing Activity history owner; preserve all recovery evidence                                                                                 |
| V1 native groupOrder barrier                                          | 1.15.1 native grouping moved to `config.groupOrder` / `setGroupOrder`; generic `get` reads plugin data and silently misses native source exclusions   | Extend existing `resetLegacyGroupOrder` for both APIs; retain strict full-source conservation and fresh-generation barrier                                   |
| CDP async wait predicate                                              | `Boolean(Promise)` incorrectly passed async false before CDP could await it; exposed by persisted groupOrder check                                    | Coerce the awaited Runtime.evaluate result, not its expression; rerun native acceptance with real async waits                                                |
| Native diagnostic filter DOM                                          | 1.15.1 creates a separate `aria-hidden` measuring select with one option; broad test selectors counted it as user data                                | Scope assertions to the accessible control. Product workaround was rejected/reverted after inspecting native implementation; no duplicate real option exists |

Discovery evidence: `tmp/legacy-path-cleanup-20261129/inventory.json`.
The complete JS bundle graph has only two non-type unreachable TS modules:
the spike and cancelled migration. Further helper/export/CSS/script checks continue.
Do not equate a text search or omitted type declaration with a deletion proof.

## Tasks

- [x] R01 Retire spike implementation/runner/command; move reused fixtures.
- [x] R02 Retire cancelled migration writers and orphan helpers; preserve saved data.
- [x] R03 Remove backed-up ignored TS emits and prevent repeat emissions.
- [x] R04 Split CSS by verified owners; remove demonstrably dead rules/overrides.
- [x] R05 Review remaining old helpers/scripts/probes/docs, record each disposition.
- [x] R06 Build/full tests/locales/lint, source/layout guards and fresh native visuals.
- [x] R07 Reconcile skills/docs, stage exact artifact evidence and safely update
      closed dev/r-vision if artifacts change. Report retained paths and limitations.

## Checkpoint

R01–R07 are accepted, including closed-vault installation.
`src/styles/README.md` maps 19 component owners. Legacy/presentation/accessibility
monoliths are gone. JSON keeps only actual registered tokens; removed absent template,
old table/wizard, test-header/button, JQL total-icon, layout palette/keyboard and
local-grip rules. Native/generated classes have explicit provenance, not guessed
deletion. Duplicate board/card/JQL/activity rules are consolidated; generic shared
editor grip belongs to drag, hidden/focus policy to controls.

No retained selector/property values changed in the final canonical comparison;
scope/dead-rule removal and module ordering additionally require real-host checks.
`css-stage/decisions.json` and `css-final-comparison.json` retain the rule/source map.
Final stylesheet: 55022 bytes / 8906 gzip versus 61242 / 9686 before this pass.
359 old declaration keys were removed and 238 scoped/owned keys added; zero retained
selector/context/property winners changed. This is not a substitute for visual checks.

Removed writer `migrateBoard.ts`, `mayUseLegacyInference` / `confirmLegacyBindings`,
backup reader/digest/types and their dead-feature tests. Saved `kanbanViewBackups`
remains opaque and is preserved by actual load/save regression checks; new defaults
no longer seed it. V1 decoder, operational adapter, view, old note marker endings,
pending/recovery and settings connection migration remain live and tested.

151 ignored CJS TS emits were archived to `ignored-emits.tar.gz` with exact hashes,
then removed (including orphan `cardLayoutStyles.js`). `noEmit` and source-layout/
reachability tests prevent masked TS removal. Type-only modules and reachable barrels
remain explicitly exempt from "zero JS bytes means dead" reasoning.

Native probe code is retired; approved prototype reference/harness remains separate.
Default/all no longer lists missing us4/us5/us6 planning placeholders, and no missing
Timekeep/preview probe is advertised. Existing dependency versions are unchanged;
tool-only chokidar/fs-extra move to dev, bundled lodash to dependencies; sample
package metadata is corrected.

Current candidate: full unit suite 1060/1060 across 86 files; build/lint/locales,
fixture self-check and separate `node --test tests/e2e/cdp-client.test.mjs` pass.
The CDP regression covers async false/rejected predicates, delayed true and circular
truthy values (coerce after await inside the renderer, before serialization).
Snapshot `final-source.tar.gz` rebuilds all three artifacts byte-for-byte;
`final-manifest.json` / `final-reproduction-result.json` record exact hashes.
The exploratory diagnostic sentinel was rejected/reverted: modern Obsidian owns a
separate hidden measuring select, not a duplicate option in the user control.
Final main SHA-256: `0d028bb6089267e7444e10dc359486dfaa1f8e948a49834f3b13498dcb651cd1`;
CSS: `0778c88dfc95c0c607977076c747200c585acf87bc45d1b70266c87992881cc6`.

Earlier native runs are diagnostic evidence, not final acceptance: original shared
`modern-all` failed 22 cases; `modern-isolated-all` passed 31/42 suites before final
harness/native API corrections. Subsequent targeted rechecks verify the modern V1
groupOrder fix (19/19), ordinary local uncertainty/recovery (9/9), ownership (8/8)
and Jira creation (9/9). Minimum checks passed V1 (19), diagnostics EN/RU (6),
layout (9), view config (13), appearance (5), global defaults (7) and creation (9).
The shared async wait bug warranted fresh full runs. Final full-matrix evidence
plus affected rechecks now covers 42/42 suites and 483/483 assertions per host:
`native-acceptance.json`. It lists every selected run and its actual artifact hash;
original failed reports are retained. Current full unit suite remains 1060 passing.

Retained assertions were adapted, not waived: malformed config preserves the entire
snapshot and exact opaque bytes while removing stale V1 cards; large boards conserve
the full source while rendering bounded prefixes (zero when all rails are closed).
Formula checks expand only after explicit Apply. Native grouping uses the observed
separate Group control on 1.15.1 and Sort grouping on 1.10.3. Source-generation
inspector dismissal now changes the actual native filter, not a no-op update call.
Transient result checks use Notices; unresolved local read failures remain inline.
Collapsed-rail drops are now supported and must preserve collapse/notes/Jira silence.
Fractional host zoom permits at most 1px geometry rounding, not clipped controls;
the explicit native minimum target remains 44 CSS px. Fresh fixture indexing is
awaited before query assertions, not confused with a plugin operation deadline.

Personally inspected post-split minimum-host screenshots: settings/mappings narrow,
JSON dark, standalone worklog and JQL light, six collapsed board-settings sections,
editor drag insertion gap, RU narrow/light two-board Timekeep, local creation and
narrow/light diagnostics. No new wrapping/overlap/layout regression seen in these.
Visual review caught stale diagnostic scope text pointing above the board; EN/RU
source now points to existing Activity history. Fresh EN/RU narrow/light copy was
inspected in `minimum-diagnostics-copy-final`. Final product (no sentinel workaround)
was personally inspected in `modern-accept-v2-diagnostics`, `minimum-accept-v2-diagnostics`,
`modern-accept-v2-preview-diagnostics` (420px dark/short) and
`modern-accept-v2-us6` (colored collapsed rails).

Installed exact verified `main.js` and `styles.css` into closed dev/r-vision after
layout checks and private backups. All 155/1037 other vault files remain byte-identical;
notes, settings, bindings, journals and neighboring plugins were not changed.
Record/backups: `tmp/legacy-path-cleanup-20261129/installation.json`.
No working-app restart, live Jira, publication, commit or remote write.
Acceptance report: `docs/testing/legacy-path-cleanup-20261129.md`.
The user can now open either vault to use the cleaned candidate; no cleanup task
remains. Release-only limits (exact 1.10.1, physical mobile/live Jira) remain explicit.
