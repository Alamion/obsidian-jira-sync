---
description: 'Reconciled Kanban task register and remaining scope'
---

# Tasks: Kanban — сверенный реестр

**Сверка:** 2026-12-06, после выпуска 1.9.0. Сопровождающий запросил проверку
самих задач перед документационным коммитом. Код не изменяется.
Оригинальные T001–T125, полный текст требований, чекбоксы и dependency graph:
[архив плана](history/tasks-before-reconciliation-20261206.md).
Ещё более ранний T001–T106 — отдельная legacy-ревизия
`specs/001-kanban-board/tasks-legacy-20261111.md`, не этот реестр.

## Как читать статусы

- **Готово** — реализация/результат задачи подтверждены указанным кодом и
  сохранённой проверкой. Это не новое выполнение тестов в ходе сверки.
- **Заменено** — первоначальный механизм/путь явно заменён или отменён принятым
  уточнением. Не выдаём исходный контракт за выполненный и не восстанавливаем
  удалённые writers/probes ради старого названия задачи.
- **Частично** — указан работающий результат и конкретный незакрытый остаток.
- **Не сделано** — требуемого поведения/проверки нет; похожее не засчитывается.
- **В 005** — незавершённое authoring/issue-inspection требование передано в
  `specs/005-mapping-authoring/`; не закрыто и не дублируется второй реализацией.
- **Не проверено** — нужен отдельный proof, устройство/окружение/разрешение.

Таблица — единственный текущий статус каждого из 125 ID. Старые checkboxes не
переносятся автоматически. «Готово» для выпущенного ядра не означает выполнение
всей исходной спеки: US4 cascade, US5 filters, US9/US10 и внешние gates ниже остаются.
Пользовательская правка `specs/001-kanban-board/spec.md` не изменяется.

## Доказательства и текущие владельцы

Сокращения в таблице относятся к следующим **существующим** источникам:

| Код | Источник / граница                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E0  | `specs/004-kanban-sync-automation/maintainability-review.md`, `release-preparation.md` в той же папке: чистые 1414/1414, 53/53 native suites и 573/573 assertions на каждом actual 1.15.1/1.10.3, точный опубликованный payload                       |
| E1  | `tests/__tests__/kanban/{configV2,defaultsV2,originV2,runtimeOrigin,propertyOwnership,recoveryV2}.test.ts`; native `v2-us1,v2-origin,v2-ownership`                                                                                                    |
| E2  | `tests/__tests__/kanban/{boardModelV2,cardLayoutV2,cardLayoutEditorV2,cardRenderer,cardInteractions,fieldPresentation}.test.ts`; native `v2-us1,v2-us2,v2-us6,v2-field-presentation,v2-settings-review`                                               |
| E3  | `tests/__tests__/kanban/{settingsDraftV2,settingsStateV2,defaultsV2,routingDraftV2,routingEditorV2}.test.ts`; native `v2-us7,v2-routing-editor,v2-local-menu`                                                                                         |
| E4  | `tests/__tests__/kanban/{localMoveV2,moveCoordinatorV2,jiraCoordinatorV2,jiraDispatchV2,manualOrderV2,viewPlacementQueueV2,boardDrag}.test.ts`; native `v2-us3,v2-local-worker,v2-local-source,v2-local-drag,v2-origin` и `us3*` fault/restart suites |
| E5  | `tests/__tests__/kanban/{subtasks,boardModelV2}.test.ts`, `tests/e2e/board/v2-hierarchy.mjs`; модель/вложенность/собственные значения, не cascade mutations                                                                                           |
| E6  | `tests/__tests__/kanban/{timekeepFormat,timekeepCards}.test.ts`; native `v2-timekeep-proof,v2-timekeep-card,v2-timekeep-jira,v2-timekeep-performance`                                                                                                 |
| E7  | `specs/001-kanban-board/legacy-path-cleanup.md`: принятая отмена board migration, retirement временных probes/wizard, актуальные runners/styles                                                                                                       |
| E8  | `specs/001-kanban-board/interaction-review-20261124.md`, `history/kanban-skill-before-current-docs.md` в той же feature-папке: принятые уточнения global autosave/layout draft, все tracker-блоки без initialization/chooser, progressive rendering   |
| E9  | Текущие `src/settings/components/{FetchIssueComponent,FieldMappingsComponent,FieldMappingItem,TestFieldMappingsComponent}.ts`; отсутствие `src/settings/mappings/` / `src/settings/inspection/` и будущих authoring suites                            |

