# Maintainer usability correction

## Requested acceptance

- Visually inspect/fix Jira/local creation and history in the real host, normal/narrow,
  light/dark, EN/RU, including control alignment, footer separation and keyboard access.
- History needs an independent outcome/result filter, not only severity.
- Local creation asks only for a name. Template/folder remain inherited settings; folder
  reuses the existing native `FolderSuggest`.
- Eliminate the measured pause between successive ordinary cross-column moves.
- Walk the clean-install Jira + ordinary-note journey and remove avoidable setup work.

## Verified reuse and discovered gap

- Reuse `JiraCardModal`, `LocalCardModal`, `BoardActivityModal`, native `Setting`,
  `inspectorLayout` and `cardLayoutStyles`; no new parallel form/notification system.
- `BoardActivityModal.pages` never received the class its spacing rule targets. The search
  wrapper also lacks a full-width rule, unlike its child input. Fix shared owners.
- Creation settings already share one editor globally/per-view and use `TemplateSuggest`;
  add existing `src/settings/components/FolderSuggest.ts`, not a new picker.
- `V2BoardSurface.preflightIntent` waits for `ViewPlacementQueueV2.waitForIdle` for **ordinary**
  moves too, and its drop awaits that preflight. This defeats the queue's immediate projection
  for a second cross-column gesture. Ordinary preflight may validate current exact note/source
  and projected configured destinations synchronously; persistence still uses the queue's
  serialized exact-origin CAS. Jira/property mutations retain their original wait/guards.
- Same-column held-save tests did not cover this cross-column bottleneck. Add a physical
  cross-column held-ack regression with a tight projection/next-gesture bound and zero requests.

## Initial Jira status

Jira itself chooses initial status; no status override or post-create transition is allowed.
Investigate workflow metadata rather than treating a list of project/type statuses as ordered
workflow semantics. Remove a manual initial-status prerequisite where current evidence can be
obtained automatically. Unknown capability must not lead to guessed status IDs or duplicate POST.

Local aggregate columns need a deterministic creation value without a second form input:
use their first explicitly configured represented value as the documented local creation default.
This is local-note initialization only, never inference of Jira workflow initiality.

## Implemented correction, verification in progress

- Ordinary cross-column preflight now validates the current exact file/source/config against
  the projected placement, without waiting for the disk acknowledgement. Jira/property-writing
  paths still wait and preserve their captured mutation guards.
- Local form is name-only, using captured inherited folder/template. Global/per-view folder
  settings reuse `FolderSuggest`; aggregate local initialization uses the first configured value.
- History adds independent outcome selection and fixes pagination/footer/control spacing.
- Jira Cloud discovery resolves project/type → workflow → unique initial transition. Missing
  permissions, unsupported Server endpoints and ambiguous metadata yield unknown, never guessed
  initiality. Existing reviewed policies remain compatible, but no review/save/reopen UI is
  required for new scopes. Canonical readback
  chooses the actual configured column, not a synthetic status or transition.
- Creation can begin from any configured status column, even with known workflow initiality
  and no status bindings. Known initiality guards readback only; it must not reintroduce manual
  setup by gating the selected column on a separately configured status-ID binding.
- A missing canonical status, project/type mismatch or an unrepresentable canonical local
  status preserves partial-creation recovery; never repeat the creation POST automatically.
- Jira's separate note name is optional: reuse `src/tools/sanitizers.ts:sanitizeFileName`
  to derive it from Summary when blank. Existing explicit names still win; path collisions
  remain pre-POST errors, never overwrite a note. This removes duplicate title entry.
- First isolated host run: 19/19 creation/move/history assertions, including **two cross-column
  gestures under 250ms each while the first acknowledgement is held**, unchanged ordinary note
  bytes and zero Jira requests. Separate creation run: 5/5 including Server without manual policy,
  Cloud canonical binding and lost-key restart/GET-only recovery.
- Final correction: **846/846** units, TypeScript/scoped ESLint, **28/28** native assertions and a
  final **9/9** Jira/onboarding repeat. The added `v2-onboarding` suite starts with blank account
  fields and no plugin board configuration, enters settings through native UI, switches an
  empty native Base to Kanban, creates/moves the first ordinary card and creates the first
  Jira card with Summary only, without manual status policies or bindings.
- Acceptance details/limitations: `docs/testing/kanban-v2-usability.md`. This journey uses actual
  Obsidian with mock Jira; it does not claim new live-Jira mutations or activation in the user's
  working vault. Fresh normal/narrow/short EN-dark/RU-light screenshots were personally inspected.
