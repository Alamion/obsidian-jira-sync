# Runtime contract: related mapping

**Status**: planned contract, schema/policy v1; не существующий API релиза 1.10.0.

## 1. Public expression surface

Opted-in From Jira:

```text
(issue, api_version, data_source, related) => value
related.all(alias?) -> JiraIssue[]
related.one(predicate?) -> JiraIssue | undefined
related.one(alias, predicate?) -> JiraIssue | undefined
```

`issue` — основная задача. `data_source` сохраняет прежний смысл frontmatter
либо body projection; новая информация в него не подмешивается. `related` доступен
только при валидном metadata schema v1; To Jira остаётся трёхаргументным.
Simple expressions и canonical arrows поддерживают одинаковый opt-in набор
имён через текущий normalizer; source не переписывается при load/save.

- `.all(alias)` возвращает все уникальные scoped issues подходящего source.
- Без alias `.all()` / `.one()` используют единственный настроенный source.
  Его внутреннее имя может быть любым; оно сохраняется для trace и старого кода.
  Несколько sources → sticky `ambiguous-source`, ноль → `source-unavailable`.
  Ни failed, ни пустые sources не исключаются ради неявного выбора другого.
  `.one(predicate)` эквивалентен `.one(undefined, predicate)`.
- `.one(alias)` требует 0 или 1 issue; 0 → `undefined`, 2+ → ambiguity failure.
- `.one(alias, predicate)` сначала проверяет полноту source, затем применяет
  predicate; 0 → `undefined`, 1 → issue, 2+ → ambiguity failure.
- Любое обращение к failed/unknown source фиксирует failure; перехват исключения
  в пользовательском JS не очищает его.
- Множественность `.one()` возвращает категорию `ambiguous-selection`, неизвестный
  alias — `unknown-alias`; `ambiguous-type` зарезервирован для неоднозначного
  Jira typeName/typeId при discovery. Runtime/guest/UI сохраняют эти категории.
- Возвращённая коллекция — detached operation data; изменение expression не
  меняет другие invocation или исходный Jira snapshot.
- Пустые связи/поле не равны HTTP failure. Нет неявного `first`, fallback,
  агрегирования или сетевого чтения в методах.
- Публичный `related.status()` с возможностью обойти source failure не вводится.
  Ошибки видны в host UI/report, но не используются как пустые данные.

Типичный flow, **не полный implementation**: взять `related.one(
candidate => candidate.fields.issuetype.name === "Task")`, прочитать
`customfield_12345`; при пустом значении извлечь URL из основной description.
Идентификатор поля, тип задачи и URL pattern принадлежат конкретному mapping,
не зашиты в плагин. Ссылка не открывается и её содержимое не загружается.

### Отсутствие результата

Expression решает, что вернуть при отсутствии ссылки в обоих местах.
Существующий `null/undefined` no-assignment контракт сохраняется: старое значение
не очищается автоматически. Если автор хочет явно очистить строковое поле,
он возвращает `""`; это должно быть показано в примере и preview.
Пустой массив результата остаётся массивом, не становится source failure.

## 2. Source preparation

1. Захватить mapping metadata/functions, account/context, target/template
   identity, original bytes и owner generation до дополнительных awaits.
2. Определить active mapping properties через текущие frontmatter/marker parsers
   и ownership policy; не fetch sources неиспользуемых mappings.
3. Если main response не доказан как полный scoped GET, получить его через
   `fetchIssue(..., context, ["*all"], beforeDispatch)`. Не считать main search
   или narrowed fields ответ доказательством отсутствия отношений.
4. Нормализовать только выбранные one-hop selectors; запросы всегда строятся
   по проверенному key через текущий scoped API. Не fetch `self`/browse URL.
5. Собрать источники с общей operation dedup, фиксированными budgets и существующим
   dispatch/current predicate. `parent`/subtasks не разворачивают иерархию дальше.
6. Дать evaluator plain ready/failed snapshot; не вычислять выражение ради fetch.
7. HTTP observations передать существующему runner независимо от consumed trace;
   Retry-After и auth halt не теряются при оборачивании в mapping error.

Collection completeness означает доступный набор, возвращённый Jira этому
аккаунту, не абсолютную видимость всех связей. Missing `issuelinks/subtasks` для
выбранного selector в доказанном полном ответе — incomplete-main; отсутствие
`parent` там допустимо. Malformed entries и несогласованная identity — failure.

Все источники одной alias должны быть готовы до `.all/.one`; частично успешная
коллекция не позволяет выбрать из неё удобную доступную задачу и забыть
непрочитанного кандидата. Разделить независимые виды отношений можно разными alias.

## 3. Bounds and lifecycle

| Объект                                                | Лимит                                 |
| ----------------------------------------------------- | ------------------------------------- |
| Sources одного record                                 | 4                                     |
| Unique candidate issues одной note operation          | 20                                    |
| Рассматриваемые relation records выбранных видов      | 100                                   |
| Additional physical issue GET на plugin instance      | 2 in-flight                           |
| Logical related preparation deadline, включая очередь | 20s                                   |
| Combined From Jira input                              | 2 MiB UTF-8 / 100000 nodes / depth 64 |

