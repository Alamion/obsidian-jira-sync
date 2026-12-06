# Сверка backlog и документации — 2026-12-06

## Область и граница работ

Сопровождающий согласовал начать со сверки и актуализации задач после публикации
1.9.0. README, пользовательские руководства и skills описывают актуальный продукт,
а не изменения по версиям; ретроспектива принадлежит спекам.
Это разрешение на discovery/документацию, **не на реализацию 005**, live Jira или
новую публикацию. Пользовательская правка `specs/001-kanban-board/spec.md`
сохраняется без изменений. Концепты 003/005 актуализируются по этому поручению.

Последующее поручение: сверить **сами задачи** в спеках, затем выполнить локальный
коммит этого документационного прохода. Commit разрешён; push, новая публикация
и feature implementation не запрошены.

Reuse decision: используем существующий skill `jira-sync`, его карты
Kanban/automation/development и текущие компоненты маппингов. Новые scheduler,
sync-путь или параллельный backlog US9/US10 не создаются.

## Текущее состояние направлений

| Направление              | Итог сверки                                                                                                                         | Владелец дальнейших задач                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 001 Kanban               | Все T001–T125 сверены по коду и сохранённой evidence, с отдельными статусами готово/заменено/частично/не сделано/в 005/не проверено | Канонический реестр — `specs/001-kanban-board/tasks.md`; исходный план сохранён в history |
| 003 scheduled JQL        | Проблема фонового обновления/создания существенно покрыта 004/006, но JQL-first дизайн не реализован буквально                      | `specs/003-scheduled-jql-refresh/concept.md`: соответствия и отложенные отличия           |
| 004 sync automation      | Реализовано, принято и опубликовано в 1.9.0; T045 принят, инженерные gates закрыты                                                  | `specs/004-kanban-sync-automation/release-preparation.md`                                 |
| 006 JQL-assisted refresh | Реализовано/принято и включено в тот же релиз; старые сообщения «нет разрешения на публикацию» — история                            | `specs/006-jql-assisted-refresh/plan.md`, финальный release checkpoint 004                |
| 005 mapping authoring    | Следующее согласованное направление; только сверка scope и подготовка планирования                                                  | `specs/005-mapping-authoring/concept.md`; ниже — ближайшая очередь                        |

## Сверка 003 с кодом

| Исходная цель/предложение                     | Факт и доказуемая граница                                                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Фоновое обновление без открытой доски         | `src/automation/automationRuntime.ts`, `src/automation/scheduler.ts`, `src/automation/folderRefresh.ts`; только при работающем Obsidian                                              |
| JQL выбирает обновляемые существующие заметки | **Не так:** обновляются потомки выбранной папки; `jqlAddition` отдельно ищет недостающие заметки и не фильтрует existing pulls                                                       |
| Create missing и existing only                | Existing pulls есть всегда; missing opt-in через `src/sync/jqlAddition.ts` / `src/sync/folderIssueImport.ts`, до 10 источников × 1000 совпадений, без дубликатов по всему vault      |
| Одно подключение на правило                   | Вместо этого provenance каждой заметки + явные подключения JQL-строк; глобальный выбранный аккаунт не является fallback                                                              |
| Interval, incremental JQL cursor              | Вместо interval сохраняется cron. JQL-окна `updated >= lastSuccessAt` нет; безопасность/актуальность проверяются по projection/baseline. Manual changed-only — отдельная оптимизация |
| Без потери локальных правок/фокуса            | `src/sync/pullService.ts`: hash/contract/editor/journal guards; no-op projection bootstrap не разрешает overwrite. Нет открытия заметок/per-note Notice                              |
| Возобновление и отсутствие повторов           | Durable claim/cursor до I/O, serial queue, opt-in catch-up, interrupted claims; DST/device-zone адаптер                                                                              |
| Backoff/auth                                  | Scoped durable account cooldown + Retry-After/fallback, остановка оставшейся работы аккаунта; не исходный exponential-backoff/auto-disable дизайн                                    |
| Master switch, Run now/all, status bar        | **Отсутствуют**, не отдельные «недоделки релиза» и не разрешённая новая реализация                                                                                                   |
| Comments/worklogs                             | Только то, что входит в существующий GET/маппинг/Jira-маркеры; отдельный фоновый сбор worklogs не реализован                                                                         |

003 не активировать как независимую вторую систему расписания. Если понадобится
JQL-first refresh existing notes независимо от папки, Run now или master switch,
сначала подтвердить потребность и спроектировать расширение текущих owners.
Отличия исходного концепта не превращаются автоматически в обязательный scope.

## Сверка 005 и US9/US10 из 001

Проверены `src/settings/JiraSettingTab.ts`,
`src/settings/components/{FetchIssueComponent,FieldMappingsComponent,FieldMappingItem,TestFieldMappingsComponent}.ts`,
`src/settings/tools/mappingTransformers.ts` и текущие runtime/тесты маппингов.
Карта текущего состояния — `.opencode/skills/jira-sync/references/mapping-authoring.md`.

