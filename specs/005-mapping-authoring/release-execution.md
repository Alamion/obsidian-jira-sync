# Remaining release work — execution checkpoint

## Release 1.10.0 — authorized execution

Maintainer accepted the additional review and explicitly waived another Android
run for the post-review payload. Authorized proceeding with commit and release/
verification of **1.10.0** in this repository. Scope: reviewed candidate only,
excluding the preserved `specs/001-kanban-board/spec.md` user edit; fast-forward
publication to `origin/master`, new immutable `1.10.0` tag, existing CI/draft
workflow, exact downloaded-asset comparison before publishing, then bounded
official-store verification. No working-vault deployment, live Jira or automatic
catalog submission/resubmission/rollback.

Preflight: feature branch `005-mapping-authoring`, HEAD `dd23859`; remote master
`e0dac95f5ecb025b5916615867da89b8a3815ef1`, no existing 1.10.0 release.
The final reviewed payload is `a07db0a…` main / `4373daa2…` CSS /
`21158c16…` manifest; full digests are in `additional-release-review.md`.
Do not run the repository-wide formatting/autofix hook over excluded user work:
retain the executed equivalent gates and run the actual staged version/diff checks.
Earlier no-publication statements below record previous authorization boundaries.

Execution checkpoint: reviewed source committed as
`650833efd33cb6905fe83e37859beffe5e79763e`, fast-forward pushed to
`origin/master`; immutable annotated `1.10.0` tag pushed at that commit.
The excluded user spec remains uncommitted. Master verification run
`48802122653` passed; its downloaded `review-runtime` has all three accepted
SHA-256 hashes exactly (`tmp/005-release-110-publication/check-runtime-verified.json`).
Tag release workflow `48802275303` also passed. All downloaded draft assets
matched the accepted three hashes before publication; independently downloaded
public assets matched again afterward. Release **1.10.0** was published stable,
non-prerelease and latest at **2026-12-11 14:30:34 UTC**:
https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.10.0.
Evidence: `tmp/005-release-110-publication/{draft-verified,published-metadata,accepted-published}.json`.

### Official delivery / authenticated account observation

The maintainer connected browse and authorized inspection of all account plugins.
Read-only inspection found exactly two entries; no listing edits, resubmission or
review-trigger actions were performed.

- **Jira Issue Manager:** account currently reports release **1.9.0**, review
  Dec 7 / `20fca9c`, **Failed**. The Error is old-iOS lookbehind in
  `src/file_operations/kanbanNoteActions.ts:138`. That exact issue was already
  corrected in 1.10.0 (T023/T052); remaining displayed warnings/recommendations
  refer to old source, not a 1.10.0 scan. Public Add to Obsidian remains disabled.
- **Ink Graph:** account release/review **0.1.1**, `db5507d`, **Completed**;
  stable GitHub release independently confirmed. Public installation link is active
  and the official native registry includes `ink-graph` (description explicitly
  says not manually reviewed by staff). Current review has a warning about missing
  `getSettingDefinitions()` / settings search on 1.13+, recommendations for artifact
  attestations, vault enumeration and deprecated `setWarning`. Dependency and
  reproducible-build checks pass. No fresh native installation was attempted.

After publication, fresh rendered Jira public-page observation at
**14:30:46 UTC** and bounded official-registry verifier at **14:31:00 UTC**
returned **pending / not-listed**, native **not-run**. This is not a rejection
of 1.10.0, nor successful standard-store delivery. The account's earlier Failed
scan is separate from pending detection/review of the newly published version.
History: `tmp/005-release-110-publication/delivery-history.json`.
Earliest next check **2026-12-11 15:01:00 UTC**; bounded deadline
**2026-12-12 14:30:34 UTC**. No polling/scheduling or automatic remediation.

Current stopping point: GitHub publication and exact-asset verification complete;
standard Obsidian delivery awaits external listing/review. Next authorized bounded
check must respect the recorded interval and capture fresh page/native evidence.
Physical Android rerun remains explicitly waived; working vaults/live Jira untouched.

## Additional release-delta review — completed locally

Findings, parent red/green evidence, reviewer follow-ups and current runtime
identity are consolidated in [additional release review](additional-release-review.md).
This supersedes earlier source/runtime candidate identities below; their recorded
phone and historical acceptance are not silently re-labelled as final-payload proof.

Maintainer explicitly authorized an additional subagent code review and resulting
corrections. Baseline is published tag `1.9.0` at
`20fca9c9f47d89caec101dc03c979c49abfb015b`, target is the complete current
`1.10.0` working tree, including new/untracked modules and changes committed
after the release tag. The reviewer is read-only; parent verifies findings and
owns fixes/tests/current guidance. No Git publication, working-vault deployment,
live Jira, accepted UX reversal or unsafe preview fallback is authorized.
Pre-review source/runtime/protected-user-spec hashes:
`tmp/005-additional-review/before.json`. Findings must identify concrete scenarios
and narrow existing owners before implementation; reproduce confirmed bugs with
regressions, then repeat affected local/native gates and update candidate identity.

