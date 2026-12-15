# Tasks: Значения связанных задач в mapping

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md),
[data-model.md](data-model.md), [runtime](contracts/runtime.md),
[authoring](contracts/authoring.md), [quickstart.md](quickstart.md).

**Branch**: `feat/related-issue-mapping`
**Created**: 2026-12-12
**Status**: 60/60 задач закрыты, включая T058 по явно принятому ограничению. Obsidian 1.10.1 не проверен. [Итоговая приёмка](evidence.md#final-acceptance).

**Tests**: обязательны по принятому plan/quickstart и правилам проекта. Сначала
писать контрактные проверки, затем реализацию. Import/fixture errors не считать
ожидаемыми behavioral failures. Каждый промежуточный красный suite должен стать
зелёным после указанной реализации; обязательные assertions не ослаблять.

**Organization**: Setup → минимальная Foundation → US1 и ревью → US2 → US3 →
финальные gates. Минимальный editor/preview относится к US1: без него первый
реальный сценарий невозможно настроить. US2 расширяет тот же интерфейс.

## Format and execution rules

`- [ ] Tnnn [P?] [USn?] Действие с путями. Проверка: команда.`

- `[P]` — независимый file set только в указанных ниже группах, не разрешение
  на delegation. Story labels ставятся только в story phases.
- Один writer на file set. Не форматировать/собирать дерево одновременно с
  изменениями другого writer. Native acceptance выполняется на frozen artifact.
- Команды из корня репозитория. Новые test paths/suite names сначала создаются
  указанными задачами, не считаются существующей инфраструктурой заранее.
- Native/build — safe isolated checkout по quickstart; рабочие vaults/Jira,
  токены и пользовательская правка старой спеки не затрагиваются.
- Перед любым suite исключить из изолированной копии `tests/test-config.local.json`
  и live credentials окружения; исходный private config не читать, не удалять
  и не изменять. `yarn test` не считается разрешением на реальные Jira-запросы.
- T001 сначала расширяет существующий `tests/e2e/run-isolated.sh`: private config
  исключается до архивации, child environment задаётся явным allowlist с
  `RUN_INTEGRATION_TESTS=false`; режим `--check <command...>` запускает проверки
  в той же sanitized копии, без Obsidian. Это расширение одного runner, не второй.
  До T001 новые команды недоступны. После T001 все bare `yarn test/build/lint`,
  type/locale/scanner/audit и Node test/check commands ниже — payload `--check`,
  а не разрешение исполнить их с private config исходного дерева.
  Native команды уже используют этот же runner; Git-команды идут в исходном repo.
- 4 sources — на record; 20 issues/100 relation records — на note operation;
  2 физических additional GET — на plugin instance, logical preparation timeout 20s.
- Task закрывается по выполненному действию и проверке. Для acceptance также
  обязательны личный осмотр screenshots/readback и указанные approvals.
- Ни галочка, ни эта очередь не разрешают commit/push/tag/release/deployment.

## Phase 1: Setup

**Purpose**: сверить исходное состояние, не инициализировать новый проект/runner.

- [x] T001 Сверить owners/Git/worktrees и записать baseline в `specs/007-related-issue-mapping/discovery.md`; до любого suite расширить `tests/e2e/run-isolated.sh` pre-archive exclusion private configs и explicit child-env allowlist с RUN_INTEGRATION_TESTS=false, добавить режим --check без запуска Obsidian. Создать `tests/e2e/isolated-checkout.test.mjs` на synthetic tree/env sentinels: secrets не копируются/не наследуются, expected runner options сохраняются, command exit code передаётся, исходное дерево неизменно. Проверка: `git status --short --branch`, `git worktree list --porcelain`, `git diff -- specs/001-kanban-board/spec.md`, `env -i PATH="$PATH" HOME="$HOME" RUN_INTEGRATION_TESTS=false node --test tests/e2e/isolated-checkout.test.mjs`; bootstrap test не читает реальный private config и не запускает application suites.
- [x] T002 Снять и лично осмотреть исходный реальный mapping modal, записав host version и baseline в `specs/007-related-issue-mapping/evidence.md`. Проверка: `E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-baseline-en" bash tests/e2e/run-isolated.sh --suite v2-mapping-authoring`. Unsupported baseline повторён на verified host; точные команды/результаты в evidence.

## Phase 2: Foundational

**Purpose**: только необходимые metadata/compiler/signature contracts.
Полный каталог отношений, authoring и автоматизация здесь не реализуются.

- [x] T003 [P] Создать `tests/__tests__/tools/relatedMappingConfig.test.ts`: absent/malformed/future, unknown keys, alias/type/direction, 4/5 sources и opaque preservation. Проверка: `yarn test tests/__tests__/tools/relatedMappingConfig.test.ts --maxWorkers=2` — green после T005.
- [x] T004 [P] Создать `tests/__tests__/tools/relatedMappingCompatibility.test.ts`, describe-группы `compiler`/`fingerprint`: legacy арность/identity, opt-in related, unchanged To Jira, no execution at load и conditional metadata fingerprints. Проверка: `yarn test tests/__tests__/tools/relatedMappingCompatibility.test.ts --maxWorkers=2` — green после T006–T007.
- [x] T005 Добавить type extensions `src/interfaces/relatedIssueMapping.ts` и pure validator/policy `src/tools/relatedMappingConfig.ts` по data-model; все selector shapes, unavailable вместо silent normalization. Проверка: `yarn test tests/__tests__/tools/relatedMappingConfig.test.ts --maxWorkers=2`.
- [x] T006 Расширить opt-in normalizer/compiler `src/tools/mappingSource.ts`, `src/tools/convertFunctionString.ts`, metadata Save/load в `src/settings/default.ts`, `src/settings/mappings/mappingRecords.ts`; `src/main.ts` уже вызывает общий compiler и не требует второго load path. Blocked row не исчезает, legacy параметры не меняются. Проверка: `yarn test tests/__tests__/tools/relatedMappingCompatibility.test.ts --testNamePattern '^compiler' --maxWorkers=2`, `yarn test tests/__tests__/settings/mappingRecords.test.ts tests/__tests__/kanban/settings.test.ts --maxWorkers=2`.
- [x] T007 Добавить conditional config/policy fingerprints в `src/tools/mappingContract.ts`; legacy signatures/salts/order и builtin provenance сохранить точно. Проверка: `yarn test tests/__tests__/tools/relatedMappingCompatibility.test.ts tests/__tests__/kanban/compiledMappings.test.ts --maxWorkers=2`, `node --test tests/e2e/builtin-mapping-provenance.test.mjs`.

**Checkpoint этой фазы**: только contracts; работающий sync подключается следующей фазой.

## Phase 3: User Story 1 — значение из связанной задачи (Priority: P1)

**Goal**: один link source, настройка в реальном редакторе, Save/reload/import/update,
приоритет ANA field, description fallback, source-failure preservation.

**Independent Test**: fictional ENG-101 → outward Relates → ANA-201; `spec_url`
во frontmatter/body; actual production commands, изменение только ANA, no source
notes/mutations, no false success. Порядок шагов — quickstart §2.

### Tests for User Story 1

- [x] T008 [P] [US1] Создать `tests/__tests__/tools/relatedMappingContext.test.ts`: `.all/.one`, predicate 0/1/2, empty/failed, категории ambiguous-selection/unknown-alias/ambiguous-type, sticky caught failure, unused failed alias, detached data. Проверка: `yarn test tests/__tests__/tools/relatedMappingContext.test.ts --maxWorkers=2` — green после T012/T014.
- [x] T009 [P] [US1] Создать `tests/__tests__/tools/relatedIssueResolver.test.ts`: outward source, full-main provenance, scoped identity/dedup, deadline/physical permit, auth/retry current predicate. Проверка: `yarn test tests/__tests__/tools/relatedIssueResolver.test.ts --maxWorkers=2` — green после T013.
- [x] T010 [P] [US1] Создать `tests/__tests__/file_operations/relatedNoteProjection.test.ts`, группы `projection`/`import`: ANA priority/fallback/0/false/null/empty, pre-write failure, file/template races, ownership и exact receipt. Проверка: `yarn test tests/__tests__/file_operations/relatedNoteProjection.test.ts --maxWorkers=2` — green после T015–T016.
- [x] T011 [P] [US1] Создать `tests/__tests__/settings/relatedSample.test.ts`: explicit fetch, narrowed main upgrade, own-upgrade revision recapture, switch/cancel/dispose и no implicit network/save. Проверка: `yarn test tests/__tests__/settings/relatedSample.test.ts --maxWorkers=2` — green после T018.

### Implementation for User Story 1

- [x] T012 [US1] Реализовать pure synchronous accessor/trace в `src/tools/relatedMappingContext.ts`; `.one` не выбирает первую задачу, caught failure остаётся sticky, host/network imports отсутствуют. Проверка: `yarn test tests/__tests__/tools/relatedMappingContext.test.ts --maxWorkers=2`.
- [x] T013 [US1] Добавить первый link resolver в `src/api/relatedIssues.ts`, `src/sync/relatedIssueResolver.ts`: scoped GET, original provenance, no source URL fetch/recursion, budgets/physical limiter и typed observations. Cleanup зарегистрирован лениво через существующий `plugin.register`, без второго lifecycle path в `src/main.ts`. Проверка: `yarn test tests/__tests__/tools/relatedIssueResolver.test.ts --maxWorkers=2`.
- [x] T014 [US1] Подключить evaluation/latch и single-field protection в `src/tools/mapObsidianJiraFields.ts`; защитить `src/file_operations/kanbanMove.ts`, `src/file_operations/createUpdateIssue.ts` и `src/kanban/creation/boardJiraCreation.ts` до dispatch. `src/kanban/moveService.ts` и `src/kanban/pendingSyncStore.ts` используют усиленные общие capture/validation guards, без копий защиты. MVP-группа early-guards в `tests/__tests__/kanban/relatedRoleSafety.test.ts`. Проверка: `yarn test tests/__tests__/tools/relatedMappingContext.test.ts tests/__tests__/tools/relatedMappingCompatibility.test.ts tests/__tests__/kanban/relatedRoleSafety.test.ts tests/__tests__/kanban/kanbanMove.test.ts --maxWorkers=2`.
- [x] T015 [US1] Реализовать prepared projection/один guarded commit в `src/tools/mapObsidianJiraFields.ts`: upfront strict evaluation, exact original bytes/context/signature/ownership, без re-execution при write; legacy ordinary две фазы сохранить. Проверка: `yarn test tests/__tests__/file_operations/relatedNoteProjection.test.ts --testNamePattern '^projection' --maxWorkers=2`, `yarn test tests/__tests__/file_operations/ordinaryPullEvidence.test.ts --maxWorkers=2`.
- [x] T016 [US1] Подключить ordinary create/update в `src/file_operations/getIssue.ts`: подготовка related/template/projection до create, прежняя lease/lookup/stamp/receipt policy, отсутствие rollback/delete поздних partial artifacts. Проверка: `yarn test tests/__tests__/file_operations/relatedNoteProjection.test.ts tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/file_operations/importConcurrency.test.ts --maxWorkers=2`.
- [x] T017 [US1] Расширить `src/settings/mappings/preview/` (protocol, prepare, guest, client): plain snapshot, общий accessor внутри guest, opt-in арность, validated trace/latch/correlation и combined budget. Existing `scripts/mapping-preview-build.mjs` автоматически включает accessor через helpers/metafile, без второй регистрации. Проверка: `yarn test tests/__tests__/settings/mappingPreview.test.ts tests/__tests__/tools/relatedMappingContext.test.ts --maxWorkers=2`, `yarn build` в safe checkout.
- [x] T018 [US1] Добавить `src/settings/mappings/relatedSampleController.ts` и full-main upgrade в `src/settings/mappings/sampleController.ts`; один main cache, captured intent, own-upgrade revision и owner-window cancellation. Проверка: `yarn test tests/__tests__/settings/relatedSample.test.ts tests/__tests__/settings/mappingSample.test.ts --maxWorkers=2`.
- [x] T019 [US1] Создать native Setting composition для одного link source в `src/settings/mappings/RelatedSourcesEditor.ts`, control/draft tests в `tests/__tests__/settings/mappingAuthoring.test.ts`; alias/type/direction, validation, explicit fetch callback, без нового modal/store. Проверка: `yarn test tests/__tests__/settings/mappingAuthoring.test.ts tests/__tests__/settings/relatedSample.test.ts --maxWorkers=2`; native приёмка в T022–T023.
- [x] T020 [US1] Подключить editor/manual snapshot/Fetch related/result trace в `src/settings/mappings/MappingAuthoringModal.ts`; тексты в `src/localization/source/en/settings/authoring.yaml`, `src/localization/source/ru/settings/authoring.yaml`, стили только в `src/styles/mapping-editor.css`. Проверка: `yarn test tests/__tests__/settings/mappingAuthoring.test.ts tests/__tests__/settings/mappingRecords.test.ts --maxWorkers=2`, `yarn validate_locale_once` после compile в той же safe copy; native приёмка в T022–T023.
- [x] T021 [US1] Добавить fictional ENG/ANA links/ADF/failures в `tests/e2e/fake-jira.mjs` и создать `tests/e2e/board/v2-related-mapping.mjs`; использовать существующий auto-discovery `tests/e2e/cdp-board.mjs:boardSuites()`, без второй регистрации в shell runner. Проверка: `node --check tests/e2e/fake-jira.mjs`, `node --check tests/e2e/board/v2-related-mapping.mjs`, `node --input-type=module -e 'const {boardSuites}=await import("./tests/e2e/cdp-board.mjs"); if(!(await boardSuites()).includes("v2-related-mapping")) process.exit(1)'`.
- [x] T022 [US1] Реализовать первый production scenario quickstart §2 в `tests/e2e/board/v2-related-mapping.mjs`: actual Save/reload/import/update, ANA-only change, fallback, 403/404/429/timeout, exact no-write/ledger; guest preview на verified tuple, отдельные обязательные unavailable/edit/Save assertions на unsupported tuple, не silent skip. Проверка: `E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-mvp-en" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`. Фактические уникальные workdirs и host overrides — в evidence.
- [x] T023 [US1] Выполнить целевые suites и лично проверить свежие EN/RU normal/narrow light/dark screenshots после последней UI-правки; focus/keyboard/scroll/error/dirty-close и actual readback/host versions сохранить в `specs/007-related-issue-mapping/evidence.md`. Проверка: `E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/related-mvp-ru" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`, `yarn test tests/__tests__/tools/relatedMappingContext.test.ts tests/__tests__/tools/relatedIssueResolver.test.ts tests/__tests__/file_operations/relatedNoteProjection.test.ts tests/__tests__/settings/relatedSample.test.ts --maxWorkers=2`. Итог: EN/RU 22/22, unsupported 21/21, свежая visual matrix осмотрена.
- [x] T024 [US1] Показать сопровождающему рабочий сценарий, записать явное принятие/поправки и следующий этап в `specs/007-related-issue-mapping/evidence.md`. Проверка: `yarn exec prettier -- --check specs/007-related-issue-mapping/evidence.md` проверяет только файл; для закрытия дополнительно обязателен реальный ответ сопровождающего. Принято 2026-12-14 после уточнений UI/API: «Да, принимаю, всё работает и выглядит как надо».

**Обязательная остановка T024**: до принятия не переходить к T025 и далее.
Рабочий MVP не означает готовность остальных отношений/background/mobile или релиза.

## Phase 4: User Story 2 — выбирать, объединять и проверять источники (Priority: P2)

**Goal**: все виды отношений, коллекции/predicates/aggregation, до 4 sources и
полный existing authoring/inspector/temporary-test workflow.

**Independent Test**: явно выбрать inward/outward/parent/subtasks, проверить `.one`
ambiguity и `.all` aggregation на manual/fetched inputs, parity с production
readback и no-write до Save. Scheduler для этой истории не нужен.

### Tests for User Story 2

- [x] T025 [P] [US2] Создать `tests/__tests__/tools/relatedRelations.test.ts`: direction/type/typeId ambiguity, parent absent, empty/omitted/malformed link/subtask fields, self/cycle, identity/dedup/stable order. Проверка: `yarn test tests/__tests__/tools/relatedRelations.test.ts --maxWorkers=2` — green после T029.
- [x] T026 [P] [US2] Создать `tests/__tests__/settings/relatedAuthoring.test.ts`, группы `sources`/`inspector`: 4 sources, add/remove/rename/disable, manual/real states, dirty-close/future payload/invalidation/no crawler. Проверка: `yarn test tests/__tests__/settings/relatedAuthoring.test.ts --maxWorkers=2` — green после T030/T032. Native-control CRUD остаётся у существующего `mappingAuthoring.test.ts`; остальные states — related sample/native suites.
- [x] T027 [P] [US2] Создать `tests/__tests__/settings/relatedCompletions.test.ts`: реальные `.all` insertion paths, safe aliases/keys, partial budgets, no getter/accessor execution и stale options. Проверка: `yarn test tests/__tests__/settings/relatedCompletions.test.ts --maxWorkers=2` — green после T031.
- [x] T028 [US2] Расширить `tests/__tests__/tools/relatedMappingContext.test.ts` и `tests/__tests__/settings/mappingTemporaryTests.test.ts`: multi-source aggregation/dedup, predicate/caught-failure parity, независимые temporary rows. Проверка: `yarn test tests/__tests__/tools/relatedMappingContext.test.ts tests/__tests__/settings/mappingTemporaryTests.test.ts --maxWorkers=2` — green после T029/T033. Aggregation/caught-failure дополнительно проверены production guest parity и native suite; общий accessor не дублирован.

### Implementation for User Story 2

- [x] T029 [US2] Расширить `src/api/relatedIssues.ts` и `src/sync/relatedIssueResolver.ts` на parent/subtasks/inward/multiple sources; normalize один раз, union budgets/dedup, no partial success/recursion. Проверка: `yarn test tests/__tests__/tools/relatedRelations.test.ts tests/__tests__/tools/relatedIssueResolver.test.ts tests/__tests__/tools/relatedMappingContext.test.ts --maxWorkers=2`. API transport переиспользован без второго пути; pure discovery — `src/tools/relatedRelations.ts`.
- [x] T030 [US2] Расширить `src/settings/mappings/RelatedSourcesEditor.ts` и `src/settings/mappings/MappingAuthoringModal.ts` до 4 sources всех kinds; type-name options только из текущего sample, validation и existing draft policy. Проверка: `yarn test tests/__tests__/settings/relatedAuthoring.test.ts --testNamePattern '^sources' --maxWorkers=2`, `yarn test tests/__tests__/settings/mappingAuthoring.test.ts --maxWorkers=2`.
- [x] T031 [US2] Добавить static `.all/.one` и data-only sample completions в `src/settings/mappings/completions.ts` и `src/settings/mappings/MappingAuthoringModal.ts`; не вставлять `related_data` как runtime root, сохранить Tab/Enter/touch/budgets. Проверка: `yarn test tests/__tests__/settings/relatedCompletions.test.ts tests/__tests__/settings/mappingAuthoring.test.ts --maxWorkers=2`.
- [x] T032 [US2] Переиспользовать один `src/settings/inspection/JsonInspector.ts` через main/related selector в `src/settings/mappings/MappingAuthoringModal.ts`; честные states/trace, без второго viewer/cache/persistent success banner. Проверка: `yarn test tests/__tests__/settings/relatedAuthoring.test.ts tests/__tests__/settings/jsonInspector.test.ts --maxWorkers=2`.
- [x] T033 [US2] Пропустить те же snapshots/mode/revisions в `src/settings/mappings/temporaryTests.ts` и `src/settings/mappings/MappingTestInputs.ts`; shared input change отменяет From Jira runs, новые rows не сбрасывают соседей, To Jira без related/network. Проверка: `yarn test tests/__tests__/settings/mappingTemporaryTests.test.ts tests/__tests__/settings/mappingInputs.test.ts --maxWorkers=2`. Existing resolve callback уже передаёт inputs, отдельная правка `MappingTestInputs.ts` не нужна.
- [x] T034 [US2] Завершить metadata CRUD/future-schema matrix в `src/settings/mappings/mappingRecords.ts` и `tests/__tests__/settings/mappingRecords.test.ts`: unknown neighbours/order, in-queue conflicts, blocked reload, unchanged source/To Jira. Проверка: `yarn test tests/__tests__/settings/mappingRecords.test.ts tests/__tests__/tools/relatedMappingCompatibility.test.ts tests/__tests__/kanban/settings.test.ts --maxWorkers=2`.
- [x] T035 [US2] Создать offline fixed-authored guest/runtime parity contract `tests/e2e/related-mapping-parity.test.mjs` на production backend: collections/fallback/errors/latch/input limits; не выполнять пользовательский source в host как reference. Проверка: `node --test tests/e2e/related-mapping-parity.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs`.
- [x] T036 [US2] Расширить `tests/e2e/fake-jira.mjs` и `tests/e2e/board/v2-related-mapping.mjs` на отношения/коллекции/4-source drafts, explicit read/manual parity, ambiguity/provenance/inspector/temporary tests; сохранить no-write/scope ledger. Проверка: `E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-authoring-en" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`. Сценарий продолжен в `tests/e2e/board/related-authoring-scenario.mjs`, fixtures — `tests/e2e/fixtures/related-mapping/`.
- [x] T037 [US2] Повторить native authoring EN/RU в обоих themes/ширинах после последней UI-правки; лично проверить completion clipping/focus/labels/JSON expand/restore, обновить `specs/007-related-issue-mapping/evidence.md`. Проверка: `E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/related-authoring-ru" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`, `node --test tests/e2e/related-mapping-parity.test.mjs`. Actual final workdirs — `tmp/related-us2-acceptance-{ru,en}-20261214`, 56/56 каждый; source/completion visual matrix и expanded/error captures лично осмотрены.

**Checkpoint**: все источники и authoring проверены, US1 остаётся зелёной;
background acceptance ещё не объявляется готовой.

## Phase 5: User Story 3 — безопасные полные обновления и сбои (Priority: P2)

**Goal**: тот же related результат во всех full-pull adapters с прежними
data-preservation/account/cooldown policies.

**Independent Test**: successful manual pull → source inaccessible → manual и
background no-write → source recovery → full pull без reconfiguration; дополнительно
main.updated unchanged, local drift/editor/journal blocks и два аккаунта.

### Tests for User Story 3

- [x] T038 [P] [US3] Создать `tests/__tests__/automation/relatedPull.test.ts`, группы `background`/`changed-only`/`cooldown`: source-only change, baseline/bootstrap, contract/drift/editor/journals, source HTTP/Retry-After и unused failed source observation. Проверка: `yarn test tests/__tests__/automation/relatedPull.test.ts --maxWorkers=2` — green после T044/T045/T050.
- [x] T039 [P] [US3] Расширить созданный в T014 `tests/__tests__/kanban/relatedRoleSafety.test.ts` regression-матрицей новых sources/коллекций и full-pull adapters: custom roles, status/move/recovery/creation readback, запрет до mutation. MVP early-guards остаются обязательными и уже зелёными до T024. Проверка: `yarn test tests/__tests__/kanban/relatedRoleSafety.test.ts --maxWorkers=2` — расширенная матрица green после T046.
- [x] T040 [P] [US3] Создать `tests/__tests__/file_operations/relatedImports.test.ts`, группы `materializer`/`commands`: ordinary/batch/board/folder, lease, full-main upgrade, template/account/signature races, exact create/readback и late partial artifacts. Проверка: `yarn test tests/__tests__/file_operations/relatedImports.test.ts --maxWorkers=2` — green после T047–T048.
- [x] T041 [P] [US3] Создать `tests/__tests__/file_operations/relatedPostCreate.test.ts`: один явно запущенный основной POST, captured scope/readback, unavailable transport before POST, key после enrichment failure, no POST replay/source mutation. Проверка: `yarn test tests/__tests__/file_operations/relatedPostCreate.test.ts --maxWorkers=2` — green после T049.
- [x] T042 [US3] Расширить `tests/__tests__/tools/relatedIssueResolver.test.ts`: 20/21 union issues, 100/101 relations, bytes/depth/nodes, очередь операций, timeout с занятым physical permit, auth retry/unload/late settle. Проверка: `yarn test tests/__tests__/tools/relatedIssueResolver.test.ts --maxWorkers=2` — green после T043.

### Implementation for User Story 3

- [x] T043 [US3] Закрыть multi-operation budget/lifecycle cases в `src/sync/relatedIssueResolver.ts` и `src/main.ts`: limiter не сбрасывается при modal close, timeout не возвращает physical permit, no cross-operation source cache, HTTP observations не теряются. Проверка: `yarn test tests/__tests__/tools/relatedIssueResolver.test.ts --maxWorkers=2`.
- [x] T044 [US3] Встроить prepared pull в `src/sync/pullService.ts`, согласовать receipts через `src/sync/pullEvidence.ts`; сохранить editor/journal/provenance/hash/bootstrap guards и exact readback, без повторного mapping при write. Проверка: `yarn test tests/__tests__/automation/relatedPull.test.ts --testNamePattern '^background' --maxWorkers=2`, `yarn test tests/__tests__/automation/pullService.test.ts tests/__tests__/file_operations/ordinaryPullEvidence.test.ts --maxWorkers=2`.
- [x] T045 [US3] Отключить main-updated shortcut только для related notes в `src/kanban/statusRefresh.ts`; changed-only full refresh выполняет full flow, prepare-only даёт requiresRefresh, legacy shortcut сохраняется. Проверка: `yarn test tests/__tests__/automation/relatedPull.test.ts --testNamePattern '^changed-only' --maxWorkers=2`, `yarn test tests/__tests__/kanban/refreshPreferences.test.ts --maxWorkers=2`.
- [x] T046 [US3] Повторно проверить существующие с T014 early guards в `src/file_operations/kanbanMove.ts`, `src/kanban/moveService.ts`, `src/kanban/pendingSyncStore.ts`, `src/kanban/creation/boardJiraCreation.ts`, `src/file_operations/createUpdateIssue.ts` и single-field mapper после расширения интеграций; это regression gate, не первое внедрение защиты. Проверка: `yarn test tests/__tests__/kanban/relatedRoleSafety.test.ts --maxWorkers=2`.
- [x] T047 [US3] Подключить prepared snapshot к materializer `src/file_operations/getIssue.ts`, adapters `src/kanban/creation/boardIssueImport.ts` и `src/sync/folderIssueImport.ts`; без повторной lease/source notes, с прежними intent/folder/template/binding/receipt guards. Проверка: `yarn test tests/__tests__/file_operations/relatedImports.test.ts --testNamePattern '^materializer' --maxWorkers=2`, `yarn test tests/__tests__/kanban/boardIssueImport.test.ts tests/__tests__/automation/folderJqlAddition.test.ts --maxWorkers=2`.
- [x] T048 [US3] Закрыть current/custom-key/batch paths `src/commands/getIssue.ts`, `src/commands/batchFetchIssues.ts`, `src/file_operations/getIssue.ts`: only opted-in full-main upgrade, context до awaits, aggregate actual outcomes, no dependency reads без active properties. Проверка: `yarn test tests/__tests__/file_operations/relatedImports.test.ts tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/file_operations/importConcurrency.test.ts --maxWorkers=2`.
- [x] T049 [US3] Расширить opt-in scoped create/readback в `src/api/issues.ts`, `src/file_operations/createUpdateIssue.ts`, `src/commands/createIssue.ts`; EN/RU тексты в `src/localization/source/en/commands/create_issue.yaml` и `src/localization/source/ru/commands/create_issue.yaml`. Context до awaits, existing postScopedIssueCreation, key и created-but-incomplete Notice, no raw error/replay, legacy create unchanged. Проверка: `yarn test tests/__tests__/file_operations/relatedPostCreate.test.ts --maxWorkers=2`, `yarn validate_locale_once`.
- [x] T050 [US3] Пропустить HTTP/Retry-After observations к existing halt/cooldown/report в `src/automation/folderRefresh.ts`, `src/sync/pullService.ts`, `src/sync/folderIssueImport.ts`; локализовать bounded reasons у существующих EN/RU owners, no per-note background toast/retry. Проверка: `yarn test tests/__tests__/automation/relatedPull.test.ts tests/__tests__/automation/accountCooldown.test.ts tests/__tests__/automation/folderRefresh.test.ts --maxWorkers=2`, `yarn validate_locale_once`.
- [x] T051 [US3] Дополнить `tests/e2e/board/v2-related-mapping.mjs` actual full-pull/import/background/changed-only/role/post-create regressions; failure/recovery, local edits/editor blocks, same-key accounts и ledger, без live Jira. Проверка: `E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-refresh-en" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`.
- [x] T052 [US3] Выполнить full related native suite EN/RU, лично проверить no-write/error/cooldown states и exact note/baseline readbacks; записать results/limits в `specs/007-related-issue-mapping/evidence.md`. Проверка: `E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/related-refresh-ru" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`, `yarn test tests/__tests__/automation/relatedPull.test.ts tests/__tests__/kanban/relatedRoleSafety.test.ts tests/__tests__/file_operations/relatedImports.test.ts tests/__tests__/file_operations/relatedPostCreate.test.ts --maxWorkers=2`.

**Checkpoint**: story flows связаны с production owners/readback;
platform acceptance и финальные gates ещё обязательны.

## Phase 6: Polish & cross-cutting acceptance

- [x] T053 [P] Обновить `docs/how_to_en.md` и `docs/how_to_ru.md`: actual controls, `.all/.one`, ТЗ/fallback/no-result, explicit To Jira null и source errors; без planned-as-shipped/release chronology. Проверка: `yarn exec prettier -- --check docs/how_to_en.md docs/how_to_ru.md` и сверка примера с actual modal.
- [x] T054 [P] Обновить current skills `.opencode/skills/jira-sync/references/mapping-authoring.md`, `.opencode/skills/jira-sync/references/ordinary-sync.md`, `.opencode/skills/jira-sync/references/development.md` и `src/styles/README.md` фактическими owners/contracts/checks/limitations. Проверка: `yarn exec prettier -- --check .opencode/skills/jira-sync/references/mapping-authoring.md .opencode/skills/jira-sync/references/ordinary-sync.md .opencode/skills/jira-sync/references/development.md src/styles/README.md`.
- [x] T055 Добавить offline isolation/parity contracts в existing CI jobs `.github/workflows/check.yml` и `.github/workflows/release.yml`; не создавать workflow и не включать live tests. Проверка: `node --test tests/e2e/isolated-checkout.test.mjs tests/e2e/related-mapping-parity.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs`, `yarn exec prettier -- --check .github/workflows/check.yml .github/workflows/release.yml`.
- [x] T056 Провести privacy/boundary review, записать findings в `specs/007-related-issue-mapping/evidence.md`: no raw samples/credentials/host bridge/source URL fetch/partial success/builtin fallback/weakened assertions; дефекты исправить у исходных owners. Проверка: `yarn test tests/__tests__/tools/relatedMappingConfig.test.ts tests/__tests__/tools/relatedIssueResolver.test.ts tests/__tests__/tools/relatedMappingCompatibility.test.ts tests/__tests__/settings/mappingPreview.test.ts --maxWorkers=2`, `node --test tests/e2e/related-mapping-parity.test.mjs`.
- [x] T057 Расширить `tests/e2e/cdp-android-mapping.mjs` related manual preview/controls/no-write cases; проверить выбранный physical test device/vault, touch, RU/themes/portrait/landscape, exact tuple и unsupported-preview states без расширения allowlist; evidence в `specs/007-related-issue-mapping/evidence.md`. Проверка: `node tests/e2e/cdp-android-mapping.mjs --port "${RELATED_DEVICE_PORT:?select test device}" --vault-name "${RELATED_DEVICE_VAULT:?select isolated vault}" --report "$PWD/tmp/related-device/report.json" --shot "$PWD/tmp/related-device/screen.png"`; без выбранного устройства задача blocked.
- [x] T058 **Принятое ограничение, запуск не выполнен**: реальный Obsidian 1.10.1 недоступен. Сопровождающий явно принял ограничение по правилу T060. При появлении бинарника проверить `environment.app.obsidian`, unavailable-preview/edit/Save/runtime: `OBSIDIAN_BIN="${RELATED_MIN_HOST_BIN:?select actual minimum-host binary}" OBSIDIAN_EXPECTED_VERSION=1.10.1 E2E_WORKDIR="$PWD/tmp/related-min-host" bash tests/e2e/run-isolated.sh --suite v2-related-mapping`.
- [x] T059 Свести coverage/approval/compatibility и tested artifact hashes в `specs/007-related-issue-mapping/evidence.md`; live Jira Cloud/DC оставить unverified без отдельного exact-target разрешения/evidence, не переносить старые passed claims. Проверка: `yarn exec prettier -- --check specs/007-related-issue-mapping/evidence.md`, `git diff --check`; каждый passed claim сверить с фактическим report.
- [x] T060 Выполнить весь Final acceptance block и affected native regressions после последней relevant правки; итог в `specs/007-related-issue-mapping/evidence.md`, checkpoint в `specs/007-related-issue-mapping/discovery.md`. Проверка: `yarn test --maxWorkers=2`, `yarn exec tsc -- --noEmit --skipLibCheck`, `yarn lint`, `yarn build` и остальные команды блока; для завершения нужны T057/T058 evidence либо явное принятие ограничений сопровождающим, не silent skip.

## Dependencies & execution order

```text
T001 → T002
          ↓
   {T003, T004} → T005 → T006 → T007
                                   ↓
                  {T008, T009, T010, T011}
                                   ↓
                  T012 → T013 → T014 → T015 → T016
                                   ↓
                  T017 → T018 → T019 → T020
                                   ↓
                  T021 → T022 → T023 → T024 (maintainer acceptance)
                                   ↓
                      {T025, T026, T027} → T028
                                   ↓
                      T029 → T030 → T031 → T032 → T033
                                   ↓
                            T034 → T035 → T036 → T037
                                   ↓
                      {T038, T039, T040, T041} → T042
                                   ↓
                      T043 → T044 → T045 → T046 → T047
                                   ↓
                            T048 → T049 → T050 → T051 → T052
                                   ↓
                              {T053, T054} → T055 → T056
                                   ↓
                              T057 → T058 → T059 → T060
```

Это консервативный порядок, не причинная зависимость каждой пары.
Hardware-blocked T057/T058 не мешают независимым T055/T056/T059 и доступным
финальным проверкам, но не разрешают объявить полную acceptance.
Обязательный approval T024 обходить нельзя.

### Story dependencies and independent criteria

| Story | Зависимости                                | Самостоятельная демонстрация                                                     |
| ----- | ------------------------------------------ | -------------------------------------------------------------------------------- |
| US1   | Foundation и minimal editor/guest/resolver | actual Save/reload/import/update значения источника, fallback и failure no-write |
| US2   | Принята US1                                | selection/aggregation/manual-fetched parity без scheduler                        |
| US3   | US1 и расширенные sources US2              | manual/background recovery и dependent refresh на тех же inputs                  |

US2/US3 independently testable как сценарии общей feature, не отдельные плагины.
Полный каталог не блокирует первый MVP.

## Parallel examples

`[P]` группы имеют непересекающиеся write paths; другие tasks в этих files
одновременно не выполняются. Работать напрямую, пока delegation не разрешён.

| Группа                         | После | Раздельные файлы                                                                                                   |
| ------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------ |
| T003 + T004                    | T002  | `tests/__tests__/tools/relatedMappingConfig.test.ts` / `tests/__tests__/tools/relatedMappingCompatibility.test.ts` |
| US1: T008 + T009 + T010 + T011 | T007  | context / resolver / note-projection / sample test files                                                           |
| US2: T025 + T026 + T027        | T024  | relation / authoring / completion test files                                                                       |
| US3: T038 + T039 + T040 + T041 | T037  | background / roles / imports / post-create test files                                                              |
| T053 + T054                    | T052  | EN/RU guides / skills references + style catalog                                                                   |

Test-writing может идти параллельно; green execution зависит от implementation.
Targeted describe-group checks промежуточны: полные suites обязательны в
T007/T016/T032/T050/T048 и финальном gate, ноль выбранных тестов не считается pass.
Native runs последовательны со свежими workdirs. Их параллелизация потребовала
бы независимых ports/displays и frozen artifacts, поэтому `[P]` на них не стоит.

## Implementation strategy

### MVP first

T001–T023 дают production демонстрацию; **остановиться на T024** для ревью.
Не подменять её helper tests/offline preview. MVP — один outward source,
actual editor Save/reload и import/update ENG, ANA field priority, description
fallback и source-failure preservation. Это не отменяет остальной approved scope.

### Incremental delivery

После принятия MVP: T025–T037 — источники/authoring, T038–T052 — все full-pull
adapters и operational safety, T053–T060 — документы/compatibility/privacy/acceptance.
Безопасность MVP не откладывается до поздней полировки. Текущие project skills
обновляются до объявления реализации законченной, не следующей feature.

### Scope and acceptance map

| Requirements  | Задачи                                              |
| ------------- | --------------------------------------------------- |
| FR-001        | T003–T007, T034                                     |
| FR-002        | T013, T025, T029–T030                               |
| FR-003–FR-005 | T008, T012, T014, T022, T028–T029, T035–T037        |
| FR-006        | T009, T013, T018, T038–T043, T048–T049              |
| FR-007        | T004, T006, T014, T039, T046, T049                  |
| FR-008–FR-009 | T016, T038, T040, T044–T045, T047–T052              |
| FR-010–FR-012 | T008–T010, T012–T016, T022–T023, T038, T044         |
| FR-013–FR-014 | T011, T017–T020, T026–T027, T030–T037               |
| FR-015        | T003, T005, T009, T013, T017, T025, T029, T042–T043 |
| FR-016        | T007, T010–T011, T015–T018, T034, T040, T044, T047  |
| FR-017–FR-018 | T001, T018, T020, T032, T035, T050–T052, T056       |
| SC-001–SC-007 | T022–T024, T035–T037, T051–T052, T056–T060          |

### Final acceptance commands

Safe checkout, текущий exact-tested code; не build поверх рабочего vault,
не выполнять live `test:int`. Каждая строка должна завершиться успешно.
Падение требует исправления/повтора, не снятия assertion.
После выполнения T001 использовать режим существующего runner `--check`;
функция ниже только сокращает вызов, не создаёт новый test runner.

```bash
related_check() { bash tests/e2e/run-isolated.sh --check "$@"; }
related_check yarn test --maxWorkers=2
related_check yarn exec tsc -- --noEmit --skipLibCheck
related_check yarn lint
related_check yarn validate_locale_once
related_check node --test tests/e2e/isolated-checkout.test.mjs tests/e2e/related-mapping-parity.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs tests/e2e/scanner-preflight.test.mjs tests/e2e/version-gate.test.mjs tests/e2e/obsidian-delivery.test.mjs
related_check bash -e -c 'yarn scanner:tools; yarn scanner:preflight'
related_check yarn build
related_check yarn audit
git diff --check
E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-final-en" bash tests/e2e/run-isolated.sh --suite v2-related-mapping
E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/related-final-ru" bash tests/e2e/run-isolated.sh --suite v2-related-mapping
E2E_WORKDIR="$PWD/tmp/related-legacy-authoring" bash tests/e2e/run-isolated.sh --suite v2-mapping-authoring
E2E_WORKDIR="$PWD/tmp/related-legacy-preview" bash tests/e2e/run-isolated.sh --suite v2-mapping-preview
E2E_WORKDIR="$PWD/tmp/related-legacy-drafts" bash tests/e2e/run-isolated.sh --suite v2-mapping-drafts
E2E_WORKDIR="$PWD/tmp/related-legacy-inspector" bash tests/e2e/run-isolated.sh --suite v2-mapping-inspector
```

После последней UI-правки нужны свежие affected native captures и личный осмотр;
последний guest/protocol/resolver edit требует affected parity/runtime/lifecycle
checks. Unchanged evidence переиспользуется только по правилам проекта и с ссылкой.

## Notes

- T001–T060 закрыты. T058 — принятое ограничение, а не успешный тест.
  Requirements-quality checklist не означает готовность полного feature scope.
- Новых dependencies/API clients/schedulers/setting stores нет.
- Существующий mapping prototype — reference interactions, не evidence related feature.
- Исходная генерация tasks не запускала реализацию; analyze и remediation
  завершены до отдельно разрешённого implement. Сейчас дальнейшее выполнение
  разрешено через T060. Проверки: `specs/007-related-issue-mapping/evidence.md`.
