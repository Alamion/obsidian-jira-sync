# Related-issue mapping — specify discovery

## Основание и граница

2026-12-11: поручение — `/speckit-specify`, без clarify, плана, feature code,
коммита или remote writes. Ветка `feat/related-issue-mapping`; отдельная старая
спека не найдена. Существующая пользовательская правка
`specs/001-kanban-board/spec.md` сохранена.

Исходная потребность: `specs/001-kanban-board/spec.md`, Assumptions —
«taking a value from a related issue when the current one lacks it».
`specs/001-kanban-board/interaction-review-20261124.md` также отделяет related-issue
field fetching от Kanban. Дальнейшие возможности не следует выводить из одного
этого упоминания как уже согласованные.

## Reuse decision

- `src/tools/mappingContract.ts`: текущий состав mappings и их persisted
  fingerprints; будущая зависимость от связанных данных должна учитываться
  согласованно, а не только в одном вызывающем месте.
- `src/tools/mapObsidianJiraFields.ts`: существующие преобразования, проекция
  frontmatter/body и guarded writer. Общая функция mapping сейчас синхронна;
  нельзя предполагать готовую поддержку ожидания связанных чтений в выражении.
- `src/api/issues.ts`, `src/api/base.ts`, `src/api/auth.ts`: текущие запросы и
  captured scope; нельзя переключать активный аккаунт ради поиска источника.
- `src/sync/pullService.ts`, `src/file_operations/getIssue.ts`: существующие
  полные обновления и импорт. Зависимое значение должно работать через эти owners,
  а не отдельный фоновый updater.
- `src/settings/mappings/MappingAuthoringModal.ts`,
  `src/settings/mappings/sampleController.ts`,
  `src/settings/mappings/preview/`: существующие редактор, получение примера и
  изолированный preview. Повторно использовать их; не давать пробному выражению
  скрытый сетевой доступ и не создавать параллельный редактор.
- `src/tools/sectionTools.ts`: существующий синтаксис маркеров; заменять его
  ради связанных значений не требуется.

Это карта кандидатов для последующей проверки при планировании, не утверждённая
архитектура. Нынешний runtime не объявляется реализацией новой функции.

## Spec Kit

- `specify preset resolve spec-template` разрешил core-шаблон
  `.specify/templates/spec-template.md`; использован его порядок секций.
- Нумерация `.specify/init-options.json` — sequential; следующий каталог — 007.
- `.specify/memory/constitution.md` содержит незаполненный шаблон, не принятые
  дополнительные принципы проекта. Действуют `AGENTS.md` и текущие project skills.
- `.specify/extensions.yml` отсутствует: before/after hooks не зарегистрированы.

## Checkpoint

Промежуточный checkpoint (2026-12-14): T001–T037 завершены.
Первый сценарий явно принят; разрешённый US2 блок расширил общий one-hop resolver
на parent/subtasks/inward/multiple sources. До четырёх источников настраиваются
в existing modal; completions, один JsonInspector и temporary From Jira rows
используют тот же snapshot/revisions. Ручной JSON ограничен plain-input budget и
точным набором configured aliases, ошибки не оставляют stale viewer/results.
Сохранены unnamed single-source calls, старые имена и код, guards и budgets.

