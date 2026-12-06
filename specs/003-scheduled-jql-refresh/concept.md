# Concept: Scheduled JQL Refresh of Local Notes

**Feature**: `003-scheduled-jql-refresh`

**Created**: 2026-11-10

**Status**: Superseded as an implementation direction by shipped folder automation
and additive JQL. Retained as the original concept, not an active implementation queue.

## Reconciliation — 2026-12-06

The maintainer requested backlog reconciliation after release 1.9.0.
See `specs/backlog-reconciliation.md` for the code-backed comparison.
Background pull, safe local edits, schedules/catch-up, scoped accounts and optional
missing-note creation are covered by 004/006, but **not by implementing this
JQL-first design literally**.

Current rules select an existing folder/descendants; optional JQL only adds missing
notes. Cron replaces interval storage; baseline/content proof replaces the proposed
mtime signal. Master switch, Run now/all, status bar and incremental JQL date window
are not implemented or automatically accepted next tasks. Reuse the current
automation owners if any of these needs is later approved; do not build a parallel
scheduler from this concept.

### Remaining decisions, not an implementation queue

- [x] Reconcile scheduled pull/catch-up/missing-note goals with shipped 004/006;
      retain exact differences in `specs/backlog-reconciliation.md`.
- [ ] Only if requested, decide whether JQL-first existing-note scope independent
      of folders is needed; extend current automation owners, not a second scheduler.
- [ ] Only if requested, prioritize Run now/all, global master switch or status-bar
      feedback as separate extensions with their own persistence/safety/UI contracts.
- [ ] Only if requested, evaluate incremental JQL date windows; do not confuse
      manual changed-only baselines with an implemented query cursor.

These are deferred choices, not release defects, approved requirements or
authorization to implement them while mapping authoring is the selected focus.

The original proposal below is preserved as history, including its pre-release
“Today” assumptions and unresolved questions. It is not current product documentation.

## Problem

Today a note is refreshed from Jira only when the user runs a command by hand (`get-issue`, `batch-fetch-issues-jira` with a JQL modal). Notes silently go stale: statuses, assignees and comments in Jira move on, and anything built on top of the notes (the Kanban board from `001`, Bases tables, dataview queries) shows outdated data until the user remembers to refetch.

## Idea in one paragraph

The user defines one or more **refresh rules**. A rule is a JQL query plus an interval. While Obsidian is open, the plugin runs each enabled rule on its timer, fetches the matching issues, and updates the corresponding local notes **silently** (no note opening, no per-issue toasts). A rule can also be run on demand, and the last run's outcome is visible to the user.

## Goals

- Keep local notes reasonably fresh without manual commands.
- Let the user decide _which_ issues are refreshed (JQL) and _how often_ (timer).
- Be safe by default: never lose local edits, never hammer Jira, never steal focus.
- Provide the "scheduled refresh" that `001-kanban-board` already assumes (FR-015a / US3 scenario 3b: reconcile cards in "pending synchronization").

## Non-goals (first version)

- Pushing local changes to Jira on a timer (this is pull-only).
- Webhooks / real-time push from Jira (not possible from a client-side plugin).
- Running while Obsidian is closed. A missed interval is not "caught up" in a burst; the next run happens after startup (see below).
- Deleting or archiving notes whose issues left the JQL result.
- Per-field refresh policies. A refresh applies the same `fromJira` mappings that the manual commands already use.

## Concept

### Refresh rule

| Property       | Meaning                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------- |
| `id`           | Stable identifier.                                                                            |
| `name`         | Label shown in settings, status and notices.                                                  |
| `connectionId` | The connection to query. Uses the stable `connectionId` introduced for Kanban, not the index. |
| `jql`          | The query. Can be filled from the connection's existing JQL presets.                          |
| `intervalMin`  | Minutes between runs. Lower bound (proposed: 5) to protect Jira.                              |
| `enabled`      | Per-rule switch.                                                                              |
| `scope`        | `existing-only` (default) or `create-missing` (see below).                                    |
| `incremental`  | When on, after the first successful run only issues changed since then are fetched.           |
| run state      | `lastRunAt`, `lastSuccessAt`, `lastResult` (counts, error text). Stored in plugin data.       |

A global master switch ("Scheduled refresh: on/off") disables all timers at once.

### What a run does

1. Check preconditions: master switch on, rule enabled, connection settings valid, no run of this rule already in progress.
2. Fetch issues with the existing `fetchIssuesByJQL` (already handles paging and API v2/v3 differences).
3. For each issue, find the note by key via the existing issue-key cache and apply the existing `updateJiraToLocal`.
4. Record the result and update the status indicator.

Issues that have no local note are:

- **`existing-only`**: skipped. The rule keeps notes fresh but does not grow the vault.
- **`create-missing`**: created in the issues folder from the template, like the manual batch fetch.

### Two behaviours that differ from the manual commands

The manual path (`createOrUpdateIssueNote`) opens each note in the workspace and shows a notice per issue. Both are unacceptable in the background. The scheduled path needs a **silent update function** that reuses the field-mapping code (`updateJiraToLocal`) but does not open leaves, does not show per-issue notices, and reports through one aggregated summary instead.

Notes updated in the background must not move the user's cursor or scroll position in a note they are currently editing (see "Local edits" below).

### Timer

