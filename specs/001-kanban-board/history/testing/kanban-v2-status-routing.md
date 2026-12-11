# Aggregated status routing: bounded pure implementation

## Reuse/design decision

T058/T062 implement only `resolveStatusCandidates`, not Jira dispatch or routing UI.
Cross-artifact review: `contracts/moves.md` defines scalar membership no-op, connection/type
precedence, fresh offers and explicit action selection; `data-model.md`/`interfaces/kanban.ts`
already own `StatusBindingV2`, `StatusRoutingRuleV2` and `StatusRoutingCandidateV2`;
`config/boardCodec.ts` already rejects duplicate binding and routing scopes.

Repository search found no existing resolver. Extend the current architecture with
`src/kanban/moves/statusRouting.ts`, reusing `evaluateStatusTarget` from
`src/kanban/movePermissions.ts` for scoped offers, required/unknown transition input and action
validity. Do not fork permission rules or change the V1 evaluator.

The resolver accepts typed column membership, exact connection/issue/generation/type context,
connection-scoped explicit status bindings, fresh offers, routing rules and an optional captured
choice. It does not fetch, persist, mutate notes/Jira, access settings or grant membership.
Unbound represented values cannot authorize a candidate by a matching status name.
Type-specific rules supersede general rules, never fall back when unavailable. Duplicate scopes
or conflicting action identities fail closed. A stale explicit choice never selects an alternative.
Local scalar membership in the target is a no-op before inspecting offers.

Remaining work stays explicit: UI for bindings/routing, coordinator integration, pre-dispatch
refetch/identity/ownership checks and real-host outbound acceptance. `v2-moves-not-ready` remains.

## Verification

- Tests were written first; the initial run failed to resolve the not-yet-existing module
  (no assertions ran). After implementation, **37/37** routing cases passed.
- Full unit suite: **584/584**, `tmp/kanban-v2/status-routing-unit-report.json`; TypeScript and
  scoped ESLint passed.
- Cases include fallback-target refusal, no current offers, same-column no-offer access,
  scalar type identity, scoped/partially bound status membership, rule precedence, duplicate
  scopes, input guards, changed destination/action/generation and input conservation.
- No rendered UI or dispatcher changed. No new real-host routing acceptance is claimed: the
  resolver is not called by the live board yet. Current accepted UI remains unchanged.
- Updated `.opencode/skills/jira-sync/SKILL.md` and its Kanban reference with the accepted
  inspector/status-refresh behavior, implementation/reuse map, host pitfalls and this new boundary.
