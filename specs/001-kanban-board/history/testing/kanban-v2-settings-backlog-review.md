# Kanban global settings, inherited template and regrouped destination ranks

Current acceptance record and reuse decisions:
`specs/001-kanban-board/interaction-review-20261124.md`.

## Representative scenarios

- Global appearance and creation fields autosave through native controls and the existing
  settings serialization/defaults store. Only the edited key is patched into the latest
  confirmed snapshot; queued edits are not cancelled when the settings UI closes.
- Card layout alone remains a draft with Apply/Discard inside that section. Editing or
  discarding it does not undo autosaved width/folder settings. Applying it preserves those
  keys and rejects a concurrently changed saved layout.
- Main plugin template → Kanban global override → individual board override. Reset restores
  inheritance; explicit blank still means no template. Both actual creation paths use this
  fallback, with origin/global-template lifetime guards and no template code execution.
- Temporary results use native `Notice`, not persistent board/settings/dialog text.
  Durable unknown/unconfirmed recovery and inline field validation remain visible with
  their actions. `AGENTS.md` records this distinction.
- A Jira card has a saved rank in one column, then changes status through guarded native
  Jira dispatch and canonical regrouping. Inserting an ordinary card alongside it must
  remove the sibling's obsolete rank from the old column before strict config encoding.
  The move still writes only view placement, never a note or Jira field.

## Source clarification

The maintainer's read-only runtime report identified the creation error on **01 Server /
02 Cloud**, not folder-based **03 Both accounts**. Those review sources enumerate exact
existing file paths. A new note cannot match that list, even with a correct destination.
The error copy explains this; no working filter/source was broadened.

## Checks

- **864/864** offline units; TypeScript, scoped ESLint and whitespace checks pass.
- **585** EN/RU source keys/placeholders match; user-facing Kanban strings no longer
  contain V2 or display-only descriptions.
- Native fixtures now include a prior Jira rank before actual regrouping, autosaving
  creation settings while layout is dirty, success-toast assertions, and creation through
  an inherited main-plugin template.
- **40/40** native assertions passed on **Obsidian 1.15.1 / Minimal** across
  `v2-us7,v2-creation,v2-jira-creation,v2-us3,v2-onboarding`, including real restarts.
  Evidence: `tmp/kanban-v2/settings-backlog-review-20261124/minimal-1.15.1/`.
- Before the narrow-title refinement, fresh global layout/Apply location, English dark and narrow light settings, native
  layout/create success toasts outside the form, and RU-light local form screenshots
  were personally inspected. The RU pass then exposed a clipped layout title-property
  label; the existing shared native Setting row was made full-width with wrapping
  controls. Final affected screenshots must be repeated after that UI change.
- Main-template inheritance was exercised through the native local-create entry point:
  with both Kanban template overrides absent, the actual new note contains the main
  template body and updated summary marker, and no copied Jira identity.
- The native regression starts with a saved Jira rank, performs guarded Jira regrouping,
  then inserts an ordinary card. It verifies the obsolete old-column rank is removed,
  the new order is durable and ordinary gestures change neither notes nor Jira.
- **43/43** focused settings/template/rank checks also passed after the layout conflict
  guard; the full offline suite remains **864/864**.
- A separate verified candidate is retained at
  `tmp/kanban-v2/settings-backlog-review-20261124/candidate-build/`.
  Initial main SHA-256 before narrow-title refinement:
  `b89e8ea131acc78f855f906f7e40fc564e9cbdf6f6f6bc0c632532ea79052fec`.
  It is not installed or maintainer-accepted. Additional RU global/compatibility evidence
  is recorded with the final review checkpoint.

All native Jira requests use loopback fixtures. No live Jira mutation, working-vault
deployment, commit, version bump or release belongs to this correction.

## Final UI refinement checkpoint

- The shared native title-property and creation Setting rows now stack full-width labels
  above wrapping controls. Fresh RU light screenshots at 760px and normal width and
  English dark layout screenshots were personally inspected: labels/descriptions and
  layout actions are readable without the earlier ellipsis.
- After this last product-code edit: **864/864** offline tests, TypeScript and affected
  ESLint pass; **14/14** native settings/creation checks pass on **1.15.1 / Minimal**.
  Evidence: `tmp/kanban-v2/settings-backlog-review-20261124/minimal-1.15.1-final/`.
- Final candidate: `tmp/kanban-v2/settings-backlog-review-20261124/candidate-final-build/`.
  Main SHA-256: `1e3818ff11aa1f025dac570b096ae603213654594e59ee69d07c9b8081a84f94`.
  This supersedes the initial candidate above; neither was installed.
- A final 1.10.3 run failed a property-render assertion while the host was still indexing.
  The fixture now waits for its independent status block before starting layout assertions.
  Compatibility rerun now passes **14/14** on **1.10.3 / default**; final bundle hashes
  match the 1.15.1 candidate byte-for-byte. The earlier failed report remains in
  `/tmp/obsidian-board-e2e.zgpkW8/e2e-report.json` and is not counted as passing.
- Final 1.10.3 evidence:
  `tmp/kanban-v2/settings-backlog-review-20261124/default-1.10.3-final/`.
  RU light narrow creation/layout and English dark layout screenshots were personally
  inspected: full labels, wrapping controls and layout-only actions remain readable.
  After explicit install authorization and confirmation that dev was closed, the final
  candidate was installed by atomic replacement of only `../jira-sync/main.js`.
  All artifact hashes match; `data.json` is byte-identical. Backup:
  `/home/JRCD/.cache/obsidian-jira-sync/before-settings-backlog-1795519905564`.
  State is now installed-awaiting-runtime, not maintainer-accepted. Earlier not-installed
  statements above describe the pre-install checkpoint.

