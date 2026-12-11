# Data model: mapping authoring и release evidence

Проектные типы, не новые persisted schemas. Existing shapes сохраняются:
`FieldMappingSettingsInterface`, `JiraFieldMappingString`, `RequestContext`,
`TimerData`. No raw samples in settings/logs.

## AuthoringSession

- `sessionId`, `generation`, `disposed`.
- `draft`: MappingDraft; `sample`: IssueSampleState.
- `template`: TemplateContextState; `noteInput`: NoteValueState.
- `tests`: ordered TemporaryTest[]; `previewCapability`: CapabilityState.
- `selectedRowId`, editor focus/scroll/folds — ephemeral UI state.

Владелец — plugin-scoped session с native Modal child/UI owner.
Закрытие после принятого Save/Discard очищает session; collapse/view context
не должен вызывать save. Forced unload отменяет operations, удаляет private
samples; отмена shutdown не обещается. Повторный render не создаёт второй draft.

## MappingDraft / MappingRow

- `baseSnapshot`: exact persisted fieldMappingsStrings + validation flag и
  применимая authored builtin revision; сравнение без reordering.
- `baseGeneration`: optimistic token, `editRevision`, `dirty`.
- `rows`: `{rowId, fieldName, jiraFieldName?, fromJira, toJira}[]`; modal редактирует одну запись.
- `status`: clean | dirty | applying | conflict | save-error. Persisted
  `enableFieldValidation` сохранён инертным для совместимости, UI toggle отсутствует.
- `diagnostics`: field/row + code; без исполнения выражения.

`rowId` не persisted key. Имена непустые после trim, unique после принятых
правил settings; unsafe prototype names не могут стать присваиваниями Object.
Не менять expression text без явного edit; whitespace не нормализовать
незаметно при сохранении. Пустое направление сохраняет legacy null semantics.
Record строится только после duplicate/shape validation.

Transitions:

```text
clean --edit/copy--> dirty
dirty --record Save--> applying --confirmed save--> clean(new base)
applying --precondition/ownership failure--> conflict(draft retained)
applying --save failure--> save-error(draft retained)
dirty/conflict/save-error --explicit Discard--> clean(latest applied state)
```

Editing во время applying блокируется либо отдельная edit revision сохраняется;
первый вариант выбран для простоты. Double Save single-flight.
Discard при внешнем изменении читает актуальное applied state, а не восстанавливает
устаревшую копию в settings. Конфликт не auto-merge.
Встроенные копии — обычные draft rows; original никогда не мутируется.

## IssueSampleState

- `status`: empty | loading | ready | stale | error.
- `requestId`, `generation`; captured context в памяти.
- `issueKey`, `fields`, `expand`, `fetchedAt`, `sourceRevision`.
- `data`: JSON tree, private in-memory only.
- `reason`: typed no-sample/fetch-failed/context-changed/source-changed.

request captures current source atomically; completion publishes only matching
session/generation/context. Error может сохранить прежние bytes как stale,
но автоматический preview нового контекста требует актуального sample. Credentials никогда
не становятся полем sample/worker payload.

## TemplateContext / NoteValue

- `source`: template | manual | note.
- `fileStamp?`: path, ctime, mtime, size, read generation.
- `frontmatter`: validated JSON-like object; `body`: marker name → string.
- `fieldSelection`: source namespace + path segments, не executable text.
- `value`: tagged absent/undefined или JSON value.
- `provenanceLabel`, `status`: ready | stale | missing | invalid.

Read note из одного text snapshot; YAML non-JSON values либо преобразуются
с явно показываемым типом по согласованному JSON contract, либо invalid.
Не молча превращать Date/NaN/alias в другой тип. Для первоначальной реализации
выбрать JSON-compatible scalar/array/object schema, unsupported YAML tags —
visible unsupported input. Body marker text остаётся string.
Note rename/delete/modify и template switch инвалидируют result.

## CompletionCandidate