Финальные проверки: 135 unit files / 1627 tests; lint/build/typecheck/locales и
offline Node contracts passed. EN/RU native 56/56 каждый на Obsidian 1.15.1 /
Electron 43.8.9; источники, completion clipping, error и expanded JSON captures
после последней UI-правки лично осмотрены. Scenario Save/restart/import даёт
`Parent value | 8 | Outgoing | Incoming` в frontmatter/body, без source notes,
рекурсии и Jira mutations. Evidence: [evidence.md](evidence.md);
ручной offline review: [quickstart.md](quickstart.md#us2-ручное-ревью-без-jira).
Чистые desktop regressions: authoring/inspector/drafts 133/133, standalone
preview 32/32. Exact-tested runtime установлен в закрытый `dev`, изменён только
plugin `main.js`; остальные vault-file hashes сохранены (307 файлов всего), receipt —
`tmp/related-us2-dev-deployment-20261214.json`.

2026-12-15: сопровождающий явно принял US2 и разрешил T038–T052.
Reuse US3: `src/sync/pullService.ts` delegates bootstrap to the existing strict
writer in `src/tools/mapObsidianJiraFields.ts`; `src/kanban/statusRefresh.ts`
checks active dependencies before incremental search. Reuse `prepareRelatedNote`
in the shared leased materializer, scoped creation transport for opted-in create,
and `src/automation/folderRefresh.ts` for account pause/cooldown observations.
US3/T052: полный сценарий прошёл на изолированной Jira в Obsidian EN/RU,
см. `specs/007-related-issue-mapping/evidence.md`.
2026-12-15: US3 предварительно принята, `dev` обновлён после закрытия приложения.
Разрешены T053–T060. Reuse: расширить существующие offline Node steps в
`.github/workflows/{check,release}.yml` и guarded CDP flow в
`tests/e2e/cdp-android-mapping.mjs`; убрать вывод данных у владельцев mapping
и импорта, сохранить текущий `Notice` и локализованную причину `mapping-failed`.
T053–T056 и T059 закрыты. Сборка `0b516723…` проверена на desktop и установлена
в `dev`. T057: на Android 16/WebView 159 пройдено 16 проверок недоступного
предпросмотра и редактора, сопровождающий подтвердил удобство касаний. T057 закрыта.
Отдельная проверка `buildMappingPreviewWorker` + `preparePreviewRun` прошла 10/10
на WebView 159.0.8154.58. После T057 сопровождающий отдельно разрешил расширить
`approvedPreviewTarget` в `src/settings/mappings/preview/client.ts` только для
этой версии и проверить `MappingAuthoringModal` через `tests/e2e/cdp-android-mapping.mjs`.
Сборка `6bb804ba…` установлена в `JiraSync-Related-007`: 50/50 проверок
автопредпросмотра на прежнем Worker с проверкой инициализации гостя.
На горизонтальных ADB-снимках системная клавиатура перекрывает часть подсказок.
Коррекция по просьбе сопровождающего: расширить существующий short-window
вариант `src/styles/kanban/dialogs.css` только для `.jira-mapping-authoring`,
использовать `src/styles/mapping-editor.css` для отступов направления и CM.
Сохранить раскрытие активного направления в `MappingAuthoringModal.ts`,
нативное позиционирование подсказок и размеры кнопок. Проверено на телефоне
с открытой клавиатурой: первая двухстрочная подсказка видна в обеих темах,
CSS `0fcb4a46…` установлен в тестовый vault. Сопровождающий подтвердил,
что подсказка полностью помещается, и принял горизонтальную вёрстку.
Итог: T060 закрыта после явного принятия ограничения T058. Obsidian 1.10.1
не проверен. На финальной сборке пройдены 328/328 desktop-проверок,
см. [итоговую сводку](evidence.md#final-acceptance). Открытых задач этапа нет.
Commit/push не выполнялись.

Фактические reuse уточнения: `src/main.ts` уже вызывает общий compiler; resolver
регистрирует `plugin.register` cleanup при инициализации в `src/main.ts`. `scripts/mapping-preview-build.mjs`
уже включает accessor через существующий helpers/metafile graph. Move/recovery
защищены общими capture/validation entry points, без дублирования guards в
`moveService.ts`/`pendingSyncStore.ts`. Plain-input copier вынесен из existing
preview boundary в `src/tools/mappingInput.ts`, чтобы runtime и preview не имели
расходящихся лимитов/проверок getters.

Файл authored builtins и оба его converter-owner остались byte-for-byte HEAD:
production provenance учитывает даже type-only edits. Metadata type augmentation
вынесена в `src/interfaces/relatedIssueMapping.ts`; старый callable type не менялся.
Это подтверждено `git diff --exit-code` трёх provenance-input файлов, build и
builtin/compatibility contracts. Ни algorithm/salt, ни authored builtin source
ради related feature не менялись.

Финальная load-safety regression: синтаксически неверный persisted opt-in record
также сохраняется как blocked callable с authored fingerprint, а не исчезает
из runtime mapping и не открывает builtin fallback. После исправления повторены
полный unit suite и production build; UI и valid-record execution не менялись.

Предыдущие specify/plan/analyze checkpoints ниже — история, не текущий статус.

2026-12-12: specify и последующий запрошенный clarify завершены; отвечены четыре
вопроса. Поддерживаются обычные связи, непосредственный родитель и подзадачи,
один переход. Mapping получает коллекцию и явно выбирает/объединяет значения;
возможность не ограничена fallback. Первый сценарий приёмки — ссылка на полное
ТЗ из поля связанной задачи с fallback на описание основной. Ошибка чтения необходимого
источника не разрешает fallback: заметка сохраняется, обновление незавершённое.

Обновлены Clarifications, User Scenarios & Testing, Requirements, Key Entities,
Success Criteria и Assumptions. Checklist повторно проверен: 13/16 → 16/16;
изменены только три маркера, без регрессий. На стадии clarify Notes были сохранены
буквально по её правилу; в последующей разрешённой remediation истории добавлена
явная пометка исходного checkpoint и актуальный итог. Актуальные ответы — в spec.

Последующее поручение на `/speckit-plan` выполнено 2026-12-12: созданы
`plan.md`, `research.md`, `data-model.md`, `contracts/{runtime,authoring}.md` и
`quickstart.md`. Выбраны versioned per-record sources, opt-in четвёртый аргумент
`related`, `.all/.one`, bounded prefetch с access-time failure latch, whole-note
prepared commit, conditional signatures и dependent full refresh.

Первый рабочий сценарий и обязательная точка ревью сопровождающим — этап A плана.
На стадии plan runtime/UI не менялись, кодовые/native/live проверки не запускались.
Пользовательская правка старой спеки не менялась.

Проверки design artifacts: шесть основных файлов, локальные ссылки и fenced
blocks, отсутствие незаполненных решений, существование 24 owner/test entry paths,
coverage FR-001–FR-018; targeted Prettier и whitespace diff. Это проверка
документов, не runtime acceptance.

2026-12-12: по принятию plan сгенерирован `tasks.md` — 60 открытых задач:
Setup 2, Foundation 5, US1 17, US2 13, US3 15, финальные gates 8.
Точка обязательного ревью первого native сценария — T024; расширение источников
начинается только после принятия. В 15 задачах отмечены независимые file sets
для возможной параллельной работы, без отдельного разрешения на delegation.
В summary плана устранена несогласованная единица лимита: 4 sources на record,
20 issues / 100 relation records на note operation, как уже было в research/contracts.

Каждая задача содержит пути и команды проверки; dependency graph, story acceptance,
requirement coverage и полный финальный check set записаны в tasks. На стадии
генерации задачи не исполнялись, feature code/native runtime не менялись.
Следующий шаг — `/speckit-analyze`, затем явно разрешённая реализация до T024.
Commit/push/live Jira не выполнялись.

## Remediation перед повторным analyze

2026-12-12: пользователь разрешил исправить шесть замечаний первого read-only
анализа и повторить его. Изменены только feature documents:

- I1: обязательные guards всех short-callers и MVP early-guards tests перенесены
  в T014 до нового editor и T024; T039/T046 теперь расширяют/проверяют их повторно.
- C1: T001 получает проверяемое расширение existing isolated runner до первого
  baseline: pre-archive private-config exclusion, child-env allowlist/live-off,
  --check для non-native checks и synthetic isolation contract. Пока это задача,
  не существующий флаг; application/native tests сейчас не запускались.
- I2: FR-007/SC-005 различают related reader с нулём mutations и отдельно явно
  вызванную существующую команду создания основной задачи с одним POST.
- U1: определены ambiguous-selection/unknown-alias отдельно от ambiguous-type,
  единые runtime/guest/UI codes и preview related-error envelope.
- I3: Notes checklist помечают исторический specify checkpoint, затем актуальные
  закрытые решения/16 качественных пунктов, без claims готовности реализации.
- I4: новая native suite использует существующий boardSuites auto-discovery;
  в shell runner не проектируется второй registry.

Число задач и review point сохранены: 60 открытых задач, остановка T024.
Scanner install/preflight объединены в одном --check invocation, чтобы
ephemeral cleanup не удалил toolchain перед preflight. Feature code, runner,
CI workflows и рабочие vaults на стадии remediation не изменялись.
Замечания считаются закрытыми только после повторного read-only analyze;
его итог сообщается в разговоре, не записывается внутри read-only команды.
