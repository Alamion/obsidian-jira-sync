## Map fields from related Jira issues

Bring a parent’s summary, a linked issue’s URL or a total across subtasks into the main note. Open **Settings → Jira Issue Manager → Field mappings**, edit a mapping and enable **Related issue sources**.

- Select links by type and direction, the immediate parent or direct subtasks. Use `related.one()` for a unique match or `related.all()` to combine results. Multiple matches are never silently reduced to the first issue.
- Inspect fetched data or use manual JSON in the editor. **Fetch related** is explicit. Suggestions and temporary tests use the same snapshot.
- Imports, folder refresh and Kanban refresh reread active related fields even when the main issue’s timestamp is unchanged. If a required source cannot be read, the affected pull leaves the note intact.
- Existing mappings keep their expressions. Related data is available only in **From Jira**; it does not write back to the source issues.

Automatic previews require a supported runtime. This release adds Android 16 with Obsidian 1.15.1 and WebView 159.0.8154.58, and makes suggestions easier to use in landscape. The declared minimum Obsidian version remains 1.10.1; that exact version was not tested.

[Examples and limits](https://github.com/Alamion/obsidian-jira-sync/blob/1.11.0/docs/how_to_en.md#related-issue-sources) · [Примеры и ограничения](https://github.com/Alamion/obsidian-jira-sync/blob/1.11.0/docs/how_to_ru.md#источники-связанных-задач)
