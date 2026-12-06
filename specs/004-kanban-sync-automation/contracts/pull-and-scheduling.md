# Contract: folder pull and scheduling

## Public settings surface

Новая automation section в `src/settings/JiraSettingTab.ts` использует `CollapsibleSection`, native `Setting`, существующий settings callback и component-owned cleanup. Список плашек содержит папку, enabled, cron/simple editor, catch-up, ближайшие три даты и последнюю сводку. Add/edit/remove работают через validated store; незавершённый invalid draft не заменяет действующее расписание.

Transient save/delete результаты — Notice. Durable last result, disabled reason и активные ошибки — inline. Details показывают сохранённые typed problems, без raw Jira response/credentials. Не добавлять статус-бар, новые команды и JQL field из старого концепта.

### Maintainer UX correction after first candidate (implemented and accepted 2026-12-02)

- Ручная приёмка cron-only варианта отклонена. Следующий функциональный review
  включает обычный редактор US4; не запрашивать повторную приёмку raw cron slice.
- Folder использует существующий `FolderSuggest`, как General settings и
  `CreationSettingsEditor`, с cleanup владельца и callback в draft/выбранную
  модель применения. Самостоятельный новый suggest не нужен.
- Ближайшие три запуска — вертикальный список, один запуск на строку; timezone
  указан один раз. Ошибка папки располагается у папки, cron — у расписания.
- Действующая сводка/статистика явно принадлежит текущему правилу. Убрать
  разделяющую inputs/history плашку Save rule / Remove rule. Удаление — компактный
  доступный крест, по существующему паттерну; не путать его с отменой черновика.
- Заголовок действующего правила, enabled state, preview редактируемого расписания
  и история действующего расписания не должны выдавать draft за сохранённые данные.
- Короткие заметные описания нужны всем крупным секциям настроек. Общий owner —
  `CollapsibleSection`/`JiraSettingTab` и `src/styles/settings.css`; не вводить
  отдельный style/description framework для автоматизации.
- Сопровождающий выбрал вариант A: компактный список сохранённых правил,
  немедленный enabled toggle и иконки edit/delete; изменение параметров — в
  native Modal с Apply/Cancel и изолированным draft. Новый rule сохраняется
  атомарно только после Apply, Cancel не создаёт phantom Vault root rule.
  Рабочее расписание не меняется при выборе подсказок/режима/preview.
  Для удаления используется existing native ConfirmModal с localized labels.

## Common guarded pull service

`src/sync/pullService.ts` принимает captured target, policy (`explicit-board`/`background`), active predicate и adapter hooks для identity/board-origin/readback. Не зависит от Modal.

| Stage | Contract |
| --- | --- |
| Capture | TFile/path/ctime/key/context/roles/contract фиксируются до GET; scope proof не берётся из global selection |
| Gate | same scoped issue busy gate, pending-store validated, no pending/outdated/unfinished creation affecting note |
| Safety | background: original full-content hash matches valid baseline + contract; либо read-only no-op bootstrap |
| Fetch | existing `fetchIssue`, full fields/mapping inputs/expand, captured context; no mutation transport |
| Project | единый pure mapper/section projector; mapping error aborts whole note |
| Commit | existing property ownership policy lock + atomic guard повторно проверяют все mutable preconditions |
| Readback | только exact committed bytes + unchanged scope/contract могут publish baseline |
| Result | typed updated/current/skipped/failed, без перехвата ошибки в ложный success |

Folder adapter подтверждает scope только exact stamped identity или однозначным canonical provenance. Не использовать fallback «единственное подключение» для key-only заметки. Поддерживаются обычные key/status mappings; неоднозначные роли — skip с причиной.

На каждом atomic commit повторно проверять: rule generation/revision/enabled, folder inclusion, exact file identity/key/account, original bytes, mapper signature/expand/reserved policy, active editing и pending states. Все открытые Markdown editors этого файла считаются активным редактированием независимо от выбранной вкладки; reading-only view не блокирует.

No evidence + projection differs → `initial-pull-required`, без записи; локальные изменения после baseline → `locally-modified`. No evidence + verified projection equal → current, seed baseline после checked readback. Unknown/corrupt baseline store не заменяется новым; не разрешает write. Нет crypto digest → skip safe write.

Новая функция projection живёт у `src/tools/mapObsidianJiraFields.ts`, не в отдельном mapper. Existing ordinary lifecycle остаётся обычным; background strict/no-op policy не меняет семантику ручных explicit команд.

### Evidence publication / ordinary writer

Право публикации baseline задаёт operation-local `PullCommitReceipt`, а не успешный return команды или отдельно прочитанный file snapshot. Receipt должен подтверждать полный mapping/sections result без swallowed field errors, captured identity/contract/remote updated, точные committed bytes и отсутствие вмешавшихся изменений в проверяемых фазах операции. Общий verifier `src/sync/pullEvidence.ts` публикует evidence только при matching readback и повторной проверке identity/contract.

