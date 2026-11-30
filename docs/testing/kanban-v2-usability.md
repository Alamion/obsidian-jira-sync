# Kanban usability correction — 2026-11-20

Historical verification. Folder resolution and Reporter/creation layout were subsequently
corrected in `docs/testing/kanban-v2-interaction-defaults.md`; use that report and the project
skill for current behavior rather than treating this earlier increment as the final contract.

## Accepted behavior

- Local creation has one input: note name. Folder and template resolve from independent
  global/view settings; folder controls use the existing native `FolderSuggest`.
- Aggregate local columns initialize their first configured value, still requiring the
  existing grouping-property reservation. Jira-mode ordinary creation/moves do not write status.
- Creation controls use the shared grid owner with stacked narrow layouts. History has
  an independent outcome filter and separated pagination/action rows.
- Ordinary cross-column projection no longer waits for the previous disk acknowledgement.
  Jira/property mutations retain their original wait, source identity and CAS guards.
- Jira chooses the initial status. Cloud can expose initiality through the assigned workflow's
  initial transition; Server/permission/ambiguity fallback is unknown, never a guessed first status.
  Creation needs no manual initial-status review or status binding. Canonical GET places the
  card in its actual configured column, regardless of the column that opened creation.
- Jira note name is optional and defaults to the sanitized Summary. Collision checking is
  still before the single POST. No automatic transition, duplicate POST, overwrite or rollback.
- Initial-status expectations already captured in durable records remain readback guards;
  learning workflow initiality later does not rewrite an old recovery record's contract.

## Verification

- **846/846** offline unit tests, TypeScript, scoped ESLint and `git diff --check`.
- **28/28** isolated Obsidian **1.10.3** native assertions:
  `v2-creation`, `v2-jira-creation`, `v2-us3`, `v2-onboarding`.
- After the final recovery-guard adjustment, **9/9** fresh Jira-creation/onboarding assertions.
- Two physical ordinary cross-column gestures each project under **250ms** while the first disk
  acknowledgement is intentionally held; unchanged note bytes and zero Jira requests.
- Same-column physical ranking, exact-note navigation, required fields, ambiguous workflow
  cancellation, account changes, pending moves, durable lost creation responses, physical restart
  and GET-only recovery remain covered.
- Folder suggestions were opened in native board settings; independent template overrides and
  name-only forms were exercised, including reserved aggregate creation.

### New-user journey, not a prepared Kanban board

`tests/e2e/board/v2-onboarding.mjs` starts with blank isolated account fields and no Kanban
defaults/policy/bindings/config. It enters account settings through the native plugin tab,
opens an empty native Table Base, selects Jira Kanban through the native view picker, configures
two columns in one settings Apply, creates/moves the first ordinary card, and creates the first
Jira issue with Summary only. The native source folder is inferred. Cloud workflow initiality
is available, but no status-ID binding is seeded or required. Opening creation from Done still
places the resulting Jira card in To Do, with one POST and no transition.

Boundaries: actual Obsidian/Electron UI and persistence, **mock Jira**, isolated profile/vault.
Native Base source/grouping setup is represented by its normal YAML, not a full click-through
of Obsidian's own Base/file/folder creation controls. This is not a new real-Jira creation claim.
Read-only live discovery separately found Cloud workflow APIs available and the corresponding
Server workflow-search/project-scheme endpoints unavailable on the tested Server.

### Visual acceptance

Personally inspected fresh screenshots after the last UI edit:

- Jira Server EN dark normal and RU light narrow/short: stable Connection/Project/Issue type
  alignment, wrapped explanations, individually scrolling fields and unobstructed footer.
- Local creation EN dark normal and RU light narrow: one name field and separated action row.
- History EN dark normal and RU light short: independent outcome filter, readable rows,
  separated pagination/buttons and a scrolling result region.
- New-user first Jira form with blank optional note name, then both resulting cards on the board.

Retained evidence: `tmp/kanban-v2/usability-evidence/`, including the 28-assertion report and
`final-jira-onboarding-report.json`. Native runs:
`/tmp/obsidian-board-e2e.SCSarX` and `/tmp/obsidian-board-e2e.yGI3eB`.

## Delivery

Version remains **1.7.5**; no commit, release or working-vault activation is implied.
The guarded existing updater consumes the newly staged
`tmp/kanban-v2/dev-rollout/followup-package.json`. It refuses active/uncertain operations,
backs up the installed files and settings, validates artifact hashes, preserves settings and
reloads only the dev plugin. Installation remains a separate working-host action.
The staged package passed an actual isolated-host updater/hot-reload smoke with byte-identical
settings. This smoke does not activate the user's working dev vault.
