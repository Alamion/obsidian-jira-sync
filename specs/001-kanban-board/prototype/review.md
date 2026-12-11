# Kanban V2: review before G1

## Open the prototype

Run `node specs/001-kanban-board/prototype/serve.mjs` from the repository, then open <http://127.0.0.1:4177>. The loopback server serves an explicit allowlist of prototype assets; it cannot read settings or proxy Jira. Stop with Ctrl+C. Reload resets every change, including positions and note operations.

The approved reference was relocated from `docs/prototypes/kanban-v2/`. All nine
approved asset digests are unchanged; only paths in `approved.sha256` changed.
The dated journeys/checkpoints below are historical, not permission to rerun live
Jira provisioning or a description of the current production UI.

This is an interactive UX model, **not a plugin installation**. Every card is a sample note. It does not write notes, Jira, Timekeep or configuration. Dragging, timer buttons, binding confirmation, errors and refresh are simulations. Native Bases controls are context labels, not a replacement implementation. JSON/history and mapping are sketches: bounded lazy inspection, completion and sandboxed execution remain future work.

## Review journeys

1. At 1920 px: inspect five expanded columns and two collapsed strips. Use only on-board chevrons for collapse; click their edges, not just the glyph. Settings control width and independent accent/background/title colors, with reset, not collapse.
2. Configure this view's card blocks/description, switch to Process Jira and verify independent inheritance. Try global defaults and reset this view to inherited values.
3. Move an ordinary note in both My stages and Process Jira, including the one containing a Jira-looking key. It moves locally and never opens a Jira-route choice; each view retains its own placement. Jira-bound cards still require Jira routing, never an auth-failure fallback. Inspect binding confirmation under Data and mapping.
4. Move a Jira card out of Review and back: the aggregated column requires a choice of Review or QA. Escape cancels.
5. Inspect omitted statuses using the count; change to a single fallback column. Filter by title/key/tag. Card links, tags and timer controls must not open the note.
6. Try ownership-unavailable, local-unconfirmed and Jira-unknown states. Read their different explanations. Refresh is explicitly simulated, not recovery evidence.
7. At narrow width, use Tab/Enter and Escape for settings/cards; use horizontal board scrolling. Review dark and light themes.

## Six review corrections — 2026-11-12

- Columns now contain enough sample notes to exercise their independent vertical scroll. Wheel inside one column; its header, neighbours and the page stay in place, including at scroll edges.
- Search for `Упростить`: zero-match columns temporarily become strips. Clear search: previous manual state returns. Previously collapsed columns do not auto-expand, even for a matching card. Explicit expansion during one query is transient.
- The three-dot menu now includes open/rename, unbound local duplication, copy link, create before/after, column/position choice, up/down/top/bottom and confirmed note deletion. Try cancellation. Copying a link uses the real clipboard only when its explicit Copy button is clicked; the link itself is a fictional prototype note path.
- Drag a card into a specific gap or use Move → column → position. The insertion marker identifies the exact position. Same-column ordering does not ask for Jira transitions. Rankings/ordinary-note column choices belong to this view, not Jira Rank or synced note properties.
- A duplicated Jira card is a local note: no copied issue key, binding or running timer. Deletion is presented as note trash, never remote issue deletion. Note writes are disabled for the modeled ownership/verification/recovery faults.
- Source comparison used `../obsidian-kanban/src/components/Item/ItemMenu.ts` and its note-centric operations; no neighboring plugin code/settings were modified. Fileless text-card splitting, new-note-from-text conversion and date/time rewriting were not copied into this note-first board.

These changes revise the prototype, not the old V1 live board below. G1 requires another review; “looks better” plus correction requests is not recorded as approval.

## Context-menu and color follow-up

The three-dot button now opens a compact anchored menu with icons/groups, not a modal. Use arrows/Home/End and Escape; click outside to dismiss. Confirmation/parameter dialogs appear only after selecting an action. Header title, count and chevron share the same text color, even after a custom header color is selected.

Automatic top accents now use `docs/prototypes/kanban-v2/status-colors.mjs`: nine families with 263 declared RU/EN aliases. Completion/closed/resolved variants are green, review/testing amber, active work purple, ready blue, blocked/error red, waiting warm orange, deferred muted purple and inbox/archive neutral. Lookup normalizes spelling format, not Jira targets; conflicting represented families remain neutral. Manual accents override presets; resetting removes the override and resumes automatic naming-based colors. Initial sample accents are inferred, not saved manual choices.

## Row layout and timer follow-up

