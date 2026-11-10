# Data model: Jira Kanban Board

This design adds no database. Saved configuration belongs to the `.base` view; synced frontmatter remains issue data. Credentials belong only to plugin settings. See [view config](contracts/view-config.md), [columns/cards](contracts/columns-and-cards.md) and [moves](contracts/moves.md) for internal interfaces. Names below describe proposed types, not implemented exports.

## Persistent entities

| Entity                     | Identity                                                                           | Fields and relationships                                                                                                                                                                                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Board view                 | Base file + native view name/instance                                              | Native type `jira-kanban`, groupBy, order, sort, filters; namespaced jiraKanban config                                                                                                                                                                                                            |
| BoardConfigV1              | View-local schemaVersion 1                                                         | Field roles, columnsByProperty, fallbackColors, toolbar filters, subtaskMode, connectionBindings, meBindings, fieldTargets                                                                                                                                                                        |
| ColumnDefinition           | Stable view-local id under grouping property                                       | Typed exact value, label, collapsed, optional validated color, reserved wipLimit null; list position is order                                                                                                                                                                                     |
| FilterState                | One per board view                                                                 | Assignee any/values/me; type and label lists; literal text. Native source filters remain separate and combine with AND                                                                                                                                                                            |
| NoteConnectionBinding      | Board file path + expected issue key                                               | Stable connectionId; scoped to this view, no credential copy. Rename updates path; changed issue key invalidates binding                                                                                                                                                                          |
| MeBinding                  | Connection ID + assignee property                                                  | Explicit aliases for legacy/local values. Affects only local Me filtering, not Jira write identities                                                                                                                                                                                              |
| FieldTargetBinding         | Connection ID + note property + typed value                                        | Canonical single-field Jira target (e.g. accountId or priority id), validated against current metadata at move time                                                                                                                                                                               |
| Jira connection            | Persisted `connectionId: string` on each settings connection record                | Generate during legacy normalization and in the Add-connection handler before use; retain on rename/reorder/reload, assign a new ID to every newly created record including delete/re-add. All board connectionId references name this field, never an index; existing URL/API/auth fields remain |
| PendingKanbanSyncV1        | Plugin data.json journal entry by operationId; unique connectionId + issueKey lock | Durable pre-dispatch/recovery record; shared across views and restart. Definite rejection/cancellation removes dispatch entries; recovery entries clear after successful synchronization                                                                                                          |
| OutdatedStatusDiagnosticV1 | Plugin data.json entry by scoped issue + exact file identity                       | Separate from pendingKanbanSync; persists across rerender/reopen/restart until verified regular sync, successful move or pending reconciliation repairs status, or the issue/note disappears                                                                                                      |
| Issue note                 | Exact vault file                                                                   | Existing configurable key/summary/status/parent/assignee/type/labels properties. Optional self/link/openLink supply provenance; missing fields stay missing                                                                                                                                       |

Configuration changes use config.set; note writes use processFrontMatter only after the move service confirms Jira. Board creation writes a new `.base`, not new issues. Native property `order` is the additional-card-field source of truth; never duplicate it in jiraKanban. Native `groupBy.property` is the grouping source; normalize raw `status` to `note.status` at the adapter boundary.

### Durable pending synchronization journal

Add `pendingKanbanSync: { schemaVersion: 1; entries: PendingKanbanSyncV1[] }` to plugin settings, defaulting to an empty journal. Use the existing loadData/saveData path with serialized settings saves; normalize legacy missing state without losing connections, credentials or active index. Do not duplicate this journal in `.base` config or note frontmatter.

```typescript
interface PendingKanbanSyncV1 {
	operationId: string;
	connectionId: string;
	expectedBaseUrl: string; // Configured URL without userinfo/query/fragment.
	expectedAccount: string; // Non-secret account identifier; never an auth token.
	issueKey: string;
	filePath: string;
	fileCtime: number; // Captured TFile creation stamp; reject path reuse after restart.
	originBasePath: string;
	originViewName: string; // Captured source membership, not authorization for other files.
	localProperty: string; // Captured writable note property.
	jiraField: string;
	statusProperty: string;
	mappingSignature: string; // Detect changed mappings; no executable mapping copy.
	reason: 'dispatching' | 'outcome-unknown' | 'local-sync-failed';
	createdAt: number;
	lastProblem?: string; // Bounded sanitized diagnostic, no headers/body/credentials.
}
```

