# Tasks: mapping authoring, инспектор и release readiness

**Input**: `specs/005-mapping-authoring/{spec,plan,research,data-model,quickstart}.md`, `contracts/`.
**Tests** обязательны по acceptance/security/regression contracts.
**Authority**: поручение 2026-12-08 разрешает tasks + non-product feasibility
и прототип T001–T012. Production T014+ заблокированы до approval T013 и
отдельного разрешения реализации; publication требует отдельного согласия.
T013 уже принят. Текущее поручение разрешает исправление документов и локальный
коммит planning/prototype, но не T014+ или push/publication.
Исторические M001–M006: `specs/005-mapping-authoring/planning-gates.md`.
Номера 001 не закрываются по факту переноса. `[P]` — disjoint file sets,
не разрешение на дополнительных агентов. Команды запускаются из repo root.
Новые команды/suites создаются предшествующими задачами, не считаются shipped.

## Phase 1: Setup / non-product environment

- [x] T001 Зафиксировать scope/reuse/baseline в `specs/005-mapping-authoring/prototype-evidence.md`; proof: `git diff --check`.
- [x] T002 Создать отдельный Yarn-pinned tool manifest/lock QuickJS 0.32.0 singlefile-browser и CM6 JSON adapter в `tests/e2e/prototype/mapping-authoring/`, без root lock/runtime изменений; проверить license/audit; proof: `yarn --cwd tests/e2e/prototype/mapping-authoring install --frozen-lockfile --ignore-scripts`, `yarn --cwd tests/e2e/prototype/mapping-authoring audit`.
- [x] T003 Добавить offline probe build `tests/e2e/prototype/mapping-authoring/build.mjs`, bundle текущих helpers `src/tools/{markdownHtml,markdownToAdf}.ts`, output только `tmp/005-mapping-probe/`; proof: `node tests/e2e/prototype/mapping-authoring/build.mjs`.

## Phase 2: Foundational — bounded guest experiment

- [x] T004 Реализовать non-product guest/worker boundary, limits/tagged output/cancellation в `tests/e2e/prototype/mapping-authoring/{guest,transport}.mjs`, без host bindings; proof: `node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs`.
- [x] T005 Проверить синтаксис, четыре helpers, error/loop/regex/heap/stack/output limits, constructor/import/network/prototype escapes и disposal в `tests/e2e/prototype/mapping-authoring/guest.test.mjs`; proof: `node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs`.
- [x] T006 Добавить allowlisted non-product probe в `tests/e2e/cdp-board.mjs`, guards в `tests/__tests__/kanban/sourceLayout.test.ts`; proof: `yarn test tests/__tests__/kanban/sourceLayout.test.ts --maxWorkers=2`.

## Phase 3: US1 — первый fromJira сценарий (P1 / MVP)

**Independent test**: loopback GET → один draft → completion → явный Test →
реальный результат/ошибка без saves/note/Jira writes. T007–T012 — non-product.

