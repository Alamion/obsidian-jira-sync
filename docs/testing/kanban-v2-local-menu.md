# Local-property reservation and menu moves: reuse decision

## Next increment: local warning styling and local drag

Reuse the current local worker state, card move-state region, retained outcome, native icons/buttons
and theme tokens. Extract the repeated local warning composition into one local owner; do not
create a second notification store. Separate the short warning title, exact property/path metadata,
explanation and read-only action.

For local cross-column drag, reuse `BoardDrag`/Sortable provisional DOM restoration and the current
captured coordinator/preflight/result path. Add only a note-first grip and permission projection.
Capture at drag start, never at drop. Native data/config changes invalidate the gesture; no optimistic
property write, manual ranking, ordinary placement in Jira mode or outbound Jira dispatch.

## Maintainer review: descriptions, picker and uncertain-state evidence

The first picker reused legacy buttons/repeated Allowed text and put the entire path in its
heading. Replace only its local-note variant with the existing compact inspector layout and
whole-row accessible action styling. Extend the existing row factory rather than copy its
keyboard/hover/focus implementation; keep the legacy Jira action-choice path unchanged.

Reservation copy must describe three distinct outcomes: add protection, remove the last
reservation, remove one reservation while other owners keep protection. Revalidate the
displayed owner set during confirmation so a concurrent ownership change cannot silently
change the scope the user agreed to. Reproduce local-unconfirmed with isolated lost-ack faults;
no production debug command or real-stand fault injection.

### Review implementation

- `LocalPropertyModal` now selects action-specific scope/owner copy. Last-owner release explicitly
  warns that subsequent synchronization can overwrite the property; shared release explicitly
  keeps protection and removes this view's local-write permission only. Note values are not reset.
- `V2BoardSurface.openLocalProperty` freezes the reviewed owner set and checks it again during
  confirmation/serialization. A concurrent owner change requires reopening the explanation rather
  than silently turning a shared release into global removal.
- `KanbanMoveModal` has a supported local-note variant; the legacy Jira picker/action flow is not
  restyled. It uses `inspectorLayout`, a native title, separate note title/path, bounded scrolling
  targets and Cancel. Allowed targets are whole-row actions; blocked targets keep readable reasons.
- `inspectorActionRow` and `inspectorNoteRow` share native button ownership and Enter/Space
  activation. Existing inspector hover/focus/theme rules are reused. The local choice grid is
  deliberately more specific than the base inspector row so icons stay at the trailing edge.
- The uncertain-state check is a deliberately failed acknowledgement in a disposable vault:
  the card and retained board outcome expose **Refresh local value** only while verification is
  unresolved. A failed read retains the guard; successful reads and later native edits resolve it
  without replay or rollback. The normal success path does not show this error state.

Use the existing native board/note menus, `KanbanMoveModal`, `inspectorLayout`,
`StatusRefreshModal` confirmation layout, card move-state styling and ownership/coordinator
services. No new UI framework, routing shell, notification system or journal.

The only missing composition is a localized asynchronous reservation confirmation:
`ConfirmModal` has hardcoded Yes/No, no error/progress lifecycle and closes before work;
do not use it for a scoped durable permission change. A focused local-property modal will compose
native Setting rows and the existing compact inspector/confirmation styles.

- Board-menu reserve/release explicitly confirms plugin-wide property protection and exact owner.
  It does not change the saved board mode, columns, note contents or Jira.
- Scope/lifecycle must be checked again inside ownership serialization, not just before opening.
- Local move selection reuses `KanbanMoveModal` and the same captured intent/coordinator.
  Opening/cancelling and target preflight cannot write. No-value/ambiguous targets stay blocked.
- Keep local-unconfirmed separate from Jira pending. Project worker state onto existing card-state
  UI, offer read-only local Refresh even after grouping/mode changes, and retain a last outcome
  when native filters remove the card. Fresh note events may coalesce a persisted observation,
  never a write/retry. Note mutations cannot bypass the uncertain exact-file barrier.
- No drag, same-column positioning, Jira dispatch or arbitrary global reservation management in
  this increment. Verify native Cancel/confirm/move/uncertain/Refresh/restart with loopback-only
  fixtures and fresh EN/RU light/dark normal/narrow screenshots after the final UI edit.

## Implementation owners

- `src/kanban/settings/LocalPropertyModal.ts`: compact native confirmation with plugin-wide
  protection/effect/other-owner rows, Cancel and explicit reserve/release. The saved view must
  already have a durable ID; mode/grouping/origin and modal lifetime are rechecked on confirmation.
- `src/kanban/moves/propertyOwnership.ts`: optional scope guard runs after queued lease acquisition
  and again inside settings serialization. Closing a queued confirmation cannot grant permission.
  Only the current owner is changed; other views are neither removed nor implicitly authorized.
- `src/kanban/noteActions.ts` accepts optional menu composition; `V2BoardSurface.ts` adds local
  Move/Refresh only where relevant. Existing Jira-mode six-action menus remain unchanged when
  no independent local uncertainty exists.
- `src/modals/kanbanMove.ts` remains the shared target picker. Local preflight reads saved-origin
  evidence and current ownership, never writes or fetches Jira. Selection uses the captured intent
  and worker's fresh guards. Enter/Space have an explicit owned handler, matching inspector rows:
  host modal scopes can suppress native button activation.
