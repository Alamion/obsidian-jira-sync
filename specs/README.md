# Specifications and retrospective evidence

Current product instructions live in [`docs/`](../docs/README.md). These files
record requirements, decisions, approvals, historical commands and test evidence.
An old checkpoint is not a description of current behavior or permission to
repeat its deployment/live-Jira commands.

- [Current backlog routing](backlog-reconciliation.md)
- [Kanban](001-kanban-board/spec.md):
  [historical testing](001-kanban-board/history/testing/),
  [research](001-kanban-board/history/research/),
  [approved, hash-pinned prototype](001-kanban-board/prototype/review.md)
- [Scheduled JQL concept](003-scheduled-jql-refresh/concept.md)
- [Automation](004-kanban-sync-automation/spec.md):
  [acceptance evidence](004-kanban-sync-automation/evidence/kanban-sync-automation-20261201.md)
- [Mapping authoring](005-mapping-authoring/spec.md):
  [acceptance](005-mapping-authoring/acceptance.md),
  [phone evidence](005-mapping-authoring/phone-final.md),
  [release checkpoint](005-mapping-authoring/release-execution.md),
  [additional release-delta code review](005-mapping-authoring/additional-release-review.md),
  [replaced settings screenshots](005-mapping-authoring/history/images/)
- [Additive JQL](006-jql-assisted-refresh/plan.md):
  [test evidence](006-jql-assisted-refresh/evidence/jql-assisted-refresh-20261204.md)
- [Related-issue mapping](007-related-issue-mapping/spec.md):
  [implementation plan](007-related-issue-mapping/plan.md),
  [tasks](007-related-issue-mapping/tasks.md),
  [validation scenarios](007-related-issue-mapping/quickstart.md),
  [acceptance and minimum-host limitation](007-related-issue-mapping/evidence.md#final-acceptance).

- [Kanban: moves by status and notes from templates](009-kanban-status-templates/spec.md)

## Relocation map

Historical reports may quote their original repository-relative paths as part of
the recorded command or finding. Resolve those dated paths as follows:

| Original location                                         | Current location                                                               |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `docs/research/*`                                         | `specs/001-kanban-board/history/research/*`                                    |
| `docs/prototypes/kanban-v2/*`                             | `specs/001-kanban-board/prototype/*`                                           |
| `docs/testing/kanban-sync-automation-20261201.md`         | `specs/004-kanban-sync-automation/evidence/kanban-sync-automation-20261201.md` |
| `docs/testing/jql-assisted-refresh-20261204.md`           | `specs/006-jql-assisted-refresh/evidence/jql-assisted-refresh-20261204.md`     |
| Other dated `docs/testing/*` reports                      | `specs/001-kanban-board/history/testing/*`                                     |
| `docs/images/{field_mapping_demo,statistics_example}.png` | `specs/005-mapping-authoring/history/images/`                                  |
| One-off baseline / old live-prototype scripts             | [Non-executable source snapshots](001-kanban-board/history/tooling/README.md)  |

Reusable device, mapping-mobile and release-delivery instructions remain in
`docs/testing/`; they are not historical result reports.
