# Phase 0 research: decisions and verified reuse

**Дата**: 2026-12-01. Это design, не описание уже выпущенных возможностей.

## R1. Одно окно, три режима

**Decision**: расширить `src/kanban/creation/LocalCardModal.ts` как общий shell с select; вынести форму из `src/kanban/creation/JiraCardModal.ts` в дочерний `JiraCardForm`. Существующие операции local/create/recover остаются у их владельцев. Board adapter предоставляет callbacks, а не открывает второе окно.

**Rationale**: сейчас `LocalCardModal` закрывается и вызывает `context.jira()`, а `boardJiraCreation` возвращает отдельный `JiraCardModal`. Native `Setting`, `inspectorLayout`, generation/alive guards уже существуют; их достаточно для composition.

**Alternatives considered**: цепочка трёх модалок нарушает запрос; новая скопированная Jira-форма разделила бы field validation/recovery; переписывание `JiraCreateService` не нужно и рискует pre-dispatch journal.

**Mode scope**: на configured Jira/status доске доступны все три режима. На local/unconfigured/неподдерживаемой grouping формы режимы остаются видны, но неподдерживаемые Jira-операции недоступны с объяснением; не добавляем в эту спеку новый механизм Jira-binding на local-досках. GET-only импорт не зависит от доступности mutation transport, в отличие от создания Jira-задачи.

## R2. Импорт и память подключения

**Decision**: отдельный `boardIssueImport` orchestrates GET, create-only materialization и exact-note binding. Расширить владельцев `src/file_operations/getIssue.ts` для переиспользуемого lookup/materialization, не передавать выдуманный существующий `filePath` в `createOrUpdateIssueNote`.

**Rationale**: текущий writer требует существующий переданный filePath, иначе создаёт в global issuesFolder; также всегда открывает файл даже с `notify=false`. Функция поиска просматривает cache и общую папку, поэтому для нового create-only импорта нужен scoped lookup по всему Markdown vault с повторной проверкой persisted identity, а не только cache hit.

**Identity**: канонический `self`/проверенные scope stamps используются по текущему приоритету. Не считать голый ключ доказательством сервера даже при одном подключении в автоматическом сценарии. Для явного импорта сервер выбран пользователем; stamp пишется по captured context, board-binding — через текущий draft/save/readback.

**Memory**: optional versioned import preference хранит только stable connectionId. На submit после локальной валидации сохранить выбранный id до GET; если сохранение не удалось — не запускать GET. Ошибка сети всё равно оставляет выбранный id последним использованным. Переключение select, закрытие без submit и Jira-create не меняют preference. Removed id не подставлять в select: выбрать первый доступный.

**Existing note**: предложить открыть, не менять её имя/содержимое и не привязывать к новой доске без явного согласования отдельного действия. Не создавать дубль в другой папке.

**Concurrency decision (U1)**: `src/file_operations/issueImportCoordinator.ts` — общая reservation поверх существующего `getKanbanCoordinator` для board-, ordinary- и batch-импорта, scope `(connectionId, issueKey)` независимо от destination folder. Ordinary writer входит до lookup, board — до GET; callback-local opaque lease исключает повторный захват non-reentrant gate во вложенном materializer. Перед create повторяется vault-wide persisted lookup, reservation держится до stamp/bind/partial result. Property locks не держатся на сети. Нового независимого lock registry не вводится; конкурентные тесты охватывают оба порядка board/ordinary, board/batch и same-key different accounts.

**Partial local result**: новый импорт не использует remote-create journal: Jira mutation нет. Если файл уже создан, а stamp/binding не подтверждены — вернуть `note-created-unbound` с exact path/ctime, не удалять файл и не повторять materialization. Повторный запуск сначала ищет existing/ambiguous note по всему vault и не создаёт ещё одну. Неоднозначный файл без scope proof блокирует импорт, а не «принадлежит» новому запросу. Существующее ручное подтверждение binding — путь восстановления.

