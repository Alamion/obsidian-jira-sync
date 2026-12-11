# First native V2 read-only result

Continuation, 2026-11-17: the native row-layout editor, draft-only preview, safe text/link/tag blocks and first visual revision are now implemented. Updated evidence and remaining scope are in `docs/testing/kanban-v2-us2.md`; the unavailable row-editor statements below describe the earlier checkpoint, not current status. Full product/design acceptance remains open.

Date: 2026-11-13. This is a reviewable implementation slice, not final redesign/product acceptance.

## Manual review

From a desktop terminal at the repository root:

```bash
bash tests/e2e/open-v2-preview.sh
```

The launcher builds in a disposable directory, creates a new offline vault/profile and starts only that Obsidian instance. It does not read local stand credentials or deploy into the working vault. If prompted, enable community plugins **in this isolated vault only**, then open `V2 Review.base` from `START HERE.md`.

The preview contains 429 notes and two independent native views: Local stages (four colored columns) and Independent status view (five configured statuses plus hidden-note inspection). Keys/links do not infer bindings. The only configured connection is loopback/offline with empty credentials. Repeated launcher invocations create fresh preview vaults rather than overwriting review changes.

Preparation without opening any app:

```bash
bash tests/e2e/open-v2-preview.sh --prepare-only
```

Verified actual disposable production build/preparation after the final renderer fix: `/tmp/obsidian-v2-review.AuuRPz/review`, 429 notes, no real credentials. Preview fixture validation is covered by `tests/__tests__/kanban/previewVaultV2.test.ts`; the interactive launcher itself has not been driven on the person's desktop. Earlier native screenshot: `tmp/kanban-v2/native-readonly.png` (the initial read-only slice, not the approved final rich-layout design).

## Review scope

- Native Bases entry, existing source/formula/sort reuse and no render-time namespaced saves.
- Note-first cards without mandatory Jira-key warnings or disabled remote-action clutter; optional current-generation property Values.
- Typed/aggregated columns, explicit workflow mode, native grouping controls, current Values inspection and per-note reviewed Jira-binding controls. Apply/Cancel use detached drafts; saved raw origin is checked and persistence verified.
- Search and restoration, independent bounded column scrolling, configured-column manual collapse, >=44px expand targets and a visible hidden-note count/inspector.
- Creation-stamp-aware binding/placement following on owned rename/delete; no inferred Jira identity from placement.
- Existing V1 boards remain on their compatibility surface. The dedicated create-board command/export and wizard source have been retired after native-entry proof. The retained `us1` suite now seeds a saved V1 fixture instead of asserting the retired wizard; native creation-entry acceptance is `v2-us1`.

Native grouping stays in the host's controls rather than inventing unsupported SDK writes. The first surface consumes resolved saved layout properties, but the approved row-layout editor is not implemented yet.

## Evidence

- Unit suite after the final renderer fix: **461/461**, 40 files. TypeScript passed. ESLint: no errors; seven existing legacy `any` warnings and the package module-type warning remain.
- Native Obsidian 1.10.3 run `/tmp/obsidian-board-e2e.E2VQj7/e2e-report.json`: **12/12**, including 429-note conservation, per-entry formulas, Apply/Cancel, persisted chevrons, actual wheel input, hidden inspection, reviewed binding/owned rename and physical restart. The full journey made **zero Jira requests** and left sampled note bytes unchanged.
- Earlier `/tmp/obsidian-board-e2e.O1xtsJ` failed only a test that checked disk collapse immediately after its optimistic host render. The corrected test waits for the persisted origin, matching `config.set`'s asynchronous contract; the subsequent run above passed.
- Final combined run `/tmp/obsidian-board-e2e.ojb0Iv/e2e-report.json`: **224/225**. All native V2 **13/13**, origin **6/6**, ownership **8/8**, transport **19/19**, pending **143/143**, source **30/30** and restart **5/5** checks passed. The sole failure was an older copied `us1` script with a duplicate `const legacy` declaration. That declaration was already corrected in the workspace after the run started; only the corrected compatibility suite is being rerun. The aggregate run is not reported as all-green.
- The baseline guard still reports the loaded checkout bundle/styles/manifest/settings/credentials and HEAD unchanged. No working-vault deployment, commit, version bump, release or neighboring-plugin edit occurred.
- Corrected compatibility run `/tmp/obsidian-board-e2e.pzDZB4`: **13/14**, exposing stale hidden V1 card components when raw configuration becomes opaque and switches surfaces. A red-first unit regression reproduced two DOM cards for one note; switching surfaces now disposes old components instead of only hiding their container. Final `us1,v2-us1` host run `/tmp/obsidian-board-e2e.vmi1UK` passed **32/32** after this fix. Earlier origin/transport/recovery results predate this fix; their production code was not changed by it.

## Not enabled / not accepted

Final UI-only cleanup verification: `/tmp/obsidian-board-e2e.vmi1UK/e2e-report.json` — **32/32**, saved V1 compatibility **19/19** and native V2 **13/13**. Invalid-configuration switching, native grouping/sort, file events, restart and the complete V2 review journey passed. Both read-only journeys made zero Jira requests. All source checks are now complete for this bounded review slice; expanded US1/product acceptance remains open.

V2 Jira/local moves remain explicitly disabled. Precise placement gestures, full note-action menus, rich row-layout editing, the new global settings UI, Timekeep writes and executable mapping preview remain future work. G1's approved prototype assets are unchanged; this native slice does not replace that baseline. Exact minimum-host/mobile acceptance is still unverified.
