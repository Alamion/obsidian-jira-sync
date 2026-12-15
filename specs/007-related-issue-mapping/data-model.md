# Data model: related-issue mapping

Документ описывает целевой полный контракт; реализованный первый срез и ограничения
зафиксированы в [evidence.md](evidence.md) и project skill. Источник продуктовых требований —
[spec.md](spec.md), семантика исполнения — [contracts/runtime.md](contracts/runtime.md).

## 1. Persisted mapping record

Расширение текущей записи `fieldMapping.fieldMappingsStrings[fieldName]`:

| Поле            | Тип / значение                   | Правило                                             |
| --------------- | -------------------------------- | --------------------------------------------------- |
| `fromJira`      | существующая строка              | точный authored source, не переписывается           |
| `toJira`        | существующая строка              | явная исходящая политика; `null` отключает отправку |
| `jiraFieldName` | существующая опциональная строка | не переопределяет источник чтения                   |
| `related`       | отсутствует или opaque metadata  | отсутствие = точное legacy поведение                |

`related` после проверки:

```text
RelatedMappingConfigV1 {
  schemaVersion: 1
  sources: RelatedSourceSpec[1..4]
}
RelatedSourceSpec {
  alias: string
  selector:
    { kind: "link", typeName: string, direction: "inward" | "outward" }
    | { kind: "parent" }
    | { kind: "subtasks" }
}
```

Alias — `[A-Za-z][A-Za-z0-9_]{0,31}`, уникален внутри записи;
`constructor`, `prototype`, `__proto__` запрещены. `typeName` — непустая точная
строка Jira type.name до 128 символов, без trim/rename нормализации при чтении.
Не содержит URL, connection ID, expression, JQL или поля с credentials.
Сопоставление имени типа и alias case-sensitive; alias не является путём к объекту.

Schema v1 с неизвестными ключами или неподдерживаемой формой не «исправляется»
валидатором: payload сохраняется opaque/unavailable, иначе будущая семантика
могла бы быть молча проигнорирована. Отсутствующее `related` и malformed present
payload — разные состояния. Ограничения на explicit Save проверяются до записи.

При rename metadata переносится с записью; remove удаляет только эту запись.
Неизвестные соседние строки/ключи и их порядок сохраняются. Явное отключение
related удаляет только его metadata после проверки dirty draft, не переписывает
выражения. Если после этого выражение всё ещё обращается к `related`, preview
показывает ошибку, а не исправляет код.

## 2. Runtime settings state

```text
RelatedConfigState =
  legacy
  | ready { config, canonicalSignature }
  | unavailable { raw, reason: "schema" | "shape" | "limit" }
```

`loadSettings` компилирует legacy rows как прежде. Для ready rows включает
extended parameter mode и переносит metadata в runtime mapping. Unavailable row
остаётся заблокированной записью в объединённом mapping, не исчезает и не
открывает fallback на builtin с таким же именем. Compile не исполняет выражение.
Runtime descriptor `relatedState`/metadata учитывается settings snapshot.

Нельзя использовать derived mapping для identity/key/status role или move target.
Роль определяется фактическим caller configuration, не только именем локального
поля. Guards в capture/preflight срабатывают до Jira mutation и local write.
Полный pull обычных derived полей и явный To Jira основной задачи остаются
поддерживаемыми; записи в задачу-источник не добавляются.

## 3. Captured operation

| Поле               | Назначение                                                       |
| ------------------ | ---------------------------------------------------------------- |
| `context`          | существующий RequestContext: account/base/API intent             |
| `ownerGeneration`  | активность import/rule/modal/plugin                              |
| `mappingSignature` | source + canonical metadata + feature policy                     |
| `mainIssue`        | оригинальный проверенный full GET object с provenance            |
| `targetIdentity`   | TFile/path/ctime и original bytes либо template identity         |
| `activeProperties` | реально присутствующие, не защищённые frontmatter/body поля      |
| `deadline`         | shared 20s related preparation deadline                          |
| `readObservations` | ограниченные status/Retry-After события для существующего runner |

Нет сохранённых raw payloads, global selected-account переключения и отдельной
lease задачи-источника. Существующая lease основной задачи удерживается через
capture/read/commit; источники только читаются.

## 4. Relation and candidate identity

```text
RelationDescriptor {
  kind: "link" | "parent" | "subtasks"
  direction?: "inward" | "outward"
  typeName?: string
  typeId?: string
  relationId?: string
}
RelatedCandidate {
  key: string
  canonicalId?: string
  relations: RelationDescriptor[]
}
```