**Alternatives considered**: временно менять currentConnectionIndex опасно при concurrent await; вызывать пользовательскую команду меняет focus и может обновить existing; применять Jira-create recovery к импорту добавило бы ложную семантику неизвестного POST.

## R3. Обозначение и missing-status binding

**Decision**: warning predicate — непустой распознанный `card.issueKey` и `card.membership.kind !== 'resolved'` на Jira-доске. `ordinary` с ключом включается: `resolveJiraMembershipV2` именно так называет отсутствие board binding. `ordinary` без ключа остаётся обычной заметкой. `unbound`/`ambiguous` получают то же небольшое обозначение с уточнённой причиной.

**Rationale**: `src/kanban/boardModel.ts:snapshotResultsV2` уже вычисляет membership и issueRef; renderer получает их без угадывания server URL. Изменять сам resolver ради картинки нельзя — он участвует в разрешениях/идентичности.

**Setting**: optional per-view `showUnboundJiraIndicator`, default true, в `BoardSettingsModal` через существующие native rows. Не новый global setting и не копия всего presentation editor.

**Move reason**: после structural/identity/ambiguous binding checks, до поиска transition candidates, отсутствие статусов целевой колонки для captured connection → `unbound-target`. Добавить reason в существующие allowlists/mappers; переиспользовать локализованный смысл routing error в реальном муве. Сопоставление для другого account не помогает; rule без status-binding его не заменяет. Не подменять этим все пустые candidates.

**Alternatives considered**: CSS по наличию текста ключа не учитывает ownership; общий новый текст transition-unavailable сломал бы настоящий случай отсутствующего перехода.

## R4. Общий pull без фиктивной доски

**Decision**: вынести общий full-pull pipeline из `StatusRefreshService` в `src/sync/pullService.ts`, сохранив board-specific validation/repair как adapter. Background adapter работает с реальным TFile/path/ctime, captured account/key и pure projection.

**Rationale**: `StatusRefreshService` требует `KanbanEnvironment.resolveSource`, role config и origin, затем может clearOutdatedAfterRepair. Придумывать их для обычной папки нельзя. `noteIssueResolution` и `assertIssueNoteScope` дают обычный identity pipeline; их нужно использовать со строгим evidence gate, т.к. нижний `resolveKanbanConnection` допускает key-only при единственном configured server.

**Write safety**:

- использовать `getKanbanCoordinator` для scoped issue busy gate и `PropertyOwnershipCoordinator.withSyncWrite` для общей сериализации записей/политики;
- фактическая запись — существующий strict guarded `vault.process`, с повторной проверкой identity, original bytes, mapping/role contract, active editing, pending/outdated/creation и generation непосредственно внутри atomic callback;
- mapper projection выделить в pure helper из текущего strict branch, не копировать mapping/section logic;
- background policy: валидный baseline с тем же full-content hash и контрактом даёт основание писать; drift/unknown/future baseline — skip;
- без baseline можно прочитать Jira, но создать evidence только если текущая strict projection семантически не меняет ни одного синхронизируемого значения/секции и возвращает исходные bytes. Иначе `initial-pull-required`, без записи. Явное ручное получение/полный board pull разрешает пользователю установить исходное состояние.
- Явные import/pull операции могут seed existing baseline только при verified operation-local `PullCommitReceipt`: complete mapping/sections без swallowed errors, фактически committed bytes + matching readback, captured context/contract и отсутствие вмешавшихся правок. Ordinary writer без доказуемого receipt не seed baseline, даже если команда завершилась успешно; одного позднего snapshot недостаточно.
- Изменения даже вне mapped fields консервативно invalidируют full-content evidence; интерфейс сообщает skip, а не обещает фоновое разрешение конфликтов.

**No-op**: вызывать `vault.process` с возвращением тех же bytes недостаточно как доказательство отсутствия mtime churn. Общий helper должен сначала определить no-op и не вызывать запись; native тест проверяет bytes и mtime.

