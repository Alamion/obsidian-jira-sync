# Implementation Plan: Значения связанных задач в mapping

**Branch**: `feat/related-issue-mapping` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Уточнённая спецификация; четыре ответа сопровождающего.

## Summary

Расширить существующий From Jira mapping четвёртым аргументом `related`,
предоставляющим синхронный доступ к заранее полученным связанным задачам.
Источники явно задаются в записи mapping; родитель, подзадачи и обычные связи
ограничены одним переходом. Сеть остаётся в scoped API, а preview — в существующем
QuickJS Worker без доступа к Obsidian, credentials или сети.

Первый завершённый сценарий: импортировать основную задачу, получить ссылку на
ТЗ из поля связанной задачи, при подтверждённом отсутствии ссылки извлечь её из описания
основной задачи; повторное обновление замечает изменение только источника. Ошибка чтения
источника сохраняет заметку целиком. Этот сценарий показывается сопровождающему
в изолированном настоящем Obsidian **до** расширения на остальные виды отношений
и автоматизацию. Остальной согласованный scope сохраняется ниже.

**Статус**: результаты проектирования, не реализованная или проверенная функция.
План не разрешает live Jira, публикацию, remote writes или изменение рабочих vaults.

## Technical Context

**Language/Version**: TypeScript 6.x, ES2018 bundle; Node 22+, Yarn 1.22.22.

**Primary Dependencies**: Obsidian API, CM6, acorn, yaml, существующий QuickJS
0.32.0 Worker/WASM. Новых зависимостей нет.

**Storage**: опциональные versioned metadata `related` внутри существующей
записи `fieldMappingsStrings`; runtime metadata переносятся при компиляции.
Снимки Jira, trace и ошибки источников — только в памяти операции/редактора.

**Testing**: существующий Vitest/jsdom, Node build contracts, fake Jira и
`tests/e2e/run-isolated.sh` с реальным Obsidian/CDP; фикстуры без рабочего Jira.
До первого прогона расширить существующий isolated-copy stage: исключать private
configs до чтения/архивации и передавать child environment только по явному
allowlist, принудительно выключая live integration mode. Его новый режим
`--check <command...>` использует ту же sanitized копию без запуска Obsidian.
Bootstrap Node contract на synthetic tree/env проверяет это до baseline suite;
никаких реальных secrets для проверки не читать.

**Target Platform**: текущие desktop/mobile targets и minAppVersion 1.10.1 без
расширения allowlist preview. Фактическая совместимость подтверждается отдельно
для каждого проверенного host/device tuple.

**Project Type**: Obsidian plugin; существующий редактор mapping и sync pipeline.

