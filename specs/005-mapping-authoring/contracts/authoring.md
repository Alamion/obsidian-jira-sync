# Contract: authoring, inspector и preview

Design contract для FR-001–020. Модель состояний — [data-model.md](../data-model.md).
Все названия новых интерфейсов проектные, не существующие exports.
Последний review уточнил UX: компактный settings inventory, один record на modal,
отдельное явное Save и подтверждаемое удаление. Suggestions/preview автоматически
debounced; это заменяет прежнюю обязательную кнопку Test. Решение:
[review refinements](../review-refinements.md).
Inventory показывает отдельно подписанные bounded excerpts обоих направлений;
нормализация whitespace разрешена только для отображения, не для сохранения.
Completion keyboard: Tab accepts/retains focus/reopens next-level children,
без повторного предложения принятого пути; leaf завершает цепочку.
Enter accepts/blurs; без
успешного completion Enter остаётся обычным multiline edit. Selection palette
берётся из темы хоста, включая dark.
Remove/Discard confirmations используют единый native-title/body вариант,
длинные кнопки остаются внутри narrow dialog.

## 1. Ownership и lifecycle

- `JiraSettingTab` / Field mappings entry открывают один authoring session.
- В настройках остаётся компактный inventory с add/edit/remove. Native Modal
  объединяет оба направления выбранной записи, inputs и соседние results.
  Sample/controller общий с FetchIssue и всеми модалками сеанса, без зависимости от
  конкретного input DOM. Существующие filename/rename/fields/expand controls
  остаются в своих владельцах, rename не вызывается authoring.
- Collapse не означает закрытие формы или Save. Close/Escape/backdrop/mobile
  back при dirty вызывают Discard / Continue; Continue оставляет editor.
  Save error оставляет dialog и правки, Notice сообщает временный исход.
- Forced plugin unload отменяет operations, уничтожает worker, CM view и
  popup handlers; не сохраняет draft как действующие настройки.
  Проверяемая граница сохранения — queued operation до dispatch `saveData`:
  disposed intent не должен пройти serialized callback. Уже переданную хосту
  файловую запись после явного Save нельзя обещать отменить или откатить;
  закрытый UI не должен публиковать поздний success.
- UI owner через Obsidian Component/registerDomEvent/registerEvent.
  Не использовать глобальные document/window вместо ownerDocument/activeWindow
  там, где есть popout; capability-проверку не смешивать с state ownership.

## 2. Получение sample

`loadSample(key, capturedContext, fields, expand, generation)`:

1. Validate key и context без изменения глобального аккаунта.
2. Снять immutable intent; вызвать существующий fetchIssue scoped GET,
   передать beforeDispatch guard для login/retry/actual dispatch.
3. До публикации проверить generation, lifecycle, identity и source config.
4. Показать issue key / connection label / fetched time / stale reason;
   не показывать credentials и не логировать raw issue.

Ошибки не стирают draft. Старый sample можно оставить только явно stale;
нельзя использовать его для нового подключения как ready. Cancel read
best-effort; даже если transport уже отправлен, поздняя публикация запрещена.
Debounced preview не инициирует GET сам; GET планируется изменением key/connection
или явным обновлением sample. Input selection сохраняется и до успешного GET.

## 3. Suggestions и inputs

- `getCompletions(root, prefix, sourceRevision)` не вызывает evaluator,
  JS getter, template engine или network.
- Completion only own JSON keys, syntax-safe insertion для специальных имён
  и numeric indices; отсутствие поля не validation error.
- Template supplies `frontmatter` и `body` marker discovery; не создаёт
  параметр note в сохранённых expressions.
- `toJira`: manual typed JSON value (строка задаётся строкой JSON), отдельное
  состояние отсутствующего значения; либо selected note field read-only.
  Источник и полученное значение видимы рядом с preview; выбор не означает отправку.
  Note field сохраняет исходный frontmatter type: строка `"123"` не превращается
  в number, а строковый JSON не превращается в object. JSON parsing относится
  только к явно выбранному manual JSON mode.
