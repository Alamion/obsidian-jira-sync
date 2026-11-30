# Complete transition hints and live Cloud screen

## Correction

The previous session cache retained transition offers but still GETed issue status/
type on each preflight; modal opening also forced fresh offers. This did not provide
the promised visible cache when reopening the modal.

`src/api/issues.ts:fetchStatusHints` now caches the complete issue status/type and
offer bundle for 15 seconds. `src/kanban/moveService.ts` still rechecks local note/
view/account identity and pending state each time. Generations are rebound only for
UI hints. `src/modals/kanbanMove.ts` requests cached data on opening and fresh data
on explicit transition selection. Dispatch independently reads fresh metadata and
retains the same durable one-shot journal, POST, and canonical status readback.

Acceptance measures actual Jira request counts for native modal reopen/cancel and
cancelled physical drags. Cancelling while the first read is still pending is a
different case; fixtures must await target readiness before measuring cache reuse.
Out-of-band workflow fixture resets must honor the 15-second TTL.

## Live Cloud setup

- Read active transitions in both KBSMOKE and SCRUM; neither had active screens.
- Added only transition **51**, **Done with required test field**, to the workflow
  used exclusively by KBSMOKE. Original transitions 1/11/21/31/41, their rules and
  statuses remained unchanged. No workflow reassignment or status migration.
- Dedicated screen **10038** reuses **customfield_10046**, “Kanban Smoke text
  20261111”, and native **Resolution**. No field was made globally required and
  no existing issue's status or fields were changed.
- Important real Jira limitation: the workflow validator requires the custom text
  field, but transition metadata reports `required: false`. The form displays the
  field, but cannot infer that validator requirement from this API. Resolution is
  explicitly `required: true` and validates locally. Do not add admin-only workflow
  introspection as a hidden prerequisite for ordinary plugin users.
- One dedicated issue **KBSMOKE-7** was created with a pre-dispatch ledger.
  Actual isolated Obsidian 1.15.1 opened the live form, blocked empty Resolution,
  submitted both fields through transition 51, and confirmed **Done** plus the test
  text URL by canonical GET. The note body and unrelated properties were preserved;
  no custom field was added to note properties, and no pending journal remained.
- Live screenshots personally inspected. The test issue remains Done as evidence;
  the new transition is available on existing KBSMOKE cards for maintainer review.
  Other projects and standard Done were not modified.

## Evidence and checkpoint

- `yarn test --maxWorkers=4`: **890/890**; production build and scoped lint passed
  (the 13 existing legacy API `any` warnings remain).
- Evidence, workflow before/update, confirmed mutation ledger, live native report
  and private isolated vault: `tmp/kanban-v2/caching-followup-20261126/`.
  Do not publish its credential-bearing vault settings.
- Native Server/Cloud cache-count/drag/forms **8/8** on 1.15.1/Minimal and **8/8**
  on 1.10.3/default; legacy move/recovery **16/16** on the same exact bundle.
  Fresh EN-dark desktop/RU-light narrow screenshots personally inspected.
- Installed with continuing maintainer authorization into closed PC dev. Only
  `main.js` changed; settings and all **57** Markdown/Base files byte-identical.
  Main SHA-256 `f59d53633e3136aa2074d4a2e16deea9c06063c47b5bfe03f36ec19451721e3f`.
  Previous main backup: `~/.cache/obsidian-jira-sync/before-complete-status-cache-jsyZtx`.
- Review point: reopen dev, repeat a Jira move dialog/cancelled drag within 15s,
  then use an existing KBSMOKE card's “Done with required test field” action.
  Fill both the text field (e.g. test URL) and Resolution = Done.
  The dedicated KBSMOKE-7 live test remains Done as verification evidence.
- Awaiting maintainer acceptance; no publication/version bump/commit.
  Android/iOS and exact 1.10.1 are unverified.
