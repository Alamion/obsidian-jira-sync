# Mapping editor and JSON inspection

## Highlights

- Edit one field mapping at a time, with separate From Jira and To Jira editors,
  nested-field suggestions and automatic isolated previews.
- Test expressions using an issue sample or manual JSON, a selected note value
  and shared extra values. Independent temporary tests do not save mappings.
- Browse built-in mappings and selectively copy them into the editor, with
  explicit Save and replacement confirmation.
- Search and fold issue JSON, open a wider inspector and copy the full sample.
- More manageable settings lists and outputs, with improved narrow/mobile layouts.

## Fixes and hardening

- Saved custom mappings remain active after restarting Obsidian, including nested
  custom-field expressions and statement-style functions.
- Note-input errors explain their actual state; changed notes can be explicitly
  reloaded with a keyboard-accessible control.
- Invalid completed Timekeep intervals no longer prevent a new valid Start/Stop
  cycle. Totals exclude invalid intervals with a warning; old history is preserved.
- Restored configured column-count colors, conditional settings-recovery controls
  and modal height after editor dragging.
- Improved settings conflict/lifecycle checks, owner-window handling, config-folder
  guards and key-only Jira Server search handling.
- Refreshed English/Russian guides and screenshots, with historical material
  separated from current instructions.

## Compatibility and limits

- Minimum Obsidian remains **1.10.1**; desktop and mobile plugin support is retained.
- Isolated expression preview is gated to verified targets: Linux with Obsidian
  **1.12.7 or 1.15.1 / Electron 39.8.3**, and **Android 16 / Obsidian 1.15.1 /
  WebView 158.0.8127.92**. Other targets show an unavailable explanation instead of
  executing preview code in the host; mapping editing and Save remain available.
- Saved custom mappings are trusted JavaScript during synchronization. Preview
  isolation is not a sandbox claim for synchronization itself.
- Android may reject large clipboard writes. Failure is reported without
  truncating JSON; file export is not provided.
- GitHub release availability and standard Obsidian-store availability are
  separate. Store installation requires an available approved listing.
