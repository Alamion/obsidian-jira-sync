# Phase 1: Data model

Все новые поля/типы здесь — проектируемый контракт. Существующие payloads не переписываются ради соответствия этому документу.

## 1. Import preference

Optional plugin setting `kanbanImportPreferences?: unknown`, owned reader:

| Field | Type / invariant |
| --- | --- |
| `schemaVersion` | `1` |
| `lastConnectionId` | optional nonempty stable connection id |

Отсутствие → без preference. Unknown/future/corrupt payload сохраняется без изменений; import submit, требующий обновить память, блокируется с понятной ошибкой. В select available connections идут в сохранённом порядке; id должен быть уникальным и успешно проходить capture context. Не хранить индекс, credentials или currentConnectionIndex.

Submit валидирует key/name/folder/connection, затем сохраняет id, затем делает GET. Смена select не сохраняет preference.

## 2. Creation session (ephemeral)

`mode: local | jira-create | jira-import`, `generation`, `alive`, `sending`, typed draft для каждого режима, effective destination и saved board origin.

- Mode switch разрешён до отправки, инвалидирует прежние callbacks, сохраняет пользовательский draft каждого режима в пределах окна.
- Во время side effects mode select/form disabled; повторный submit не запускает действие.
- Закрытие прекращает новые side effects. Если файл уже записан, он не удаляется; отложенный callback не меняет закрытую форму.
- Remote Jira-create post-dispatch recovery остаётся в существующем `CreationRecordV1`, не в ephemeral session.

`ImportIntent`: operationId в памяти, captured `RequestContext` с credential guard, normalized key, optional name, effective folder/template, board origin, mapping signature. Credentials не сериализуются.

`ImportResult`:

| Kind | Meaning |
| --- | --- |
| `confirmed` | exact note path/ctime + scoped stamp + confirmed board-binding |
| `existing` | existing verified note path; предложить открыть без записи |
| `blocked` | typed reason, нет нового файла |
| `note-created-unbound` | exact note path/ctime, issue/context и typed reason; файл есть, дальнейшее подтверждение не завершено |

## 3. Per-view indicator

Optional `BoardConfigV2.showUnboundJiraIndicator?: boolean`.

- Отсутствует → true; false сохраняется как false, не вычищается falsy-default.
- Только view-local setting; global `KanbanDefaultsV1` не расширяется.
- Новое поле добавляется в strict board codec, draft cloning/roundtrip и validation; существующий schemaVersion 2 сохраняется.
- Rendering predicate: Jira-mode + непустой допустимый `issueKey` + membership не resolved + setting true.
- Это derived display flag; не сериализуется отдельно в заметку, не меняет membership/issueRef/capabilities.

## 4. Automation store

Optional plugin setting `jiraAutomation?: unknown`.

```text
AutomationStoreV1
  schemaVersion: 1
  rules: AutomationRuleV1[]
  accountCooldowns: AccountCooldownV1[]    # общие для всех правил, missing = []

AutomationRuleV1
  id: stable generated id
  revision: positive integer
  enabled: boolean
  folder: normalized vault-relative folder ("" = explicitly selected root)
  cron: validated five-field string
  catchUpOnResume: boolean
  state: ScheduleStateV1
```

Validation:

- Максимум 100 правил, уникальные id, безопасные целые revision/counts/timestamps.
- Cron — единственный источник истины; unit/step/weekdays/UI mode не сохранять как конкурирующую schedule model.
- Folder не absolute, без `..`, NUL, traversal и `.obsidian`; root только явно выбранным сохранённым значением. Missing/deleted folder не является причиной очищать rule.
- Новое правило disabled, `0 9 * * *`, catchUp=false, revision=1. Enable требует existing folder + valid future schedule.
- Edit folder/cron/catchUp/enabled увеличивает revision; старый active predicate становится false. Re-enable/edit schedule rebase future slot от now, без retrospective catch-up.
- Заголовок плашки берётся из folder + readable schedule; дополнительный name не обязателен и не нужен в первой реализации.
- Future/corrupt store — preserve raw, не запускать scheduler; settings показывают ошибку. Unrelated plugin saves сохраняют payload.

`collapsedSections.automation?: boolean` — отдельная штатная настройка collapsible, missing → collapsed. Не заменять весь существующий collapsedSections при сохранении.

`AccountCooldownV1`: `{connectionId, expectedBaseUrl, expectedAccount, apiVersion, notBeforeUtc}`. Только captured scope fingerprint, без token/cookie/raw headers. Один элемент на captured scope; serialized updates берут max not-before. Все правила читают общий набор перед каждым GET. Restart/delete/recreate rule не сбрасывают паузу; expired entries и scopes больше не настроенных accounts можно удалить при обычном validated save, но не вытеснять действующую паузу ради лимита. Бюджет — один элемент на configured captured scope; при невозможности сохранить валидный store dispatch fail-closed. Отсутствие accountCooldowns в schema 1 означает пустой список и нормализуется владельцем, unknown поля/версии по-прежнему сохраняются opaque.

## 5. ScheduleStateV1

