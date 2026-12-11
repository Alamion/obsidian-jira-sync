# First native V2 read-only surface

Date: 2026-11-13. **Initial review slice, not full T032/story acceptance.**

## Available now

- Select Jira Kanban through the native Bases view selector over an existing source. An absent config opens readable/unconfigured; rendering does not save defaults or reset native group order.
- Every eligible ordinary note is a card, without mandatory Jira key/status banners or disabled Jira action clutter. Native per-entry formulas and selected Values render without network requests.
- Draft-based board settings: workflow mode, typed represented values, column names/order and unlisted policy. Cancel is non-writing; Apply checks raw origin/source changes and waits for actual saved bytes. Unconfirmed saves retain a repeat guard and offer read-only refresh.
- Explicit per-note Jira connection confirmation captures current path/ctime/key. Matching keys/links/one account do not auto-bind. Owned rename/delete follows only matching exact-note binding/placement identities.
- Native grouping stays host-owned; the current modal explains how to change it through native Bases controls rather than guessing a write API.
- Current Values inspector; visible hidden-note count and exact-source inspector; search/restoration; persisted configured-column collapse with >=44 px targets; independent column wheel scrolling.
- New V2 Jira/local moves remain unavailable. The old creation command is unregistered, removed from command exports and its wizard files retired. The saved-V1 compatibility suite no longer invokes that obsolete wizard.

## Evidence

- Final host run after the surface-switch fix: `/tmp/obsidian-board-e2e.vmi1UK/e2e-report.json`, **32/32** (retained V1 **19/19**, V2 **13/13**). Zero Jira requests in both read-only journeys. This supersedes the earlier failed V1 compatibility attempts below without erasing their history.

- `tests/__tests__/kanban/boardModelV2.test.ts`: six red-first then passing tests, including 429-note conservation, represented values, hidden-before-nesting, exact stamps, ordinary assignments and manual-rank projection without saved-state mutation.
- `tests/__tests__/kanban/settingsDraftV2.test.ts`: nine tests for explicit save, source/raw conflicts, invalid/future/legacy rejection and non-replaying unconfirmed outcomes.
- Actual Obsidian 1.10.3 run `/tmp/obsidian-board-e2e.E2VQj7/e2e-report.json`: **12/12** native-entry/ordinary/formula/Cancel/Apply/collapse/search/wheel/hidden/binding/rename/restart checks. The journey kept all 429 notes accounted for, made zero Jira requests and preserved sampled note bytes.
- Earlier `/tmp/obsidian-board-e2e.O1xtsJ` reached the collapse check but asserted disk state immediately after an optimistic native UI update. The suite was corrected to wait for the exact persisted document; it was not treated as successful durability proof.
- Final full unit run after the surface-switch cleanup regression: **461/461**, 40 files. TypeScript passed; focused ESLint has no errors (legacy `any` and package module-type warnings remain).
- Final combined `/tmp/obsidian-board-e2e.ojb0Iv/e2e-report.json`: native V2 **13/13**, including the retired-command assertion, plus origin **6/6**, ownership **8/8**, transport **19/19**, pending **143/143**, source **30/30** and restart **5/5**. Aggregate **224/225**: the retained `us1` script had a duplicate declaration in the disposable copy; the already-corrected workspace version is being rerun separately. This does not close the expanded US1 coverage gaps below.

## Review safely

Run from a desktop terminal:

```bash
bash tests/e2e/open-v2-preview.sh
```

The launcher builds only in a disposable copy, using an explicit input list that excludes plugin data, local stand credentials and personal configuration. It creates a new offline vault/profile with 429 notes and two independent saved views. Enable community plugins in **that test vault** if prompted, then open `V2 Review.base`. No application was launched on the person's display during preparation.

`bash tests/e2e/open-v2-preview.sh --prepare-only` was exercised successfully; the generated configs are also covered by `tests/__tests__/kanban/previewVaultV2.test.ts`. The offline connection has empty credentials and a loopback URL; no real Jira stand is configured.

Review native entry, readable card density, search, independent scrolling, collapse and the draft/settings interaction. This is not a request to reapprove the already pinned standalone design or to authorize working-vault deployment.

## Deliberately incomplete

The corrected retained V1 host test exposed a stale hidden DOM-card duplication on an opaque-config surface switch (`/tmp/obsidian-board-e2e.pzDZB4`, **13/14**). This was reproduced with a red unit regression and fixed by disposing legacy components when switching surfaces. Updated V1/V2 native acceptance is recorded in `docs/testing/kanban-v2-native-readonly.md`; do not treat the earlier combined result as evidence after this renderer change.

Full US1 acceptance still needs expanded independent-view/source-event/unknown-config coverage and the grouping/settings affordance decision reflected in T026/T029/T032. Rich row-layout editing/preview, configurable card actions, precise drag positioning, timers, inspectors/mapping preview and the new global settings UI belong to later stories. Existing raw layout/type support is not proof those editors or integration actions are implemented. Timekeep and executable-preview feasibility gates remain open.
