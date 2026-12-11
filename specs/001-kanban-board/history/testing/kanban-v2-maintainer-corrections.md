# Maintainer correction: creation forms and ordinary-card insertion

Spec and acceptance record:
`specs/001-kanban-board/interaction-review-20261124.md`.

## Findings and bounded scenario

- The working review Base admits `Kanban Dev Review 2026-11-20/Cards`; the plugin's
  inherited Issues folder is `Jira Issues`. Creation must not silently substitute a
  different folder or broaden the Base. Show the effective folder and distinguish this
  conflict from unsupported source expressions before creating anything.
- Native app 1.15.1's modal edge-row rules have specificity 0,5,0, defeating the previous
  0,4,0 padding override. Creation-form edge rows now use 0,6,0 and physical padding;
  form/list separators are removed. The destination description in the Jira form scrolls
  with its fields, leaving enough space for the complete final Priority row.
- V2 Sortable activation/floating ghosts are retained, but provisional card reparenting
  no longer changes same-column target geometry. One resolver chooses the insertion line
  and release anchor. Ordinary cross-column assignment and rank are one view-local save,
  with original exact-file/source guards and captured target sibling guards.
- The representative scenario is ordinary-card insertion before/after a Jira sibling,
  within a two-card Done column and across configured columns, including return to an
  already-ranked destination and a second gesture while acknowledgement is held.

## Verification

- **862/862** offline units, TypeScript and scoped source ESLint pass.
- `git diff --check`, runner `bash -n`, and **584** EN/RU source keys/placeholders pass.
- An initial Obsidian 1.10.3 / Minimal native run passed **31/31** checks before the last
  compact-layout/preview refinements. It is not final-current-app visual evidence.
- Testing the newer installer exposed a separate native cascade failure in compact
  activity filters/footer; the existing style owner was corrected rather than weakening
  the short-height assertion.
- The installer is 1.12.7, while the available app-only update is 1.15.1.
  `navigator.userAgent` reports the installer version. The harness now verifies the
  actual loaded app through the same read-only Electron `version` IPC used by Obsidian,
  and records the installer separately. Modern modal close buttons use
  `.modal-header-button`; affected suites accept that or the older `.modal-close-button`.
- Final-current-app run: **32/32** native checks on **Obsidian 1.15.1**, installer 1.12.7,
  with the dev vault's Minimal theme CSS in a fresh profile. Runtime version was checked
  again after physical restarts.
- Personally inspected fresh final EN-dark/RU-light normal/narrow/short screenshots:
  local-name input, Jira Issue type and final Priority, cross-column before/after insertion,
  two-card same-column ordering and the compact short-height history. Priority's entire
  row is asserted visible, not merely padded outside the viewport.
- Evidence:
  `tmp/kanban-v2/maintainer-corrections-20261124/minimal-1.15.1/`.
  Native run: `/tmp/obsidian-board-e2e.dD3vnY`.
- Final Jira/drag repeat: **16/16** on 1.15.1 / Minimal, including a personally inspected
  RU-light 520px insertion preview, physical Escape cancellation, unchanged order and no
  requests. Evidence:
  `tmp/kanban-v2/maintainer-corrections-20261124/minimal-1.15.1-repeat/`.
  All three artifact hashes match the retained candidate build.
- Final compatibility run on **Obsidian 1.10.3 / default theme: 33/33** native checks.
  Fresh EN-dark local form, RU-light short Priority and narrow/normal insertion screenshots
  were personally inspected. Evidence:
  `tmp/kanban-v2/maintainer-corrections-20261124/default-1.10.3/`.
  All candidate artifact hashes again match.
- The verified candidate artifacts are retained in
  `tmp/kanban-v2/maintainer-corrections-20261124/candidate-build/`, with hashes in
  `tmp/kanban-v2/maintainer-corrections-20261124/candidate-artifacts.json`.
  The candidate was subsequently installed with explicit user permission (see below).
  It is **not** maintainer-accepted and is not connected to the previous guarded updater.

Reproduction, always in a disposable source copy/profile:

```bash
E2E_APP_ASAR=/path/to/obsidian-1.15.1.asar \
E2E_THEME_CSS=/path/to/Minimal/theme.css \
OBSIDIAN_EXPECTED_VERSION=1.15.1 \
bash tests/e2e/run-isolated.sh \
  --suite v2-creation,v2-jira-creation,v2-us3,v2-onboarding
```

Only the app package and theme CSS are copied; user settings, credentials, cookies and
working notes are not. All Jira requests in these native runs target the loopback fake.

## Boundaries

- After these checks, the user explicitly authorized dev installation and confirmed the
  dev window was closed (hot-reload is enabled there). Only changed `main.js` was replaced,
  with private backups, old/new artifact verification and byte-identical `data.json`.
  Candidate state is now `installed-awaiting-runtime / runtimeVerified: false`.
  The old `tmp/kanban-v2/dev-rollout/followup-package.json` is `superseded`, not reapplied.
  App startup and working-host acceptance are left to the user; no runtime reload was invoked.
- Precise cross-column insertion is implemented for ordinary Jira-mode cards. Jira
  transitions and local-property cross-column moves retain their guarded dispatch but
  not a destination insertion rank; their drag preview must not advertise such a rank.
  Same-column ordering supports both Jira and ordinary siblings.
- No new live Jira issue, remote mutation, commit, version bump or release was performed.
  Working-vault runtime acceptance and maintainer verdict remain a separate review point.
- Physical mobile, exact-minimum 1.10.1, fallback destinations and the broader Kanban
  roadmap remain outside this representative scenario.