| Field | Type / meaning |
| --- | --- |
| `scheduledRevision` | revision, которому принадлежит cursor |
| `timezone` | IANA/local timezone identifier для последнего вычисления |
| `evaluatedThroughUtc` | UTC clock high-water; не уменьшается при ручном переводе часов назад |
| `nextSlot` | `{atUtc, civilMinute}` следующего due slot |
| `lastClaim` | optional `{runId, revision, slotUtc, civilMinute, claimedAtUtc}` |
| `lastAttemptAt` | optional UTC timestamp |
| `lastFullSuccessAt` | optional UTC timestamp; не обновлять при skips/failures/incomplete |
| `lastResult` | optional durable completed/interrupted summary |

`civilMinute` — `YYYY-MM-DDTHH:mm` в сохранённом поясе. `atUtc` различает физические instants; civil high-water исключает повтор одного локального слота во время fallback. Новый timezone задаёт новый civil epoch и future cursor; прошлый processed UTC watermark не откатывается.

Implementation clarification (US3 first slice): новое disabled правило имеет
`state:null`, пока нет запланированного cursor. Enabled правило с null-state
невалидно. `lastClaim` также сохраняет `trigger: scheduled | catch-up`, чтобы
восстановить корректный interrupted result после перезапуска.

Для same-time-zone forward gap (suspend/resume) due slots coalesce; при catchUp=false processed cursor продвигается durable без GET. При timezone change rebase от now, исторические dates не replay.

Gap-классификация выполняется отдельно от rule state: ephemeral scheduler heartbeat `{lastEvaluatedAtUtc}`, `tickMs=30000`, `inactivityGapMs=90000`. Gap <90s, blur/focus и visibility event сами по себе не включают catch-up policy; startup или gap >=90s применяют её к пропущенным unclaimed слотам. Heartbeat обновляется даже при занятом runner; queued/running intents не переклассифицируются и не отбрасываются.

При claim `nextSlot` продвигается сразу в будущее от now; run сохраняет конкретный scheduled slot. После долгого run cursor повторно продвигается от completion. Между claim и completion running хранится как lastClaim без completed result; после restart выводится interrupted и не replay.

Состояния: disabled → idle → queued → claimed → running → completed/partial/failed/cancelled. `queued`/progress только в памяти; `claimed` durable до I/O. Старый результат не заменяется success при crash.

## 6. Run summary

```text
AutomationRunResultV1
  runId, revision, trigger: scheduled | catch-up
  slotUtc, startedAtUtc, finishedAtUtc
  kind: success | partial | failed | cancelled | interrupted
  counts: discovered, local, updated, current, skipped, failed, unprocessed
  problems: [{path?, reason, connectionId?}]   # max 200
  omittedProblems: nonnegative integer
```

Счётчики не пересекаются: `discovered = local + updated + current + skipped + failed + unprocessed` для завершённого captured scan; ошибки enumeration дают rule-level problem и incomplete state. Локальные заметки не errors. Полный успех: нет skipped/failed/unprocessed, scan завершён; пустая существующая папка — success zero. Время следующей попытки не подменяется lastFullSuccessAt.

Progress содержит processed/total текущего scan и active generation, не выводится как завершённый result. Persistent history хранит последний summary, не безграничный event log.

## 7. Pull target / evidence

`FolderPullTarget`: точные TFile identity/path/ctime, issue key, captured context, current mapping contract, original bytes/hash и rule revision. MetadataCache используется для enumeration hints, persisted frontmatter — для окончательной identity.

Проверенная принадлежность: существующий scoped exact file stamp или canonical provenance с уникальным configured account. Голый ключ, cache string hint и глобальный current connection недостаточны. Несколько совпадений → skip.

Существующий `RefreshBaseline` из `src/kanban/refreshBaselines.ts`:

- `key = JSON.stringify([capturedContext, path, ctime, issueKey])`;
- `contract` включает effective key/status roles, обе mapping directions/provenance, expand, reserved properties;
- `contentHash` — committed full bytes SHA-256;
- `updated` — verified remote timestamp.

Не добавлять второй baseline schema. Общие helpers извлекаются в `src/sync/pullEvidence.ts`; board service сохраняет совместимость текущего contract/key. Legacy note с role schema, не совпадающей с ordinary folder mappings, не получает автоматический fallback role: skip mapping/identity problem.

При rename/delete/scope change identity и evidence повторно проверяются; stale baseline не перепривязывает файл по ключу. Отсутствующий digest/evidence допускает только безопасный no-op verification либо skip, не запись.

`PullCommitReceipt` — ephemeral discriminated result `verified | unavailable`, owner `src/tools/mapObsidianJiraFields.ts`, verifier `src/sync/pullEvidence.ts`. Verified содержит operation identity, exact file identity/captured context/contract, remote updated и committed bytes; подтверждает complete mapping/sections и отсутствие вмешавшихся правок в проверяемых фазах. Unavailable несёт typed reason (`mapping-incomplete`, `intervening-edit`, `commit-unverifiable` и т.п.), не даёт права seed baseline и не становится durable permission. Ordinary command success без verified receipt не означает safe baseline. Последующий самостоятельный strict no-op bootstrap проверяет свой snapshot/contract заново.