- `root`: issue | data_source | value.
- `segments`: `(string | number)[]`.
- `kind`: object | array | string | number | boolean | null | unknown.
- `displayPath`, safely escaped insertion, bounded example label.
- `sourceRevision`, `partial`: если индекс ограничен.

Не сериализуется. Ограничение completion index: depth 32, 50 000 nodes,
max 100 displayed matches; явно indicate partial, manual typing сохраняется.

Текущий `MappingCompletionIndex` хранит `partialRoots` вместе с `partial`:
имена только тех пространств (`issue`, `value`, `data_source`), где достигнут
depth/node budget. Merge сохраняет уникальные имена. Ограничение количества
видимых matches само по себе не выставляет partial. UI использует эти метаданные
для advisory у соответствующего редактора; вычисление остаётся lazy/token-cached,
смена входов убирает устаревшее пояснение без нового preview/fetch из самого hint.
Полный JSON inspector не обрезается по этим лимитам.

## TemporaryTest / PreviewRequest / PreviewResult

- Test: id, direction, expression, editRevision, explicit input selection.
- Request: id, session/generation, expressionRevision, sourceRevision,
  direction, normalized source, apiVersion, issue/data_source **или** value,
  policyRevision, helperRevision.
- Result: matching request token, status, tagged output/diagnostic,
  elapsedMs, truncated flag if output display ограничен.

States: idle → running → success | expression-error | timeout | memory-limit |
output-limit | unsupported-input | unsupported-output | cancelled | unavailable.
Любая смена source/expression помечает прошлый result stale; он может остаться
виден с source label, но не считаться текущей проверкой.
Не возвращать guest object/function reference в host.

Output envelope различает `undefined`, `null`, `false`, `0`, empty string,
JSON object/array и non-finite number (unsupported-output с отдельным label).
Cycles/function/symbol/BigInt/Promise — unsupported-output, не «успешный пустой JSON».
Ни result payload, ни source не пишутся в технические журналы.

## CapabilityState

- `status`: checking | available | unavailable.
- `engineRevision`, `helperRevision`, supported host capability stamp.
- `reason`: worker-unavailable | wasm-unavailable | engine-load-failed |
  helper-unavailable | policy-incompatible.

Доступность не выводится только из Platform.isDesktop. Cached capability —
в памяти на время host lifecycle, не cross-version persisted promise.

## TimekeepAnalysis

- `kind`: valid | warning | malformed.
- `data`: structurally valid TimerData для valid/warning.
- `warnings`: `{code:"end-before-start", entryPath:number[]}[]`.
- `excludedCount`, `milliseconds`, `running`, `currentMilliseconds`.

warning leaf остаётся в original data, исключается только из суммы.
malformed не имеет writable TimerData. Строгий `validTimerData` сохраняет
прежний boolean contract для note-copy. Новая tolerant card analysis не
выдаётся этому caller под тем же именем.

## ReviewFinding / Disposition

- `sourceRevision`, tool/rules versions, check, ruleId, originalSeverity.
- relative file, location, message, stable content fingerprint.
- `status`: fixed | accepted-warning | optional | unverified.
- reason, risk, maintainer acceptance reference; candidate commit.

Error cannot be accepted-warning. Missing coverage — отдельная execution
failure независимо от advisory severity. Baseline не «разрешённое число»:
новые места не поглощаются исчезнувшими старыми.

## ReleaseDeliveryEvidence

- pluginId, targetVersion, immutable tagCommit.
- expected manifest/main/styles hashes; release URL.
- publishedAt, deadlineAt (= publishedAt +24 h), checkedAt, nextCheckAt?.
- `review`: risks | explicit-rejected | pending | unknown с official source.
- `listing`: listed | not-listed | unknown.
- `delivery`: pending | confirmed | rejected | check-error | blocked.
- exact installed version/hashes, actual host version и isolated fixture ID.
- sanitized reason + next action.

confirmed только listing + exact installed version/assets match. Название
«Current version» на странице не заполняет installedVersion.
404/not-listed само по себе не даёт rejected. Состояние blocked после
deadline не исключает явную повторную проверку позднее; history evidence
append-only, tags/releases не меняются.
