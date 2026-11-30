# Kanban Bases spike — results

> Historical experiment. Its implementation/runner were retired; the paths and
> commands below are evidence, not current instructions. See
> `docs/research/README.md` and `specs/001-kanban-board/legacy-path-cleanup.md`.

Date: 2026-11-10
Environment: Obsidian **1.15.0** (dev vault), plugin `jira-sync` 1.7.5, `obsidian` typings 1.12.3.
Goal: validate the Bases custom-view approach before writing the full Kanban spec.

## What was built

- `src/spike/kanbanSpike.ts` — minimal custom Bases view `jira-kanban-spike`.
- `src/main.ts` — temporary `registerKanbanSpike(this)` call.
- Vault-only test data:
    - `spike-cards/` — 7 notes with statuses, URLs, wikilinks, markdown links, labels, parent/subtask.
    - `spike-kanban.base` — Base with `groupBy: status`, card order, and `spikeColumns`.

The spike is intentionally isolated: it writes only to `spike-cards/` and does not call Jira.

## Verified on the live app

| Capability                                  | Result                                                                                                                                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `registerBasesView` / custom view rendering | Works on 1.15.0. The view appears in the Base view switcher.                                                                                                                              |
| Native grouping                             | `data.groupedData` returns groups by the Base's `groupBy` property.                                                                                                                       |
| Card properties                             | `config.getOrder()` is honored; properties render.                                                                                                                                        |
| `Value.renderTo`                            | Renders wikilinks (`[[Status]]`) and list values (labels) natively.                                                                                                                       |
| URLs                                        | Plain URL strings render as text; a custom `<a>` fallback is required.                                                                                                                    |
| Markdown links                              | `[KAN-7](https://...)` renders as raw text; explicit parsing is required.                                                                                                                 |
| Empty columns                               | `groupedData` does **not** synthesize empty groups; our own column list is required.                                                                                                      |
| `config.set`                                | Persists arbitrary keys in the `.base` view config (`spikeColumns`, `spikeProbe`).                                                                                                        |
| Config persistence                          | `spikeProbe` survived full app reload; the value was not overwritten.                                                                                                                     |
| Frontmatter write                           | `app.fileManager.processFrontMatter` moved a card's `status`; the board re-rendered.                                                                                                      |
| Subtask nesting                             | `parent_key` → nested child card works; parent and child may be in different columns.                                                                                                     |
| Orphan subtask                              | Child with a missing parent stays top-level with a "parent: ... (not in base)" badge.                                                                                                     |
| Column colors                               | Stored via `config.set('spikeColors', JSON.stringify(...))`; same persistence path as `spikeProbe`. Mouse click was not automated (Xwayland pointer control), but the handler is trivial. |
| Hot reload                                  | `registerBasesView` is **not** refreshed by hot-reload. A full app reload is needed to pick up a new view factory.                                                                        |

## Important finding: `groupOrder` is unsafe for Jira boards

Obsidian 1.14.3+ added `BasesConfigFileView.groupOrder`. On 1.15.0 it:

- orders groups;
- **filters out entries whose group value is not in the list**;
- does **not** create empty groups.

Example: with `groupOrder` listing `To Do / In Progress / Review / Done / null`, the note with `status: ""` disappeared and the empty `Review` column was not rendered. For Jira, where statuses are dynamic, this can silently hide issues. Therefore:

- do not rely on `groupOrder` as the source of truth for board columns;
- keep our own `columns` config (value/order/color/WIP);
- still use `data.groupedData` for grouping, then merge with configured columns.

This also means there is no reason to raise `minAppVersion` to 1.14.3 for Kanban. Keep the current baseline (1.10.1; optionally 1.10.2 for `createFileForView`).

## Other findings