E0 подтверждает прогон реально существовавших suites, **не** наличие всех
планировавшихся `v2-us1`–`v2-us10`. Named suites E1–E6 входят в его matrix.
Фактические checks обоих сохранённых отчётов сверяются при закрытии документации.
Новый код/новый runtime запуск здесь не подразумевается.

## T001–T024 — setup и foundation

| ID   | Статус   | Факт / оставшаяся граница                                                                                                                               |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T001 | Готово   | Исходные baseline/discovery записаны в истории; новые source manifests E0. Это не поручение повторно запускать retired baseline script                  |
| T002 | Готово   | `tests/e2e/fixtures/board/generate.mjs`, `v2Fixtures.test.ts`, реальные 429-note journeys; E0/E2                                                        |
| T003 | Готово   | Account-scoped loopback metadata/fault fixtures и `fakeJira.test.ts`; E0/E4                                                                             |
| T004 | Заменено | Native suite discovery/isolation есть в `tests/e2e/run-board.sh`; `run-design-probes.sh` удалён, prototype runner отдельный; E7                         |
| T005 | Готово   | Credential-free approved prototype scenarios сохранены в `specs/001-kanban-board/prototype/scenarios.json`                                                     |
| T006 | Готово   | Approved prototype/reference и отдельный `tests/e2e/run-prototype-review.sh`; E7/E8                                                                     |
| T007 | Заменено | Native probe был выполнен, затем retired; реальные native query/settings проверки — E1/E2. Не создавать старый probe заново                             |
| T008 | Заменено | Timekeep feasibility доказана production-owner native `v2-timekeep-proof`/interop E6, не отсутствующим `experiments/timekeep.mjs`; это не preview proof |
| T009 | В 005    | Изолированный bounded preview и capability/timeout proof отсутствуют; retired runner не является готовым инструментом. Planning gate 005                |
| T010 | Готово   | Prototype approval сохранён в `specs/001-kanban-board/prototype/review.md`; не заменяет approval будущего editor 005                                           |
| T011 | Готово   | V1/V2 codec, opaque config, explicit exact-note membership; E1                                                                                          |
| T012 | Готово   | Sparse defaults/whole-layout resolution, source/effective distinction; E1/E3                                                                            |
| T013 | Готово   | Origin/copy/replacement/source/recovery regressions; E1                                                                                                 |
| T014 | Готово   | Durable property ownership и service-level mapping conflict guards; E1. Не доказывает будущую Apply UI                                                  |
| T015 | Готово   | Current config/capability/placement/uncertainty types в `src/interfaces/kanban.ts`; E1/E4                                                               |
| T016 | Готово   | `src/kanban/config/boardCodec.ts`, `jiraMembership.ts` в той же папке; exact binding, unknown preservation; E1                                          |
| T017 | Готово   | `src/kanban/config/resolveSettings.ts`, `boardDraft.ts`; defaults/draft contracts E1/E3                                                                 |
| T018 | Заменено | Settings/defaults/opaque preservation есть; board-migration/backup writer отменён и удалён, E7. Не путать с действующей connection settings migration   |
| T019 | Готово   | `src/kanban/kanbanRuntime.ts`, exact saved origins/revisions, V1/V2 recovery; E1/E4                                                                     |
| T020 | Готово   | `src/kanban/moves/propertyOwnership.ts`, leases/serialized mapping service; E1. UI Apply остаётся T113                                                  |
| T021 | Готово   | `src/kanban/config/localStageRegistry.ts`, durable owners/failure barriers; E1                                                                          |
| T022 | Готово   | Actual ordinary/board writers preserve reservations and block unreadable registry; E1/native `v2-ownership`                                             |
| T023 | Готово   | `src/main.ts`/runtime lifecycle, registered cleanup and independent recovery; E0/E1                                                                     |
| T024 | Заменено | Foundation checks подтверждены E0/E1 без отменённого migration gate T018. Полную исходную migration-chain не объявляем выполненной                      |