Ordinary writer сохраняет существующие `processFrontMatter` + body phases и совместимое user feedback. В `src/tools/mapObsidianJiraFields.ts` нужна отдельная диагностика полноты mapping и внутренний receipt channel: любая пойманная ошибка поля/секции делает receipt unavailable даже при обычном успешном завершении команды. Изменение note между фазами или между commit и readback также исключает receipt; обнаруживать его через проверку ожидаемых промежуточных состояний, а не одним поздним чтением.

Если writer не способен доказать происхождение финальных bytes, он возвращает unavailable receipt и **не seed baseline**; это не меняет результат ручной команды и не разрешает fallback по mtime или post-command snapshot. Отдельный последующий read-only no-op bootstrap может проверить текущее содержимое против полного ответа Jira заново, но не выдать его за receipt предыдущей операции.

Проверки: swallowed converter error при успешном ordinary return, пользовательское изменение mapped поля между frontmatter/body phases, изменение после commit до readback, смена mapping/context, complete guarded result и неподтверждённый result. Первые случаи не создают baseline и не разрешают будущий background write.

Background feedback policy не показывает per-note Notice, в том числе из внутренних mapper branches. Полная история результата доступна в settings плашке; нормальные background successes не вызывают toast.

## Scheduler lifecycle

- plugin-owned lifecycle starts после layout ready/готовности store; registrations через `registerInterval`, `registerEvent`/`registerDomEvent` и cleanup, не orphan timer.
- Tick 30s; visibility/focus/resume делает дополнительную due evaluation, но само событие не означает бездействия. Правила классификации heartbeat gap — ниже.
- При отсутствии enabled rules — нет note enumeration и Jira requests.
- Due evaluation сериализована; по одному runnable rule в очереди; повторные ticks не добавляют дубликаты queue entries.
- Cursor содержит rule revision, timezone, UTC/civil watermark. Edit/delete/disable invalidирует старый run; до следующего GET и commit проверяется active predicate.
- Network calls могут не иметь физического abort в host requestUrl: логическая отмена запрещает дальнейшие commits/requests, уже подтверждённое не откатывается.

### Ordinary tick vs inactivity

Policy: `tickMs=30000`, `inactivityGapMs=90000` (три tick). Scheduler при каждой сериализованной due evaluation записывает in-memory heartbeat `lastEvaluatedAtUtc`, даже если runner/очередь заняты. Повторные callbacks/focus не запускают параллельную evaluation и не меняют уже queued/running intent.

- Cold startup после готовности vault — отдельная startup evaluation с persisted cursor.
- В живом процессе gap **меньше 90 секунд** между evaluations — обычный tick, даже если timer запоздал или пришёл focus/visibility event. Все due slots обрабатываются обычным путём независимо от catch-up switch.
- Gap **90 секунд и более** без evaluations — inactivity/resume, в том числе без специального OS event. Hidden window с продолжающимися evaluations и простой blur/focus без такого gap не являются inactivity.
- Политика catch-up применяется только к ещё не claimed/queued слотам, которые строго раньше now и были пропущены при startup/inactivity. Слот точно в now — обычный due; ранее queued работа не теряется из-за последующего resume.
- Timezone change обрабатывается отдельным rebase; отрицательный wall-clock gap не означает resume и не уменьшает UTC watermark. Большой forward wall-clock jump классифицируется тем же gap-правилом, без попыток угадать причину скачка.
- Threshold — операционное определение бездействия, а не надёжное распознавание OS sleep: задержки event loop до 90s не считаются пропущенным запуском. Проверить границы 89999/90000ms, регулярные 30/45/60s ticks при catchUp=false, blur/focus, cold start и genuine sleep/resume.

### Due claim / missed work

1. Сравнить due cursor с now; новый rule или изменённый график начинает с strictly future slot.
2. Для пропущенных слотов startup/inactivity по правилам выше: catchUp=false только durable advance cursor до следующего future slot; catchUp=true claim один run независимо от числа missed slots. Если текущий earliest slot точно в now, использовать обычный due путь, а не считать его пропущенным.
3. Обычный due при активном приложении claim один run; перед GET persist claim и next future slot в том же store update.
4. На failure сохранить result, не откатывать processed slot и не менять lastFullSuccess.
5. Если процесс остановился после claim до result — interrupted; claimed slot не replay после restart. Это осознанное at-most-once-attempt ограничение; очередной будущий срок остаётся.
6. Во время длительного run исторические slots coalesce; при completion advance cursor от completion без немедленного повторного full run.
7. Если settings-save не подтверждён — сеть/запись не начинается.

Pending Kanban recovery scheduler продолжает существовать самостоятельно; folder refresh не вызывает `refreshPending`, не подтверждает unknown transitions и не очищает outdated diagnostics. Board explicit repair сохраняет прежний отдельный путь.