**Ordinary receipt decision (U2)**: сохранить обычные frontmatter/body phases и feedback, но добавить внутренний completeness/receipt channel в mapper. Любая пойманная field/section error или нарушение ожидаемого состояния между фазами делает receipt unavailable. Если точные bytes нельзя доказуемо отнести к операции, это тоже unavailable, без fallback permissions. Shared verifier публикует baseline только для verified receipt; последующий независимый read-only no-op bootstrap не выдаётся за receipt предыдущего manual pull.

**Notices**: mapper сейчас сам показывает Notice при property conflict. Добавить явную feedback policy для background, переводящую такие состояния в typed results; обычные команды сохраняют текущую обратную связь. Иначе «silent» wrapper не будет silent.

**Alternatives considered**: unguarded timer → ordinary command затирает изменения; fake KanbanEnvironment подменяет source authority; отдельный второй mapping/baseline store создаёт две расходящиеся истины.

## R5. Cron dependency и поддерживаемая грамматика

**Decision**: планировать точный pin `croner@11.0.1` с одним адаптером. Не устанавливать зависимость на этапе плана. Использовать только paused, unnamed evaluator и next/match методы, без callback/schedule/внутреннего job timer.

**Search/evidence**: `package.json` не содержит cron library; поиск `cron|scheduler|schedule|setInterval` в `src/` показал lifecycle reconciliation и UI clocks, но не пользовательский календарный scheduler. `pendingSyncStore` имеет специализированный interval для recovery — это не расписания обновления папок, менять его смысл нельзя.

**Sources checked 2026-12-01**:

- https://registry.npmjs.org/croner/latest — version 11.0.1, MIT, browser/ESM/CJS builds, без runtime deps, Node >=18 для Node runtime.
- https://raw.githubusercontent.com/Hexagon/croner/master/README.md — five-field mode, paused evaluation, DOM/DOW OR и DST caveats.
- Проверен реальный `https://unpkg.com/croner@11.0.1/dist/croner.js` read-only import в Node с `TZ=Europe/Berlin`; пакет в проект не установлен, package/lock не изменены.

**Grammar decision**: ровно пять полей; `*`, числовые значения, списки, диапазоны и `*/step`/`a-b/step`; month JAN–DEC и weekday SUN–SAT допускаются case-insensitive, Sunday 0/7. DOM/DOW — Vixie OR при обоих ограниченных полях. Запретить секунды/год, aliases `@…`, `?`, `L`, `W`, `#`, `+`, обратные диапазоны, нулевые/отрицательные шаги, дополнительные tokenizer extensions. Не полагаться на permissive parser библиотеки для ограничения public contract.

**Probe results**:

| Input/from | Actual pinned evaluator result | Design consequence |
| --- | --- | --- |
| `*/15 * * * *`, 2026-12-01 10:01Z | 10:15Z, 10:30Z, 10:45Z | стандартный minute step |
| `0 9 31 * *`, 2026-04-01 | May 31, Jul 31, Aug 31 в 09:00 local | отсутствующий день пропускается |
| `30 2 * * *`, ночь 2026-03-29 Berlin | возвращает 03:00 local, `match=false` | adapter обязан отфильтровать перенесённый запуск |
| `30 2 * * *`, ночь 2026-10-25 Berlin | первый 02:30, затем следующий день | fixed-time повтор не нужен |
| `*/15 * * * *` после первого 02:45 в fallback | возвращает второй 02:00, 02:15, 02:30 | нужен civil-slot watermark, не только UTC timestamp |
| `0 9 31 2 *` | пустой nextRuns | невозможно; сохранение блокировать |

**DST adapter**: после nextRun отбрасывать candidates с `match=false`; deduplicate civil minute slots в локальном поясе. Preview и scheduler используют один и тот же adapter. Для repeated hour повтор civil slot не выполняется; для timezone change rebase на now, не replay прошлого пояса. Сохранять clock high-water для backward wall-clock adjustment.