Ключи проверяются существующим issue-key validator и ответом scoped GET.
REST id уточняет identity на том же сервере, не заменяет проверку textual key.
Повторные links к одному источнику не удваивают `.all()` и сумму; relation metadata
сохраняет все ребра. Две противоречивые identity одного ключа — failed snapshot.
Одинаковые keys на разных captured scopes не объединяются.

Коллекции сортируются стабильно по key/id, но mapping задаёт смысловой выбор
явно. Присутствие self-link не запускает повторный GET основной задачи.

## 5. Ephemeral resolver snapshot

```text
RelatedSnapshotV1 {
  schemaVersion: 1
  policyRevision: "related-read-v1"
  sources: {
    [alias]:
      { state: "ready", issues: JiraIssue[], relationsByKey: object }
      | { state: "failed", reason: RelatedFailureCode }
  }
}
```

Готовый пустой `issues: []` означает подтверждённое отсутствие видимых кандидатов,
не ошибку. Ошибочная коллекция не содержит usable partial issues.
`loading/stale` — состояния controller до создания snapshot, не success values.
Один shared GET может наполнять несколько source collections; snapshots для
разных mapping records изолированы по alias scope.

`RelatedFailureCode`: `invalid-config`, `incomplete-main`, `invalid-relation`,
`ambiguous-type`, `ambiguous-selection`, `unknown-alias`,
`identity-mismatch`, `source-unavailable`, `auth-failed`,
`http-failed`, `transport-failed`, `deadline`, `source-limit`, `input-limit`,
`stale-context`. HTTP status и Retry-After остаются отдельными bounded metadata
на стороне host/runner, не message/body/credential в snapshot.

`ambiguous-type` означает разные Jira type IDs под одним выбранным typeName;
`ambiguous-selection` — более одного совпадения `.one()` после predicate;
`unknown-alias` — обращение к alias вне конфигурации данного record.
Эти категории одинаковы в runtime, guest protocol и UI; generic expression error
не должен скрывать known related failure. Selection/alias failures возникают
на evaluation этапе, а не превращают ready source в ошибку транспортного чтения.

## 6. Evaluation context and trace

```text
RelatedEvaluation {
  context: { all(alias), one(alias, predicate?) }
  consumedAliases: Set<string>
  selectedKeys: Set<string>
  failure?: RelatedFailureCode
}
```

Контекст создаётся заново для каждой invocation на detached data. `.all` регистрирует
рассмотренную коллекцию; `.one` дополнительно регистрирует выбранный key.
Unknown alias, source failure, ambiguous singleton устанавливают sticky failure.
Функции выполняют только локальные проверки и не читают host/network.
Ни одна функция/Set/host object не переносится через Worker: переносится plain
snapshot; guest создаёт локальный контекст и plain trace сам.

Отчёт не утверждает точное происхождение каждого символа результата произвольного JS.
Для `.all().filter()` показывает рассмотренные задачи; для `.one()` — также
единственный выбранный источник. Ошибка, пойманная самим выражением, сохраняет
failure в результате evaluation и запрещает commit.

## 7. Prepared projection

```text
PreparedRelatedPull {
  originalContent
  projectedContent
  projectedFrontmatter
  mappingSignature
  context
  targetIdentity
  trace
}
```

Создаётся strict projector только после related preparation; все mappings этой
заметки вычисляются до write. Inside `vault.process` повторно проверяются identity,
context, ownership/mapping policy и точное равенство исходных bytes, затем
возвращаются уже вычисленные bytes без повторного исполнения выражений.
Для новой заметки аналогично проверяются template/current intent/path перед create.
Existing receipt получает exact committed/readback content; snapshot не считается
самостоятельным свидетельством успешной записи.

## 8. State transitions

1. Settings: `legacy` либо `ready/unavailable`; только explicit Save меняет запись.
2. Editor: `idle → loading → ready | failed`; source intent edit →
   `stale/idle`; dispose → terminal, late publication запрещена.
3. Pull: `capture → full-main → discover → fetch → evaluate → prepared → guarded
commit → exact readback → receipt`.
4. Ошибка consumed source/limit/ambiguity → no prepared write, прежняя заметка
   сохраняется; `ready([])` → выражение вправе применить fallback.
5. Локальная правка, смена mapping/account/generation до commit → stale, no write.
6. Timeout закрывает логическое ожидание; физический permit возвращается только
   после завершения HTTP. Unload не делает late responses актуальными.
7. Baseline после успешного readback хранится как прежде; следующий related pull
   всё равно проверяет источники, а не только updated основной задачи.