Open Settings → Cards. Each field has its own visibility toggle: assignee and status are no longer coupled. Drag a field by ⠿ beside another chip to combine them in one row, or into the bottom drop area to create a new row. Rows support up/down buttons; the folded “Place without dragging” controls provide field/row/position selection. The simple builder allows three cells per row, not arbitrary nested splits. Hidden fields keep their chosen positions. The preview updates immediately with labeled demonstration data; the board changes only on Apply, and Cancel discards the draft. The initial row groups are tags, assignee+status, priority and Timekeep.

The sample starts with one running and one stopped timer: prominent total time, current-session time in parentheses, a pink stop square and teal play triangle, both with 44px targets. A single in-memory clock advances running time without rerendering the cards; stop freezes it. These are still simulations, not native Timekeep operations. Hiding/repositioning a field does not start/stop the timer; preview controls are inactive.

**Final timer-size correction**: visuals are reduced to roughly two-thirds: 30px control footprint, 18px symbol, 12px total and 10px session text. Button backgrounds and borders are removed in both states/hover; only the symbols retain their state colors. A transparent extension keeps the effective click area 44px. The maintainer accepted the rest of the design with this correction; no product implementation is started by that feedback.

## Live-data experiment

The maintainer separately authorized disposable test stands. The UX model above intentionally remains credential-free/non-writing. A separate vault is prepared at `tmp/kanban-v2/live/vault` with newly created dedicated tasks **TEAMTEST-9** (Server) and **KBSMOKE-2** (Cloud). The local provisioning ledger is `tmp/kanban-v2/live/provisioning.json`; it contains no credentials. Credentials exist only in the private ignored vault settings. Never share that vault's `.obsidian/plugins/jira-sync/data.json`.

Run **manually**:

```bash
bash tests/e2e/prototype/open-live.sh
```

This opens a separate Obsidian profile using the tested 1.10.3 runtime; it does not replace the working plugin. The extracted test runtime uses the same `--no-sandbox` flag as the isolated e2e harness, not a change to the normal installed app. Enable community plugins if Obsidian asks, then open `Live Jira.base` in that vault. This board uses the **existing V1 implementation**, not the V2 UX shown in the browser. Its actual isolated-host read-only smoke passed: exactly the two dedicated notes are displayed and their bytes remain unchanged. Real bidirectional changes in this new sandbox have **not** been exercised. Evidence: `tmp/kanban-v2/live/readonly-host.json` and `tmp/kanban-v2/live/readonly-host.png`.

- **Obsidian → Jira**: use the card's Move to menu or drag between available Jira-status columns. Only the two dedicated issues belong to the experiment. Observe the actual issue in Jira using its card link. These are real transitions, not prototype simulations.
- **Jira → Obsidian**: change one dedicated task in Jira, explicitly select its matching connection in plugin settings, open that issue note and run Get current issue from Jira. Observe the note and board. No webhook or automatic general Jira polling is implemented. Pending-operation recovery is a different mechanism.
- Do not introduce other issues, change Jira workflows or copy this private profile into a working vault. Local-stage independence, V2 exact-file bindings and new UI are not proved by this V1 exercise.
- Close this separate Obsidian normally when finished. Dedicated tasks are retained for review; no automatic deletion, reversal or restoration of Jira changes occurs.

Provisioning used only reviewed projects `TEAMTEST`/`KBSMOKE` and one create per stand. `tests/e2e/prototype/prepare-live.mjs` refuses a second provisioning run, including after an uncertain response; inspect/reconcile its ledger instead of retrying. No credentials or arbitrary-key input are added to the static server. Existing transport acceptance is not proof of V2 UI integration.

## Approval record

**G1: APPROVED — 2026-11-12.** Maintainer's explicit approval in this conversation, immediately after the compact transparent-timer revision: «Да, теперь всё устраивает, можем фиксировать текущий вид и продолжать.» This closes T010, not product acceptance or working-vault deployment authorization.

Approved assets are pinned in `docs/prototypes/kanban-v2/approved.sha256`; verify from the repository root with `sha256sum -c docs/prototypes/kanban-v2/approved.sha256`. Scope includes mixed local/Jira cards, precise order, independent column scroll/search collapse, three colors/presets, compact card context menu, row-based layout and the final compact transparent timers. Native entry/origin proof is in `docs/research/kanban-v2-native-probe.txt`; final UX proof is 51/51 at `/tmp/obsidian-board-e2e.J3Yc5k`.

T008 native Timekeep writes and T009 isolated executable mapping preview remain independent unverified gates. No git commit/release, deployment or neighboring-plugin change is implied by recording this approval.
