# Research: related-issue mapping

**Date**: 2026-12-12. Репозиторный research выполнен напрямую в текущей сессии.
Это выбор дизайна по текущему коду, не протокол работающей реализации.

## R1 — reuse и реальные пробелы

**Evidence**: `src/tools/mapObsidianJiraFields.ts` вызывает From Jira синхронно;
ordinary запись использует отдельные frontmatter/body phases.
`src/file_operations/getIssue.ts` обычную новую заметку создаёт до mapping,
а `materializeImportedIssue` сначала вычисляет результат. `pullService.ts`
делает strict projection с существующими background guards.

**Decision**: асинхронная подготовка снимка до проекции, синхронное вычисление
и atomic prepared commit для opted-in заметок. Для ordinary new import сначала
прочитать/подготовить template и вычислить результат, затем создавать заметку.
Общий materializer и projector расширяются, не дублируются в вызывающих adapters.

До первого native baseline нужен проверяемый sanitized execution stage:
расширить существующий `tests/e2e/run-isolated.sh` режимом `--check` и pre-copy
exclusions для `tests/test-config.local.json`, `.env`/private config файлов;
child environment — explicit allowlist consumed runner options, не широкое
наследование `E2E_*`/`JIRA_*` или credentials. `RUN_INTEGRATION_TESTS=false`
принудительно; функциональные проверки механизма используют только вымышленные
sentinels в synthetic tree/environment. Node contract
`tests/e2e/isolated-checkout.test.mjs` должен закрыть и native, и --check paths,
preserved arguments/stdin/stdout/exit codes, cleanup и unchanged source.

**Rationale**: ошибка источника не должна оставлять частично обновлённый frontmatter
или созданную пустую заметку. После уже состоявшегося create/write и внешней
ошибки сохранять файл, не выполнять rollback/delete.

**Alternatives considered**: `await` внутри текущего mapper нарушает синхронных
callers; catch после ordinary первой фазы слишком поздний; rollback разрушителен;
массовая переделка legacy ordinary sync вне feature не нужна.

## R2 — публичный аргумент и контекст ошибок

**Decision**: From Jira с metadata schema v1 получает
`(issue, api_version, data_source, related)`. Существующие три аргумента, их смысл
и To Jira не меняются. `related.all(alias?)` возвращает коллекцию, `related.one(alias,
predicate?)` / `related.one(predicate?)` возвращает единственную задачу или `undefined` и сообщает
неоднозначность при более чем одном совпадении. Predicate — обычная синхронная
функция выражения, не сериализованный host callback.
По принятому уточнению review при одном source имя опускается; при нескольких
вызов без имени даёт sticky `ambiguous-source`, без неявного первого source.

Accessor строится из plain snapshot **внутри** соответствующего runtime, без сети.
При обращении к ошибочному source фиксируется sticky consumed-failure и бросается
типизированная ошибка. Даже `try/catch` выражения не превращает такое обращение
в успешный результат: caller проверяет latch до публикации/записи.

**Rationale**: необходимо различать пустую коллекцию и сбой; при этом сбой
источника, к которому выражение вообще не обращалось, не блокирует результат.
Не анализируем произвольный JS, чтобы угадать семантику `filter`/приоритетов.
`.all` — явная работа со всей коллекцией; `.one` — удобный безопасный выбор,
не автоматическое «первый найденный».

**Alternatives considered**: обычный `related[alias] = []` при ошибке опасен;
ошибка до выполнения выражения нарушает необязательность источников FR-012;
network getter и повторное исполнение выражения после suspend небезопасны для
trusted JS с побочными эффектами. Асинхронный новый язык не требуется.

## R3 — preload без исполнения выражения

**Decision**: resolver читает только явно объявленные sources активных mappings,
чьи целевые поля реально присутствуют во frontmatter/маркерах и не защищены
ownership. Источники с одинаковым key/context читаются один раз на операцию.
Полученные данные не переживают операцию; между разными заметками нет общей
TTL-копии, иначе ручное полное обновление могло бы вернуть старое ТЗ.

Preload source failures хранит в snapshot; accessors определяют, потребовались
ли эти данные. Авторизированный сетевой этап не исполняет выражение, не
высчитывает «достигнутые ветки» заранее. Это осознанное отклонение от пожелания
SHOULD избегать любого ненужного чтения: в opted-in записи часть объявленных
источников может оказаться неиспользованной. Неиспользуемые mappings не читаются
вообще; дальнейшая lazy network оптимизация не входит в первый выпуск.

**Rationale**: сохраняет синхронные expressions и отсутствие повторных исполнений.
Операционные 401/403/429 наблюдаются внешним runner даже для неиспользованного
источника; это не принуждает mapping принять fallback и не скрывает cooldown.

