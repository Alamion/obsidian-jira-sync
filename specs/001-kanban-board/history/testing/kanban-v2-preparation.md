# Kanban V2 preparation evidence — 2026-11-12

## Result and boundary

T001–T007 are complete. T008 (Timekeep), T009 (preview isolation) and T010 (maintainer G1 approval) remain unchecked. No V2 product implementation, working-vault deployment, commit or release occurred. The original dirty product sources were not edited in this phase; baseline comparison lists only preparation artifacts and test harness changes. Protected bundle/configuration hashes and HEAD remain unchanged.

The interactive UX prototype and the dedicated live V1 sandbox are intentionally separate. See `docs/prototypes/kanban-v2/review.md`. The static prototype has no mutation API. Live issue provisioning is not a claim of V2 synchronization acceptance.

## Commands and results

| Command                                                                                                                   | Result                                                                            |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `node scripts/kanban-v2-baseline.mjs capture`                                                                             | Exclusive private hash/dirty capture, before fixture/harness edits                |
| `RUN_INTEGRATION_TESTS=false yarn test tests/__tests__/kanban/v2Fixtures.test.ts`                                         | Initial red: 2 failures (missing new generator API/data); later green             |
| `RUN_INTEGRATION_TESTS=false yarn test tests/__tests__/kanban/v2Fixtures.test.ts tests/__tests__/kanban/fakeJira.test.ts` | Initial V2 workflow assertion red; after scoped profile implementation 8/8 passed |
| `RUN_INTEGRATION_TESTS=false yarn test`                                                                                   | 337/337 passed, 28 files; existing isolated TLS-test warning is expected          |
| `yarn tsc --noEmit -p .`                                                                                                  | Passed                                                                            |
| `bash -n tests/e2e/run-board.sh tests/e2e/run-design-probes.sh tests/e2e/prototype/open-live.sh`                          | Passed                                                                            |
| `node scripts/kanban-v2-baseline.mjs compare`                                                                             | Protected files and HEAD unchanged; intentional preparation changes listed        |

Host commands below use `OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian OBSIDIAN_EXPECTED_VERSION=1.10.3`. Each runner builds a disposable copy, launches a separate Xvfb/app profile and retains its report outside the loaded checkout. Fake Jira retains 300 ms latency. These are actual-host checks, not mocked Obsidian behavior.

- `yarn test:e2e:board --suite us3-transport`: **19/19**, artifacts `/tmp/obsidian-board-e2e.Ak87m7`. One explicit mutation, lost-response states, GET-only repair, no replay/fallback and scoped Server/Cloud auth retained.
- `bash tests/e2e/run-design-probes.sh --suite prototype`: **13/13**, final artifacts `/tmp/obsidian-board-e2e.6n0Uxq`. Dark/light 1920 and narrow screenshots, independent view overrides, ambiguous-route choice, ordinary-key negative, unavailable ownership, local uncertainty, omitted inspection and actual keyboard events. The final run compares hashes of every Markdown note, plugin settings and the fake Jira ledger, not just one sample note.
- `CDP_PORT=9237 JIRA_PORT=19107 E2E_DISPLAY=117 bash tests/e2e/run-design-probes.sh --suite native`: **10/10**, artifacts `/tmp/obsidian-board-e2e.uxbCcw`; details in `docs/research/kanban-v2-native-probe.txt`.

Earlier prototype attempts failed because the test clicked controls inside a closed `<details>` element and omitted native key event codes/text. The test now opens that disclosure and dispatches complete physical key events. A collapsed-column percentage height also produced excessive vertical stretch and was fixed in prototype-only CSS. Early partial native exploration deliberately kept its gate failing until all probes were added. None of these failed attempts counts as acceptance.

## Dedicated live sandbox

Only GET project metadata and creation of one new task per reviewed stand/project were performed. `TEAMTEST-9` and `KBSMOKE-2` were then read back canonically, along with allowed transitions, and used to generate an isolated vault at `tmp/kanban-v2/live/vault`. No existing issue or workflow was modified. No transition was sent by provisioning.

Command: `node tests/e2e/prototype/prepare-live.mjs --provision-dedicated-issues /tmp/obsidian-board-e2e.uxbCcw/vault/.obsidian/plugins/jira-sync`.

The private directory is mode 0700 and credential-bearing plugin settings are mode 0600. Assets come from the tested disposable host build. A pre-dispatch create-intent ledger prevents silent automatic re-provisioning after an uncertain response. `OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian node tests/e2e/prototype/check-live.mjs` then launched this private vault on an owned Xvfb/CDP process, verified exact vault membership and the two displayed notes, captured `tmp/kanban-v2/live/readonly-host.png` and closed its owned processes. Both note hashes stayed unchanged; the probe dispatched no issue mutation. `tmp/kanban-v2/live/readonly-host.json` records the result. Manual Jira ↔ Obsidian changes remain unverified. No webhook/general Jira polling or V2 ownership/binding safety is attributed to this V1 sandbox.

Static-server boundary checks also passed: allowed assets return 200; private settings paths and POST return 404. Exact live plugin artifact hashes match the verified native-probe build. Focused ESLint returned no errors, but the repository intentionally ignores test paths (nine warnings), so this is not claimed as lint coverage for those test files. TypeScript, Vitest, formatter and syntax checks are recorded separately.

## Gate

**STOP before T010/G1.** Obtain explicit feedback on the prototype. Timekeep and executable mapping preview remain separate feasibility gates. This preparation does not authorize product UI work or working-vault installation.
