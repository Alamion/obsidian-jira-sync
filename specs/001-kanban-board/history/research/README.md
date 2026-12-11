# Historical research, not runtime entry points

Relocated from `docs/research/`; the approved UI reference now lives in
`specs/001-kanban-board/prototype/`. The [specs index](../../../README.md)
maps original paths quoted in dated evidence. Do not copy those old paths into
current commands without checking the actual owner.

These dated observations preserve why host/transport/compatibility choices were made.
Their captured commands, source paths, versions and credentials placeholders describe
the experiment at that time; they are not current deployment or test instructions.

- `kanban-spike-results.md` and `kanban-node-transport-spike.txt`: original feasibility/
  transport evidence. The product spike, spike runner and unused Base fixture are
  retired. Reused seven-note hierarchy data lives with the current board generator.
- `kanban-v2-native-probe.txt`: original native API evidence. The temporary probe
  implementation is retired; current native suites cover onboarding, origins,
  settings, fields and compatibility against the production plugin.
- Remaining Android, 1.10.3, native-control, Jira/custom-field and US3 follow-up text
  files are historical platform/contract evidence. They do not grant live Jira
  permission or prove current physical-mobile acceptance.

The approved UI reference under `docs/prototypes/kanban-v2/` remains pinned by
`approved.sha256` and has a separate review harness:
`bash tests/e2e/run-prototype-review.sh`. It is deliberately not production code
and passing its checks is not production acceptance.

Current paths, retirement decisions and checks:
`specs/001-kanban-board/legacy-path-cleanup.md`, project skills and
`src/styles/README.md`. Production native checks use `tests/e2e/run-board.sh`;
default/all includes existing V1 compatibility/fault cases and all discovered V2
suites, not non-existent planning placeholders.