Persist `dispatching` before remote mutation. A save failure prevents submission. This intentionally makes a crash just before actual send conservatively pending; restart never infers success from a missing response. Persist the refined failure reason when possible, retaining the already-durable entry if that save fails. Remove after explicit rejection/pre-send cancellation without writing the note, or after canonical local synchronization. If journal removal fails, retain conservative pending UI and disable repeat moves until a GET-only refresh can complete cleanup.

On load, incomplete entries produce the same pending badge and issue notice in all matching views; no POST/PUT is sent. Ordinary filters/view closure cannot hide the issue notice. Keep exact scoped identity, captured file creation stamp/origin and latest rename-safe path; deletion, path reuse, connection removal/account replacement or changed mapping retains an actionable unresolved marker and prevents writes to substitute notes. Do not discard unknown journal schema versions or dispatch mutations while recovery state cannot be validated.

Explicit Refresh or a registered 60-second plugin interval reads only pending issues, under the same per-issue lock as moves. For status moves read status; for non-status moves read affected field plus current status. Patch only the recorded matching properties after file/key/provenance/mapping checks; no full sync, note creation or replay. Retain markers when remote reads or local writes fail. Clear only after local persistence plus durable journal removal; next view update consumes current values. A closed view does not prevent recovery of the captured note, but a note that left the source must be explicitly validated again before writing. No arbitrary vault scan expands the captured member set.

### Durable outdated-status diagnostic

Persist `outdatedKanbanStatus: { schemaVersion: 1; entries: OutdatedStatusDiagnosticV1[] }` as a distinct plugin data.json key next to `pendingKanbanSync`, defaulting to empty during additive normalization. The plugin-owned `pendingSyncStore.ts` owns both stores through serialized settings saves; they have independent lifecycles. Never store this diagnostic in a `.base` or note frontmatter, and never include credentials in the diagnostic store.

```typescript
interface OutdatedStatusDiagnosticV1 {
	connectionId: string;
	expectedBaseUrl: string; // Normalized configured origin/context path, no secrets.
	expectedAccount: string; // Non-secret account identity.
	issueKey: string;
	filePath: string;
	fileCtime: number; // Exact-note identity; path reuse is not the same note.
	statusProperty: string;
	mappingSignature: string;
	observedLocalStatus: string;
	observedJiraStatus: { id: string; name: string };
	observedAt: number;
}
```

At scoped preflight/drop revalidation compare the captured note status with current canonical Jira status through the configured status mapping (ID when available, otherwise an unambiguous exact mapped name; no fuzzy comparison). A confirmed mismatch creates/updates the diagnostic without changing note bytes. Return it on the rejected/blocked result as well as publishing it to matching views. An unavailable or ambiguous comparison cannot invent a mismatch or erase an existing diagnostic. Persist it independently of dispatch-entry removal on rejection; a persistence failure must be reported with the warning and must never be reported as successful retention. It adds no pending cause, repeat-move lock or mutation authorization.

Rehydrate before first render, share by connection/issue and exact file across views, follow owned rename events, and retain on rerender, filters, close/reopen, restart, failed sync or mere metadata reads. It is excluded from the pending-only 60-second scheduler. Clear on (a) verified regular-sync completion, (b) a successful move or successful pending reconciliation that verifies status repair, or (c) confirmed disappearance of the exact issue/note. Every repair path uses the pending-clearance verification: canonical Jira status read back through the captured connection, exact file/key/connection/account/provenance and mapping checks, successful note persistence and verification that the persisted mapped status agrees. For move/reconciliation repair, require successful durable journal removal as well. Durably remove the diagnostic through serialized plugin-data persistence before clearing its warning in any view; swallowed mapping errors or cleanup failures retain it. A successful non-status move cannot clear it unless status agreement is also verified; do not expand the ordinary one-property move writer to repair status. Failed/ambiguous repair retains the diagnostic, and any pending marker follows its own retention/removal rules. Confirmed disappearance removes only the diagnostic; it does not bypass pending guards. Connection/mapping changes retain a guarded diagnostic until a repair can satisfy these checks. An arbitrary local edit, successful metadata GET, view close or transient Jira/auth error is not clearance. No rejection-time note patch, move replay or reverse transition is introduced.