- `src/kanban/moves/localMoveService.ts` owns active/unconfirmed projections and subscriptions.
  It coalesces read-only observations on later vault modify events; no interval or retry loop.
  Subscribers cannot alter worker outcomes. `kanbanRuntime.ts` blocks rename/duplicate/trash of
  an active/unconfirmed exact note. Read-only opening and links remain usable.
- `src/kanban/cardRenderer.ts` projects local uncertainty separately from Jira diagnostics/pending.
  Existing card-state classes and native buttons are reused. `V2BoardSurface.ts` retains the last
  outcome and a local Refresh action even if a native filter removes the card. Failures retain
  the exact file/property retry target; fresh reads never replay or attribute an external value.

## Checks and boundaries

- Full offline units after maintainer review: **668/668**. TypeScript and scoped ESLint passed.
- Source YAML parity: **460** Kanban keys match across EN/RU, including placeholder sets.
  The legacy validator reads checkout compiled locales and reports stale V2 keys; its zero exit
  status is not source-locale acceptance. Do not regenerate loaded-checkout artifacts to quiet it.
  Isolated builds compile the current locale sources for native acceptance.
- `tests/e2e/board/v2-local-menu.mjs` exercises the real native journey, persistence faults,
  queued cancellation, keyboard activation, uncertain/repeat/mutation guards, failed Refresh,
  later external edits, two owners, release and restart. Final native evidence is recorded below.
- Reservations are managed for the current saved local-mode view only. Global arbitrary-owner
  management/opaque-registry repair, drag/precise placement, Jira moves and physical mobile remain
  separate work. No real-stand tests or working-vault deployment.

## Usage

1. Save a local-mode view grouped by a writable note property (for example `note.stage`).
   In the board menu choose **Reserve grouping property for local moves** and confirm the scope.
2. In a card's note menu choose **Move locally…**, then one scalar destination column.
   Cancel makes no change; formula/multi-value/ambiguous/No value destinations are not writable.
3. If saving is unconfirmed, use **Refresh local value** on the card, menu or retained outcome.
   This reads persisted note data; it does not contact Jira, resend or roll back.
4. To remove only this view's protection, use **Release this view's local-property reservation**
   in the board menu. Other owners stay protected; another owner does not lend this view permission.

## Verified host pitfalls

- Wait for native grouping, matching tagged Values and a visible card before driving its menu.
  A transient controller grouping must match the saved native grouping before local capture or
  reservation is allowed; the adapter now checks that explicitly.
- Native resize/sidebar animation dismisses the owned note menu. Wait for stable geometry before
  opening it in narrow tests instead of retrying a vanished menu or adding arbitrary sleeps.
- CDP awaits returned promises: when stashing a held lease/tail in test globals, return `null`,
  not the unresolved lease. Verify queue entry before cancelling the confirmation.
- Bases may reserialize folded YAML scalars while switching/restarting views. Compare full parsed
  Base configuration for the final host-owned file, not byte formatting of its original fixture;
  note bytes and the parsed raw view config remain strictly checked.

## Initial native checkpoint (before maintainer review)

- Obsidian **1.10.3**, disposable vault/profile and loopback-only fake Jira:
  `v2-local-menu,v2-local-source,v2-local-worker,v2-ownership,v2-note-actions,v2-settings-review,v2-status-refresh`
  passed **49/49** assertions after the last implementation edit.
- The local-menu journey itself makes **zero Jira requests** and preserves note body/unrelated
  properties, native Base configuration, accounts, global defaults and both recovery stores.
  Reservations alone change the explicit ownership registry.
- Personally inspected fresh final-source screenshots: reserve EN dark 1440×1000 and RU light
  520×800; release with a remaining owner; target picker EN dark and RU light narrow; distinct
  local-unconfirmed card/outcome states in both locales/themes; failed read retaining the guard.
  Text wraps within bounds, primary confirmation actions remain visible, keyboard target selection
  works, and horizontal board scrolling remains separate from modal/card state.
- Evidence: `tmp/kanban-v2/local-menu-evidence/e2e-report.json`,
  `tmp/kanban-v2/local-menu-evidence/unit-report.json` and adjacent `local-*.png`.
  These are local gitignored artifacts, not a deployment or real-stand acceptance.

## Maintainer-review acceptance

- After the final UI edit, Obsidian **1.10.3** suites
  `v2-local-menu,v2-preview-diagnostics,v2-diagnostics,v2-origin` passed **27/27** assertions.
  This includes the formerly cancelled diagnostics/origin regression; no test job remains pending.
- Reservation, shared release and last-owner release show different explanations. A concurrent
  owner-set change blocks confirmation and requires a new review. Current values are never reset.
- Personally inspected fresh EN dark and RU light 520px screenshots: full-row destination actions,
  separate subject/path, trailing arrow/lock icons, readable blocked reasons, native Cancel,
  visible keyboard focus, and last-release headings clear of the native close control.
- Reproduced lost acknowledgement, failed local Refresh and later external edits. Local-unconfirmed
  is visible on the card and in the retained board outcome; both read-only Refresh entry points are
  available. It is intentionally absent after normal success. No replay, rollback or Jira request.
- Evidence: `tmp/kanban-v2/local-menu-review-evidence/e2e-report.json`,
  `tmp/kanban-v2/local-menu-review-evidence/unit-report.json` and adjacent screenshots.
  In particular, `local-move-selection-ru-light-520.png`,
  `local-property-release-last-ru-light-520.png` and
  `local-move-unconfirmed-ru-light-520.png` show the reviewed user-facing states.
