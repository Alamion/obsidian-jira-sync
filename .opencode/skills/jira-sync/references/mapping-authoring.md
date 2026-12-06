# Mapping authoring — current implementation and reuse

Use before changing mapping settings, raw issue inspection or expression testing.
This describes shipped code, not the proposed editor. Pending scope is owned by
`specs/005-mapping-authoring/concept.md` and `specs/backlog-reconciliation.md`.
Planning gates are in `specs/005-mapping-authoring/tasks.md`; inherited 001 IDs
are routed there without claiming implementation completion.
Cross-cutting contracts: [development](development.md#mapping-details).

## Current flow

1. `src/settings/JiraSettingTab.ts` composes separate Fetch issue, Field mappings
   and Test field mappings sections. Fetch sample changes notify the test section.
2. `src/settings/components/FetchIssueComponent.ts` debounces issue reads, retains
   the raw sample in memory and renders JSON through highlight.js. It is not a
   searchable/foldable lazy tree or a captured-generation sample controller.
   Filename/fields/expand controls persist independently of sample output.
3. `src/settings/components/FieldMappingsComponent.ts` owns mapping list,
   Load Defaults/reset/example controls and persistence. `FieldMappingItem.ts`
   in the same directory uses auto-growing native textareas for both directions.
   There is no integrated completion/editor/preview or Apply/Discard workflow.
4. `FieldMappingsComponent.hide()` calls `saveFieldMappings`; initialization may
   materialize string mappings if absent. Don't document current edits as an
   isolated Apply-only draft. Load Defaults replaces the whole list after
   confirmation; there is no separate read-only builtin catalog/selective import.
5. `src/settings/components/TestFieldMappingsComponent.ts` supplies independent
   temporary **fromJira-only** expressions, debounced evaluation on input,
   per-item result/error/removal, add and Reset All. It uses
   `safeStringToFunction` and the current sample; it does not provide equivalent
   explicit testing of toJira/API/data_source contexts.

## Persistence, evaluation and safety

- `src/settings/tools/mappingTransformers.ts` collects/processes string mappings.
  `src/settings/tools/fieldValidation.ts` and
  `src/tools/convertFunctionString.ts` own validation/compilation.
  Saved custom expressions are trusted JS, not sandboxed code.
- `src/default/obsidianJiraFieldsMapping.ts` owns authored builtin expressions/
  helper contracts; `scripts/builtin-mapping-provenance.mjs` preserves authored
  identity through bundling. Keep `src/tools/mappingContract.ts` ordering/salts
  and existing projector/receipt contracts unchanged.
- Production writers consult property ownership. Preserve
  `src/kanban/moves/propertyOwnership.ts` as the mapping-change safety owner;
  its service checks are not proof that a future Apply button is already wired.
- New suggestions must remain advisory and never evaluate expressions.
  An explicit/debounced button does not isolate JS. Do not copy the existing
  main-realm evaluator into a purportedly sandboxed/timeout-limited preview.
  Preview feasibility and unsupported-target behavior require their own decision.
- Sample/account/template switches must not silently save mappings, overwrite
  dirty drafts or grant account authority. A fetched example is not a full Jira
  schema. Never persist/log raw private samples as authoring assistance.

## Reuse and verification

- Reuse native controls and `src/settings/CollapsibleSection.ts`,
  existing `src/settings/components/TemplateSuggest.ts` for file selection,
  `src/kanban/inspectorLayout.ts` for bounded shells and
  `src/styles/settings.css` for settings styling. TemplateSuggest is not path
  completion inside an expression. No technology/dependency is chosen by this map.
- Existing regression owners:
  `tests/__tests__/kanban/compiledMappings.test.ts`,
  `tests/__tests__/kanban/userMappings.test.ts`,
  `tests/__tests__/kanban/propertyOwnership.test.ts`,
  `tests/__tests__/file_operations/jiraNoteProjection.test.ts`,
  `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts`,
  `tests/e2e/builtin-mapping-provenance.test.mjs`.
- Proposed `src/settings/mappings/`, `src/settings/inspection/` and their
  authoring suites are not current implementation. Verify paths before reuse.
  Preserve old test features until actual parity; native prototype approval,
  preview isolation proof and production acceptance are separate gates.