Primary full GET не входит в число 20 sources и уже подчинён существующему
основному caller; 20s относится к дополнительному preparation этапу.
Превышение лимита не усекает коллекцию: affected source получает failed state.
Если невозможно доказать полноту общего набора, все affected aliases unavailable;
неиспользованный failed alias не делает готовую независимую expression ошибочной.

Существующий session-auth retry допускается только через scoped API и current
predicate; новых автоматических retries resolver не вводит. Уже отправленный
requestUrl может продолжаться после logical timeout. Physical limiter удерживает
permit до settle; закрытие modal/операции не возвращает занятый HTTP permit.
Late responses не записывают заметки, не публикуют preview и не расширяют
контекст другой операции.

## 4. Evaluation and whole-note write

Opted-in note:

1. Подготовить все необходимые снимки и detached input.
2. Strict-project весь frontmatter и body без writes; ошибка любого необходимого
   mapping/consumed source отменяет подготовку этой заметки.
3. Проверить trace failure, budgets, projected identity и ownership.
4. Захватить существующий policy/write gate в принятом порядке; повторно проверить
   context/signature/exact file/ctime/current bytes и все caller guards.
5. Один `vault.process` заменяет только неизменившиеся original bytes на prepared
   projected bytes; выражения внутри commit callback не исполняются повторно.
6. Exact readback precedes receipt/baseline. При readback uncertainty не создавать
   ложную baseline и не откатывать пользовательский файл.

Для нового ordinary import сначала загрузить тот же template с прежней
missing-template fallback политикой, подготовить projected content и лишь затем
создавать файл. Strict board/folder materializer остаётся тем же владельцем create.
Если related preparation неуспешен, issue note не создаётся; уже созданный файл
после поздней внешней ошибки сохраняется как partial artifact.

Legacy notes без active related properties сохраняют текущую ordinary двухфазную
запись. Новый strict режим не становится неявным массовым переписыванием old sync.
Не обещается rollback уже завершённого filesystem или Jira mutation.

## 5. Refresh, baselines and narrow callers

- Full manual/background pull всегда проверяет зависимости заново.
- Changed-only full refresh dependent note не принимает shortcut
  `main.updated === baseline.updated`, а выполняет текущий full flow.
- Config/policy/signature входит в контракт; older baseline при включении feature
  не разрешает background overwrite. Нужен прежний explicit full pull или
  безопасный equal-projection bootstrap.
- Status-only refresh, move, recovery и board-creation role readback не пытаются
  вычислить arbitrary related mapping из partial issue.
- Если configured key/status/identity/move role ссылается на related-derived row,
  ранний capture guard сообщает read-only/unavailable **до** dispatch. В single-field
  mapper дополнительный защитный guard исключает silent legacy fallback.
- Все такие guards обязательны уже для первого native MVP: обычные команды
  status/update и board move/recovery/creation readback не должны оставаться
  незащищёнными до этапа расширения интеграций. Это включает
  `createUpdateIssue.ts:updateStatusFromFile`, где mutation сейчас предшествует
  вызову From Jira; guard должен стоять до mutation, не только в mapper.
- Explicit To Jira основной задачи сохраняет пользовательский converter; derived
  read не предоставляет адрес другого target. В первом примере To Jira = `null`.

Post-create ordinary command: для opted-in пути расширить существующий
`api/issues.ts:createJiraIssue` опциональным captured context; использовать уже
существующий `postScopedIssueCreation`, а не `baseRequest` mutation response,
который возвращает `null`. Scoped mutation capability проверяется до POST; при
недоступном transport нельзя fallback на другой аккаунт/transport.
GET readback использует тот же context. После состоявшегося создания ошибка
related enrichment не повторяет POST; key сохраняется и сообщается частичный
результат. Legacy create без feature не меняет свой контракт.

## 6. Failure and feedback contract

| Ситуация                                   | Результат                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| Подтверждённо нет подходящих задач         | ready empty; expression решает fallback                                  |
| Успешный GET, поле отсутствует             | expression решает fallback                                               |
| Более одной задачи при `.one`              | ambiguity; неизменная заметка                                            |
| 403/404/429/timeout необходимого источника | failed; неизменная заметка, не fallback                                  |
| Failed source не был запрошен expression   | независимый результат допустим; operational HTTP observation сохраняется |
| Source/config/account/generation устарел   | no write / no late UI publication                                        |
| Local drift/editor/journal blocks          | текущая background блокировка сохраняется                                |
| Future/corrupt related settings            | row unavailable, raw preserved, не legacy/builtin fallback               |

Manual UI использует один существующий Notice на ошибку/результат и ограниченную
причину, не raw body/exception message. Background — текущий report без per-note
toast. Persistent raw samples/trace не создаются. 401/403/429 читаемых зависимостей
учитываются существующим folder runner halt/cooldown; правило account pause не
обходится успешным результатом другого поля.
