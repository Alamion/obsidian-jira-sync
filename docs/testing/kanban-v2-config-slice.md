# V2 configuration foundation — bounded slice

Date: 2026-11-12. This is not T024 foundation acceptance or V2 runtime integration.

## Scope

- G1 approval recorded in `docs/prototypes/kanban-v2/review.md`; all nine pinned assets pass `sha256sum -c docs/prototypes/kanban-v2/approved.sha256`.
- T015 additive types implemented in `src/interfaces/kanban.ts`. Existing Jira journal/store versions are unchanged.
- T011/T016 initial pure implementation: `src/kanban/config/boardCodec.ts`, `src/kanban/config/jiraMembership.ts` and `tests/__tests__/kanban/configV2.test.ts`.
- Existing UI, V1 reader and runtime mutation entry points remain unchanged by this slice. The codec never persists config or establishes membership from incidental keys, links, placements or a sole connection.
- V1 adaptation preserves raw input and unknown-field names, freezes old presentation and requires explicit migration to materialize exact-note bindings. Migration preview helpers conservatively reject duplicate paths/accounts/current-query keys. Actual origin verification, migration backup/save and runtime revalidation remain T018/T019 work.
- V2 validates typed represented values, normalized property-scoped IDs/colors, exact-note placement, routing and whole-layout block/row references. Invalid/unsupported payloads remain opaque/read-only.

## Tests and checks

- Initial substantive red run: 11 tests, three failures (one incorrect expected legacy label; two missing V2/layout implementations). Subsequent green: 11/11.
- Added migration-ambiguity regression: 13 tests, one failure before guarding ambiguous path/current-query candidates; fixed before final checks.
- After final source edits and formatting: `RUN_INTEGRATION_TESTS=false yarn test` — **376/376**, 32 files, including **13/13** config tests.
- `yarn tsc --noEmit -p .` — passed.
- Focused ESLint on the types and both new source modules — passed; existing package module-type warning only.
- `node scripts/kanban-v2-baseline.mjs compare` — passed, HEAD and protected loaded bundle/styles/manifest/settings/credential config unchanged.
- Disposable actual-host run `/tmp/obsidian-board-e2e.qKNO77` completed unsuccessfully on 2026-11-13: transport **19/19**, overall **133/137** assertions. Pending did not finish; source/restart could not complete after CDP became unresponsive. `obsidian.log` records network-service crashes and fatal GPU-process launch failures; the pending suite's wall-clock duration was approximately 16 hours. This is not a passing regression checkpoint or evidence that V2 runtime works. A fresh isolated pending/source/restart rerun was launched without code changes. These suites exercise the retained V1 runtime, not new V2 integration.

## Actual-host rerun — 2026-11-13

Fresh isolated Obsidian 1.10.3 run `/tmp/obsidian-board-e2e.9az975/e2e-report.json`: **178/178 passed**, no failed checks. Pending: **143/143** (149 seconds); source: **30/30** (49 seconds); restart: **5/5** (7 seconds). No source changes were needed between the failed host run and this rerun. Together with the earlier transport **19/19**, all four retained-runtime regression suites have passing evidence. This does not establish V2 runtime integration or complete T024.

## Remaining gates

T011/T016 remain unchecked until the full foundation checkpoint validates their integration assumptions. T012–T014/T018–T024 are still open. No new UI, property-ownership coordinator or migration persistence is claimed here. T008 Timekeep writes and T009 executable preview isolation remain unverified. No commit, release or working-vault deployment performed.

## Presentation/draft slice — 2026-11-13

T017 implemented in `src/kanban/config/resolveSettings.ts` and `src/kanban/config/boardDraft.ts`; T012 has **14 focused tests** in `tests/__tests__/kanban/defaultsV2.test.ts`, with final foundation acceptance still deferred to T024.

- Resolution returns presentation plus built-in/global/view provenance only; it cannot supply operational config or authorize Jira. Invalid/future/operational global-default payloads are rejected by shared validators, not silently normalized.
- Native property order seeds only an absent layout; global/view layouts replace the entire layout, retaining false visibility/labels, null title fallback and empty arrays.
- Draft helpers make independent JSON-data copies, never call host saves, and preserve exact bindings, scalar zero/false, collapse and placement. Shared presentation edits work for both view/global drafts. Column edits normalize property IDs, check column existence, isolate repeated IDs, support prototype-like IDs safely and reset individual width/accent/background/title keys.
- Explicit presentation settings are atomic, including `fallbackColors`; removing a key restores inheritance. V1 adapter now freezes the prior empty fallback-color map as well, so new global colors cannot alter old boards.
- Substantive red run: **9 failures / 10 tests** against unimplemented helper bodies (after correcting a test syntax error, which was not counted as red evidence). Final expanded focused suite: **14/14**.
- After final source edits/formatting: full unit suite **390/390**, 33 files; TypeScript and focused ESLint passed. Existing Node module-type/TLS-test warnings remain.
- Baseline comparison passed: protected loaded artifacts/settings/credentials and HEAD unchanged. All nine approved prototype hashes still match. No new actual-host claim: these pure modules are not yet imported by the V1 UI/runtime. Prior host regression results above remain retained-runtime evidence only.

## Subsequent implementation

The remaining-gate and next-step statements above describe this historical pure-code slice, not current status. Origin/ownership, guarded persistence and the first native read-only surface have since been implemented. Current evidence and remaining gates are in `docs/testing/kanban-v2-foundation.md` and `docs/testing/kanban-v2-native-readonly.md`. Duplicate Jira identities are connection-scoped; ordinary matching keys do not enter that index. V2 movements, full settings/layout editing and optional integration gates remain unaccepted.