## Documentation housekeeping follow-up

Maintainer requested repository-wide documentation/artifact sorting and restoration
of the basic workflow GIF and Jira ↔ Obsidian comparison in README. Reuse:
`docs/images/demo.gif` / `demo_image.png`, current EN/RU guides and existing feature
history directories. Keep current testing recipes in `docs/testing/`; move dated
testing/research reports to owning specs and the pinned Kanban design reference to
`specs/001-kanban-board/prototype/`. Update current imports/callers without changing
prototype behavior or runtime code. Preserve historical original-path text via an
explicit relocation index; check actual Markdown links after moves.
Archive replaced mapping/statistics screenshots; remove only the unreferenced
MP4 duplicate. Inspect root/contributor/tool/test files too; fixtures, scripts,
license notices and active test dependencies are not disposable clutter.
This changes source inventory, not the accepted three-file runtime payload;
the earlier clean source export must not be presented as the final source tree.

Sorting completed: **66 files relocated** (10 research, 11 prototype/reference,
43 dated test reports, 2 replaced UI images). Automation/JQL reports are under
their own feature `evidence/`, not all dumped into 001. The unreferenced 33.6-second
MP4 rendition was deleted; the same-length basic workflow GIF and comparison
image are restored in README alongside the current mapping editor screenshot.
Current docs and retrospective entry points: `docs/README.md`, `specs/README.md`.
Root/contributor files, test/tool/agent directories were also reviewed:
`CONTRIBUTING.md`'s stale version-hook, release, deployment and locale instructions
were corrected; active harnesses/fixtures/pinned tools were retained. No dependency
trees, ignored scratch/evidence, user edits or runtime code were discarded.
Actual local Markdown/image links resolve across the owned repository. Historical
inline original paths are intentionally preserved with the relocation map in
`specs/README.md`; current test imports and prototype commands use the new path.
All nine approved prototype asset digests still match, and its actual-host
reference suite passed; fresh light/normal and dark/narrow captures were personally
inspected. Full unit suite and Node contracts passed after the move.
Machine-readable move/hash evidence: `tmp/005-release-readiness/docs-relocation.json`;
deleted-asset identity: `tmp/005-release-readiness/docs-deleted-assets.json`.

The broader caller audit additionally retired **four one-off tools** from
`scripts/` and `tests/e2e/prototype/`: old baseline capture and fixed-vault
prepare/check/open-live scripts had only historical callers. Their unchanged
source is retained as non-executable `.txt` snapshots under
`specs/001-kanban-board/history/tooling/`, with a retirement map; no current suite,
production code or assertions were deleted. Total relocated files: **70**.

Final housekeeping verification: root **1551/1551 unit**, **50/50 Node**,
lint/build/scanner pass; scanner still **200/200 + 22/22, 0 Error / 1206 warning /
0 inconclusive**. Relocated prototype actual-host review **51/51**, approved
digests **9/9**. Fresh clean export at `tmp/005-release-candidate-110-docs/`:
frozen install/build, **1551 unit / 50 Node** pass. After the final four unused-tool
retirements, affected source-layout/prototype/layout/color checks **31/31** pass
in that export. **279 runtime-source/build-input hashes are unchanged** from the
previous clean candidate; all three built artifact hashes still match.
The final source inventory has **760 files**; runtime-only files are in
`tmp/005-release-candidate-110-docs/artifacts/`. That export supersedes the earlier
source snapshot, not its still-valid runtime/phone acceptance.
The real Git index is empty, user `specs/001-kanban-board/spec.md` edits remain
untouched/excluded, and no working vault, live Jira or external publication was
changed. No user review or external action is being inferred from housekeeping.

## Authorized scope

Maintainer requested remaining technical measurements and general release checks,
including current user/agent documentation **and actual operation/settings
screenshots**, plus confirmation that the exact release is installable from the
Obsidian store. This is not permission to publish/submit/push an unspecified version.
No live Jira or working-vault changes.

## Reuse decisions / order

1. Reuse production `v2-mapping-authoring` 30-input timing/index report and
   `v2-mapping-inspector` 1 MiB/depth-10 search/copy report. Match all three runtime
   hashes to current accepted candidate before reusing a run. Re-run mismatches.
   Human clarity/speed is already accepted with the documented timing disposition.
2. T051/T029: add the bounded read-only delivery verifier and positive/negative
   fixtures under the planned paths. Existing release contract is the owner, not
   a second publisher. Keep pending/rejected/check-error/blocked/confirmed distinct.