- [x] T007 [US1] Создать actual-host baseline/capability runner `tests/e2e/prototype/mapping-authoring.mjs`, reuse captured GET issue/context/generation; proof: `E2E_DESIGN_PROBE=mapping-authoring bash tests/e2e/run-isolated.sh --suite mapping-authoring` (далее native probe).
- [x] T008 [US1] Построить native Modal prototype с одним CM6 draft, cursor completion/provenance/result в `tests/e2e/prototype/mapping-authoring/ui.ts`, reuse host controls/layout/styles; proof: `node tests/e2e/prototype/mapping-authoring/build.mjs` и native probe.
- [ ] T009 [US1] Проверить actual desktop guest engine/no-network/no-write hashes/ledger и capability matrix в `specs/005-mapping-authoring/prototype-evidence.md`; proof: native probe с capability JSON; physical mobile/minimum без реального evidence оставить unverified.
- [x] T010 [US1] Проверить real Test/error, keyboard completion, fetch race, close Cancel/Discard и сохранность draft в `tests/e2e/prototype/mapping-authoring.mjs`; proof: native probe.
- [x] T011 [US1] Проверить normal/narrow EN/RU light/dark, focus/scroll/popup edges, лично осмотреть fresh screenshots после последнего UI edit; evidence в `specs/005-mapping-authoring/prototype-evidence.md`; proof: native probe + visual verdict каждой capture.
- [x] T012 [US1] Обновить verified prototype workflow/limitations в `.opencode/skills/jira-sync/references/mapping-authoring.md` и design refinements `specs/005-mapping-authoring/plan.md`; proof: `git diff --check`.
- [x] T013 [US1] Показать working scenario и получить approval в `specs/005-mapping-authoring/prototype-evidence.md`; proof: ответ сопровождающего 2026-12-08 «В целом нормально… Сейчас же давай зафиксируем задачи», `git diff --check`; prototype принят с доработками в production, отдельное разрешение реализации ещё требуется.
- [ ] T014 [US1] После approval внедрить captured sample controller `src/settings/mappings/sampleController.ts` и адаптер `src/settings/components/FetchIssueComponent.ts`, без нового transport; proof: `yarn test tests/__tests__/settings/mappingSample.test.ts --maxWorkers=2`.
- [ ] T015 [US1] После T014 подключить принятый session/modal/completion в `src/settings/mappings/MappingAuthoringModal.ts`, `src/settings/components/FieldMappingsComponent.ts`, `src/settings/JiraSettingTab.ts`; до T021 entry работает без mapping saves, Apply недоступен и старые hide/init-save пути не вызываются; proof: `yarn test tests/__tests__/settings/mappingAuthoring.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T016 [US1] После T019 перенести preview backend в `src/settings/mappings/preview/` без изменения trusted sync; расширить existing native harness сценарием `tests/e2e/board/v2-mapping-preview.mjs`, до enable/adoption закрыть corpus/host-memory/disposal/packaging gate из `specs/005-mapping-authoring/contracts/authoring.md` §8 и записать decision/target matrix в `specs/005-mapping-authoring/preview-adoption.md`; proof: `yarn test tests/__tests__/settings/mappingPreview.test.ts --maxWorkers=2`, `yarn build`, `E2E_WORKDIR="$PWD/tmp/005-preview-adoption-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-preview`; непроверенный target остаётся unavailable, отступления требуют отдельного согласования.
- [ ] T017 [US1] После T014/T015/T016/T019 добавить production native acceptance `tests/e2e/board/v2-mapping-authoring.mjs`, first scenario/readback/prototype parity, замеры SC-001/completion по quickstart §4 и privacy-sentinel проверки из authoring contract §9; proof: `E2E_WORKDIR="$PWD/tmp/005-production-authoring-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-authoring` с timing/privacy reports.

## Phase 4: US2 — drafts / guarded Apply (P1)

**Independent test**: draft переживает context/fetch errors; Cancel удерживает,
Apply сохраняет подтверждённое, Discard читает актуальное applied state.

- [ ] T018 [US2] Добавить ordered draft/revision/duplicates/snapshot в `src/settings/mappings/mappingDraft.ts` и owner tests; proof: `yarn test tests/__tests__/settings/mappingDraft.test.ts --maxWorkers=2`.
- [ ] T019 [US2] Выполнить как prerequisite T016/T017 независимо от номера фазы: выделить pure normalization/syntax path в `src/tools/convertFunctionString.ts`, исключить Function-based validation on input/Test/Apply, сохранить authored identity и legacy semantics; проверить parser/normalizer на hostile input без host execution, compatibility fixtures — только authored trusted; proof: `yarn test tests/__tests__/tools/convertFunctionString.test.ts tests/__tests__/kanban/compiledMappings.test.ts --maxWorkers=2`.
- [ ] T020 [US2] Расширить `src/kanban/moves/propertyOwnership.ts:applyMappings` expected-snapshot precondition внутри serialized commit и race tests; proof: `yarn test tests/__tests__/kanban/propertyOwnership.test.ts --maxWorkers=2`.
- [ ] T021 [US2] Подключить Apply/Discard/Cancel, remove/reset/defaults/validation только к draft; убрать hide/init saves в `src/settings/components/FieldMappingsComponent.ts`, `src/settings/mappings/MappingAuthoringModal.ts`; proof: `yarn test tests/__tests__/settings/mappingAuthoring.test.ts --maxWorkers=2`.
- [ ] T022 [US2] Проверить failed-save/external settings/registry, Escape/backdrop/mobile back/unload в `tests/e2e/board/v2-mapping-drafts.mjs`; proof: `E2E_WORKDIR="$PWD/tmp/005-drafts-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-drafts`.

