# Local cross-column drag and local warning styling

## Reuse and shipped boundary

Extend the existing `BoardDrag` adapter and local coordinator; do not add a second drag library,
permission evaluator, local writer, notification store or dispatch journal.

- `src/kanban/localMoveFeedback.ts` owns the shared card/retained-outcome warning composition:
  native warning/refresh icons, concise title, separate exact property/path metadata, explanation
  and read-only action. Existing theme tokens, move-state/outcome containers and native buttons
  remain authoritative. The visible short label retains the full accessible action label.
- `src/kanban/cardRenderer.ts` adds only a note-first pointer grip. It is not a fake keyboard
  action; keyboard users retain the native note-menu picker. Ownership/source/worker state controls
  visibility, independently of Jira duplicate-key/connection diagnostics in explicit local mode.
- `src/kanban/V2BoardSurface.ts` captures the original tagged coordinator intent during drag
  preflight, never at drop. Menu and drag share `performLocalMove`. Native result/config rebuilds
  destroy the provisional gesture; the writer still checks exact identity/source/origin/ownership/CAS.
- `src/kanban/boardDrag.ts` remains the single Sortable owner. Sortable moves provisional DOM only;
  the adapter restores it before submitting an allowed drop, and native note data owns final placement.
  Drop on nested/card surfaces is not a new parenting/ranking operation. Collapsed strips show no
  misleading permission captions; only visible body zones accept drops.
- Escape must be owned by the board's **window** while a gesture exists: native pointer initiation
  can leave focus on a toolbar outside the board root. Cancelling restores DOM and prevents a
  later release from writing. No active gesture means unrelated Escape remains untouched; destroy
  unregisters the listener. The native test caught this, rather than permissive unit mocks.
- Fallback ghosts mount on the body, avoiding containing-block/sidebar coordinate offsets.
  Shared ghost selectors retain the V2 card appearance. Sortable's eventless `destroy()` can
  orphan that fallback: capture the exact owned ghost before global references clear, then remove
  it. Never remove another board's ghost. Native tests require no ghost after every completed gesture.
- Distinct control pointer/activation-key presses clear the release-click guard, including after
  native adapter replacement. The synthetic release click remains suppressed; immediate read-only
  Refresh must not need an extra click.

## Scope

Only explicit local-mode cross-column moves to a single supported scalar target are enabled.
Ordinary and Jira-linked notes use exact note/property identity, not Jira key locks or authentication.
Missing reservation, opaque ownership, conflicting mapping/pending repair, uncertain local state,
aggregated/No value targets, stale source and Jira/unconfigured modes do not gain write permission.

No manual ranking, precise insertion, Jira-mode ordinary placement, outbound V2 Jira dispatch,
automatic reservation, replay or rollback. Simulated touch is supplementary; physical mobile and
minimum-host acceptance remain separate. No real-stand experiments or working-vault deployment.

## Verification procedure

`tests/e2e/board/v2-local-drag.mjs` drives actual pointer/long-press gestures in isolated Obsidian.
Its on-ready hook observes permissions before release or injects a deliberate source/ownership
change. Cancellation must target a genuinely allowed empty body, not accidentally pass because
the destination was blocked or covered by a card. Wait for eligible native generations and
Sortable cleanup; do not retry a failed gesture to manufacture success.

Every failure cleans up its fixture reservation so it cannot contaminate the next suite.
Test-body and metadata mutations are isolated fault setup, not production bypasses.
Final checks and fresh personally inspected screenshots are recorded after acceptance.

Run without building the loaded checkout:

```bash
RUN_INTEGRATION_TESTS=false yarn test
yarn tsc -noEmit -skipLibCheck
OBSIDIAN_BIN=/home/JRCD/apps/obsidian/test-runtimes/1.10.3/runtime/obsidian \
OBSIDIAN_EXPECTED_VERSION=1.10.3 \
bash tests/e2e/run-isolated.sh --suite v2-local-drag,v2-local-menu,v2-local-source,v2-ownership,v2-preview-diagnostics,v2-origin
```

## Final acceptance checkpoint (2026-11-18)

- Full offline units: **673/673**; TypeScript and scoped production ESLint passed after the
  final ghost-cleanup edit. `git diff --check` passed.
- Isolated Obsidian **1.10.3**: **42/42** assertions across the six suites above, including
  **7/7** local-drag assertions, physical restart, pointer cancellation, external edits,
  revoked reservation, lost acknowledgement/read-only Refresh and simulated touch.
- Final native run: `/tmp/obsidian-board-e2e.w59fy4`. Retained reports and 24 screenshots:
  `tmp/kanban-v2/local-drag-evidence/` (`e2e-report.json`, `unit-report.json`).
- Personally inspected final-source `local-drag-permissions-en-dark.png`,
  `local-drag-unconfirmed-en-dark.png`, `local-move-unconfirmed-en-dark.png` and
  `local-move-unconfirmed-ru-light-520.png` in that evidence directory. Checked warning hierarchy,
  separate property/path metadata, wrapping, contrast, button priority/size, column permissions,
  collapsed strips and the absence of the orphan ghost after interruption. The narrow Russian
  warning remains readable without clipped controls; board horizontal scrolling is intentional.
  Native keyboard picker activation remains covered by the menu suite; geometry additionally
  checks that the body-mounted drag ghost follows the pointer and disappears after gestures.
- Source EN/RU parity: **463** keys and matching placeholders.
- Protected checkout outputs (`main.js`, manifest/package/version files, compiled locales and
  `data.json`) have no diff. No deployment, real Jira experiment, commit or release.

This accepts warning styling and bounded local cross-column dragging, not precise ranking,
V2 outbound Jira dispatch, arbitrary/global ownership management, physical mobile or minimum-host
acceptance. T063/T066 retain those incomplete boundaries.