### Regular-sync evidence

The plugin-owned regular-sync completion callback from `updateJiraToLocal` in src/tools/mapObsidianJiraFields.ts is additive and emitted only after both normal frontmatter and body-section updates finish. Its optional evidence is distinct from a diagnostic or pending record and contains no credentials:

```typescript
interface RegularSyncEvidence {
	connectionId: string;
	expectedBaseUrl: string;
	expectedAccount: string;
	apiVersion: '2' | '3';
	issueKey: string;
	filePath: string;
	fileCtime: number;
	statusProperty: string;
	mappingSignature: string;
	canonicalStatus?: { id: string; name: string }; // Only status actually returned by Jira.
}
```

`fetchAndOpenIssue` in src/commands/getIssue.ts captures the configured request connection identity, existing exact TFile/key and status mapping before awaiting the fetch. `fetchIssue` in src/api/issues.ts accepts that optional captured request context and forwards it through the scoped API/auth chain; its configured field selection and JiraIssue return shape remain unchanged. After the response, `fetchAndOpenIssue` attaches canonical status only from the returned `issue.fields.status`, checks the returned key, and passes the evidence through `createOrUpdateIssueNote` in src/file_operations/getIssue.ts to `updateJiraToLocal` for either writer branch. Evidence-bearing updates use the captured API version for mapping; existing callers without evidence retain their normal defaults. No connection identity may be reconstructed after the await from current selection or from the issue URL alone, including two accounts at the same URL.

Evidence is usable only for the exact existing file captured at fetch time (owned rename tracking may follow the same identity). If no existing file was captured, the writer creates/resolves a different file, evidence is absent/ambiguous, the response omits status due to field selection, the key differs, or mapping/account identity changed, retain the warning. Never borrow a key-cache match, current selection, persisted local status or URL-only account inference as sync proof, and do not add a status fetch solely to invent evidence. The state owner in pendingSyncStore.ts consumes the callback, verifies the actually persisted note against this evidence and the retained diagnostic, then durably removes the diagnostic. A completed writer call alone is insufficient because normal mapping catches errors. Owned metadata/vault events track readiness/rename/deletion; they alone do not prove sync completion. This is minimal producer/call-chain integration, with no general sync/cache refactor.

## Runtime entities

### CardSnapshot

- cardId: file path for DOM uniqueness, backed by current TFile identity for rename-safe operations.
- issueKey: nonempty local key when present; summary: local title or basename fallback.
- issueRef: resolved `{connectionId, issueKey}` or unresolved reason. Read-only display is possible without credentials or provenance.
- actualGroupValue: typed scalar, missing sentinel or multi-value descriptor. It determines no-op behavior, not the ancestor's visible column.
- status: local value; known status ID/category optional. These may be unavailable until explicit Jira metadata is fetched.
- properties: ordered primitive display snapshots plus fresh Value rendering inputs used only in the current update; never retain BasesEntry/Value handles as long-lived cached state.
- parentKey, parentRef, parentWarning; displayedChildren; subtask mode.
- outdatedStatus?: OutdatedStatusDiagnosticV1, looked up by scoped issue and exact file identity; independent of pending/read-only state and restored before render.
- writable capability/reason, transient operation state and durable pending-sync marker/reason (looked up by scoped issue and exact file identity). Pending cards are not draggable; unresolved notices survive filtering.

Two notes with the same issue key remain two cards. Scoped `(connectionId, issueKey)` indexes are multimaps. Within-connection duplicate keys make affected moves read-only until resolved; warn and never pick a note arbitrarily. Across-connection identical keys are independent. Missing/ambiguous identity never hides the note.

### RenderedColumn

- id, kind configured/unlisted/no-value, label, display order, resolved color.
- configured value only for configured columns; No value uses an explicit sentinel, not the literal string null.
- top-level card IDs, nested count, total represented count, collapsed flag.
- move availability checking/allowed/blocked plus reason for the current session.