## Phase 5: US7 — review / release delivery (P1, после MVP review)

**Independent test**: scanner Error/coverage failure блокируют candidate;
GitHub-only success не становится delivery confirmed.

- [ ] T023 [P] [US7] Исправить E01 lookbehind с LF/CRLF/fence/markers регрессиями в `src/file_operations/kanbanNoteActions.ts` и `tests/__tests__/kanban/noteActionsV2.test.ts`; proof: `yarn test tests/__tests__/kanban/noteActionsV2.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T024 [P] [US7] Создать pinned Yarn tools-only scanner adapter/config в `tools/obsidian-review/`, `scripts/scanner-preflight.mjs` с raw severity/full coverage и contract fixtures; proof: `node --test tests/e2e/scanner-preflight.test.mjs`.
- [ ] T025 [US7] Подключить `scanner:preflight` к `package.json`, запустить scanner и сохранить E/W inventory в `specs/005-mapping-authoring/release-review.md`; proof: `yarn scanner:preflight`.
- [ ] T026 [US7] Исправить все Error и приоритетные W platform/configDir/async/popout/language по owners из `specs/005-mapping-authoring/release-readiness.md`, без изменения min host/trusted mapping semantics ради green; proof: `yarn scanner:preflight`, `yarn test --maxWorkers=2`, `yarn lint`, `yarn build`.
- [ ] T027 [US7] Разобрать остальные W dependency/types/CSS/settings-search/eval с fixed либо maintainer-approved risk disposition в `specs/005-mapping-authoring/release-review.md`; recommendations отдельно; proof: `yarn scanner:preflight` без Error/unknown coverage/new unaccepted warnings.
- [ ] T028 [US7] Добавить scanner gate в существующие `.github/workflows/{check,release}.yml`, сохранить tests/audit/locales/hashes и одного publisher; proof: `node --test tests/e2e/scanner-preflight.test.mjs`, `yarn scanner:preflight`, `yarn build`; полный pre-release набор выполняется позднее в T049, не является prerequisite T028; remote runs только после push consent.
- [ ] T029 [US7] Реализовать one-shot listing/exact-version/native readback evidence и deadline machine в `scripts/verify-obsidian-delivery.mjs` с negative fixtures; proof: `node --test tests/e2e/obsidian-delivery.test.mjs`; никаких publish/resubmit в verifier.
- [ ] T030 [US7] Только после T029/T047/T048/T049 для всех US1–US7 и отдельного release consent проверить clean payload/draft hashes, опубликовать новую версию, подтвердить listing + clean-vault установку либо blocker в `specs/005-mapping-authoring/release-review.md`; proof: `node scripts/verify-obsidian-delivery.mjs --version <approved-version>` и native evidence, не GitHub-only статус; это post-publication gate, а не действие при достижении строки в Phase 5.

## Phase 6: US3 — оба направления / temporary tests (P2)

**Independent test**: manual/note field toJira, issue/data_source fromJira,
несколько independent tests; remove/reset не меняют applied mappings.

- [ ] T031 [US3] Реализовать one-snapshot read-only note/template reader через yaml/sectionTools в `src/settings/mappings/noteInputs.ts`, без processFrontMatter; proof: `yarn test tests/__tests__/settings/mappingNoteInputs.test.ts --maxWorkers=2`.
- [ ] T032 [US3] Добавить visible api_version/data_source/value, manual JSON и note selector/stamps в `src/settings/mappings/MappingTestInputs.ts`; proof: `yarn test tests/__tests__/settings/mappingInputs.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T033 [US3] Добавить independent temporary test list, explicit execution/removal/reset в `src/settings/mappings/temporaryTests.ts`; proof: `yarn test tests/__tests__/settings/mappingTemporaryTests.test.ts --maxWorkers=2`.
- [ ] T034 [US3] Проверить оба направления/API2/API3, helper parity, typed outputs, read-only note hashes и privacy-sentinels issue/note/source/result из authoring contract §9 в `tests/e2e/board/v2-mapping-tests.mjs`; proof: `E2E_WORKDIR="$PWD/tmp/005-tests-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-tests` с privacy report.
- [ ] T035 [US3] После документированного parity удалить старую Test секцию/callers/styles/locales в `src/settings/JiraSettingTab.ts`, `src/settings/components/TestFieldMappingsComponent.ts`, `src/styles/mapping-editor.css`, `src/localization/source/`; proof: `yarn test tests/__tests__/kanban/sourceLayout.test.ts --maxWorkers=2`, `yarn validate_locale_once`, native T034.

