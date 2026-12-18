# Tasks: Kanban — перенос по статусам и создание заметок из шаблона

**Основание:** [спецификация](spec.md), [план](plan.md), [исследование](research.md),
[модель](data-model.md), [перенос](contracts/status-routing.md), [создание](contracts/note-creation.md),
[проверки](quickstart.md). Обе истории P1. Пути от корня `fix/kanban-status-templates`.

Команды выполнять в Bash из корня рабочего дерева. В начале сессии определить:

```bash
check() { bash tests/e2e/run-isolated.sh --check "$@"; }
unit() { check yarn test "$@" --maxWorkers=2; }
native() { bash tests/e2e/run-isolated.sh --suite "$1"; }
locales() { check bash -e -c 'yarn compile_locale_once; yarn validate_locale_once'; }
```

Для каждой правки сначала воспроизвести расхождение в соответствующей проверке,
затем подтвердить исправление указанной командой. Не ослаблять действующие
проверки старых сценариев. Менять только явно заменённые спекой ожидания,
сохраняя отрицательные проверки из [исследования](research.md#изменяемые-ожидания-тестов).
Для `native` использовать изолированный Obsidian
и loopback Jira. Фиксировать версию хоста, путь к отчёту и просмотренным снимкам
в контрольной точке ниже. Запуск без проверки нового сценария не закрывает задачу.

## Phase 1: Setup

- [X] T001 Проверить ветку, Node 22+, Yarn 1.22.22 и подготовить зависимости рабочего дерева по `package.json` и `yarn.lock`. Проверка: `git branch --show-current && node -v && yarn -v && yarn install --frozen-lockfile`.

## Phase 2: Foundational — общий минимум

- [X] T002 Подтвердить готовность `tests/e2e/run-isolated.sh` и исходную работоспособность изолированной доски; перед изменениями осмотреть настройки и перенос в Obsidian, зафиксировать результат в `specs/009-kanban-status-templates/tasks.md`. Проверка: `check node --test tests/e2e/isolated-checkout.test.mjs && native v2-us3`.

## Phase 3: US1 — перенос по статусам (P1)

**Цель:** настроить значения колонки один раз, сохранив прежние исключения.
**Независимая проверка:** на подключённой задаче без ручных привязок выполнить
перенос, повторно открыть доску и сверить Jira, заметку и колонку. Для отказов
и уже достигнутой цели проверить ноль POST. Создание новых заметок не требуется.

### Первый рабочий сценарий — US1.1

**Критерии T003–T004.** В `tests/__tests__/kanban/statusRoutingV2.test.ts`
заменить безусловный запрет совпадения имени без бинда: разрешать точное
назначение текущего подключения, отклонять чужое предложение и совпадение
только с названием действия. Сохранить ошибки для непривязанных нестроковых
значений. В T004 проверить раскрытие и работоспособность существующих
контролов, сохранение старой доски без потери исключений и повторное открытие
уже в первом показе; не откладывать совместимость до T009.

- [X] T003 [P] [US1] Расширить контекст `src/kanban/moves/statusRouting.ts` именем текущего статуса. Для непривязанных строк сопоставлять назначения и текущий статус по точному имени, не по заголовку или имени действия; не менять приоритет явного ID. Добавить случай одного перехода без биндов в `tests/__tests__/kanban/statusRoutingV2.test.ts`. Проверка: `unit tests/__tests__/kanban/statusRoutingV2.test.ts`.
- [X] T004 [P] [US1] В `src/kanban/settings/BoardSettingsModal.ts` и `src/kanban/settings/RoutingEditor.ts` поместить ручные привязки и зависимые правила в свёрнутый по умолчанию раздел `CollapsibleSection`, оставить настройку значений доступной без ID. Локализовать заголовок в `src/localization/source/ru/kanban.yaml` и `src/localization/source/en/kanban.yaml`. Проверка: `unit tests/__tests__/kanban/routingEditorV2.test.ts && locales`.
- [X] T005 [US1] Передать канонические имя и ID из `src/kanban/moveService.ts` в проверку текущей цели, подсказки и свежий подбор при исполнении. В `src/kanban/V2BoardSurface.ts` провести одиночный перенос без дополнительного выбора через существующий координатор и сверку заметки; не сохранять вычисленные ID. Проверка: `unit tests/__tests__/kanban/{moveService,movePermissions,jiraDispatchV2}.test.ts`.
- [X] T006 [US1] Дополнить `tests/e2e/board/v2-us3.mjs` сценарием A из `specs/009-kanban-status-templates/quickstart.md`: пустые привязки, `To Do` → «В работе» (`In Progress`, `Review`), одно действие «Начать». Проверить настройку без ID, drag, один POST, статус Jira, содержимое файла и повторное открытие доски. Проверка: `native v2-us3`.
- [X] T007 [US1] Сверить взаимодействие с `specs/001-kanban-board/prototype/review.md` с учётом FR-001–004. Лично осмотреть снимки до/после и отчёт T006, записать доказательства в `specs/009-kanban-status-templates/tasks.md`, показать сценарий сопровождающему и получить приёмку. Проверка: `native v2-us3` (использовать успешный результат T006, если код не менялся).

**Приёмка демонстрации:** сопровождающий подтвердил переход к T008–T026.

### Остальные сценарии US1.2–6

**Критерии T008 и T012.** В `tests/__tests__/kanban/statusRoutingV2.test.ts`
заменить ожидание «только явные привязки» для смешанной колонки на раздельный
подбор по каждому значению. В `src/kanban/moveService.ts` строить общий индекс
на расчёт подсказок. В `tests/__tests__/kanban/moveService.test.ts` считать
обходы предложений и запросы по [матрице нагрузки](quickstart.md#нагрузка-при-подборе);
проверка T008 также включает `unit tests/__tests__/kanban/moveService.test.ts`.
В T012 подтвердить число запросов по журналу loopback Jira.

- [X] T008 [US1] В `src/kanban/moves/statusRouting.ts` и `src/kanban/movePermissions.ts` индексировать типизированные значения и привязки подключения, исключить ID другой колонки, применить правило типа перед общим. Обработать смешанную колонку, конфликты, одинаковые подписи, несколько действий и уже достигнутую цель без обратного перехода. Проверка: `unit tests/__tests__/kanban/{statusRoutingV2,movePermissions}.test.ts`.
- [X] T009 [US1] Реализовать просмотр, добавление, изменение и удаление исключений в `src/kanban/settings/RoutingEditor.ts` и `src/kanban/settings/routingDraft.ts`. Блокировать удаление при зависимом правиле с объяснением; проверить старую доску, смену подключения, сворачивание, сохранение и возврат к автоматике после удаления. Проверка: `unit tests/__tests__/kanban/{routingDraftV2,routingEditorV2}.test.ts`.
- [X] T010 [US1] В `src/kanban/V2BoardSurface.ts`, `src/modals/kanbanMove.ts` и `src/kanban/moveMessages.ts` унифицировать drag и меню: «действие → статус», ввод обязательных полей, отмена, понятные причины отказа. Добавить тексты в `src/localization/source/ru/kanban.yaml` и `src/localization/source/en/kanban.yaml`. Проверка: `unit tests/__tests__/kanban/{jiraMoveModalV2,moveUi}.test.ts && locales`.
- [X] T011 [US1] В `src/kanban/moveService.ts` и `src/kanban/moves/moveCoordinator.ts` перед отправкой повторно сверять контекст, поколение, исходную заметку, колонку, действие, назначение и разрешённые поля. Проверить отсутствие подмены выбора, записи для системных колонок, повторного POST при неопределённом исходе и ложного успеха при расхождении. Проверка: `unit tests/__tests__/kanban/{jiraPreflightV2,jiraDispatchV2,moveCoordinatorV2,recoveryV2}.test.ts`.
- [X] T012 [US1] Расширить `tests/e2e/board/v2-us3.mjs` и `tests/e2e/board/v2-routing-editor.mjs` оставшейся матрицей US1 из `specs/009-kanban-status-templates/quickstart.md`. В Obsidian подтвердить SC-001, SC-002 и часть SC-004 по правилам, включая ноль POST при отмене, отказе и локальном исправлении. Проверка: `native v2-us3 && native v2-routing-editor && native v2-transition-server && native v2-transition-fields && native v2-status-refresh`.

## Phase 4: US2 — заметка из шаблона (P1)

**Цель:** сохранить свойства и блоки трекеров, заполнить управляемые поля и
восстановить частичный результат без дубликата.
**Независимая проверка:** на подготовленной доске без переносов создать локальную
карточку и задачу Jira, импортировать существующую задачу. Сравнить повторно
открытые файлы с шаблоном, исправить ошибочный маппинг после перезапуска.

### Шаблон и границы операции

**Критерии T015 и T017.** В `tests/__tests__/kanban/localCardCreationV2.test.ts`
заменить ожидания удаления `key`, `status`, `parent`, `customKey`, `link`,
трекера и отказа на `not-json` проверками сохранения. Оставить отказ для
сломанного YAML, защиту дубликата и отсутствие самопроизвольного `status`,
если свойства не было. В `tests/e2e/board/v2-creation.mjs` заменить запрет
`OLD-` проверками точных значений и локального поведения; в
`tests/e2e/board/v2-jira-creation.mjs` проверить наличие полей и трекера
унаследованного шаблона вместо их отсутствия. В T015 подменить шаблон после
чтения, включая замену по тому же пути: повторная сверка выбора, экземпляра,
ctime и текста в `src/kanban/V2BoardSurface.ts` должна исключить создание
файла и размещения. В T017 подтвердить это и US2.10 в Obsidian (SC-008).

- [X] T013 [P] [US2] В `src/tools/sectionTools.ts` добавить режим работы с неизменяемыми диапазонами обоих трекеров до извлечения и обновления маркеров. В `tests/__tests__/tools/sectionTools.test.ts` проверить тильды, обратные кавычки, CRLF, несколько блоков, внутренний маркер, некорректный JSON и незакрытый блок до EOF. Проверка: `unit tests/__tests__/tools/sectionTools.test.ts`.
- [X] T014 [P] [US2] В `src/file_operations/getIssue.ts`, `src/kanban/creation/boardIssueImport.ts` и `src/sync/folderIssueImport.ts` явно разделить политику шаблона доски и прежнюю обработку импорта в папку. Изолировать прежний вызов очистки до изменения общего `localCardContent`; сохранить строгую политику повторного импорта. Проверка: `unit tests/__tests__/file_operations/boardImportMaterialization.test.ts tests/__tests__/kanban/boardIssueImport.test.ts`.
- [X] T015 [US2] В `src/kanban/creation/localCard.ts` отделить рендер шаблона от `localNoteCopy`, сохранить YAML, пустые и заполненные поля, выражения, порядок разделов и блоки T013. В `src/kanban/V2BoardSurface.ts` проверить локальные пути, включая до/после, наследование, пустой шаблон, название и группу без маппингов, кэша и привязки Jira. Реализовать FR-010 по этапам ниже. Проверка: `unit tests/__tests__/kanban/{localCardCreationV2,noteActionsV2,noteActionServiceV2,bindingReviewV2}.test.ts tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/automation/{folderRefresh,pullService}.test.ts`.

  1. В `src/settings/default.ts` и `src/main.ts` реализовать резерв и точное исключение по [модели](data-model.md#локальное-происхождение-fr-010), обработать сбой сохранения, rename/delete, перестроение кэша и замену файла.
  2. В `src/tools/cacheUtils.ts`, `src/file_operations/getIssue.ts` и `src/kanban/kanbanRuntime.ts` проверять исключение до вывода подключения, поиска по ключу и фонового обновления. Проверить один аккаунт и несколько, совпадение ключа и канонического URL.
  3. В `src/kanban/settings/bindingReview.ts` исключить автоматическое назначение; при явном выборе снять отметку через `src/kanban/kanbanRuntime.ts` только после проверенного сохранения доски. Проверить отказ и отмену.

- [X] T016 [US2] В `src/kanban/creation/boardJiraCreation.ts` и `src/file_operations/getIssue.ts` применить подготовку шаблона к созданию и импорту доски, проверить источник, путь, YAML, владение и снимок шаблона до отправки и записи. В `src/tools/mapObsidianJiraFields.ts` исключить внутренние маркеры трекеров из активации связанных данных и обработки секций. Проверка: `unit tests/__tests__/file_operations/{boardImportMaterialization,relatedNoteProjection}.test.ts tests/__tests__/kanban/createServiceV2.test.ts`.
- [X] T017 [US2] Дополнить `tests/e2e/board/v2-creation.mjs`, `tests/e2e/board/v2-issue-import.mjs` и `tests/e2e/board/v2-jira-creation.mjs` сравнением пяти свойств и точного текста блоков после открытия. Отдельно проверить встроенный Start/Stop, дубликат, повторный импорт и изоляцию фонового пути (US2.1, 3–7; SC-003–005). Проверка: `native v2-creation && native v2-issue-import && native v2-jira-creation && native v2-timekeep-card && native v2-note-actions && native v2-folder-automation`.

### Полная проекция и повтор после ошибки

**Критерии T019–T024.** Для US2.8 проверить оба входа Kanban. Общие поля
сравнивать на одинаковом шаблоне, отсутствующее — с отдельной контрольной
копией, где добавлена только пустая цель. В T020 проверить сохранение исходного
свойства и маркера, отсутствие нового поля при ошибке, независимость успешных
результатов и очистку родителя только при успешном отсутствии. В T023 разделить
первичную проверку `initialStatusId` и повтор `note-created` по актуальному
статусу. В T024 выполнить US2.11: разрешённый новый статус и непредставимый
статус, оба без POST; при втором сохранить файл и журнал (SC-008).

- [X] T018 [US2] В `src/kanban/creation/boardJiraCreation.ts` заменить чтение пяти полей полным чтением в захваченном подключении. Использовать `pullContractInput` из `src/tools/mappingContract.ts`, сверить проект, тип, ключ, сервер, начальный статус и актуальность настроек. Под известным ключом взять `withIssueImport` один раз и передавать аренду до записи. Проверка: `unit tests/__tests__/kanban/{createServiceV2,relatedRoleSafety}.test.ts tests/__tests__/file_operations/importConcurrency.test.ts`.
- [X] T019 [US2] Расширить общую проекцию в `src/tools/mapObsidianJiraFields.ts` и её вызовы в `src/file_operations/getIssue.ts` и `src/kanban/creation/boardJiraCreation.ts`. Включить свойства, маркеры, роли и явно настроенные маппинги, а не весь встроенный каталог. Проверить отсутствующее свойство, маркер без дубля, родителя и его отсутствие, ссылки с базовым путём и недоступность защищённых ролей. Проверка: `unit tests/__tests__/file_operations/{boardImportMaterialization,relatedNoteProjection,relatedImports}.test.ts`.
- [X] T020 [US2] В `src/tools/mapObsidianJiraFields.ts` и `src/sync/relatedIssueResolver.ts` только для создания Jira на доске разделить ошибки отдельных конвертеров и зависимостей от общего сбоя контекста. Собрать имена проблемных полей, продолжить независимые цели без повторного запуска успешных функций, сохранить строгие вызовы остальных клиентов и лимиты. Проверка: `unit tests/__tests__/tools/relatedIssueResolver.test.ts tests/__tests__/file_operations/{relatedNoteProjection,relatedPostCreate}.test.ts`.
- [X] T021 [US2] В `src/kanban/creation/boardJiraCreation.ts`, `src/kanban/creation/createService.ts` и `src/kanban/creation/creationJournal.ts` сохранить частичный файл с проверкой владения и чтением результата, зафиксировать путь и ctime в `note-created`. Не завершать журнал, не публиковать полную квитанцию, не подтверждать непроверенную идентичность. Проверить потерю ответа POST, сбой журнала и занятую цель. Проверка: `unit tests/__tests__/kanban/{creationJournalV2,createServiceV2,noteJiraBinding}.test.ts`.
- [X] T022 [US2] В `src/kanban/creation/JiraCardForm.ts` и `src/kanban/creation/boardJiraCreation.ts` показать один `Notice` с именами полей без содержимого и доступное действие восстановления. Локализовать частичный результат, конфликт и подтверждение цели без проверенного ключа в `src/localization/source/ru/kanban.yaml` и `src/localization/source/en/kanban.yaml`. Проверка: `locales && check yarn build`.
- [X] T023 [US2] Реализовать явный повтор в `src/kanban/creation/createService.ts` и `src/kanban/creation/boardJiraCreation.ts`: читать задачу по журналу, сверять контекст, путь, ctime и конфликт ключей, проецировать текущий файл с новыми настройками, сравнить исходный текст в `vault.process`. Завершать через `src/kanban/creation/noteJiraBinding.ts` только после полной сверки, без второго POST или файла. Проверка: `unit tests/__tests__/kanban/{createServiceV2,creationJournalV2,noteJiraBinding}.test.ts`.
- [X] T024 [US2] Дополнить `tests/e2e/board/v2-jira-creation.mjs` проверками US2.2, 8–9 / SC-006–007. Сравнить общие поля с обычным импортом, отсутствующую цель — с контрольной копией по `specs/009-kanban-status-templates/research.md`. Проверить сбой между успешными полями, ошибку ключа, перезапуск, правку текста, подмену файла, конкурентную запись и успешный повтор с одной задачей и заметкой. Проверка: `native v2-jira-creation && native v2-issue-import && native ordinary-import`.

## Phase 5: Документация и итоговая приёмка

- [X] T025 Описать проверенное поведение в `docs/kanban_ru.md`, `docs/kanban_en.md` и `.opencode/skills/jira-sync/references/kanban.md`. Сверить примеры с интерфейсом и ограничениями восстановления. После последней UI-правки лично проверить свежие снимки настроек, выбора, ошибок и повтора в Obsidian: RU/EN, обе темы, обычная/узкая ширина, клавиатура, фокус, прокрутка и перекрытия. Проверка: `native v2-routing-editor && native v2-us3 && native v2-jira-creation && git diff --check` с матрицей из `specs/009-kanban-status-templates/quickstart.md`.
- [X] T026 Выполнить итоговые проверки `package.json` и `tests/e2e/run-isolated.sh` (сборка включает `tsc -noEmit`), сопоставить доказательства SC-001–008 с `specs/009-kanban-status-templates/spec.md`, записать результаты и ограничения в `specs/009-kanban-status-templates/tasks.md`. Проверка: `unit && check yarn lint && check yarn build && locales && check node --test tests/e2e/isolated-checkout.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs && check yarn audit && git diff --check`.

## Зависимости и параллельная работа

```text
T001 → T002 → (T003 ∥ T004) → T005 → T006 → T007 [приёмка]
  → T008 → T009 → T010 → T011 → T012 [US1]
  → (T013 ∥ T014) → T015 → T016 → T017
  → T018 → T019 → T020 → T021 → T022 → T023 → T024 [US2]
  → T025 → T026
```

- US1: T003 (подбор) и T004 (настройки) независимы. После показа согласовать
  в T009 валидацию редактора с ограничениями назначения из T008.
- US2: T013 (разбор Markdown) и T014 (разделение клиентов импорта) независимы.
  Переход от US1 к US2 задаёт порядок поставки, не зависимость логики создания от переноса.
- `[P]` обозначает независимость внутри пары. На каждом файле один автор;
  тесты и проверки одного native-профиля запускать последовательно.

## Стратегия и контрольная точка

Минимальный показ — T001–T007. После него завершить US1, затем проверить
сохранность шаблона до расширения маппингов и восстановления. Исправления,
затронувшие уже проверенный путь, требуют повторной проверки этого пути.

**2026-12-18:** T001–002: Node 22.23.4, Yarn 1.22.22, install и проверка
изоляции (3/3) — exit 0. Obsidian 1.15.1: `native v2-us3` 16/16 и
`native v2-us3,v2-routing-editor` 23/23, exit 0. Просмотрены исходные
перенос и настройки (`tmp/before.jpg`, `tmp/b3/e2e-report.json`).
Для вложенного дерева запускать через `OBSIDIAN_BIN=$PWD/tmp/host009`
с коротким TMPDIR для сокетов Electron. Переиспользовать уже свёрнутый
`routing` и путь одиночного действия в `V2BoardSurface`; изменить подбор,
подсказку и название раздела, не добавлять второй контейнер.

T003–006: до исправления 7 новых ожиданий не прошли. После исправления
`check bash -ec 'yarn compile_locale_once; yarn test tests/__tests__/kanban --maxWorkers=2'`
1179/1179, `locales`, `check yarn build`, `check yarn lint` (114 предупреждений)
— exit 0. На чистом дереве компилировать локали в той же изолированной копии, что и тесты.
Obsidian 1.15.1: `native v2-us3` 17/17 (`tmp/show1/e2e-report.json`),
`native v2-routing-editor` 7/7 (`tmp/editor1/e2e-report.json`), оба exit 0.
Добавление `In Progress` в колонку с `Review`, физический drag, один POST `to-2`,
после открытия статус совпадает в файле и loopback Jira, оба массива исключений
пусты. Просмотрены `tmp/preview-board.jpg`, `tmp/preview-dark.jpg`,
`tmp/preview-light.jpg` (RU/EN, 1440 и 520, раскрыто/свёрнуто). Взаимодействие
соответствует прототипу: привязка заметки сохранена, обычная карточка перемещается
локально. **T007 принят сопровождающим.** Согласована работа до установки в `r-vision`.

**2026-12-18, T008–T025.** Отчёты — `tmp/<серия>/<suite>/e2e-report.json`,
снимки рядом. Изолированный Obsidian 1.15.1 и loopback Jira, кроме указанной
отдельно проверки совместимости.

- SC-001/002/004: `final/v2-us3` 18/18, `final/v2-routing-editor` 8/8,
  `pass1/v2-transition-server` 5/5, `pass1/v2-transition-fields` 5/5,
  `pass1/v2-status-refresh` 12/12. Для 2/25 колонок и 50/100 имён — по одному
  GET задачи и переходов, без POST подсказок. Проверены отмена, устаревший выбор,
  приоритет исключений и расхождение результата с выбранным назначением.
- SC-003–005: `extended/v2-creation` 10/10, `extended/v2-issue-import` 27/27,
  `pass1/v2-note-actions` 7/7, `pass1/v2-folder-automation` 3/3,
  `final/ordinary-import` 5/5. Копирование трекеров без разбора отделено от
  очистки дубликата. `tmp/time12release/e2e-report.json`: 16/16 на Obsidian
  1.12.7 с Timekeep 1.16.0. На 1.15.1 Start/Stop прошёл, проверка наведения
  на предупреждение об обратном интервале дважды не дождалась нативной подсказки.
- SC-006–008: `extended/v2-jira-creation` 12/12. Частичный файл при ошибках ключа
  и второго преобразования без привязки, перезапуск, неподдерживаемый статус,
  подмена файла, конкурирующая запись, успешный повтор с новым статусом и одним POST за весь цикл.
  Проверен импорт по ключу из заполненного шаблона после переименования локальной
  карточки, перезапуска и перестроения кэша, отмена и подтверждение ручной
  привязки, обновление папки и новый файл по старому пути. `boardImportMaterialization.test.ts`
  сравнивает обычную проекцию и контрольную копию с добавленным свойством.
- Осмотрены `tmp/choices.jpg`, `tmp/routing.jpg`, `tmp/final-settings.jpg`, `tmp/inspect2.jpg`,
  `tmp/final-ui.jpg`, `tmp/extended-ui.jpg`: RU/EN, светлая и тёмная темы, 520 и обычная ширина,
  раскрытие исключений, выбор и фокус, отказ и повтор, прокрутка формы.
  Для независимых ошибок связанных полей использованы готовые снимки
  `prepareRelatedIssues`, общие лимиты и проверки контекста сохранены.

**T026.** `tmp/full3.log`: 1664/1664 в 138 файлах. `tmp/full2.log`: build
с проверкой TypeScript и валидация локалей; `tmp/full009.log`: Node 9/9.
`tmp/lint3.log`: 0 ошибок, 114 предупреждений. Frozen install, semver 7.8.6,
аудит: 0 уязвимостей в 306 пакетах. `git diff --check` чистый.

**Установка в r-vision, 2026-12-18.** `check:vault-layout` пройден, Obsidian закрыт.
Заменён только `.obsidian/plugins/jira-sync/main.js`, SHA-256 остальных 1038 файлов
совпали. Копия и перечни до/после: `~/.cache/obsidian-jira-sync/r-vision-009-lizdh2p0/`.
Хеши установленных файлов совпадают с проверенной сборкой:

- `main.js`: `617cd7d36286c3b3ceb4fe63bdeb2537b0e1b08eda5f0e47a8c880cf29891964`
- `manifest.json`: `6c9a37946aaa577167cc985291d68c6f09bd06019ee7aec96fa698782c015de6`
- `styles.css`: `0fcb4a4657cd40045b06a6c342e7975f2ec2ec004e4b64e306990385ee60ea52`

Сопровождающий проверил обновление в r-vision и принял результат, включая
ограничение подсказки Timekeep. Агент рабочую Jira не вызывал.

Перед Git: сохранить активные проверки эталонов и семи карточек иерархии,
убрать старое имя набора из генератора и его потребителей. Офлайн-превью
использует общий изолированный сборщик вместо неполной копии исходников.
Проверка очистки: 32/32 целевых теста, 9/9 Node, офлайн-превью 429 заметок,
Obsidian `tmp/cleanup/v2-preview-diagnostics/e2e-report.json` 6/6, lint без
ошибок. SHA-256 `main.js` совпал с установленным. Вне `specs/` бывшие пути
spike сохранены только в тесте отсутствия удалённых файлов и команд.