- Driven by `plugin.registerInterval` (cleaned up automatically on unload; works on mobile).
- One lightweight tick (for example every 30-60 seconds) checks which rules are due, rather than one `setInterval` per rule. Changing a rule's interval takes effect without re-registering timers.
- Rules never overlap with themselves; rules for the same connection run **sequentially**, not in parallel.
- Optional "run once shortly after startup" (delay of a few seconds after `onLayoutReady`, so it does not compete with vault indexing). Whether a rule is due on startup is decided from `lastRunAt`, so restarting Obsidian repeatedly does not trigger repeated full fetches.
- Failure handling: on error, skip to the next interval with **exponential backoff** (capped), and surface the error. After repeated auth failures (401/403) the rule pauses itself and tells the user, rather than retrying forever with bad credentials.

### Incremental refresh

A full refetch of a large JQL every few minutes is wasteful. With `incremental` on:

- First run: the rule's JQL as written.
- Later runs: the JQL is narrowed to `updated >= "<lastSuccessAt minus safety overlap>"`.
- The narrowing has to respect `ORDER BY` (the clause must be inserted into the filter part, not appended after the sort). This needs a small, tested JQL helper.
- If the narrowed run fails, `lastSuccessAt` is **not** advanced, so nothing is skipped.
- A "Run full refresh" action ignores the incremental window.

Known limit: an issue that was changed and then left the JQL result in between runs is not refreshed. See "Open questions" for an optional second scope that covers this.

### Local edits

This is the main risk. `updateJiraToLocal` overwrites every mapped field from Jira, so a local edit that has not yet been pushed with `update-issue` would be lost on the next tick. Proposed policy for the first version:

- Skip a note (and count it as "skipped: locally modified") if it is the currently active, open-for-edit file or was modified in the vault more recently than its last successful pull. Skipped notes are retried on the next run.
- Compare by timestamps the plugin controls (store a per-note `lastPulledAt` locally or use the file's mtime against the run time). The exact signal is a design decision for the spec stage.
- The manual commands keep their current behaviour (explicit user intent overrides).

### User interface

- **Settings section "Scheduled refresh"**: master switch, rules list (add / edit / delete / run now), per-rule JQL with "pick preset", interval, scope, incremental, and a read-only "last run" line.
- **Status bar item** (desktop): idle / refreshing / last refreshed at / error. Click opens a short summary or the settings section.
- **Commands**: `Refresh now: <rule>` (runs a chosen rule) and `Refresh all rules now`.
- **Notices**: only for errors that need action (auth failure, invalid JQL) and for explicit manual runs. Normal background runs are silent.
- **Localization**: all strings in the existing en and ru YAML sources.

## Interaction with other features

- **001 Kanban board**: scheduled refresh is the mechanism that reconciles "pending synchronization" cards and keeps columns current. A refresh must go through the same serialized write path the board uses, so a refresh does not race with a drag-and-drop move on the same note. Notes that have a pending Kanban move are **not** overwritten by a refresh until the board reconciles them.
- **Issue-key cache**: used as is for the key → path lookup. A rule that creates notes must keep the cache updated (as `createOrUpdateIssueNote` does now).
- **Multiple connections**: rules are bound to a `connectionId`, so a rule always queries the connection it was written for, regardless of which connection is currently selected in the UI.

## Risks and mitigations

| Risk                                                          | Mitigation                                                                                                       |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Overwriting unpushed local edits                              | Skip locally modified / active notes; report them in the summary.                                                |
| Rate limiting, load on Jira                                   | Minimum interval, sequential execution, incremental mode, reuse of the existing async limiter.                   |
| Huge JQL results freeze the UI                                | Process notes in small batches with yields; optional per-run limit.                                              |
| Many file writes trigger vault events, Bases re-renders, sync | Batch work; avoid rewriting a note when nothing changed (no-op detection before writing).                        |
| Credentials expire silently                                   | Pause the rule on 401/403 and notify once, not on every tick.                                                    |
| Mobile: app is suspended, timers are unreliable               | Treat the interval as "at most once per N minutes while the app is active"; use `lastRunAt` to decide on resume. |
| Fetched fields differ from what the mapping needs             | Use the same `fetchIssue.fields` / `expand` settings as manual fetch.                                            |

## Open questions

1. **No-op detection**: should the plugin skip writing a note whose mapped values are unchanged? It avoids needless `mtime` changes (which would otherwise look like "local modification" and also churn Obsidian Sync / git). Probably yes, but it needs a comparison step before `updateJiraToLocal`.
2. **Local-edit signal**: file `mtime` vs a stored `lastPulledAt` vs a content hash. Which is reliable enough, given that our own writes also change `mtime`?
3. **Second scope "all local notes"**: a rule type that ignores JQL and refreshes every known note by key (`key in (...)`, chunked), so issues that left a query result still get their final state. Include in the first version, or later?
4. **Rule storage**: rules per connection (next to `jqlPresets`) or one global list with a `connectionId`. The global list is proposed, but settings migration needs to be planned.
5. **Interval minimum and default**: proposed minimum 5 minutes, default 15. Confirm.
6. **Comments and worklogs**: do scheduled runs refresh the comment/worklog sections, or only mapped fields? Proposed: whatever `updateJiraToLocal` already handles, nothing extra.
7. **Startup behaviour**: run due rules automatically on startup, or only after the first full interval?
8. **Bounded creation**: for `create-missing`, should there be a hard cap on notes created per run to avoid accidentally flooding the vault with a broad JQL?

## Suggested next steps

1. Review and trim this concept; settle open questions 1-3 (they shape the design most).
2. Run `speckit-specify` on the agreed concept to produce `spec.md` with user stories, functional requirements and success criteria.
3. Spike (short): extract a silent, non-opening variant of the note update and measure no-op detection on a few hundred notes.