Every post-filter card appears exactly once in the rendered model, including nested cards. Unlisted combines unknown values and shows their actual-value badges. No value represents absent/null/empty scalar. Configured empty columns and fallback buckets remain available with zero cards. User collapse changes presentation, never membership.

### SubtaskRelation

Parent candidates are found only in the post-filter dataset and within the same resolved connection. For read-only unresolved legacy notes, nest only when their shared single-connection binding is unambiguous; otherwise leave top-level. Missing/filtered parent produces a parent badge. Duplicate parent, self-edge or cycle produces top-level cards with diagnostics. Cycle detection visits each relation once and breaks every cyclic edge; no recursive DOM expansion of a cycle. Flat mode places every card under its own actual grouping value. Nested mode places children under the parent while showing each child's own value/status.

### TransitionOffer / FieldEditCapability

Transition: connectionId, issueKey, action id/name, destination id/name/category, hasScreen, field metadata and blocked-required-field names. A destination may have several actions. Offers belong to one drag/preflight generation and are refreshed on drop.

Editable field: note property, mapped Jira field, schema, set operation support, allowed values/clearability and target binding. A mapping alone is insufficient permission. Status is always transition-only. Formula/file/unmapped/unsupported/multi-valued grouping fields are read-only.

### MoveOperation

Operation id, source TFile/path/key/connection, captured field mapping and source value, requested exact target, view/data generation, explicit cascade flag and child snapshot. Per-issue identity lock uses connectionId + issueKey, shared at plugin scope; distinct issues run independently with bounded request concurrency. Captured source membership is checked before dispatch. Rename updates the file reference, deletion/rebinding/key changes cancel unsafe writes.

## Validation rules

1. Reject unknown schema versions for editing; render with conservative defaults and a visible config warning. Do not overwrite unsupported settings.
2. Bound/validate JSON collections and strings; column IDs and exact typed values must be unique within one grouping property. Malformed config must not lose cards.
3. Property IDs use the public parser/adapter; normalize native YAML shorthand. Only mapped writable note properties permit moves.
4. Compare typed grouping values exactly; names differing in case/spelling are distinct unless explicitly bound to an identical canonical Jira target. Ambiguity is blocked, never fuzzy matched.
5. Treat typed NullValue/missing as absence before converting to text. A literal string is not a null sentinel. Optional parent values that serialize as null/undefined are absent relations. No missing field is rendered as literal null/undefined.
6. Colors accept a small safe format (six-digit hexadecimal), not arbitrary CSS. wipLimit is null in v1; do not expose an enforcement UI.
7. URLs are parsed, matched to configured base URLs including context path, and used only as provenance hints. No request goes to an arbitrary note-supplied host.
8. Board filters cannot bypass native source filters. Source and filtered membership are tracked separately; ordinary UI filtering does not hide pending outcome notifications.
9. Before changing a note, verify the exact file/key/connection captured by the operation. Do not substitute a global key-cache path. Ordinary moves patch one mapped property; pending non-status reconciliation patches only its affected property plus mapped status. All unrelated fields/body/files remain byte-equivalent where the host serializer permits.
10. A malformed external drop payload or foreign card/file is rejected; cascade is limited to explicitly confirmed board-member children.

## Move state transitions