## Phase 7: US4 — builtins без потери custom (P2)

**Independent test**: browse no-write; copy/rename/confirmed replace меняют draft;
originals immutable; только Apply сохраняет.

- [ ] T036 [P] [US4] Добавить readonly authored catalog из `src/default/obsidianJiraFieldsMapping.ts` в `src/settings/mappings/builtinCatalog.ts`, сохраняя provenance; proof: `yarn test tests/__tests__/settings/mappingBuiltins.test.ts --maxWorkers=2`.
- [ ] T037 [US4] Добавить selective copy/name conflict native confirmation в `src/settings/mappings/MappingAuthoringModal.ts`; proof: `yarn test tests/__tests__/settings/mappingBuiltins.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T038 [US4] Проверить browse/copy/cancel/replace/Discard/Apply в `tests/e2e/board/v2-mapping-builtins.mjs`; proof: `E2E_WORKDIR="$PWD/tmp/005-builtins-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-builtins`.

## Phase 8: US5 — Find/fold и bounded settings (P2)

**Independent test**: 1 MiB/depth10, keys+values, folded reveal, full copy;
100 mappings и соседние settings доступны.

- [ ] T039 [P] [US5] Реализовать shared readonly CM6 JSON viewer в `src/settings/inspection/JsonInspector.ts`, сохранить синтаксическую подсветку JSON (ключи, строки, числа, boolean/null) в обеих темах вместе с native scoped Find/fold/reveal/full copy; proof: `yarn test tests/__tests__/settings/jsonInspector.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T040 [US5] Интегрировать viewer в `src/settings/components/FetchIssueComponent.ts` и editor, заменить highlight-only после caller check без потери синтаксической подсветки; proof: `yarn test tests/__tests__/kanban/sourceLayout.test.ts tests/__tests__/kanban/styleIsolation.test.ts --maxWorkers=2`.
- [ ] T041 [US5] Применить bounded inventory research R6 к mapping/raw/test outputs, Timekeep periods и automation/layout спискам в existing `src/styles/` owners; proof: `yarn test tests/__tests__/kanban/styleIsolation.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T042 [US5] Измерить поиск/полноту/copy/folds/keyboard/scroll на 1 MiB+100 mappings в `tests/e2e/board/v2-mapping-inspector.mjs`; визуально проверить JSON-подсветку ключей/типов, контраст обеих тем и различимость search matches без потери syntax colors; proof: `E2E_WORKDIR="$PWD/tmp/005-inspector-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-inspector` и лично просмотренные matrix screenshots.

## Phase 9: US6 — Timekeep warning / new timer (P2)

**Independent test**: reversed completed исключён из суммы; warning,
Start→Stop доступны; старая история неизменна.

- [ ] T043 [US6] Добавить tolerant analysis отдельно от strict validTimerData в `src/kanban/integrations/timekeepFormat.ts`, сохранить note-copy validator; proof: `yarn test tests/__tests__/kanban/timekeepFormat.test.ts tests/__tests__/kanban/noteActionsV2.test.ts --maxWorkers=2`.
- [ ] T044 [US6] Подключить warning/count/nonblocking toggle в `src/kanban/integrations/timekeep.ts`, tooltip/focus/touch explanation в `src/styles/kanban/timekeep.css` и locale YAML; proof: `yarn test tests/__tests__/kanban/timekeepCards.test.ts --maxWorkers=2`, `yarn build`.
- [ ] T045 [US6] Проверить reversed/nested/multiple trackers/history/concurrent edit/future active cases в `tests/__tests__/kanban/timekeepFormat.test.ts`; proof: `yarn test tests/__tests__/kanban/timekeepFormat.test.ts tests/__tests__/kanban/timekeepCards.test.ts --maxWorkers=2`.
- [ ] T046 [US6] Выполнить native warning→Start→Stop→reopen, fresh visual matrix/no-other-block-writes в `tests/e2e/board/v2-timekeep-proof.mjs`; proof: `E2E_WORKDIR="$PWD/tmp/005-timekeep-run1" bash tests/e2e/run-isolated.sh --suite v2-timekeep-proof`.