**Alternatives considered**: собственный календарный parser/evaluator значительно увеличивает объём трудно проверяемого DST/calendar кода; raw setInterval не выражает cron; node-cron ориентирован на Node timers и не закрывает browser/preview; cron-parser требует дополнительного datetime dependency. Не проведён сравнительный benchmark библиотек, и их текущие версии не заявляются проверенными: выбор основан на документированном необходимом evaluator-контракте и probes выбранного пакета.

## R6. Scheduler, resume и bounded work

**Decision**: один plugin-owned 30s tick + registered resume/visibility checks, готовность после layout/indexing. Одна очередь правил, последовательный runner. Tick сравнивает persisted next slot, не сканирует заметки. Папка сканируется по descendants только перед запуском. Settings обновляются через `saveSettings(update)`, новые payloads validated и fail-closed.

**Inactivity decision (A2)**: cold startup либо heartbeat gap >=90s означают startup/inactivity evaluation; gap <90s — обычный due независимо от catchUp. Focus/visibility только вызывают проверку, не маркируют пропуск сами. Heartbeat обновляется при каждой evaluation даже с busy runner, queued/running intents сохраняются. Catch-up policy относится только к strictly past unclaimed slots; слот точно в now — ordinary due. Timezone rebase выполняется отдельно, negative wall-clock gap не inactivity; большой forward jump использует gap policy. Это явный operational threshold, не обещание детектировать OS sleep идеально; тесты включают 89999/90000ms, tick jitter, blur/focus и sleep.

**Claim**: перед сетевой работой сохранить scheduled slot/runId/rule revision, attemptAt и следующий future slot. Если save failed — никакого GET. После crash claimed attempt не replay; next rule run остаётся доступен, previous result — interrupted, не success. Это at-most-once scheduling attempt, не атомарная transaction с сетью.

**Long run/missed ticks**: не создавать очередь исторических сроков. После завершения длительного запуска пересчитать future slot от фактического завершения, пропущенные во время его работы слоты поглотить без второго немедленного run. На старте/resume catchUp=true даёт один run; false лишь продвигает cursor. Без сохранённого валидного schedule cursor начать от now, не угадывать прошлое.

**Fault policy (A1)**: per-note ошибки суммируются; auth/429 отключает дальнейшие запросы к этому captured account в текущем run, остальные accounts могут продолжить. Для 429 `AutomationStoreV1.accountCooldowns` — общий durable root-level набор для всех правил, не per-rule поле. Typed allowlisted retry-after metadata извлекается в `src/api/base.ts`; delta/date header нормализуется, max previous/received сохраняется перед дальнейшим dispatch. Нет валидного header → общий fallback 60s; save failure → fail-closed dispatch. Проверка перед каждым GET, restart/delete/recreate rule не снимают паузу. Cooldown targets skipped, rule cursor/summary завершаются без блокировки всей очереди; повтор возможен только по следующему cron сроку, не при истечении паузы. Без автоматического изменения enabled. Missing folder — rule-level failed, не mkdir. Missing hash/Web Crypto — safe skip.

**Bounds**: policy config defaults: 30s tick, 20-note yield/checkpoint, max 100 rules, 10000 targets/run, 200 persisted detailed problems/rule. Превышение target budget — явно incomplete result с причиной, не success; не выдавать первые 10000 за всю папку. Все найденные notes получают count accounting, последующие не запрашиваются после budget. Preview — три даты, validation — наличие будущей даты; computed bounds/overflows fail closed.

**Alternatives considered**: библиотечный timer на правило не обеспечивает persistent claims/skip policy; background catch-up за каждый missed slot создаёт burst; mtime как доказательство local safety ненадёжен; legacy JQL concept добавляет незаказанные create-missing/push-like reconciliation.