**Alternatives considered**: AST-анализ зависимостей неполон; прогон в host ради
discovery исполняет пользовательский код; permanent graph cache требует отдельной
инвалидации и противоречит ожидаемой свежести полных обновлений.

## R4 — источники, порядок и полнота

**Decision**: один source имеет alias и ровно один selector: link с точным
`type.name` и `direction`, parent либо subtasks. Имена типов используются вместо
постоянного global type ID: mappings глобальные, а ID типов привязаны к серверу.
Если одинаковому имени в одном ответе соответствуют разные type IDs — ошибка
неоднозначности, не объединение разных типов.

Кандидаты извлекаются из `fields.issuelinks` / `parent` / `subtasks`. Внутри
link объекта `inwardIssue` означает inward, `outwardIssue` — outward относительно
основной задачи. Самоссылки исключаются, обход найденных источников запрещён.
Дедуп — по captured scope и подтверждённой canonical identity; сохраняются все
совпавшие relation descriptors. Порядок коллекции — стабильный лексикографический
key, затем REST id; это не смысловой приоритет.

Основная задача для opted-in чтения должна быть получена проверенным scoped GET
с `fields=*all`; narrowed/batch input сам по себе не доказывает пустоту связей.
Существующий `fetchIssue` сохраняет WeakMap provenance; его объект не подменять
spread/clone до проверки. Источники также читаются полным scoped GET, не из
обрезанного embedded issue в списке связей. URL из response не используется
для сетевого перехода; key валидируется текущим `scopedIssuePath`/identity guard.

Пустые массивы — подтверждённое отсутствие видимых links/subtasks. Отсутствующий
`parent` в полном ответе допускается как «нет parent»; отсутствующие или
некорректные `issuelinks`/`subtasks` для выбранного selector — incomplete source,
не `[]`. 404 означает missing **или** permission и никогда не запускает fallback.
Гарантии ограничены видимостью Jira выбранного аккаунта: плагин не может доказать
отсутствие скрытой сервером связи.

**Rationale**: не путать отсутствие данных в partial response с реальным отсутствием.
Текущая `JiraIssue.fields` индексная сигнатура не является валидацией связей.
Fake Jira пока не моделирует `issuelinks`/`subtasks`: матрицу надо добавить,
не выдавать нынешние fixtures за подтверждение нового контракта.

**Alternatives considered**: новый JQL граф-поиск и `/issueLinkType` crawler не нужны;
автодетект назначения источника по названию связи неправомерен; first-by-response нестабилен.

## R5 — лимиты и отмена

**Decision**: policy `related-read-v1`: 4 sources/record, 20 distinct related
issues и 100 relation records на одну заметку, 2 in-flight дополнительных GET
на plugin instance, логический дедлайн 20s от начала related preparation.
Лимит 20/100 относится к объединению реально используемых metadata по заметке,
а не умножается на число полей. Конфигурационный limit failure сохраняется
как недоступность соответствующего набора, не частичная success-коллекция.

Combined input bound для каждой opted-in evaluation: 2 MiB UTF-8, depth 64,
100000 nodes, собственные plain data без getters/toJSON/prototype surprises.
Одинаковые budgets в production и preview; source/output/stack/guest memory limits
preview из `preview/policy.ts` не увеличиваются.

**Rationale**: bounded интерактивная операция, shared worst-case data budget с
preview. Большие payloads дают явную ошибку, а не уменьшенную коллекцию.

**Transport caveat**: текущий Obsidian `requestUrl` не предоставляет используемого
проектом AbortSignal. Логический timeout прекращает ожидание/публикацию, новые
dispatch/auth retries запрещены текущим predicate; уже посланный HTTP может
закончиться позже. Два физических permit остаются заняты до settle запроса,
даже после истечения ожидания. Лимитер привязан к plugin lifecycle, не обнуляется
от закрытия modal. Нельзя освобождать permit по Promise.race и накапливать висящие
физические запросы. Unload закрывает поколение; late callbacks не меняют UI/files.
Это не обещание жёсткого сетевого timeout или wire-size memory bound.

**Alternatives considered**: новый Node/browser transport увеличивает scope и
нарушает mobile reuse; бесконечные retries и снятие permit на timeout небезопасны.

## R6 — legacy identity и settings

**Evidence**: `scripts/builtin-mapping-provenance.mjs` хэширует весь
`src/default/obsidianJiraFieldsMapping.ts` и оба Markdown/ADF helper файла.
`transform_string_to_functions_mappings` сейчас destructure-переносит только
известные поля; optional related metadata иначе потеряются на reload.