- `fromJira`: issue + API version выбранного подключения + видимый JSON object
  data_source (default `{}`, пользователь явно изменяет/засевает его).
- Note reader читает один snapshot через Vault API, YAML + sectionTools;
  не вызывает processFrontMatter/updateJiraToLocal/localToJiraFields writers.
  Переходы loading/ready/invalid/stale/empty уведомляют preview consumers, включая
  завершение чтения после debounce. Общий data_source инвалидирует оба направления.
- Не смешивать «выражение успешно вернуло value» с подтверждением записи
  поддерживаемого поля Jira или полной simulation sync.

## 4. Selected record → explicit Save

`saveMappingRecord(expectedSnapshot, originalName, record)`:

1. Single-flight; не менять input под выполняющимся Save.
2. Проверить имена/duplicates/jiraFieldName/direction shapes; сохранить
   исходные expression strings. Pure Acorn syntax/normalization, **не**
   validateFunctionStringBrowser и не тестовое выполнение.
3. Скомпилировать доверенные production callables существующим механизмом
   без extra runtime-validation execution; не исполнять body или simple
   expression ради сохранения. Syntax-only failure — row error.
4. Вызвать единственный `getPropertyOwnership(plugin).applyMappings`;
   ожидаемый snapshot сравнить внутри policy/settings serialized commit,
   повторно проверить registry/ownership и актуальность intent.
5. Через `plugin.saveSettings(update)` изменить только выбранную запись в
   fieldMapping; сохранить порядок соседних записей, неизвестные settings,
   row metadata и recovery payloads. Rename сохраняет позицию записи.
6. После успешного save обновить draft base, показать Notice.
   При отказе сохранить draft, дать повторить/Discard; не публиковать ложный success.

Existing API расширять совместимо, caller без expected token сохраняет
прежнее поведение; новый UI обязан передавать token. Не менять lease/locks
в sync и не захватывать тот же non-reentrant owner рекурсивно.
Внешний change fieldMapping, enableValidation или ownership во время Save —
conflict, а не silent overwrite. Изменение unrelated settings — не конфликт,
но должно сохраняться за счёт patch commit.

Init/hide/open/add-to-form/default/copy не сохраняют настройки. Удаление
выбранной записи — отдельный подтверждаемый guarded commit со snapshot.
Builtin copy includes both direction strings и jiraFieldName, сохраняет
authored provenance; collision → rename либо explicitly confirmed replacement
только в draft. Discard не «сохраняет старый snapshot назад».

## 5. Preview protocol и threat boundary

Host → trusted worker adapter → QuickJS guest → bounded tagged response.

Request содержит:
`requestId, sessionId, generation, expressionRevision, sourceRevision,
direction, normalizedSource, apiVersion, issue/data_source|value,
policyRevision, helperRevision`.
Response содержит те же correlation tokens, terminal status, bounded output
либо diagnostic code, elapsed time. Только совпавший current intent
публикуется как fresh; неизвестные/duplicate responses игнорируются.

**Разрешено guest**: plain input copies, JS builtins внутри guest,
те же четыре Markdown/ADF conversions из bundled source.
**Не разрешено**: App/plugin, Vault, Node, DOM, host functions/prototypes,
credentials, network, arbitrary module loading, filesystem, console logging.
Guest `Function`/constructor не должен получать host Function.

Worker не получает plugin references или credentials. Его trusted code
не выполняет untrusted source через native eval/Function; source передаётся
engine API. Helpers и serialization исполняются внутри тех же guest budgets.
Нельзя обойти deadline, вызвав неконтролируемый regex/recursive helper в host.