## Cron adapter / editor

Grammar: five fields, minute hour DOM month DOW. Classic numeric/list/range/step и month/day names; все расширения вне согласованного subset rejected до evaluator. DOM/DOW OR — явно объяснить при одновременных ограничениях.

`parseSchedule`, `nextSlots` и `describe/simpleProjection` — единый owner `src/automation/cronSchedule.ts`; paused unnamed Croner instance только вычисляет календарь. Preview и runtime используют одинаковые фильтры, timezone и strictly-after semantics.

| Simple option | Canonical examples | Honest label |
| --- | --- | --- |
| Минуты | `*/15 * * * *` | минуты 0,15,30,45 каждого часа |
| Часы + минута | `10 */2 * * *` | в :10 выбранных часов суток |
| Дни + время | `0 9 * * *`; `0 9 1-31/2 * *` | ежедневно; каждый второй день месяца от 1-го, не 48h timer |
| Недели/дни недели | `0 9 * * 1,3,5` | каждую неделю в пн/ср/пт |
| Месяцы + дата/время | `0 9 15 */2 *` | 15-го в январе/марте/… |

UI может показывать краткий шаг, но обязан объяснять календарный reset там, где он меняет длительность промежутка. Произвольные каждые N недель от даты старта не предлагаются как будто выражаются cron.

Simple projection — только точное распознавание поддерживаемых форм. Для сложного допустимого cron показать cron mode + readable description + previews; перейти к simple можно только явной заменой, исходный draft не стирать автоматически. Whitespace/name aliases нормализуются без изменения набора дат.

DST: пропуск nonexistent civil minute, не перенос на gap end. Повтор civil minute выполняется один раз. Фильтровать `Cron.match=false` для перенесённых library candidates и second-occurrence civil slots относительно watermark; возвращать три **принятые**, не три сырые даты. Невозможный календарь → invalid, previous valid rule сохраняется. Timezone change rebase от now; backward system clock не уменьшает processed UTC watermark.

## Result/load policy

Один folder snapshot на run, один GET за раз. Yield/checkpoint через 20 targets, max 10000 GET targets, max 200 persisted details/rule; truncated/incomplete показывается явно. На tick без due правило не перечисляет vault. Путь папки проверяется segment-aware: `Tasks` не включает `Tasks-old`.

429/account auth failure прекращает дальнейшие requests этого account в текущем run. Для 429 действует **общий для всех automation rules** cooldown root store, owner `src/automation/automationStore.ts`, keyed captured connection/base/account/API. Это не поле конкретного rule; редактирование, удаление, отключение и повторное создание правила не снимают cooldown.

`src/api/base.ts` должен передавать только typed HTTP status и нормализованное `retryAfterAtUtc`, извлечённое из allowlisted Retry-After (delta-seconds или HTTP-date), без raw headers/body. При валидной будущей дате сохранить not-before до следующего запроса: `max(previous, received)`; значение не сокращать при обновлении другого rule. Без валидного Retry-After после 429 — общий fallback cooldown 60s. Если cooldown не удалось надёжно сохранить, остановить automation dispatch до успешного сохранения/reload; не продолжать обход правил с незаписанным ограничением.

Перед **каждым** background GET runner проверяет общий cooldown, включая первый запрос другого правила и работу после restart. До not-before account targets получают skip `account-cooldown`, остальные accounts могут продолжать. Rule run/summary/cursor завершаются обычным путём в пределах start deadline; cooldown не держит всю очередь и не приводит к ложному full success. Истечение паузы само не запускает retry — запрос возможен только на следующем обычном сроке. Ручные команды не переводятся на автоматический scheduler этим контрактом.

Проверки: rule A получает 429, queued rule B того же account не делает GET; другой account продолжает; pause переживает restart/delete/recreate и не сокращается более коротким header. Проверить delta/date/invalid header и persistence failure. Сеть не повторяется в loop; raw payloads и credentials не входят в summary/logs.

Dispatch predicate проходит через existing scoped auth/header channel: отмена
проверяется также перед login и перед повторным GET после 401, а поздний cookie
после отмены не сохраняется. Общая пауза перепроверяется на фактической границе
запроса, не только при выборе target. Login 429 сохраняет тот же typed deadline,
что и issue GET 429; финальный bearer 401 не маскируется поздней проверкой заметки.
Malformed/ambiguous Retry-After не должен превращать известный 429 в generic
transport failure без cooldown. Shared parser — `src/api/retryAfter.ts`; public
re-export из `src/api/base.ts` сохраняет совместимость callers.

Success означает законченный scan без skipped/failed/unprocessed; ordinary local notes учитываются отдельно и не мешают успеху. Partial/failed/cancelled/interrupted не двигают lastFullSuccess.