| From                              | Trigger                                                                                                      | To / effect                                                                                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Idle                              | Start gesture/action on writable source                                                                      | Checking; all destinations disabled pending metadata                                                                                                                                                                                                                        |
| Checking                          | Valid current offer/target                                                                                   | Ready with allow/block map                                                                                                                                                                                                                                                  |
| Checking                          | Auth/metadata/ownership error                                                                                | Blocked with reason; no write                                                                                                                                                                                                                                               |
| Ready                             | Same actual source/target                                                                                    | No-op; no remote mutation; known local same-column gesture does not need metadata requests                                                                                                                                                                                  |
| Ready                             | Cancel/invalid drop/source changed                                                                           | Cancelled/blocked; restore authoritative DOM, no writes                                                                                                                                                                                                                     |
| Ready                             | Explicit validated drop/action                                                                               | Revalidating under per-issue lock                                                                                                                                                                                                                                           |
| Revalidating                      | Current Jira target already equal                                                                            | No transition/PUT; read canonical value and synchronize exact note after durable marker creation; failure stays pending                                                                                                                                                     |
| Revalidating                      | Valid latest permission/target                                                                               | Persist dispatching journal entry; then submit exactly one transition/field update; save failure blocks send                                                                                                                                                                |
| Submitting                        | Confirmed Jira rejection                                                                                     | Rejected; return card to local-model column, unchanged note, reason; remove journal entry durably. A confirmed local/Jira mismatch retains a separate durable outdated-status warning until verified repair or confirmed disappearance; never enroll it in pending recovery |
| Submitting                        | Confirmed success                                                                                            | Reading canonical affected value; then WritingLocal                                                                                                                                                                                                                         |
| WritingLocal                      | Exact note patch and durable journal removal succeed                                                         | Succeeded; render new snapshot; clear any outdated diagnostic only after canonical-status/exact-file/mapping verification and durable diagnostic removal; otherwise retain its warning                                                                                      |
| Submitting                        | Transport outcome cannot be known                                                                            | PendingSync(outcome-unknown); badge + unknown-outcome notice; retain durable marker, no automatic retry                                                                                                                                                                     |
| Reading/WritingLocal              | Failure after remote confirmation                                                                            | PendingSync(local-sync-failed); explain confirmed remote state/local failure; no reverse transition                                                                                                                                                                         |
| PendingSync                       | Explicit/scheduled refresh                                                                                   | Reconciling; scoped GET current status/affected field, guarded note patch only                                                                                                                                                                                              |
| Reconciling                       | Canonical note patch and persisted marker removal succeed                                                    | Idle; clear pending mark and release repeat-move block; any overlapping diagnostic clears only after verified status agreement and its own durable removal                                                                                                                  |
| Reconciling                       | Unreachable Jira/unsafe identity/read or write failure                                                       | PendingSync with reason; no mutation replay and no replacement note write                                                                                                                                                                                                   |
| Persisted dispatching/pending     | Plugin restart                                                                                               | PendingSync before first render; scheduled/explicit GET-only reconciliation                                                                                                                                                                                                 |
| Any non-pending state             | Scoped current-state comparison confirms stale local status, including rejected move                         | Retain OutdatedStatusDiagnosticV1 independently; unchanged rejection bytes and local-model position                                                                                                                                                                         |
| Outdated diagnostic               | Rerender/reopen/restart, ordinary edit/metadata read, failed or ambiguous repair, or diagnostic-save failure | Restore/retain warning; no pending enrollment or automatic mutation; existing pending state follows its own rules                                                                                                                                                           |
| Outdated diagnostic               | Regular sync completes with usable RegularSyncEvidence and verified persisted canonical-status agreement     | Durably remove diagnostic; clear warning in all matching views                                                                                                                                                                                                              |
| Outdated diagnostic               | Successful move verifies exact-file/mapping/persisted canonical-status agreement                             | Durably remove diagnostic; clear warning in all matching views; a non-status success without status agreement retains it                                                                                                                                                    |
| Outdated diagnostic + PendingSync | Successful GET-only recovery verifies canonical status, exact file/mapping and note persistence              | Durably remove journal entry and diagnostic before clearing their respective UI; release pending lock only after journal removal; no replay                                                                                                                                 |
| Outdated diagnostic + PendingSync | Read/identity/mapping/write/journal-removal failure or ambiguous repair                                      | Retain both with reasons; diagnostic-removal failure retains the diagnostic/UI even after journal clearance                                                                                                                                                                 |
| Outdated diagnostic               | Exact issue/note confirmed disappeared                                                                       | Remove diagnostic; never write a substitute note                                                                                                                                                                                                                            |

A provisional DOM move is never a persisted state. Per-issue results make cascade partial success explicit; no cross-issue transaction or automatic reverse Jira transition is promised. Recovery follows accepted [C-001 variant A](research.md#recorded-decision-c-001-variant-a). SC-005 has two branches: pending remains visible until the first reachable refresh with a writable identity-safe note completes recovery; an already stale note remains unchanged on rejection with the separate outdated warning until verified regular sync, successful move or pending reconciliation repairs status, or confirmed disappearance clears it.