## Deployment and scope boundaries

## Reopened creation/startup correction

See the authoritative reopened checkpoint in
`specs/001-kanban-board/interaction-review-20261124.md`.

- Root creation regression: the actual inherited template contains a comments marker,
  which the creation-specific renderer rejected. The real normalized template is now
  a fixture; duplicate-note protection is unchanged.
- Jira performs the same template rendering before POST. Invalid template/existing note/
  definite HTTP rejection leaves fields editable. Known-key local failures retain their
  cause and offer same-dialog GET-only recovery, with a scoped native external opener.
- Native tests exercise separate Server/Cloud folder-based sources, ordinary and Jira
  creation, repeated summaries, pre-dispatch failures, HTTP 400, post-dispatch local
  failure, reopen/restart recovery and exactly-one/no-replay mutation counts.
- Startup root cause was real source/dependency trees under the dev vault config.
  Approved repository relocation and session move reduced actual renderer readiness
  ~21.7s → ~2.3s, and `vault.load` ~19.3s → ~0.097s. A separate cold-process sample
  reached ready in ~4.3s end-to-end. All ten plugins loaded; the unresolved real record
  was preserved. `yarn check:vault-layout <vault>` detects recurrence.
- Abrupt-restart native coverage also exposed a zero-length activity log. Desktop
  history now publishes through a complete temporary file + atomic rename, preserving
  the old complete file until replacement; non-filesystem hosts keep the adapter fallback.
- Current checks: 872/872 offline; broad native 47/47 (1.15.1 Minimal), 41/41
  (1.10.3 default); final narrow-recovery UI refinement has its own affected repeat.
  Retained evidence: `tmp/kanban-v2/startup-creation-review-20261124/`.
- New creation bundle is not installed yet. The earlier installed hashes above describe
  the previous increment; TEAMTEST-15 needs working-runtime recovery after the new install.
- Final UI/source/creation repeat passed **12/12 on both runtimes**, with byte-identical
  candidate artifacts and personally inspected fresh narrow recovery screenshots.
  The unrelated core preference restart race is fixed in the fixture by awaiting the
  actual core save Promise; safety journals are not flushed or replayed by that helper.
  Final candidate is in `candidate-final-build/` under the review evidence root,
  main `f15f8a396bc5d5981467d8cd6e3a9140fc6daaa34556c8e1796096759e9e2c95`.
- Subsequently installed with explicit user authorization and verified in actual dev.
  Native recovery completed existing TEAMTEST-15, created
  `Kanban Dev Review 2026-11-20/Cards/Server/sasdasd.md` and persisted its exact binding.
  The journal is empty; reopening creation is editable with no unresolved record.
  No new issue POST or status transition. Details and the credential-output incident
  are recorded in the authoritative interaction checkpoint; rotate the affected tokens.

### 2026-11-25 dev regressions

- `v2-review-creation`: with the inherited main template and separate folder-based
  Server/Cloud views, reject an invalid explicit filename before POST, keep the
  form editable, and accept a dotted Summary as the default Markdown name.
- `v2-note-actions`: simulate a system trash refusal at the host boundary, prove
  one attempt and unchanged content, then verify a deliberate second action in
  native vault-trash mode moves the note to `.trash`. Keep actual unknown outcomes
  guarded (`noteActionServiceV2.test.ts`). The working Flatpak failure was recorded
  by core Obsidian; the tests do not alter the working vault's trash setting.
- `v2-local-drag`: use CDP hit tests on short and wrapped title text and the
  neighboring gap, click the gap without opening the note, then drag from it and
  verify the persisted local property. Fixture notes must be indexed before the
  Base opens to avoid false results from collapsed no-value columns.
- Final Obsidian 1.15.1/Minimal and 1.10.3/default runs: 12/12 creation/recovery
  and 15/15 local note actions/drag each. Normal dark and narrow light card/alert
  screenshots were reviewed. Subsequently installed into closed dev with
  authorization, replacing only `main.js`; working-vault smoke test is pending.
  Artifacts and reports:
  `tmp/kanban-v2/dev-regressions-20261125/`.

### Nested sibling order and visual separation

- `v2-hierarchy` reproduces the old mismatch on a pair of nested children with
  different real grouping values. The insertion line must appear, DOM order
  must change, and the saved ranks must survive a physical restart.
- The child's menu separates/restores that child; the parent's menu applies
  the operation to its visible immediate children. A separated child keeps its
  parent badge and its own descendants and renders in its own status column.
  A separate restart proves the view-only override is durable; restoring it
  uses the previous sibling ranks. All note bytes and the Jira ledger remain
  unchanged. Older nightly builds don't recognize the new optional view key;
  regroup or keep a backup of the `.base` before downgrading.

- Per-board settings still use one guarded Apply because membership/columns/routing are
  one configuration contract; the autosave change applies to global settings.
- Existing-file-only Base sources still cannot create cards without an explicit source
  change. This is not repaired by silently widening filters or creating hidden notes.
- Cross-column rank insertion for Jira/local-property mutations, physical mobile and the
  larger Kanban roadmap remain separate from this ordinary-placement regression.
- The previous candidate is superseded by the explicitly authorized final candidate.
  Working-runtime verification and maintainer acceptance remain pending.