3. T065: reconcile current README, EN/RU guides, project skills and task/spec
   contradictions. Reuse native screenshot owners (`tests/e2e/docs/kanban-showcase.mjs`
   and production mapping/catalog/JSON suites); capture fictional current UI,
   personally inspect, inventory public images/callers and replace obsolete
   mapping/settings screenshots. No working-note screenshots.
4. Repeat final unit/lint/types/build/locales/Node/audit/scanner and affected native
   regressions; resolve or explicitly record minimum-host/other-target limitations.
5. Agree release version/source inventory before the clean candidate gate.
   Keep unrelated `specs/001-kanban-board/spec.md` edits excluded and the additive
   JQL fix plus its original regression coverage retained.
6. Only after explicit publication/remote-write consent: exact CI/draft hashes,
   release, then real standard Community Plugins installation in an empty isolated
   vault/profile. No sideload or GitHub-only confirmation.

## Current external-store observation

Observed at 2026-12-10T22:33Z (local work date 2026-12-11), read-only:

- `https://community.obsidian.md/plugins/jira-sync`: title Jira Issue Manager,
  Current version **1.9.0**, Review **Risks**.
- In the actual connected browser, **Add to Obsidian is a disabled BUTTON** with
  `aria-disabled=true`, no href. SSR HTML agrees. This is not explicit rejection.
- The planned `https://community.obsidian.md/api/v1/plugins/jira-sync` returns 404.
  Do not treat a changed API/schema as successful verification.
- Official native registry
  `https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json`
  parsed as 11,489 entries and contains **no exact `jira-sync` record**. Search of
  Jira/alamion entries also did not find that plugin/repository. The web card alone
  therefore does not prove availability in the native store.

Store delivery is **not confirmed**. A new GitHub release alone cannot establish
listing/native installability; any required submission/review follow-up needs
explicit external-action consent. Continue independent local checks/docs.

## Current checkpoint

- Local version **1.10.0** explicitly approved; metadata updated using the existing
  `version-bump.mjs`. No commit/push/tag/publication/submission consent.
- Exact-matching EN/RU numerical evidence consolidated in
  `tmp/005-release-readiness/technical-measurements.json`; human disposition is
  accepted in `acceptance.md`, not three fabricated ≤180s runs.
- Delivery verifier and both CI Node gates implemented. Latest direct contract
  run **30/30**, including CLI pre-network version/history/rate rejection, native
  time ordering/minimum-host guards, live file hashing and atomic append.
  Input/acquisition workflow: `docs/testing/release-delivery.md`.
- README and EN/RU guides now describe record Save, automatic isolated preview,
  builtins/JSON/mobile and accepted clipboard/target limits. Twelve actual fictional
  mapping/settings/statistics/board screenshots captured, personally inspected and
  copied to `docs/images/`; hashes/source inventory:
  `tmp/005-release-readiness/public-images.json`. Old images are no longer called
  by guides; unreferenced historical assets are retained, not silently deleted.
- Clean **1.10.0** export: frozen install/build/types, **1551 unit / 50 Node**
  tests, lint/locales/audit/immutable tools/scanner pass. Scanner covers
  **200/200 + 22/22**, **0 Error / 1206 warning / 0 inconclusive**; audit
  **0 vulnerabilities / 306 packages**. Warning dispositions remain accepted.
- Fresh actual Obsidian 1.12.7 **116/116 EN + 116/116 RU**; extra regression matrix
  **10/10 suites, 147 checks**. Seven suites used pre-bump manifest metadata,
  JS/CSS unchanged; Timekeep and both additive-JQL suites used 1.10.0.
  Final requirement/target/visual/privacy reconciliation: `acceptance.md`.
- Root/clean/fresh native EN/RU three-file hashes match:
  `tmp/005-release-readiness/candidate-110-hashes.json`. Only manifest changed
  from the accepted phone/numerical payload. Full source and selected-path
  inventory: `tmp/005-release-candidate-110/`; runtime-only assets:
  `tmp/005-release-candidate-110/artifacts/`.
- T047/T048/T049/T051/T064/T065 local gates closed with explicit target/clipboard/
  human timing dispositions. Minimum 1.10.1/other hosts remain unverified;
  no claim of universal platform or standard-store acceptance.
- **Stopping boundary:** local preparation complete; T030 remains not-run because
  commit/push/tag/publication/store-submission are not authorized. All changes
  remain uncommitted. Store listing/installability is independently blocked by
  the last actual official observation; GitHub publication alone cannot fix it.
  Next action is a maintainer decision on specific external release/review work,
  then exact CI/draft hashes and a real clean standard-store install when available.