## T025–T056 — native board, cards, appearance, settings

| ID   | Статус   | Факт / оставшаяся граница                                                                                                                                                                                         |
| ---- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T025 | Готово   | Pure complete membership/typed values/hidden partition/order tests; E2                                                                                                                                            |
| T026 | Готово   | Реальный `tests/e2e/board/v2-us1.mjs`, source/formula/settings/rename/restart; E0/E2                                                                                                                              |
| T027 | Готово   | `src/kanban/boardModel.ts`, complete 429-note projection and ordinary placement; E2/E4                                                                                                                            |
| T028 | Готово   | Native host adapter/registration, ordinary cards and explicit Jira membership; E1/E2                                                                                                                              |
| T029 | Готово   | Persistent `src/kanban/settings/BoardSettingsModal.ts` / `ColumnEditor.ts` and exact binding review; E1/E2                                                                                                        |
| T030 | Заменено | Старый `create-kanban-board` wizard retired. Позднее принят новый `create-jira-kanban` quick-create (`src/commands/createKanbanBoard.ts`), а не запрет всех creation commands; E7/E8/native `v2-quick-create`     |
| T031 | Готово   | Native-entry/capability/hidden messages и settings availability; E0/E2                                                                                                                                            |
| T032 | Частично | Native source/no-write/restart доказаны E2; исходный измеренный setup <2 минут не зафиксирован как отдельная метрика. Не выдавать общий pass за этот замер                                                        |
| T033 | Готово   | Typed row/block/title/formula/hidden layout tests; E2                                                                                                                                                             |
| T034 | Готово   | Safe links/note controls/body/drag separation; E2/native field-presentation and note-actions                                                                                                                      |
| T035 | Готово   | Реальные layout/preview/restart journeys `v2-us2`; E0/E2                                                                                                                                                          |
| T036 | Готово   | `src/kanban/cardLayout.ts`, native Values/per-card presentation; E2                                                                                                                                               |
| T037 | Готово   | `src/kanban/cardRenderer.ts`, independent field/control capabilities, lifecycle; E2                                                                                                                               |
| T038 | Готово   | Shared native `src/kanban/settings/CardLayoutEditor.ts`, drag/keyboard/draft preview; E2                                                                                                                          |
| T039 | Готово   | Localized source messages и component CSS из `src/styles/kanban/`, а не ручная правка generated CSS; E0/E2/E7                                                                                                     |
| T040 | Готово   | Реальные typed values/link/layout/Cancel/Apply/restart journeys; E2. Физический mobile остаётся T123                                                                                                              |
| T041 | Готово   | `columnPresentationV2.test.ts`, width/color/reset contracts; E2                                                                                                                                                   |
| T042 | Готово   | Реальный `v2-us6`, density/theme/narrow/reset/restart; E0/E2                                                                                                                                                      |
| T043 | Готово   | `src/kanban/config/columnPresentation.ts` и existing appearance controls; E2                                                                                                                                      |
| T044 | Готово   | Narrow fallback strips, compact menus, independent column scroll; E2                                                                                                                                              |
| T045 | Готово   | Diagnostics/pending/outdated exact-note inspectors и отдельный status-only repair; E1/E2/E4                                                                                                                       |
| T046 | Частично | Keyboard grips/menu/chooser paths есть (`src/kanban/settings/editorDrag.ts`, E2/E4); полной отдельной end-to-end keyboard matrix всех controls нет. Остаток — полный keyboard audit, не повторная разработка меню |
| T047 | Частично | 429-note density, normal/narrow/theme/restart доказаны E2; полная story-wide keyboard приёмка зависит от T046                                                                                                     |
| T048 | Частично | Draft/stale/save-readback tests есть E3; migration часть отменена E7, mapping Apply confirmation/UI-races остаются 005/T108/T113                                                                                  |
| T049 | Заменено | Native two-view/global-defaults suite E3 есть, migration UI исключён E7; исходная migration journey не заявляется                                                                                                 |
| T050 | Заменено | Один shared editor существует; приняты global auto-save controls и отдельный layout Apply/Discard вместо universal Apply. E3/E8                                                                                   |
| T051 | Частично | Global appearance + board-scoped ownership UI работают; arbitrary/global owner management и opaque-registry repair UI отсутствуют. E1/E3                                                                          |
| T052 | Готово   | Current board menu/settings, sparse overrides/reset и отдельные operational confirmations; E3                                                                                                                     |
| T053 | Готово   | `src/kanban/settings/RoutingEditor.ts` / `routingDraft.ts`, explicit saved account/metadata hints; E3                                                                                                             |
| T054 | Заменено | Global autosave/layout draft, sparse view Apply/reset и serialized stale guards вместо прежнего единого save workflow; E3/E8                                                                                      |
| T055 | Заменено | V1→V2 migration UI/writer отменены; V1 reading/recovery и opaque backup preservation остаются; E7                                                                                                                 |
| T056 | Заменено | Two-view/default/reset/restart E3 подтверждены; исключённую migration journey не возвращать в acceptance автоматически                                                                                            |

