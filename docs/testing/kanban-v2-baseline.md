# Kanban V2 preparation baseline

Captured on 2026-11-12 before prototype/harness changes. This is a dirty development checkout, not a clean release baseline. Existing source, tests, transport experiments and specification edits are user work and must be preserved.

## Capture and protection

`node scripts/kanban-v2-baseline.mjs capture` creates an exclusive, machine-local capture at `tmp/kanban-v2/baseline.json`. It records HEAD, dirty paths and SHA-256 hashes of tracked/untracked nonignored files plus the loaded bundle, plugin settings and private test configuration. No configuration values or file contents are copied. A second capture fails rather than replacing the original evidence.

`node scripts/kanban-v2-baseline.mjs compare` lists changes since capture and fails if HEAD, `main.js`, `styles.css`, `manifest.json`, `data.json` or `tests/test-config.local.json` changed. Intentional prototype/harness/document changes are listed, not rejected. The baseline helper itself is present in this capture; the capture precedes changes to fixtures and runners.

The working `r-vision` vault is not accessed, copied, deployed to or automated. Production bundles must be built through the disposable-copy runner. Personal profile and display automation are out of scope.

## Existing safety inventory (not newly rerun)

- `tests/e2e/board/us3-transport.mjs`: controlled mutation transport, no unsafe fallback, transport failures.
- `tests/e2e/board/us3-pending.mjs`: durable uncertainty and repair.
- `tests/e2e/board/us3-source.mjs`: source membership and exact note identity.
- `tests/e2e/board/us3-restart.mjs`: restart recovery without replay.
- `tests/__tests__/kanban/closedSource.test.ts`, `tests/__tests__/kanban/runtimeOrigin.test.ts`: closed source and origin guards.
- `tests/__tests__/kanban/nodeMutationTransport.test.ts`, `tests/__tests__/kanban/nodeMutationRequest.test.ts`: transport boundary tests; mocks alone do not establish host behavior.

Historical reports under `docs/research/` apply to the existing implementation only. No inventory item counts as a fresh V2 pass until executed and recorded after relevant edits.

## Live prototype boundary

The maintainer authorized test stands on 2026-11-12. `tests/test-config.local.json` has two connection records, but no issue allowlist. Credentials stay in server-side local tooling, never prototype assets or reports. The original T006 non-writing UX journey remains separate from any later live experiment. No arbitrary note key can authorize a Jira request. Before enabling live writes, establish dedicated test issues and exact bindings in an isolated vault; do not reuse production notes, silently infer a project or claim the prototype is the production V2 implementation.
