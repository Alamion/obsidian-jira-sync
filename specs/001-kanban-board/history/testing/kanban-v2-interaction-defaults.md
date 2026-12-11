# Kanban interaction/defaults correction — 2026-11-24

## Scenario and reuse

Maintainer feedback and implementation decisions:
`specs/001-kanban-board/interaction-review-20261124.md`.

- V2 hover and release share one target resolver in `src/kanban/boardDrag.ts`.
  Expanded headers, bodies, footers, card contents and the visible lane below short columns
  target their column. Column gaps, collapsed columns, foreign overlays and outside/off-viewport
  releases do not silently fall back to the last Sortable destination.
- Cross-column Sortable reparenting is disabled: its floating drag ghost remains, while the
  actual target receives a non-layout-changing dashed outline. Same-column sibling ranking
  still uses the existing placeholder. Header hint space is permanent so feedback cannot
  overlap the label or move the cards when a drag begins.
- Reporter is not rendered or sent, including metadata that marks it required. Jira supplies
  its standard authenticated-creator default. Assignee/custom user fields retain normal
  captured-account lookup; custom Jira validators can still return a definite creation rejection.
- Destination folder is absent from the Jira form **and its submission contract**. The creation
  owner captures inherited settings; a form cannot override them.
- Creation folder defaults to the configured global Issues folder. Explicit global/view folder
  overrides still win, including a deliberate blank override for vault root. No implicit native
  source-folder substitution remains. Source constraints are validated before creating folders;
  incompatible source/folder combinations fail closed, without broadening the Base.
- `src/tools/filesUtils.ts:ensureVaultFolder` creates missing parents using Vault APIs, tolerates
  another creator winning a folder race, and rejects file collisions. Jira directory failures
  are blocked before POST, never misreported as an unknown remote outcome.
- Creation first/last Setting rows explicitly retain 12px vertical padding. Tests inspect Issue
  type, final Priority and the single local-name control; redundant technical scope help was
  removed to keep the short modal's independently scrolling fields usable.

## Checks

- **852/852** offline tests; TypeScript, scoped ESLint, `git diff --check`.
- **30/30** actual Obsidian **1.10.3** assertions in an isolated profile:
  `v2-creation`, `v2-jira-creation`, `v2-us3`, `v2-onboarding`.
- Physical cross-column releases tested on header, footer, short-column lane, 1px inside the
  left/right column boundaries and another column's Jira title. Hover target and final placement
  agree; gaps/collapsed columns/outside-board releases cancel.
- Same-column ranking and two rapid ordinary cross-column moves while a disk acknowledgement
  is held remain covered, with zero Jira requests and unchanged note bytes.
- Missing default Issues folder is created by first local creation. Missing nested Jira
  destination is created before issue/note materialization, with no folder input.
- Required Reporter metadata no longer blocks Server creation; the mock Jira rejects explicit
  reporter overrides and assigns the authenticated user itself. Required fields, lost-response
  durability, physical restart, GET-only recovery and no duplicate POST/transition remain covered.
- New-user journey starts without Kanban defaults/config/bindings, with a configured global
  Issues folder that does not yet exist. The plugin creates it rather than demanding a second
  folder choice in the creation dialog.

## Visual acceptance

Personally inspected fresh actual-host screenshots after the last UI edit:

- EN dark normal Jira form: no Reporter or destination folder; Issue type and final Priority
  separated from their dividers.
- RU light narrow/short Jira form, including final Priority scrolled into view above fixed actions.
- EN dark normal and RU light narrow name-only local form with padding on both sides of its input.
- Cross-column ghost/target feedback, including below a short column and at its 1px-inset edge:
  static header hint spacing, unchanged column geometry and the correct target outline.

Evidence: `tmp/kanban-v2/interaction-evidence-20261124/`.
Final native run: `/tmp/obsidian-board-e2e.ZmJ4Qe`.
These suites use real Obsidian with mock Jira, not a live-Jira backend.

### One authorized live Server regression

The final bundle also ran the native creation form in a separate private Obsidian profile
against **TEAMTEST**. It created **TEAMTEST-14 / To Do**, with exactly **one** issue-creation
POST and **zero** transitions. Reporter was not manually supplied; a separate canonical GET
confirmed `reporter == creator`. The missing destination was inherited from that profile's
Issues folder and created automatically. The note was materialized and bound, and the creation
journal cleared. No workflow/schema changes were made.

Normalized evidence: `tmp/kanban-v2/interaction-evidence-20261124/live-reporter-check.json`.
Private native screenshots/report:
`/home/JRCD/.cache/obsidian-jira-sync/reporter-default-be71fc62-b45c-4afd-9777-9465fc1b1ed5/`.
The reused old runner prints hard-coded two-scope totals; those were not accepted as evidence.
The saved report was reconciled against its one actual scope/request and the canonical GET.

## Delivery boundary

Version stays **1.7.5**. No commits, Git remote writes, workflow/schema changes or working-vault
reload belong to these checks. Working installation is a separate guarded updater action.
The staged bundle passed the existing guarded updater in an actual isolated Obsidian host,
including hot reload and byte-identical settings. The smoke takes an explicit current fixture
settings path; it no longer depends on an expired hard-coded temporary vault.

Handoff filesystem observation (2026-11-24): the installed `../jira-sync/` artifact hashes
already match this package, although `tmp/kanban-v2/dev-rollout/followup-package.json` still
says `ready / installed: false`. Loaded working-host runtime and user acceptance have not been
observed. Do not blindly reapply or mark the package applied from disk hashes alone; follow
the checkpoint in `specs/001-kanban-board/interaction-review-20261124.md`.
