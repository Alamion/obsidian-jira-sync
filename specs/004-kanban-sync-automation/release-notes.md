# Jira Issue Manager 1.9.0

## What's new

- **One Add a card dialog:** choose a local note, a new Jira issue, or import an
  existing Jira issue by key. Imports use the chosen connection, retain Jira's
  actual status and avoid duplicate notes anywhere in the vault.
- **Refresh folders on a schedule:** configure minutes, hours, days, weekdays or
  months using the simple editor, or use advanced cron. Review upcoming runs,
  completed counts and problem details. New rules start disabled.
- **Add missing notes with JQL:** select explicit connections and saved query
  presets during board refresh or in folder rules. Existing notes still refresh
  independently of JQL. Board queries and **Only changed in Jira** are remembered
  per table, including after Cancel and restart.
- **Clearer board feedback:** optional warnings identify Jira-key notes without
  a confirmed connection binding; unavailable status actions explain missing
  local status bindings. Refresh help is collapsed by default.
- **Mapping and identity fixes:** built-in read-only `parent_key` mapping and
  better handling of Jira REST URLs containing numeric issue IDs.

## Safety and upgrade notes

- Scheduled refresh runs only while Obsidian and the plugin are running; an open
  board is not required. Existing vaults do not acquire enabled rules automatically.
- Background pulls protect locally edited, unverified, pending and actively
  edited notes. A skipped note is not a successful synchronization. Review saved
  problem details and use an intentional manual pull when appropriate.
- JQL additions only import missing notes; they never move/copy existing verified
  notes or create Jira issues. Up to 10 connection/query rows are supported, each
  matching at most 1000 issues. Narrow oversized queries rather than importing a
  silently truncated result set.
- Partial imports retain the created note for inspection instead of deleting it.
  Custom mappings remain authoritative and must handle empty Jira fields.
- Security fixes update development tooling without changing runtime dependencies.

Requires Obsidian **1.10.1+**. Native verification used **1.10.3** and **1.15.1**;
exact-minimum-version, physical-mobile and OS-sleep behavior were not certified.

Guides: [English](https://github.com/Alamion/obsidian-jira-sync/blob/1.9.0/docs/kanban_en.md)
· [Русский](https://github.com/Alamion/obsidian-jira-sync/blob/1.9.0/docs/kanban_ru.md).
These versioned links become available after the authorized release tag is pushed.