**Performance Goals**: максимум 4 именованных источника на запись mapping;
на одну заметку — 20 уникальных связанных задач и 100 рассматриваемых записей отношений;
одновременно не более 2 дополнительных issue GET на plugin instance.
Подготовка связанных данных — не более 20 секунд логического времени ожидания.
Общий сериализованный вход opted-in From Jira — не более 2 MiB UTF-8,
100000 узлов, глубина 64; это существующие верхние пределы preview, а не повод
их увеличивать. Точные значения и caveats: [research.md](research.md#r5--лимиты-и-отмена).

**Constraints**: один captured account/context; никакого кода выражения на
этапе discovery/fetch; никакого сетевого вызова из `related`; неизвестные schemas
не сбрасываются. Лимиты и ошибки не превращаются в пустые коллекции.
Не менять authored builtin file, Markdown/ADF helpers и legacy salts ради новой
арности; сохранять точные старые signatures при отсутствии opted-in metadata.

**Scale/Scope**: импорт, ручные полные обновления и автоматические полные
обновления; источники обычных Jira links/parent/subtasks; коллекции и агрегация.
Не добавляются обход графа, профили, отдельный updater, новый template syntax,
вебхуки или записи в связанные задачи.

## Constitution Check

`.specify/memory/constitution.md` — незаполненный шаблон, не ратифицированные
принципы. Реальные gates взяты из `AGENTS.md` и project skills.

| Gate                                                   | До research                         | После design                                       |
| ------------------------------------------------------ | ----------------------------------- | -------------------------------------------------- |
| Поиск существующих owners/callers до расширения        | PASS: discovery + текущие исходники | PASS: reuse map ниже                               |
| Один владелец API/auth, mapping, записи и расписания   | PASS                                | PASS: новые модули только для новых обязанностей   |
| Captured account/identity, leases, ownership, readback | PASS                                | PASS: сохранены в runtime contract                 |
| Сохранность unrelated edits и неизвестных settings     | PASS                                | PASS: row metadata opaque/fail-closed              |
| Нативный UI/style reuse и реальная visual acceptance   | PASS: планирование без UI edits     | PASS: обязательный native review gate в quickstart |
| Первый сквозной сценарий до расширения                 | PASS                                | PASS: этап A и точка ревью                         |
| Никаких реализационных открытых решений в артефактах   | PASS                                | PASS: все решения в research/contracts             |

Новых примитивов UI, зависимостей или конкурирующих services не вводится.
Нативные/сетевые проверки **не выполнялись на стадии plan**; PASS здесь означает
соответствие дизайна правилам, а не приёмку будущего кода.

## Project Structure

### Documentation (this feature)

```text
specs/007-related-issue-mapping/
├── spec.md
├── discovery.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── authoring.md
│   └── runtime.md
├── quickstart.md
└── checklists/requirements.md
```

Исполнимая очередь создана в [tasks.md](tasks.md) отдельной командой tasks;
сам plan остаётся описанием дизайна, не отчётом реализации.

### Source Code (repository root)

Пути ниже — **планируемые** добавления/расширения, не утверждение их существования.

```text
src/
├── interfaces/relatedIssueMapping.ts           # новые types, без host imports
├── tools/
│   ├── relatedMappingConfig.ts                 # чистая проверка metadata/лимитов
│   ├── relatedMappingContext.ts                # синхронный accessor и dependency trace
│   ├── convertFunctionString.ts                # opt-in четвёртый аргумент
│   ├── mappingSource.ts                        # shared opt-in parameter normalization
│   ├── mappingContract.ts                      # conditional config/policy fingerprints
│   └── mapObsidianJiraFields.ts                 # prepared projection/guarded commit
├── api/
│   ├── relatedIssues.ts                       # one-hop нормализация и scoped чтение
│   └── issues.ts                              # узкий opt-in scoped create/readback overload
├── sync/relatedIssueResolver.ts                # bounded snapshot orchestration
├── file_operations/
│   ├── getIssue.ts                             # ordinary + create-only materializer
│   ├── createUpdateIssue.ts                    # captured post-create pull + narrow safety
│   └── kanbanMove.ts                           # ранние guards неподходящих move roles
├── settings/
│   ├── default.ts                             # совместимые optional metadata types
│   └── mappings/
│       ├── mappingRecords.ts                  # Save/load/remove/rename/snapshots
│       ├── MappingAuthoringModal.ts           # native source rows, explicit sample read
│       ├── RelatedSourcesEditor.ts            # малая композиция Setting в том же modal
│       ├── relatedSampleController.ts         # поколение/контекст related snapshot
│       ├── completions.ts                     # data-only related suggestions
│       ├── temporaryTests.ts                  # те же inputs/guest contract
│       └── preview/                           # plain snapshot in, accessor in guest
├── kanban/statusRefresh.ts                    # dependent changed-only → full pull
├── sync/pullService.ts                        # background guards + prepared projection
├── automation/folderRefresh.ts                # existing cooldown observation
└── localization/source/{en,ru}/settings/       # тексты новых controls/status
tests/
├── __tests__/tools/                            # planned schema/accessor/identity cases
├── __tests__/file_operations/                  # planned atomic failure/import cases
├── __tests__/settings/                         # planned draft/sample/preview cases
└── e2e/                                       # расширение fake Jira и native runner
```

**Structure Decision / reuse**:

- API module нормализует одношаговые ссылки и читает через
  `src/api/issues.ts:fetchIssue`, `src/api/base.ts`, `src/api/auth.ts`;
  resolver координирует снимок, но не создаёт transport/auth/cache framework.
- `relatedMappingContext.ts` — чистый владелец публичной семантики `.all/.one`,
  один authored source для trusted runtime и guest build; он не импортирует plugin.
- `getIssue.ts`, `pullService.ts`, `statusRefresh.ts` сохраняют различные политики
  manual/background intent. Они получают один подготовленный снимок в рамках
  существующей issue lease, без повторного захвата lease для источников.
- `main.ts` остаётся lifecycle/settings owner: зарегистрировать уничтожение
  resolver generation/limiter и перенести runtime metadata при loadSettings,
  не создавать независимый plugin-wide runtime.
- `scripts/mapping-preview-build.mjs` расширяет существующее embedding pure
  accessor; authored builtin provenance extraction не меняется.
- `mapObsidianJiraFields.ts` остаётся единственным владельцем проекции/записи.
  Atomic prepared commit добавляется только для заметок с активным related mapping.
  Старый ordinary путь без feature сохраняет свои две фазы.
- `RelatedSourcesEditor.ts` — только ограниченная композиция native `Setting`
  внутри существующего modal, не новый popup/form/style system.
  Стили принадлежат `src/styles/mapping-editor.css`, inspector —
  `src/settings/inspection/JsonInspector.ts`, layout — существующему inspectorLayout.
- Текущее хранение mappings и serialized Save сохраняются. Новые модули не должны
  превращаться в отдельную подсистему settings или независимый scheduler.

## Delivery order and acceptance gates

### A — первый рабочий сценарий и ревью сопровождающим

Минимальные prerequisites: совместимые metadata и compiler; один link selector;
получение одной связанной задачи через текущий captured context; общий accessor
в runtime/guest; preflight + atomic update/create; минимальные native source
controls, manual sample и explicit Fetch related; typed errors и no-write guards.
До открытия нового editor обязательны pre-dispatch guards всех short-callers,
включая ordinary status command, board moves/recovery/creation readback.
Этап C повторно проверяет эти защиты с расширенными inputs, а не вводит их впервые.

Доказать в настоящем Obsidian: Save → reload → import main issue → source URL;
изменить только source URL → full refresh; очистить поле → description fallback;
403/timeout source → неизменные bytes заметки, ноль ложных успехов.
Offline preview и production результат совпадают. Сохранить EN/RU normal/narrow
light/dark captures после последней UI-правки; лично проверить их.

**Стоп для ревью**: показать сопровождающему этот рабочий сценарий и evidence.
До принятия не расширять UI/каталог/матрицу отношений. Приёмка сценария не является
разрешением на релиз и не объявляет закрытым остальной scope.

### B — полный согласованный набор источников и совместимость

Parent, subtasks, inward/outward, несколько sources/задач, aggregation, dedup,
границы объёма, data-only completion, inspector и temporary tests; частичные
основные ответы доводятся до доказанного полного чтения только для feature.
Закрыть Save/load/rename/remove/future schema и contract regression матрицу.

### C — все существующие полные обновления

Background pull, board/folder imports, batch/custom-key/current-note commands,
post-create readback, changed-only dependent refresh; старые move/status-only
flows не получают случайное разрешение читать/писать derived roles.
Все dependency HTTP observations идут в существующий account cooldown.
Новый `v2-related-mapping.mjs` попадает в существующий
`tests/e2e/cdp-board.mjs:boardSuites()` по auto-discovery; второй registry в
`tests/e2e/run-board.sh` не добавляется.

### D — финальная приёмка и документация

Required suites/scanner/build/locales/audit, native acceptance, поддерживаемые
platform/device gates и privacy review. Обновить текущие
`.opencode/skills/jira-sync/references/{mapping-authoring,ordinary-sync,development}.md`,
EN/RU guides и style owner catalog по фактическому коду; dated evidence оставить
здесь. Уровень mobile/minimum-host/live Jira доказательств указывать точно,
не подменять fixture-проверками.

## Requirement coverage

| Requirements       | Design owner / acceptance                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------- |
| FR-001, FR-007     | versioned row metadata, legacy compiler/signatures, explicit unchanged To Jira                |
| FR-002–005         | selectors + `.all/.one`, custom expression and collection tests                               |
| FR-006             | captured context, issue identity validation, no source URL navigation                         |
| FR-008–009         | integration inventory, dependent full refresh, no main-updated shortcut                       |
| FR-010–012, FR-016 | strict prepared whole-note projection, consumed error latch, atomic write                     |
| FR-013–014         | existing modal, explicit sample fetch, guest-only context and no-write tests                  |
| FR-015             | 4/20/100/2/20s and input budgets; fail-closed limit cases                                     |
| FR-017–018         | sanitized execution bootstrap, typed codes, ephemeral samples/trace, existing report/cooldown |
| SC-001–007         | first scenario + regression matrix in quickstart                                              |

## Complexity Tracking

Нарушений gates нет. Существенные, но необходимые расширения: bounded resolver,
синхронный accessor с учётом обращений, opted-in atomic projection и согласованный
preview contract. Их альтернативы и цена описаны в research. План не предполагает
ни нового языка выражений, ни переноса произвольного JS в transport.
