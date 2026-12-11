# V2 foundation checkpoint

Date: 2026-11-13. This records shared configuration, origin and ownership work; it is not V2 UI/movement acceptance or release approval.

## Implemented boundaries

- Strict V2 codec and non-writing V1 adapter; whole-setting presentation inheritance, source markers and independent drafts. Native property selection seeds only an absent layout. Exact-note placements and confirmed Jira bindings are separate.
- Versioned `kanbanDefaults`, `localStageProperties` and `kanbanViewBackups` settings. Only genuine absence is normalized; present malformed/future payloads remain opaque through unrelated saves. Registry owners are normalized note-property/base/view references.
- Explicit migration service saves exact V1 bytes first through functional serialized settings updates, then rereads origin/query/note/account evidence before one namespaced config write. Unconfirmed setter/readback results retain a repeat guard; explicit refresh only verifies, never replays/rolls back. The native settings Apply adapter is still future UI work.
- Raw V2 origins are independent of global/effective display settings. Copied IDs remain ambiguous across renamed views/different presentation; unreadable possible origins fail closed. Separate operational/presentation/placement revisions are available for V2 views.
- V2 Jira identity requires exact path/ctime/key/connection membership. Current native membership and supported closed-source guards remain separate. New V2 dispatch has an explicit `v2-moves-not-ready` stop until the V2 movement story passes.
- Existing pending journals retain their schema. A validated durable record can open an operation-scoped recovery authorization that survives a V1→V2/local/unbound presentation change, permits exact-note GET-only repair and expires at operation completion. It never grants new membership or fallback inference.
- Property leases acquire sorted normalized keys. Reserve/release, service-level mapping Apply, local verification, Jira dispatch-intent persistence, real frontmatter/body writers and recovery use common guards. Network calls do not hold property leases; durable intent excludes conflicting reservations.
- Registry publication happens after save success. Unknown/unreadable state blocks dependent writes/creation/dispatch/repair. Normal sync preserves reserved fields through direct Jira-field fallback and detached conversion projections, including body marker bytes and converter side effects on the local data object.

## Evidence

- Red-first runs: registry **9/9 failed**; migration **13/13 failed**; ownership coordinator **9/9 failed**; real-writer additions **5/14 failed** before guards; V2 origins initially **3/6 failed**; V2 dispatch-stop regression failed before the explicit stop.
- Final full unit suite after the ownership policy fix: **460/460**, 40 files. Historical focused foundation/legacy run: **388/388**, 31 files.
- `yarn tsc --noEmit -p .` passed. Focused ESLint: no errors; seven pre-existing `any` warnings in legacy mapping/migration helpers and the package module-type warning remain.
- Actual Obsidian 1.10.3 run `/tmp/obsidian-board-e2e.J9pcYD/e2e-report.json`: **205/205**. Ownership **8/8**, transport **19/19**, pending **143/143**, source **30/30**, restart **5/5**. Real command/writer, durable failure, opaque restart preservation, service-level mapping conflict and zero Jira mutations in ownership checks passed. This is not the future Mapping Apply button proof.
- Earlier `/tmp/obsidian-board-e2e.D96DOu` was **198/199** because the new ownership test injected an incorrectly escaped multiline script. Correcting the test yielded the passing run above; no product fix was needed for that failure.
- Final combined actual-host run `/tmp/obsidian-board-e2e.ojb0Iv/e2e-report.json`: **224/225**. Native V2 **13/13**, origin **6/6**, ownership **8/8**, transport **19/19**, pending **143/143**, source **30/30**, restart **5/5** passed after the final source changes. Only the separately retained `us1` script failed to parse a duplicate declaration in its disposable copy; the corrected script is being rerun. This is not an all-green aggregate claim.
- Baseline comparison passed: HEAD, loaded `main.js`, styles, manifest, plugin data and credential config unchanged. Approved prototype assets remain pinned and unchanged. No working-vault deployment, commit, release, neighboring-plugin edit or real Jira mutation was performed by this phase.

## Limits

T008 native Timekeep write interoperability and T009 isolated executable mapping preview are still unverified independent gates. V2 mutation/ranking gestures, full settings/layout UI, migration Apply host wiring, exact minimum-version/mobile acceptance and full integrated product acceptance remain future work. Native read-only evidence is recorded separately in `docs/testing/kanban-v2-native-readonly.md`.

## Continuation — 2026-11-13

- Final UI-only renderer cleanup was independently verified by `/tmp/obsidian-board-e2e.vmi1UK/e2e-report.json`: **32/32**, retained V1 **19/19** and native V2 **13/13**. Both read-only journeys made zero Jira requests. Combined remote/origin/ownership evidence remains the **224 passing** checks in `/tmp/obsidian-board-e2e.ojb0Iv`; no aggregate all-green run is fabricated by adding results from separate runs.

- Actual-host `v2-origin` completed **6/6** in `/tmp/obsidian-board-e2e.LVuCFq` and `/tmp/obsidian-board-e2e.O1xtsJ`: captured V1 pending repaired after restart into V2/local/unbound, recovery authorization expired, copied/renamed IDs stayed ambiguous and replacement stamps could not inherit bindings.
- The first combined run's later `us3-source` failure was shared fake-issue state left by the new V2-origin experiment, not accepted as a regression pass. The suite now restores the original fake status in `finally`; subsequent `/tmp/obsidian-board-e2e.O1xtsJ` passed the full source suite.
- Final writer review added a regression for reservation publication while an unrelated normal-sync transaction is committing. It failed before a common registry/mapping-policy gate was added around the local commit. The policy gate is acquired before sorted property leases and released before observers/network work; it covers dynamic converter assignment targets without blocking independent local-property operations.
- Current full unit suite: **461/461**, 40 files; ownership **18/18**. TypeScript and focused lint pass with the existing warnings noted above. The final added test covers disposal of legacy card components on a raw-config switch into the opaque V2 surface; no ownership/transport code changed after the combined regression.
- Initial native read-only V2 UI evidence is separate in `docs/testing/kanban-v2-us1.md`. It does not enable V2 mutation or close the full UI/story acceptance gates.