**Decision**: новые type extensions расположить в
`src/interfaces/relatedIssueMapping.ts`, не редактировать builtin source для новой
арности. `FROM_JIRA_PARAMS` оставить legacy; opt-in parameter list формировать
в `mappingSource.ts` из legacy + `related` только при schema v1.
Расширить compiler/validator/guest одним opt-in mode, включая вызов wrapper:
его скрытый `context` не должен случайно стать четвёртым публичным аргументом.

При отсутствии metadata compiled identity и массивы persisted signatures остаются
байт-в-байт прежними. При наличии metadata `mappingContract.ts` условно добавляет
каноническую конфигурацию и `related-read-v1`, в relevant mapping/pull signatures.
Не вводить новый global salt и не переставлять legacy элементы.

Save/rename/remove/load сохраняют raw unknown row metadata. Невалидный/future
related payload не становится выключенной функцией или default mapping:
запись остаётся opaque/unavailable, исполнять legacy expression с потерянной
зависимостью запрещено. Settings snapshot включает runtime metadata, чтобы
обнаруживать изменение после открытия modal.

**Alternatives considered**: глобальная замена `FROM_JIRA_PARAMS` меняет legacy
normalization и builtin digest; source `toString()` не является identity;
автоматическое переписывание сохранённых выражений не разрешено.

## R7 — baselines, narrow updates и post-create

**Decision**: opted-in mappings не используют shortcut по одному `issue.updated`.
`statusRefresh.ts` при changed-only для затронутой заметки делает существующий
full pull; preview результата помечает requiresRefresh, не unchangedInJira.
Baseline хранит локальное readback/контракт как раньше, но не доказывает свежесть
зависимостей; отдельного persisted graph/dependency cursor не добавляется.

Короткие status/move/recovery чтения не получают related snapshot.
Related-derived property не может стать status/key/identity role или Jira move
target: явный ранний read-only guard до dispatch, плюс защитный guard в
`mapSingleJiraToLocal`. Не скрывать такое несоответствие fallback на global context.
To Jira пользовательского record остаётся явным и может возвращать `null`.
Защита всех short-callers входит уже в MVP T014: ordinary
`updateStatusFromFile` не проходит через kanban capture и сейчас мутирует Jira
до вызова mapper. Поздний T046 — только regression после расширения интеграций.

Обнаруженный legacy `createUpdateIssue.ts:createIssueFromFile` после POST вызывает
unscoped GET/update. Для opted-in post-create readback захватить context до POST,
передать через существующий API, проверить identity, подготовить related pull.
При сбое уже созданной Jira-задачи не повторять POST и не скрывать её key:
показать «создано, локальное обогащение не завершено», сохранить имеющиеся данные.
Это узкое закрытие caller gap, не переписывание всей legacy мутационной подсистемы.

**Alternatives considered**: пропуск зависимых заметок навсегда безопасен, но
малополезен; persistent reverse graph избыточен; получение related данных после
Jira mutation для вычисления разрешения move слишком позднее.

## R8 — UI, preview и происхождение

**Decision**: максимум 4 source rows внутри существующего authoring modal,
native Setting/Text/Dropdown/Button и текущие tokens. Получение related примера —
отдельное явное действие; автоматический preview остаётся 450ms и работает только
с текущим snapshot. Смена connection/key/source config/issue JSON инвалидирует
related state, обе main/temporary From Jira previews и trace; To Jira не получает
сеть или новый аргумент.

Plain snapshot переносится через `prepare.ts`; accessor создаётся внутри guest
из одного authored pure source. Completion индексирует plain issue collections,
не вызывает `.all/.one` и не исполняет выражения; статические сигнатуры методов
добавляются к текущему CM6 completion, без нового suggestion engine.
Существующий JsonInspector переиспользуется для просмотра related snapshot.

Trace честно различает просмотренную коллекцию/кандидатов и единственный выбор
через `.one`. Для произвольного `.all(...).filter(...)` нет обещания точного
field-level taint tracking: показывается набор рассмотренных задач, не выдуманный
«единственный автор результата». Trace не сохраняется автоматически в заметке.

**Alternatives considered**: отдельный редактор/inspector, persistent raw samples
и сетевой accessor в Worker дублируют владельцев и нарушают privacy/isolation.

Native suite discovery уже существует в `tests/e2e/cdp-board.mjs:boardSuites()`:
имя `v2-related-mapping.mjs` обнаруживается по шаблону файла. Не добавлять
конкурирующую shell-регистрацию; отдельно проверить discovered suite list.

## Research outcome

Продуктовые решения уточнены; технические решения выбраны в этом документе.
Проверка budgets, accessor parity и native сценария — первые acceptance gates
реализации, не нерешённые вопросы планирования. Реальные Jira Cloud/DC и физические
устройства требуют отдельных доказательств и соответствующего разрешения; fixtures
этого не подтверждают. Новых subagents, live-сетевых проб и implementation edits
для research не выполнялось.