**Лимиты** — централизованная policy из plan; вход/source проверить до transfer.
Неограниченный host `dump` результата запрещён. Serializer в guest обязан
учитывать nodes/depth/bytes/cycles/accessors и общий execution deadline;
getter/proxy effects допускаются только внутри guest и бюджета.
После terminal response уничтожить per-run context/handles; при watchdog —
terminate worker. Повторный запуск — только по новому изменению inputs/context,
не бесконечный автоматический retry. Debounce 450 ms, по каждому edit немедленно
отменить прежний execution и отклонять его late response. Не отменять cold-init
из-за обычного ввода: дождаться его результата, затем проверить последнее input.
Engine init budget отделён от execution: загрузка не должна ошибочно
маркироваться expression timeout. Никаких внешних downloads на runtime.

**Terminal outcomes**:

| Outcome                  | UI                                                            |
| ------------------------ | ------------------------------------------------------------- |
| success                  | tagged result, источник, tested expression revision           |
| expression-error         | понятная bounded ошибка рядом, no secret host stack           |
| timeout / memory-limit   | причина, предложение упростить; editor responsive             |
| output-limit             | явный предел, не успешный обрезанный JSON                     |
| unsupported-input/output | тип и ограничение, не пустой value                            |
| cancelled                | не публиковать как текущий result                             |
| unavailable              | причина capability, no preview, editing/Save доступны |

Temporary tests независимы, не создают saved rows. Reset tests не Reset mappings.
Результат прежнего preview после редактирования остаётся только с явной stale меткой.
Mutation guest input не отражается в sample/note/settings.

**Acceptance security corpus**: бесконечный loop; recursive stack/heap flood;
огромные strings/arrays/cyclic outputs; getters/proxies/toJSON; hostile regex;
constructor/this/global escapes; dynamic import/require/process/fetch/WebSocket;
helper abuse; cancellation/context switches; repeated executions без
cross-run prototype contamination и утечек handles. Всё проверяется с
request ledger/fixture sentinels, не обещается на основании deny-list.

## 6. JSON inspector contract

- Full immutable JSON text — canonical copy source. Folded editor остаётся
  readonly; клавиатурное fold/unfold и copy доступны.
- Синтаксическая подсветка ключей, строк, чисел, boolean/null обязательна в
  light/dark; подсветка Find различима и не заменяет syntax colors (FR-017).
- Find hidden initially; Ctrl+F/Cmd+F только из inspector, touch Find button.
- Literal case-insensitive substring по keys/values, count, prev/next wrapping;
  searching punctuation также допустимо как поиск полного JSON text.
- Find проходит полный document, не только rendered viewport. Reveal unfolds
  ancestors и приводит выбранное совпадение в видимую область.
- No match/empty/cleared/loading/error distinct; Escape возвращает focus.
- Copy full не зависит от selection/folds/query и не исполняет HTML из JSON.
- 1 MiB/depth10 ≤1 s измеряется end-to-end на зафиксированном host fixture.
  Больше fixture не обрезать молча: cancelled/working состояния, full copy
  доступен, measured envelope указывается в evidence.
- Content bounded по available height; header/search/actions неподвижны;
  popup/focus/scroll не прячутся под container/modal.

## 7. Retirement и compatibility

Old Test section/styles/locales удаляются только после saved/draft expressions,
двух направлений, нескольких temporary tests, results/errors/remove/reset parity.
Legacy collapsedSections.testFieldMappings можно оставить opaque совместимым
ключом; не выполнять destructive migration ради cleanup.
Runtime sync сохраняет trusted JS контракт и fingerprint identity.
Preview limits не должны запрещать сохранение syntactically valid mapping
только потому, что его Test unsupported на конкретном target.

## 8. Production adoption gate — T016, после T019

Результат — `specs/005-mapping-authoring/preview-adoption.md` с candidate/
engine/helper revisions, командой native suite `v2-mapping-preview`,
dependency/license/audit/bundle-size решением и таблицей targets.
Это будущий gate, не описание уже доказанных возможностей прототипа.