- `NullValue.toString()` / missing frontmatter can produce the literal string `"null"`. Guard derived/optional fields (`parent_key`, etc.) against `null` and `undefined`.
- Native renderer changes `innerHTML` even when it only outputs text, so fallback checks based on `innerHTML === before` are unreliable. Parse markdown links explicitly before calling `renderTo`.
- Custom view options are stored as extra keys in the `.base` view object. This is a good place for `columns`, `columnStyles`, `wipLimits`, and other board settings.
- `groupBy.property` in the serialized `.base` is normalized from `note.status` to `status`; `order` entries are normalized similarly. Do not assume `note.` prefixes in raw YAML.
- A full app reload is **not** required for development. The working loop is: build → run `Hot Reload: Check plugins for changes and reload them` → close the Base tab → reopen it. Automatic hot-reload may miss a build; the manual check is reliable. The already-open view instance keeps the old factory until the tab is reopened.
- `Plugin.registerBasesView()` registers a cleanup callback that calls the Bases plugin's `deregisterView()` on unload, so re-registration is supported; the open leaf still needs to be recreated.

## Second round: dev loop, colors, subtasks

### Dev loop without full app reload

Confirmed on 1.15.0:

1. `yarn run build`
2. Command palette → `Hot Reload: Check plugins for changes and reload them`
3. Close the Base tab.
4. Reopen the Base (`obsidian://open?...` or Explorer).

The new build marker (`build v4`) appeared in the view. A full app reload was not needed. Automatic hot-reload did not always detect the build; the manual command is the reliable trigger. The reason the open tab shows old code is that the existing `BasesView` instance keeps the factory it was created with; reopening the tab creates a new instance from the re-registered factory.

### Colors

Colors are fully possible because the custom view owns the DOM:

- per-column border, header tint, header text color, dot color;
- tested with `color-mix(in srgb, <color> 12%, var(--background-secondary))`;
- stored in the view config as a JSON string: `spikeColors: '{"To Do":"#9e9e9e",...}'`;
- persisted across tab reopen and app reload.

Limitations:

- `BasesViewRegistration.options` has no color-picker type, so the color UI must be our own (a small popover/modal) and persist via `config.set`.
- Native Bases/Kanban will not understand our color config; it is per-view and plugin-specific.
- CSS `color-mix` requires a modern Electron; Obsidian 1.15 supports it. Provide a plain fallback (solid border/dot) for older versions.

### Parent/subtask drag independence

Data layer: fully independent. Each note has its own `status`; writing the child's property does not touch the parent and vice versa. Verified:

- move child SPIKE-5 → Done: `child.md` = Done, `alpha.md` stayed To Do;
- move parent SPIKE-1 → Review: `alpha.md` = Review, `child.md` stayed Done;
- explicit cascade parent + children → In Progress: both notes changed.

UI layer:

- Nested child cards need their own drag start and **must call `event.stopPropagation()`**, otherwise the parent card's dragstart also fires. The same applies to clicks: a child click must not open the parent note.
- When a nested child is dropped on another column, only its status changes; visually it stays nested under the parent card, which remains in its own column. The drop target is a status target, not a re-parent operation. This is a deliberate UX choice; the child's status badge shows the change.
- Dragging the parent changes only the parent. Cascading to children should be an explicit action (modifier key or context menu), not the default: in Jira, parent and subtask transitions are independent and may have different workflows.
- Re-parenting a subtask (dropping it onto another parent card) is a separate feature: it requires updating Jira's `parent` field and is out of scope for v1.
- Alternative display mode: flat cards with a parent badge. Then children move between columns naturally, but the "grouped under parent" requirement is lost. Offer `nested` (default) and `flat` modes.

## Autonomous dev harness

The spike now has a fully autonomous harness that does not touch the user's display, focus, clipboard, or Obsidian profile:

```bash
yarn test:e2e:spike
```

What it does:

1. builds the plugin (or reuses `main.js` with `SKIP_BUILD=1`);
2. creates a throwaway vault in `/tmp/opencode/obsidian-spike-e2e.*` with `spike-cards/` and `spike-kanban.base`;
3. starts `Xvfb` on a free display (`:99`+);
4. starts a separate Obsidian instance with its own `--user-data-dir` and `--remote-debugging-port`;
5. sets `localStorage["enable-plugin-<appId>"] = "true"` and reloads the page to bypass the "Trust author" modal;
6. runs `tests/e2e/cdp-spike.mjs` over Chrome DevTools Protocol;
7. writes `e2e-report.json` and `e2e-final.png` into the workdir;
8. kills only the processes it started.

Files:

- `tests/e2e/run-spike.sh` — orchestrator.
- `tests/e2e/cdp-client.mjs` — dependency-free CDP client (Node 22 global `fetch`/`WebSocket`).
- `tests/e2e/enable-plugins.mjs` — trust/restricted-mode bypass.
- `tests/e2e/cdp-spike.mjs` — assertions.
- `tests/e2e/fixtures/` — vault fixtures.

Useful env vars:

- `SKIP_BUILD=1` — do not rebuild.
- `OBSIDIAN_BIN=/path/to/obsidian` — explicit binary.
- `E2E_DISPLAY=105`, `CDP_PORT=9230` — pin display/port.
- `E2E_WORKDIR=/tmp/...` — reuse a workdir.
- `SPIKE_BUILD=v5` — expected build marker.

Result at the time of writing: **20/20 checks passed**. It verifies plugin load, view registration, build marker, columns (including empty ones), cards, link rendering, colors, parent/child independence, explicit cascade, `stopPropagation` for child drags, DOM drop to a column, and `config.set` persistence.

Why this is safe:

- Obsidian runs on a virtual X display, never on the user's `:0`.
- It uses a separate `--user-data-dir`; the user's profile and vault are untouched.
- CDP gives DOM-level control; no mouse/keyboard/clipboard events are sent to the user's session.
- The harness is self-contained and cleans up its own Obsidian/Xvfb processes.

Limitations:

- Requires the Obsidian binary and `Xvfb`; not CI-ready without providing both.
- Tests DOM `DragEvent` handlers; OS-level pointer drags (Sortable) can be added later through CDP `Input.dispatchMouseEvent`.
- The first run may download an Obsidian update into the throwaway profile; subsequent runs are faster.

## Implications for the spec

1. **Kanban view**: use `data.groupedData` for groups, but render columns from our own config so empty columns and ordering are deterministic.
2. **Cards**: use `config.getOrder()` for visible properties; render with `Value.renderTo`, then apply explicit URL/markdown-link handling.
3. **Subtasks**: derive children from `parent_key`; support `nested`/`flat`/`hide`; show orphan badges. In `nested` mode child drag changes only the child status and calls `stopPropagation`; parent drag changes only the parent. Cascading is an explicit optional action. Re-parenting is out of scope for v1.
4. **Colors/WIP**: store in the view config via `config.set`; colors can drive border, tint, header text and dot; default colors can come from status category if present. Custom color UI is required because there is no color-picker option type.
5. **Drag**: write via `processFrontMatter`; for status boards, use Jira transitions instead of a field write. Sortable is still the right drag layer; the spike only validated the write path because Xwayland blocked synthetic mouse drags.
6. **Version**: keep `minAppVersion` at 1.10.1 (or 1.10.2); do not require 1.14.3.

## Cleanup notes

- `spike-cards/` and `spike-kanban.base` are test artifacts in the vault, not part of the plugin repo.
- The spike is registered unconditionally in `src/main.ts`; remove or evolve it before a release.
- `spike-kanban.base` now contains `spikeColumns`, `spikeProbe` and `spikeColors` written by `config.set`; this is expected.
- The running app in the dev vault is Obsidian 1.15.0; the `groupOrder` test above was done there. The plugin baseline remains 1.10.1, so do not rely on 1.14.3+ APIs without a runtime guard.