| Старые task IDs | Состояние / действие для 005                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T009            | Isolation/timeout feasibility всё ещё не доказана. Старый runner/probe путь не считать существующим по тексту задачи; проверить/обновить при планировании   |
| T095/T099       | Captured generation/sample controller не реализован: текущий fetch debounced, но без контракта нового controller                                            |
| T096/T100/T101  | Highlighted JSON есть; lazy tree, Find/navigation/fold и bounded inspector не реализованы                                                                   |
| T097/T102/T103  | Полная переработка Timekeep history — **отдельный остаток US9**, не автоматически часть 005                                                                 |
| T098/T104       | Смешивают inspector/history. Разделить будущие критерии 005 и отдельного history, не закрывать целиком                                                      |
| T105/T109       | Нет устойчивых draft/test IDs и Apply/Discard. Сейчас `FieldMappingsComponent.hide()` сохраняет; Load Defaults заменяет список после подтверждения          |
| T106/T110       | Textarea, а не CM6/completion. Предложенная ранее технология не утверждается повторно одним переносом задачи                                                |
| T107/T111       | Main-realm `safeStringToFunction` — не изолированный preview. Нужны feasibility и явно согласованный unsupported behavior                                   |
| T108/T112–T116  | Интегрированного редактора/теста/Apply нет; отдельная секция тестирует fromJira на вводе, с add/remove/reset. Сервисные guards не доказывают UI Apply-races |

Не ослаблять старый контракт молча: в 001 fold JSON был обязательным, в 005 —
желательным; при согласовании scope требуется решение. Оба направления, временные
выражения и управление тестами — требования будущего дизайна, но текущая секция
тестов **не** предоставляет toJira/API/data_source parity.

## Ближайшая очередь — только discovery и планирование

- [x] Сверить реализованное 004/006 с 003 и отметить отличия без ложного закрытия.
- [x] Сопоставить 005 с T009/US9/US10, подтвердить owners и реальные пробелы.
- [x] Сверить каждый T001–T125, completed 004 T001–T067, checklist 006,
      старый audit/follow-up checklist и release checklist; актуализировать реальные
      статусы без закрытия отсутствующих features и platform gates.
- [x] Убрать release-log/candidate-статусы из текущих пользовательских docs/skills;
      перенести прежние skill checkpoints в историю соответствующих specs.
- [ ] Согласовать scope 005: fold при Find, разделение Timekeep history,
      builtins read-only/selective import/conflicts, явные тестовые входы обоих направлений.
- [ ] Проверить осуществимость изолированного явного preview и ограничений на
      поддерживаемых hosts; определить поведение без capability. Не использовать
      production evaluator как безопасный fallback.
- [ ] Подготовить спецификацию/план и интерактивный непродуктовый прототип
      первого сценария: sample → один fromJira draft с подсказками → явный тест →
      соседний результат/ошибка без saves/note/Jira writes.
- [ ] Показать прототип в реальном Obsidian и получить согласование до feature code.
- [ ] После согласования построить полный task plan, включая toJira/test parity,
      сохранность drafts, ownership guards, accessibility/lifecycle и native acceptance.

Конкретные planning IDs 005: `specs/005-mapping-authoring/tasks.md` (M001–M006).
Дополнительные незакрытые направления 001 — explicit Jira subtask cascade,
saved multi-field filters/Me, arbitrary ownership management, Timekeep history,
keyboard/setup/performance и внешняя platform/live acceptance. Они не теряются
за выбранным приоритетом 005, но не становятся автоматически разрешённым scope.

## Документация: результат и сохранение истории

- README и EN/RU guides описывают возможности в настоящем времени, без New in,
  отличий 1.8/1.9 и сообщений о старом candidate. Минимальный host/совместимость —
  актуальный контракт, не changelog.
- Skill entry и references описывают текущих владельцев, потоки, ограничения и
  воспроизводимые проверки. Добавлена карта текущего authoring, не будущего editor.
- Прежние длинные skill snapshots сохранены в
  `specs/001-kanban-board/history/kanban-skill-before-current-docs.md` и
  `specs/004-kanban-sync-automation/history/`. Их candidate/install/pending
  утверждения — исторические, не действующие полномочия/инструкции.
- Исходные task IDs/checkbox сохранены в
  `specs/001-kanban-board/history/tasks-before-reconciliation-20261206.md`;
  текущий task register отделяет завершённое от остатка и заменённых решений.
  Сверка не подтверждает mobile, точный minimum host, OS sleep или post-fix live
  workload и не меняет неудачную live историю.

## Checkpoint

Сверка и правки документации выполнены; feature code не менялся.
Далее — согласование спорных границ 005 и подготовка спецификации/прототипа.
Разрешён локальный документационный commit; не начинать реализацию, push или
публикацию автоматически.
Проверки: **63 локальные ссылки/якоря, 247 явных owner paths** разрешаются;
тела **4 архивных references** сохранены (кроме заголовков и поправки относительных
ссылок). Ранее **192 task-checkbox строки** 001/004 сохранялись без изменения;
последующая сверка заменила основной 001 на полный статусный реестр, сохранив
исходные 125 строк в архиве и completed 67 строк 004. Пользовательская правка
`specs/001-kanban-board/spec.md` совпадает с исходным hash. Product sources,
tests, dependency/version metadata не менялись. Отчёт:
`tmp/current-docs-review/check.json`; targeted Prettier и `git diff --check` пройдены.
Runtime/native suite повторно не запускались: UI/код не менялись.
Состояние финального коммита фиксируется по результату commit gate; push не входит
в разрешённый диапазон.

Финальная task-by-task сверка: **125/125 уникальных ID** в текущем 001:
59 готово, 17 заменено принятым уточнением, 16 частично, 11 не сделано,
18 передано в 005 без закрытия, 4 требуют отдельной проверки.
Сохранён полный исходный task plan; completed 004 **67/67**, delivery checkpoints
006 **5/5** подтверждены. Проверены реальные имена evidence suites, actual versions
и все checks обоих сохранённых native reports; байты runtime совпадают с
опубликованным проверенным payload. Это повторная сверка evidence, не новый прогон.
Отчёт: `tmp/current-docs-review/task-audit.json`.
