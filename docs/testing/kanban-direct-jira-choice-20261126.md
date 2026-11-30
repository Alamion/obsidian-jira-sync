# Direct Jira action choices after a physical drop

## Reproduction and scope

- Maintainer accepts the three-minute grouped cache, but still sees only Done
  rather than the two actions after a drag. Cache implementation is out of scope.
- Read-only installed artifact verification confirmed PC dev main exactly matches
  `1d72a131d5d31022a349664efb6c760c3cc832464f34b9c0dacd3142d0fe6993`.
  Current v3 Base has no action-pinning routing rule; live Cloud still offers 41
  and 51 for KBSMOKE-3/4/5.
- Previous live proof used the card menu then clicked the target before capturing
  the action list. It did not prove the physical drop's initial screen was clear.
- Physical drag on a copy of current user Base/notes, with the installed bundle
  and Minimal theme, reproduced the redundant one-row Done picker. Clicking it
  exposed both actions. Before screenshots retained under
  `tmp/kanban-v2/direct-jira-choice-20261126/`.
- The before diagnostic reached both forms, but its final assertion failed because
  the existing E2E helper reloads the renderer and erased an early safety counter.
  It is reproduction evidence, not a green full acceptance run. The safety guard
  is now installed after the helper's reload, before any diagnostic gestures.
- Clone-binding pitfall: use host `TFile.stat.ctime` for copied notes, not guessed
  rounding of Node `birthtimeMs`. All adaptations are confined to the private copy.

## Implementation contract

- Reuse `KanbanMoveModal.initial`, `chooseAction` and native inspector rows.
- `V2BoardSurface.openJiraMove` passes the exact already-chosen column after a drop.
  Once permissions are ready, multiple canonical actions open directly, without a
  second target-selection click. Opening never chooses/submits any action.
- Full menu keeps target selection but names **all** available actions in target
  descriptions rather than hiding multi-action targets behind a blank description.
- A singleton, blocked/unknown target, stale action and cancellation retain the
  existing fail-closed behavior. Selection still revalidates the canonical pair.
- No cache, status routing, field validators, transport, Jira configuration,
  note/Base contents or settings changes.

## Checkpoint

- Unit regressions: direct initial target, no automatic singleton submission, stale
  direct choice, full-menu labels, plus existing cancellation/revalidation cases.
- `yarn test --maxWorkers=4`: **904/904**; scoped ESLint passed.
- Production build/format passed; native **26/26** on 1.15.1/Minimal and **10/10**
  on 1.10.3/default passed on the final bundle. Additional **1/1** verifies two
  same-status actions in full-menu descriptions and directly after a physical drop,
  EN dark/RU light narrow, with Cancel leaving zero mutations.
- Read-only physical-drop acceptance on a copy of the **current user board** passed
  for KBSMOKE-3 and KBSMOKE-4: actions 41/51 appear immediately with no target-picker
  row; selecting 51 opens the correct populated/empty field form. Dispatch was
  guarded in the isolated runtime; no dispatch was attempted. Original Base/notes
  and canonical Jira statuses/fields remained unchanged.
- Personally inspected fresh current-board action/form screenshots, full-menu
  descriptions and direct-action focus in EN dark/RU light 520px, plus older-host form.
  Final evidence: `tmp/kanban-v2/direct-jira-choice-20261126/`.
- Installed only `main.js` into verified-closed PC dev with existing authorization.
  Installed hash independently read back:
  `588cf4513cfa45ec4ebff502795bef52c148106a46d6b905e5c8dbf250044dea`.
  Settings and all 57 Markdown/Base files byte-identical. Previous main backup:
  `~/.cache/obsidian-jira-sync/before-direct-jira-choice-yEV2sc`.
- Maintainer confirmed the physical-drop action chooser works in PC dev after this
  installation. The previously accepted cache behavior remains unchanged.
  No publication/version bump/commit; Android/iOS and exact 1.10.1 remain unverified.