## T057–T085 — movement, hierarchy и filters

| ID   | Статус     | Факт / оставшаяся граница                                                                                                               |
| ---- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| T057 | Готово     | Real local worker CAS/property/uncertainty tests; E4                                                                                    |
| T058 | Готово     | Pure explicit account/type/status routing/no-op/choice tests; E4                                                                        |
| T059 | Готово     | Exact captured recovery, duplicate operation IDs and mode/source changes; E1/E4                                                         |
| T060 | Готово     | Current `v2-us3`, plus local/native-source/worker/fault journeys; E0/E4                                                                 |
| T061 | Готово     | `src/file_operations/localKanbanMove.ts` / `src/kanban/moves/localMoveService.ts`; exact atomic readback and repeat barrier; E4         |
| T062 | Готово     | `src/kanban/moves/statusRouting.ts`, pure current-offer resolver; E4                                                                    |
| T063 | Готово     | `src/kanban/moves/moveCoordinator.ts`: distinct local/Jira/ordinary placement intents, no global-account fallback; E4                   |
| T064 | Готово     | `src/kanban/moveService.ts` aggregated dispatch, journal/canonical readback, typed uncertainty; E1/E4                                   |
| T065 | Готово     | Named chooser and fresh selected-action validation in `src/modals/kanbanMove.ts`; E4                                                    |
| T066 | Частично   | Physical desktop body drag/rank/precise insertion/chooser работают E4; требовавшиеся physical mobile local journeys не проверены (T123) |
| T067 | Готово     | Pending reader/hydration/captured GET-only repair and opaque preservation; E1/E4                                                        |
| T068 | Готово     | Distinct local-unconfirmed/Jira pending, repeat guards, retained outcomes/Activity; E4                                                  |
| T069 | Готово     | Actual `v2-ownership` writer/service/restart proof; E1. Не UI Apply test                                                                |
| T070 | Готово     | EN/RU typed scope/ownership/uncertainty reasons, status-only HTTP errors; E0/E4                                                         |
| T071 | Готово     | Desktop local/Jira/fault/restart ledgers actual suites E0/E4. Mobile/live/minimum-host остаются отдельными gates                        |
| T072 | Готово     | Post-filter scoped parent graph/conservation/cycles/ordinary/hidden tests; E5                                                           |
| T073 | Частично   | Native child drag/separate/regroup/restart есть `v2-hierarchy`; explicit mixed Jira cascade journey отсутствует; E5                     |
| T074 | Готово     | Visible subset parenting без возврата hidden/source-excluded children; E5                                                               |
| T075 | Готово     | Child own identity/control/body/drag boundaries, no reparent mutations; E2/E5                                                           |
| T076 | Не сделано | Explicit Jira cascade selection/per-child validation/mixed outcomes нет в current coordinator/service                                   |
| T077 | Частично   | Nested/flat и separate/regroup controls есть E5; cascade confirmation/result copy отсутствуют вместе с T076                             |
| T078 | Частично   | Hierarchy source/no-write/restart проверены E5; полная cascade acceptance ждёт T073/T076/T077                                           |
| T079 | Не сделано | Нет полного saved assignee/type/label/text filter contract suite; text/field search не заменяет его                                     |
| T080 | Не сделано | Scoped Me/aliases tests отсутствуют; `jira.meBindings` в schema не доказательство execution                                             |
| T081 | Не сделано | Полного native saved-filter/Me/restart journey нет                                                                                      |
| T082 | Частично   | Literal text и transient field search в `src/kanban/boardModel.ts` есть; полный saved multi-predicate engine отсутствует                |
| T083 | Не сделано | Scoped Me lookup/cache/alias execution (`src/kanban/meIdentity.ts`) отсутствует                                                         |
| T084 | Частично   | Transient search/field actions есть; persistent assignee/Me/type/label controls и alias UI отсутствуют                                  |
| T085 | Не сделано | Saved-filter composition/Me/timing/restart acceptance не выполнена; не выводится из text-search native pass                             |

