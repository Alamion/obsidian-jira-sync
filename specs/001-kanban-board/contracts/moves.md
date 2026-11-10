# Contract: Jira moves and transition service

Status: accepted C-001 variant A; see [recorded decision](../research.md#recorded-decision-c-001-variant-a). Explicit rejection preserves the note; uncertainty or confirmed-remote/local-sync failure is durably pending until GET-only reconciliation. No distributed atomicity or automatic retry/rollback transition.

## Internal interface

```typescript
type ScopedAuthError = {
	kind: 'scoped-auth-error';
	code: 'missing-credentials' | 'session-expired' | 'authentication-failed';
};
interface IssueRef {
	connectionId: string;
	issueKey: string;
	filePath: string;
}
interface MoveRequest {
	operationId: string;
	source: IssueRef;
	groupingProperty: string;
	sourceValue: string | number | boolean | null;
	targetColumnId: string;
	chosenTransitionId?: string;
	dataGeneration: number;
}
interface TargetPermission {
	columnId: string;
	state: 'checking' | 'allowed' | 'blocked';
	reason?: string;
	actionIds: string[];
}
type MoveResult = MoveOutcome & { outdatedStatus?: OutdatedStatusDiagnosticV1 };
// OutdatedStatusDiagnosticV1 is the shared type in data-model.md.
type MoveOutcome =
	| { kind: 'no-op'; operationId: string }
	| { kind: 'success'; operationId: string; confirmedLocalValue: unknown }
	| { kind: 'blocked' | 'rejected' | 'cancelled'; operationId: string; reason: string }
	| {
			kind: 'pending-sync';
			operationId: string;
			cause: 'outcome-unknown' | 'local-sync-failed';
			journalId: string;
			reason: string;
			remoteConfirmed: boolean;
	  };

type ReconcileResult =
	| { kind: 'reconciled'; journalId: string; confirmedLocalValue: unknown }
	| { kind: 'still-pending'; journalId: string; reason: string };
```

Expose preflight(source, targetColumns), move(request), moveWithSubtasks(explicitRequests), and refreshPending(trigger: explicit | scheduled) through a plugin-owned service. refreshPending returns per-entry ReconcileResult and never calls a Jira mutation API. Preflight resolves ownership/mapping/capability and returns permissions; it never mutates Jira or notes. The renderer/drag adapter cannot construct arbitrary Jira payloads; the service resolves targetColumnId from validated current view config. Synthetic Unlisted never maps to a field value. No value only clears a supported nullable editable non-status field. Move results are per operation; cascade returns every issue result without fail-fast loss of siblings.

## Request context and ownership

Add a backward-compatible optional explicit context to the API/auth chain, preserving existing getCurrentConnection defaults. The context captures stable connection ID, canonical base URL/API version/account reference. Resolve current credentials for that ID; never read active index to choose credentials for an explicit request. Carry context unchanged through auth/header lookup/401 retry and canonical readback. If connection identity/URL/account changes or is removed, stop the operation rather than silently redirect. Never write credentials to `.base`, scoped-path logs (including inherited helper logs), or fake request reports. On the scoped request/auth path omit headers, secrets, raw request/response bodies and unsafe error text; log only bounded allowlisted metadata. This applies to bearer/basic/session success, rejection and auth retry even with legacy debug logging enabled. No general logger refactor is required.

Scoped authentication/validation returns typed localizable reasons (missing credentials, expired session, authentication failed) for the board to render once in en/ru. Suppress legacy helper-side hardcoded English Notices on this path; preserve unscoped callers' behavior. Never expose credentials in an error reason.

Ownership resolution uses explicit per-file binding, otherwise unique note self/link/openLink URL evidence, otherwise one configured connection without conflicting provenance. Match normalized scheme/host/port/context path, not a substring or host alone. URLs can only select an already configured connection; a note cannot supply an outbound host. Ambiguity requires a UI binding. Bindings validate expected key/path. Do not switch global currentConnectionIndex and do not use getFilePathForIssueKey to select a write destination.

Two same-key notes for one connection remain visible and are blocked from moving until the duplicate is resolved. Across-connection identical keys operate independently. Parent lookup and operation locks use scoped keys too.

## Jira calls used

Paths below are relative to the selected configured base URL. `{v}` is that connection's configured 2 or 3; Cloud identity is not inferred solely from v. No board HTTP server or live JQL source is introduced.

| Call                                                                  | Purpose / contract                                                                                                                                         |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/rest/api/{v}/myself`                                            | Resolve a single current-user object for Me and identity format; read-only and connection-scoped                                                           |
| GET `/rest/api/{v}/issue/{key}?fields=...`                            | Current affected field/status and required preflight data; canonical affected field readback after a successful write, with enough context for its mapping |
| GET `/rest/api/{v}/issue/{key}/transitions?expand=transitions.fields` | Current permitted actions, destination IDs/names/categories, transition fields/requirements                                                                |
| POST `/rest/api/{v}/issue/{key}/transitions`                          | Exactly `{transition:{id: selectedActionId}}`; 204 means remote success, not an issue body                                                                 |
| GET `/rest/api/{v}/issue/{key}/editmeta`                              | Validate non-status schema, set operation, targets and clearability                                                                                        |
| GET `/rest/api/{v}/user/assignable/search`                            | Only when resolving an assignee target: scoped issue key plus Cloud query or server username filter; disambiguate canonical user identity in UI            |
| PUT `/rest/api/{v}/issue/{key}`                                       | Exactly `{fields:{mappedField: validatedValue}}`; exactly one field, never status/parent or unrelated note properties                                      |
| POST `/rest/auth/1/session`                                           | Existing session authentication only, if configured; scoped to the same selected connection                                                                |

Transition metadata includes required fields; if additional user input is needed or cannot be safely determined, block and provide field names/Open in Jira. v1 sends no transition form defaults/comments. Optional screens with no required input may proceed. Validators remain authoritative on POST. Non-status permission/schema is checked on drag start and drop; unavailable metadata disables dragging with a reason. Multiple candidate actions/identities require explicit choice.

Assignee targets use canonical accountId on Cloud or server name/key according to current metadata/identity; never blindly send the default mapping's `{name}` for a Cloud display name. User lookup is read-only, triggered by explicit target configuration/preflight and cannot send arbitrary URLs from metadata. Priority/custom fields use supported validated scalar/option schemas and mappings; unsupported complex/multi-valued schemas are read-only. A requested clear uses explicit null where supported, bypassing the generic conversion helper's null skipping. Block empty mappings, conversion errors and mappings emitting a different field.

Sources: [Jira Cloud issues](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/), [current user](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-myself/), [assignable users](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-user-search/), [Server 8.20.1](https://docs.atlassian.com/software/jira/docs/api/REST/8.20.1/). These document remote behavior; local helper gaps are recorded in research.

## Ledger terminology

Mutation/replay assertions refer to issue transition POSTs and issue field PUTs. Existing connection-scoped session authentication may require its separate auth endpoint; record it separately, never count it as a replayed move or let it select a different connection. GET-only reconciliation means the recovery path has no issue mutation call; it may authenticate read access through the existing scoped auth chain. Never log auth headers or credentials in either ledger.

## Operation sequence

1. Resolve source from current view membership; retain exact TFile/key/connection/mapping and snapshot generation. Source must be a board issue, not a foreign drop path. Verify no duplicate scoped issue identity. For nested cards use child's actual value, not parent's visible column.
2. Same actual source/target is a no-op, with no transition/PUT and no local write. A known same-column gesture can finish before network lookup. Never interpret the Unlisted bucket label as a target.
3. At drag start load permission metadata asynchronously; visibly disable all targets until ready. A read-only field/connection state blocks before drag. A preflight error explains why no target is available.
4. On explicit drop/action, acquire the per-issue connectionId+key lock. Different issues may proceed concurrently through a bounded limiter consistent with existing createLimiter patterns. Prevent duplicate same-card submissions while busy. Lock ownership is shared across view instances.
5. Re-resolve source/target and re-fetch current Jira state/permissions. If Jira is already at target, do not submit another mutation; save a recovery entry, read canonical state and synchronize the exact note. A local failure becomes pending-sync(local-sync-failed). Compare local status with this scoped current status using the captured mapping; a confirmed mismatch is persisted as OutdatedStatusDiagnosticV1, shared with render inputs and retained on rejection/blocked outcomes. A failed/ambiguous comparison cannot clear a retained warning. If the workflow changed, block with the current reason. Multiple actions prompt before dispatch, then revalidate the selected action.
6. Persist a dispatching entry in the plugin settings journal before sending; if saving fails, block without a remote write. Submit exactly one allowed transition or one mapped field update. No status PUT, full localToJiraFields export, hidden child cascade or parent change. Remote rejection leaves local bytes unchanged and restores the card's local-model position, displaying a bounded localized reason. Remove the journal entry durably after explicit rejection, preserving note bytes and any independent outdated diagnostic. A stale rejection shows the localized non-color “local status is outdated” warning alongside Jira's reason, with no pending enrollment unless a separate valid pending cause exists. Auth may refresh only after an explicit authentication rejection that guarantees non-application, on the same connection; an unclassified error/timeout after send is pending, never an automatic replay.
7. After remote confirmation, read canonical affected Jira value with required mapping context. Apply fromJira to a copy for the one local property; null explicitly clears it. Recheck exact file/key/connection/membership identity captured by the operation. If deleted/rebound, do not choose a replacement note. Patch only that property using processFrontMatter; never call createOrUpdateIssueNote or sync the full board. To clear a retained outdated diagnostic, also require canonical status readback and verified persisted mapped-status agreement under the exact-file/connection/account/provenance/mapping guards used for pending clearance. For a non-status move, obtain status with the canonical affected-field read; retain the diagnostic if status still differs or cannot be verified, without adding a status patch to this one-property writer.
8. Persist journal removal after the local patch resolves. Mark success only after both writes complete and the view consumes the new value (or the view was closed and the local write is confirmed). Failed journal cleanup retains conservative pending state and any diagnostic. A successful status repair also asks the state owner to durably remove any matching outdated diagnostic before clearing its warning across views. Failed/ambiguous verification or diagnostic removal retains that warning; diagnostic-cleanup failure does not recreate a cleared pending entry, and journal clearance alone cannot erase the warning. Use a bounded operation-only pending overlay to avoid stale query flicker, removed on matching authoritative update. A filter may remove the card after success; keep the issue-specific outcome notice. Dispose gesture resources regardless of outcome.

Nested child gestures stopPropagation on click/drag/pointer paths. Sortable's provisional insertion is restored immediately and does not change the model. Move with subtasks takes only explicitly confirmed board-member child files, validates each independently and reports all results. It is not transactional; a failed child does not silently reverse successful parent moves. No re-parent field is sent.

## Error boundary and pending UI

- Before-send auth/metadata/ownership failure: blocked, return to authoritative local position, no note/Jira mutation. Journal-save failure also blocks dispatch.
- Explicit Jira permission/required-input/workflow rejection: rejected, return card, preserve note bytes and explain Jira's bounded sanitized reason. If scoped current-state comparison confirms pre-existing staleness, return optional outdatedStatus and retain the durable localized warning across rerender/reopen/restart. Later verified regular-sync completion, successful move or successful pending reconciliation may clear it after exact-note/mapping/canonical-status agreement and durable diagnostic removal; confirmed issue/note disappearance also clears it. Rejection authorizes no local note write and no pending enrollment.
- Lost response/network failure after possible send: pending-sync(outcome-unknown), explain that Jira may have applied the move. Never infer rejection from a timeout, generic server/proxy error or null write response (204 confirms remote success).
- Confirmed remote change followed by canonical-read, mapping, local-write or journal-cleanup failure: pending-sync(local-sync-failed), distinguish known remote confirmation from the unavailable local result.

Restore provisional Sortable DOM and keep the card anchored to the last authoritative local value until reconciliation; a nested card stays nested with its own pending badge. Show a persistent localized Pending synchronization badge, non-color cue, reason and Refresh action; never show the original move as completed success or definite failure. Prevent new moves of that scoped issue across views while pending. Keep an issue-specific notice even when filters hide the card or its source disappears. Pending state is stored in plugin `pendingKanbanSync` data.json, never only in view memory or `.base`.

The outdated warning uses plugin `outdatedKanbanStatus`, independently of `pendingKanbanSync`; see [diagnostic lifecycle](../data-model.md#durable-outdated-status-diagnostic). The state owner consumes the regular `updateJiraToLocal` completion callback with additive [RegularSyncEvidence](../data-model.md#regular-sync-evidence): connectionId/account, issue key and exact file identity captured at fetch time, captured mapping and canonical status actually returned by Jira. The producer chain is `fetchAndOpenIssue` → `fetchIssue` → `createOrUpdateIssueNote` → `updateJiraToLocal` → state-owner observer. Absent/ambiguous evidence, omitted status or failed persisted-note agreement retains the warning; never reconstruct the account from current selection or URL alone. Verified move/reconciliation status repairs use the same exact-file/mapping/canonical-status checks and durable diagnostic removal before UI clearance. Failed/ambiguous repair retains the diagnostic, while a pending marker, if any, follows its own rules. Confirmed disappearance clears only the diagnostic and never permits a replacement-note write. Rejected stale notes are excluded from the pending-only 60-second recovery scheduler; an independently pending entry can undergo GET-only recovery and clear both stores on verified success. Rerender/reopen/restart, ordinary edits and mere metadata/GET events cannot erase the warning.

## Reconciliation contract

1. An explicit Refresh action or registered plugin-owned 60-second interval processes pending records with bounded concurrency and per-issue locks. Load journal state before rendering; restart itself never replays a move. Persist before dispatch to cover crashes between Jira commit and local write. Journal/save details are in [data-model.md](../data-model.md#durable-pending-synchronization-journal).
2. Capture the same configured connection/account and verify it is unchanged. Read **current** Jira status with scoped GET; for a non-status move also read its affected field. Do not test whether the old requested target was reached or re-submit the old intent: another user may have since changed Jira again.
3. Verify the captured note identity/key/provenance, persisted TFile creation stamp and mapping signature; the originating Base/view records the previously authorized source member. Track rename through owned vault events. Missing/deleted/reused files, changed mappings/connections or removed source membership retain a marker with an actionable reason; never pick/create a same-key replacement. Closed views do not erase captured membership, and ordinary toolbar filters do not cancel recovery.
4. Convert current Jira values and patch only the captured local status property and affected property (one property for a status move) through the guarded writer. Null clears supported properties explicitly. Preserve unrelated note content and all other files.
5. After note persistence, verify persisted canonical status/affected-field agreement and persist journal removal before clearing the pending badge/notice. If a matching outdated diagnostic overlaps this pending entry, verify its exact scoped file and mapping against the canonical status readback, then durably remove the diagnostic before clearing its warning in all matching views, including nested cards. Thus diagnostic + pending → successful recovery clears both stores/UI; ordinary metadata reads are insufficient. If a GET, identity check, conversion or write fails, retain both records with reasons. A journal-removal failure retains pending state and the diagnostic; after journal clearance, a diagnostic-removal failure retains its warning without recreating pending state. Neither cleanup implies the other succeeded. SC-005 requires the first refresh with reachable Jira and a writable identity-safe note and successful persistence to complete these steps in one pass; failed reads or unsafe/unwritable notes retain the marker until that precondition holds.
6. The ledger must show no transition POST, issue PUT, reverse transition or automatic move replay during refresh, reopen or restart. Further scheduled reads may attempt reconciliation; these are not retries of the mutation. A later explicit user move is allowed only after pending state is cleared.

Cascade returns pending/rejected/success outcomes per issue; one failure never reverses a successful sibling. No forced rollback or all-or-nothing remote transaction is exposed.