1. **Normalization/parity**: T019 выполняется первым. Версионированный corpus
   покрывает все authored builtins обоих направлений для API2/API3, четыре
   helpers, legacy arrow/body/simple-expression формы и special values.
   Сравнение с trusted production reference допускается только для authored
   fixtures; hostile source никогда не поступает в host Function/eval.
   Все поддерживаемые случаи совпадают по tagged value/error semantics и
   authored identity; любое расхождение блокирует adoption до решения, не
   скрывается как молчаливый rewrite/unsupported всего legacy синтаксиса.
2. **Native isolation**: весь corpus §5, no-network ledger, cancellation,
   cold offline init ≤5 s, interrupt ≤1 s + wall watchdog ≤3 s проверяются
   на каждом target, для которого preview объявляется available.
3. **Repeated execution/disposal**: 10 warmup и 100 последовательных запусков
   (success/error/timeout/cancel), затем 20 циклов open/automatic-preview/close. После
   завершения каждого run нет активного worker/context/handle из него;
   следующий run не видит prototype mutations предыдущего.
4. **Измеряемый memory envelope**: фиксировать OS RSS процесса renderer,
   включающего worker, и host JS heap до/после серий на одном isolated host.
   Указать PID, инструмент, sampling interval ≤100 ms, engine/build/host,
   fixture sizes и одинаковую GC/idle процедуру; отдельно сохранять peaks,
   не только значения после GC. После warmup сравнить settled значения на
   20/60/100 runs: max−min RSS ≤32 MiB, JS heap ≤8 MiB; после close cycles
   settled RSS/heap не выше post-warmup baseline более чем на эти же величины.
   Недоступная метрика, превышение или monotonic handle/worker leak — не pass.
   Это исходные acceptance thresholds, не экспериментально подтверждённые
   показатели и не доказательство абсолютной защиты total host/WASM memory.
   До available решения residual engine/security risk требует явного review
   сопровождающего; изменение thresholds — отдельное обоснованное согласование.
5. **Targets**: desktop current, exact minimum host и physical mobile —
   отдельные evidence строки. Unverified не превращается в available.
   Для недоказанного target preview unavailable; editing/Save/Find не
   отключаются. Закрыть T009 можно только фактической matrix либо явно
   согласованным сужением target policy, не по narrow desktop screenshot.

Unit tests/build необходимы, но не закрывают этот native gate.
T017 выполняется после adoption decision для tested target; полный G1 нельзя
объявлять закрытым, если часть target matrix остаётся unverified.

## 9. Privacy-sentinel acceptance — T017/T034/T049

- Fake Jira issue, selected note, expression source и returned value содержат
  разные synthetic high-entropy sentinels. Отдельные невыбранные issue/notes,
  поля заметки вне выбранного toJira value и credential sentinel не входят
  в выбранный preview input. Полный выбранный sample issue остаётся допустимым
  fromJira input, не обрезается ради sentinel-теста.
- Native T017/T034 выполняют success/error/timeout/fetch-failure, смену source
  и закрытие; проверяют settings/note hashes и ledger как прежде. Дополнительно
  перехватывают plugin console/diagnostic output и проверяют logs, error stacks,
  machine reports и технические exports на отсутствие raw sentinels, включая
  JSON-escaped и URL-encoded формы. В worker request не должно быть credential/
  decoy sentinels; разрешённые source/value inputs передаются только в памяти.
- Screenshots/test fixtures намеренно показывают вымышленные значения; это
  явное исключение для acceptance evidence, не разрешение сохранять реальные
  issue/notes. В отчёте — counts, pass/fail и имена каналов, не значения sentinels
  или dumps перехваченных сообщений. При failure raw capture остаётся только
  приватно в gitignored tmp, не публикуется вместе с CI artifacts.
- T049 повторно проверяет фактически экспортируемые logs/machine reports и
  archive inventory после последнего изменения diagnostics. Неизвестный канал
  или неполный перехват отмечается unverified и блокирует privacy acceptance.