## T086–T116 — Timekeep и authoring/inspection

| ID   | Статус     | Факт / оставшаяся граница                                                                                                                                      |
| ---- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T086 | Готово     | `tests/__tests__/kanban/timekeepFormat.test.ts` (не прежнее planned V2 имя), nullable/recursive/fence/unknown/CAS cases; E6                                    |
| T087 | Заменено   | Capability/lifecycle/clock tests в `timekeepCards.test.ts`, owner объединён в `src/kanban/integrations/timekeep.ts`; E6/E8                                     |
| T088 | Заменено   | Native `v2-timekeep-*` вместо `v2-us8`; все существующие blocks раздельно, initialization/chooser отменены. E6/E8                                              |
| T089 | Заменено   | Current strict `timekeepFormat.ts` + capability service, не separate `timekeepCapabilities.ts`; native 1.16.0/4.0.4 boundary, без broad semver обещания; E6/E8 |
| T090 | Заменено   | Selected-fence transactions в `timekeep.ts`; all blocks без initialization — принятое уточнение, не missing init feature; E6/E8                                |
| T091 | Готово     | Runtime-owned shared timer blocks/clock, external edits/cache/in-flight/uncertainty cleanup; E6                                                                |
| T092 | Заменено   | `TimekeepTrackerModal.ts`/initialize не нужны: каждый существующий блок имеет controls, отсутствующий полностью опущен; E6/E8                                  |
| T093 | Заменено   | Interop/open native store/two-view/restart доказаны `v2-timekeep-proof` / `v2-timekeep-card`, не retired design probe; E6                                      |
| T094 | Готово     | Actual capability/failure/dedup/no-Jira card checks; E6. Не physical mobile proof                                                                              |
| T095 | В 005      | Нужны tests captured generation/sample context, E9                                                                                                             |
| T096 | В 005      | Нужны lazy JSON tree/Find/fold/search/copy tests, E9                                                                                                           |
| T097 | Не сделано | Full-path/search/older-selection Timekeep history tests; отдельный US9/history backlog, не автоматически scope 005                                             |
| T098 | Не сделано | Journey отсутствует: authoring/JSON portion передаётся в 005, history portion остаётся отдельно; E9                                                            |
| T099 | В 005      | Sample controller/generation/freshness ещё нет; существующий debounced fetch не заменяет контракт                                                              |
| T100 | В 005      | Lazy accessible JsonInspector/jsonSearch ещё нет                                                                                                               |
| T101 | В 005      | Замена eager highlighted JSON и bounded resize/cleanup ещё не реализована                                                                                      |
| T102 | Не сделано | Full-path period projection/older selected records контракт не реализован                                                                                      |
| T103 | Не сделано | Bounded searchable PeriodHistoryView не реализован                                                                                                             |
| T104 | Не сделано | Acceptance отсутствует; issue inspector передаётся в 005, history остаётся отдельно, как T098                                                                  |
| T105 | В 005      | Dirty saved/temporary draft persistence boundaries tests отсутствуют                                                                                           |
| T106 | В 005      | Sample path completion/bracket/lazy/advisory tests отсутствуют                                                                                                 |
| T107 | В 005      | Isolated explicit preview contract/timeout/helper tests отсутствуют                                                                                            |
| T108 | В 005      | Integrated editor/parity и real Apply-button ownership-races native suites отсутствуют                                                                         |
| T109 | В 005      | Stable draft/test IDs, explicit inputs/context, Apply/Discard отсутствуют                                                                                      |
| T110 | В 005      | Current textarea; editor/completion ещё не реализованы. CM6 technology/dependency подлежит планированию, не auto-install                                       |
| T111 | В 005      | Isolated preview evaluator не реализован; main-realm production evaluation не fallback                                                                         |
| T112 | В 005      | Adjacent draft completion/preview integration отсутствует                                                                                                      |
| T113 | В 005      | Hide-save ещё действует; новый Apply/Discard и ownership UI ещё не подключены                                                                                  |
| T114 | В 005      | Separate TestFieldMappingsComponent остаётся до действительного parity; сегодня fromJira-only debounced evaluation                                             |
| T115 | В 005      | Lifecycle будущего editor/preview требует отдельного proof; существующий hide не закрывает задачу                                                              |
| T116 | В 005      | Full integrated parity/isolation/UI-races acceptance отсутствует                                                                                               |