## Phase 10: Polish / acceptance

- [ ] T047 Обновить current `.opencode/skills/jira-sync/references/{mapping-authoring,release,kanban}.md`, `src/styles/README.md` и EN/RU user guides под реально shipped code/limits; proof: `git diff --check`, `yarn validate_locale_once`.
- [ ] T048 Выполнить `specs/005-mapping-authoring/quickstart.md`, сверить FR-001–027/SC-001–009 с host/mobile evidence и approved prototype в `specs/005-mapping-authoring/acceptance.md`; proof: native T017/T022/T034/T038/T042/T046 + timing/privacy/adoption/scanner reports; FR-026/027 и SC-009 до публикации проверяются negative fixtures T029, actual delivery отмечается not-run до T030; unverified не превращать в pass.
- [ ] T049 Финальная pre-release acceptance всех US1–US7 после последних edits в `specs/005-mapping-authoring/acceptance.md`, без требования публикации или actual delivery; proof: `yarn test --maxWorkers=2`, `yarn lint`, `yarn build` (включает types), `yarn validate_locale_once`, `node --test tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs tests/e2e/obsidian-delivery.test.mjs`, `yarn audit`, `yarn scanner:preflight`, `git diff --check`, fresh native visual evidence и повторная проверка privacy экспортируемых logs/artifacts; сохранить candidate/hash identity, изменение payload требует повторения затронутых gates. Только затем допустим T030 с отдельным consent.

## Dependencies / parallel examples

```text
T001 → T002 → T003 → T004/T005 → T006 → T007–T012 → T013 STOP/approval
T013 + implementation consent → T014 → T015
T013 + implementation consent → T019 → T016 (adoption gate)
T014 + T015 + T016 + T019 → T017 (first scenario review)
T017 → T018 → T020 → T021 → T022
T017 + implementation consent → US7(T023–T029), US3(T031–T035), US5(T039–T042), US6(T043–T046)
US2 → US4(T036–T038)
все US1–US7 implementation/checks кроме T030 → T047 → T048 → T049 (pre-release)
T029 + T049 + отдельная publish authority → T030 (publication/delivery)
```

Stories сгруппированы по priority, а не по строгому порядку ID.
T019 исполняется перед T016/T017; T030 — последней, после T049.
После T017 показать первый production сценарий сопровождающему до расширения
остальных stories, если эта review point не отменена явно.
Публикация охватывает все US1–US7; меньший release scope требует отдельного
решения, не выводится из расположения Phase 5.
T009 без minimum/mobile proof остаётся partially verified; desktop prototype
можно показать без ложного полного G1 pass. Production backlog provisional:
после T013 уточнить filenames/разбиение до T014, сохраняя approved scope.
T013 — approval UI, не автоматическое принятие guest engine: T016 отдельно
требует закрытого G1/adoption proof либо согласованной явной unsupported-target
policy; незакрытые security/helper/memory проверки из prototype evidence не пропускать.

- US1: guest test execution и чтение fixture hashes независимы после build;
  один writer для probe/UI.
- US2: draft tests и ownership tests исполняются независимо; modal edits
  T021/T037 последовательны.
- US7: T023 и T024 — disjoint owners; root manifest/lock не менять параллельно.
- US3: note-reader tests и guest helper parity runs независимы после build.
- US4/US5: T036 и T039 — disjoint owners после prerequisites; интеграции
  одного modal/FetchIssue делать последовательно.
- US6: pure format tests и визуальная проверка cards независимы после T044;
  shared format edits — один writer.

## MVP / stopping point

Прототип согласован на T013 2026-12-08; задачи зафиксированы.
JSON-подсветка, отсутствующая в прототипе, обязательна в T039/T040/T042.
T009 остаётся partial, G1/adoption не закрыт. Следующий шаг после отдельного
разрешения реализации — T014; до него production evaluator, старый Test UI,
рабочие vaults/CI/releases не менять.
