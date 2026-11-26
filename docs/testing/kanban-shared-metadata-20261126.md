# Three-minute shared metadata and issue-specific field values

## Contracts and reuse

- `src/kanban/metadataCache.ts` owns the session-only bounded cache. One
  `metadataTtl = 180000` is used by creation metadata, transition definitions and
  per-issue UI facts. TTL starts on successful response, not request start; slow
  in-flight reads are coalesced. Credentials/account/host guards remain intact.
- `src/api/issues.ts:fetchStatusHints` stores transition **definitions** by account,
  project ID, issue-type ID and source status ID. The latter is necessary because
  workflow transitions depend on the source status. Concurrent cold reads of two
  issues share the expanded metadata request.
- Each new issue still GETs its own identity/current status and available action
  IDs. A compatible shared definition avoids `expand=transitions.fields`; an unknown
  action, changed screen/name/destination, different type/project/status/account or
  expired definition requires full metadata. A cached action from issue A never
  grants availability to issue B. Full fresh metadata is read on explicit selection
  and again before mutation. No admin-only workflow APIs are needed by the plugin.
- Per-issue facts/field values are never stored in the shared definition catalog.
  Scoped POST/PUT attempts invalidate only that issue's facts, preserving common
  definitions and other tasks' cached facts.
- Fresh form selection reads the selected issue's actual screen field values.
  `transitionInitialValues` reuses creation validators to normalize supported values.
  Native controls are prefilled, but only **user edits** are sent. Untouched required
  fields are checked against fresh per-issue values before dispatch; an externally
  cleared required field blocks before POST rather than resending an old value.
- Unsupported field widgets and Cloud validators omitted from transition metadata
  retain the previous limits. This does not infer arbitrary hidden validator rules.

## Current user v3 board diagnosis

- Read `Kanban Dev Review 2026-11-20/02 Cloud v3.base` and its four Cloud notes.
  The first view's Done column contains both `Done` and `Done with required test field`
  as represented values; no routing rule pins action 41.
- The latter string is an **action name**, not a Jira status. Both action 41 and
  action 51 lead to canonical Done/10004. No extra represented value is needed.
- Actual isolated Obsidian opened a copy of the current user Base/notes (only private
  ctime bindings adapted). Choosing Done displayed **both actions** for KBSMOKE-3
  and KBSMOKE-4. Selecting 51 opened its form: KBSMOKE-3 prefilled the existing
  “Dev review / текст”; KBSMOKE-4 showed an empty field. Both forms were cancelled.
- No existing note, user Base, Jira status or field value was changed. Screenshots
  personally inspected. The user's added represented value was not removed.

## Evidence and checkpoint

- `yarn test --maxWorkers=4`: **900/900**; production build passed.
- Unit contracts cover project/type/status/account isolation, concurrent shared
  schema requests, missing availability, exact 180-second expiration, slow requests,
  targeted invalidation, populated/empty required fields and fresh external clearing.
- Private current-board copy/report/screenshots and candidate evidence:
  `tmp/kanban-v2/shared-metadata-20261126/`. Never publish its private vault settings.
- Final native Server/Cloud request counts/prefill/drag **10/10** on both
  1.15.1/Minimal and 1.10.3/default; legacy move/recovery **16/16** on 1.15.1
  (combined **26/26**). Scoped lint has no errors, with 13 existing legacy API warnings.
  Fresh EN-dark prefilled/RU-light narrow screenshots personally inspected, along
  with the exact user board's action choice and filled/empty live forms.
- Installed only `main.js` into verified-closed PC dev with continuing authorization.
  Settings and all **57** Markdown/Base files remained byte-identical, including the
  user's newly added represented value. Backup:
  `~/.cache/obsidian-jira-sync/before-shared-transition-metadata-ALFBT6`.
- Main SHA-256:
  `1d72a131d5d31022a349664efb6c760c3cc832464f34b9c0dacd3142d0fe6993`.
- Maintainer can now reopen dev, compare populated/empty fields, and choose
  **Done → Done — Done with required test field** in the v3 move picker.
  No new Jira mutations were made in this increment. Stop for maintainer acceptance.
  Android/iOS/exact 1.10.1 remain unverified; no publication/version bump/commit.