## T117–T125 — полная исходная приёмка

| ID   | Статус       | Факт / оставшаяся граница                                                                                                                                                 |
| ---- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T117 | Частично     | Runner честно выполняет current 53 suites и rejects unknown; всех десяти story/Apply UI suites нет. Не добавлять phantom suites ради чекбокса                             |
| T118 | Не проверено | Original prescribed 429-note 3×open/3×scroll/p95/long-task/move-latency matrix не доказана. Timekeep 120-note benchmark и automation 1000-note workload — другие проверки |
| T119 | Частично     | Opaque/identity/recovery/ordinary collision service safety E1/E4 есть; будущие real mapping Apply-races не выполнены, T108/T113                                           |
| T120 | Частично     | Current README/guides описывают shipped scope; документация будущих previews/US9/US10 ждёт их реализации. Не обещать отсутствующие features                               |
| T121 | Не проверено | Есть исторические live Server/Cloud subset проверки; полного scoped revised aggregation/recovery/non-status live matrix нет. Нужна отдельная авторизация                  |
| T122 | Не проверено | Actual 1.10.3/1.15.1 E0 есть; exact 1.10.1 недоступен/не проверен, preview пока отсутствует                                                                               |
| T123 | Не проверено | Physical Android/iOS touch/local/preview/Timekeep/restart matrix отсутствует. Narrow desktop/virtual time не заменяют устройство                                          |
| T124 | Частично     | Shipped core и 004/006 приняты сопровождающим; полную первоначальную US1–US10/platform/performance приёмку это не закрывает                                               |
| T125 | Частично     | Release E0 воспроизводимо проверен/опубликован; all-original-stories/physical/exact-minimum gates не закрыты. Это не блокирует задним числом уже принятый bounded release |

## Оставшаяся очередь и границы

- [ ] T032/T046/T047 — завершить измеренную setup/полную keyboard acceptance
      только по отдельно выбранному сценарию; не переписывать уже работающий UI.
- [ ] T051 — arbitrary/global ownership management и repair UI остаются отдельно
      от реализованного reserve/release текущей доски.
- [ ] T073/T076–T078 — explicit Jira subtask cascade, подтверждение и mixed outcomes;
      не путать с обычным nested display/separate/regroup.
- [ ] T079–T085 — saved multi-field filters/Me/aliases и native acceptance;
      transient search не означает готовность US5.
- [ ] T097/T102/T103 + history portions T098/T104 — отдельный Timekeep history.
- [ ] T009/T095/T096/T099–T101/T105–T116 + split portions T098/T104 —
      **следующий выбранный фокус 005**, со specification/feasibility/prototype gates.
- [ ] T118/T121–T125 — full original performance/live/exact-host/physical acceptance
      и завершение незакрытых story portions; не засчитывать по общему числу тестов.

Очередь не является разрешением на реализацию всех направлений. Ближайшие
planning-задачи — `specs/005-mapping-authoring/tasks.md`; общий routing и
сверка 003/004/006 — `specs/backlog-reconciliation.md`.
