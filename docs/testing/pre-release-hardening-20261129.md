# Pre-release hardening — review candidate

> Historical candidate: the maintainer correctly identified incomplete repository
> cleanup after this report. The fixes/evidence below remain valid for that artifact;
> current path retirement and CSS ownership are tracked separately in
> `specs/001-kanban-board/legacy-path-cleanup.md`. Do not treat this report as proof
> that every old implementation path was removed.

Audit: `docs/testing/pre-release-audit-20261129.md`.
Approved queue/checkpoint: `specs/001-kanban-board/pre-release-hardening.md`.
No commit, push, version bump, tag, release or live Jira testing was performed.

## Result

- Compiled mappings use actual expression/direction provenance. Editing a converter
  invalidates guarded work and optimization contracts. Runtime conversion failures
  abort strict note projection atomically; safety journals are preserved.
- Built-in API v2 users retain `name`; API v3 users use `accountId`. Saved/custom
  mappings are never silently replaced. Valid Timekeep leaves/groups can be removed
  safely from a local duplicate through the same validator as card timers.
- Highlight imports only core + JSON. Patched build/test tooling has zero current
  dependency advisories. Dev HTTP logging records only method/status.
- CSS has ordered source modules and one generated release stylesheet, no per-view
  injection. Legacy settings/JSON styles, drag state and keyframes are scoped.
  Narrow settings wrap within their actual container; reduced motion is respected.
  JSON strings/values use readable host text instead of the legacy bright palette.
- Optional baselines use durable pre-invalidation and checkpoints every 40 entries;
  1000-entry initial **and repeated full** cache fixtures each use 26 settings saves
  instead of 1000 / up to 2000. Cancellation loses only optional optimization.
  Pending/creation journals retain immediate pre-dispatch durability.
- CI now checks tests, lint, locales, audit and build before producing review artifacts
  or a release draft. User guidance: `docs/kanban.md`.

## Evidence

Local evidence root: `tmp/pre-release-hardening-20261129/`.

| Gate                                | Result                                                  |
| ----------------------------------- | ------------------------------------------------------- |
| Full offline suite                  | 1070/1070, 86 files (`unit-final.log`)                  |
| Production build / TypeScript       | Pass; additional strict unused-locals/parameters pass   |
| ESLint                              | 0 errors, 120 existing `no-explicit-any` warnings       |
| Locale validation / diff whitespace | Pass                                                    |
| Dependency audit                    | 0 advisories at verification time (`audit-final.jsonl`) |
| Obsidian 1.15.1 / Minimal           | 48/48 native checks (`modern-verified/e2e-report.json`) |
| Obsidian 1.10.3 / default           | 48/48 native checks (`minimum-recheck/e2e-report.json`) |

Seven native suites cover hardening, status/full/incremental refresh, shared settings,
note actions, Timekeep interoperability, field rendering and progressive cards/bulk
bindings. Incremental evidence survives physical plugin restart; unchanged fixtures
make account-scoped searches and zero full issue GETs. Only loopback fake Jira is used.

Fresh screenshots after the final UI change were personally inspected: JSON light/
dark, narrow mapping editor/examples, Timekeep report, standalone JQL/worklog modals,
editor insertion gap, bindings, English/dark refresh and Russian/light narrow results,
and real two-board Timekeep panes. Contact sheets: `modern-contact.png` and
`minimum-contact.png`; original full-resolution frames remain in the host directories.
Native checks additionally cover foreign warning/code/drag isolation, reduced motion,
keyboard/focus, native menu dismissal and settings content overflow.

Earlier failing runs remain diagnostic evidence, not acceptance. They exposed real
light-theme/narrow CSS defects, which were fixed, plus fixture assumptions about
pre-lazy DOM counts, subpixel widths, offscreen drag targets and resize-dismissed
menus. Corrected fixtures still assert full source counts, real native gestures and
the complete interactions; they do not skip the affected flows.

## Artifacts and installation

| File            | SHA-256                                                            |
| --------------- | ------------------------------------------------------------------ |
| `main.js`       | `256ce9f6a4d26361b0b7b1d161e5928c081a12bd8c481fa84f9cf70b1505b7d7` |
| `styles.css`    | `ac967c8f4091cda6c254f793a742e54b308b8f814aeee6ac6186abaf3e04af45` |
| `manifest.json` | `4d2521ad60a29948a090c064046ed11d823632936de1a814e4eb993351dc888e` |

The root build, both successful native installs and working-vault installs are
byte-identical. JS: **2,202,702 → 1,119,180 bytes** (−49.2%); gzip:
**599,620 → 288,808 bytes**. Root CSS is 61,242 bytes / gzip 9,686; it now includes
the former 26,911-byte runtime style string and scoped accessibility adaptations.
This is a bundle/cache improvement, not a measured end-to-end Jira latency claim.

Safe installation into closed **dev** and **r-vision** replaced only `main.js` and
`styles.css`. Manifest, data/settings, notes/Bases, connections, bindings, pending
journals and neighbouring plugins were unchanged. All other **155 / 1037** vault
files respectively are byte-identical. No working-app restart or Jira request.
Private backup locations: `tmp/pre-release-hardening-20261129/installation.json`.

Review artifacts/source snapshot and exact per-file hashes are retained locally
under `tmp/pre-release-hardening-20261129/review-artifacts/`.

## Review and remaining release decisions

Open either updated vault, inspect settings/JSON, then a board and **Refresh board
from Jira**. Compare default full refresh with **Only changed in Jira**, check card
layout/Timekeep, and verify local stages/text remain independent. Live Jira actions
are not part of the automated acceptance evidence.

This is ready for maintainer review, **not publication approval**. Version remains
1.7.5 intentionally. A release requires a chosen version, committed/reproducible
snapshot/tag and separate publication permission. Exact Obsidian 1.10.1, physical
mobile and live Jira acceptance remain unverified. Scoped Kanban Jira mutations
are desktop-only. Mapping preview is trusted UI-thread JS without an execution
deadline; a sandboxed/deadline-limited preview is a separate future design.
