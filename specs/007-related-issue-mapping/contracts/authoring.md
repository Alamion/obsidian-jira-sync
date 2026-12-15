# Authoring and preview contract

**Status**: planned extension existing mapping modal, не готовый новый интерфейс.

## 1. Entry and controls

Вход прежний: Settings → Jira Issue Manager → Field mapping → Add/Edit.
Сохранение только через существующий record Save; закрытие dirty draft —
Continue/Discard. Нет нового command, editor window или глобального Apply.

В From Jira добавляются native controls:

- Явное включение связанных источников для этого record.
- До 4 source rows: alias, relation kind; для link — type name и inward/outward.
  Add/Remove используют existing ButtonComponent patterns.
  Уточнение review: при одном source поле alias скрыто и вызовы без имени
  используют его независимо от внутреннего имени. Имена нужны для выбора между
  несколькими sources; их редактор остаётся за пределами текущего slice.
- Type name можно ввести вручную; готовые варианты берутся из текущего sample,
  не из обхода всех Jira schemas/подключений. Snapshot показывает реальные labels.
- `Fetch related examples` — явный native button, disabled без актуального
  fetched main sample/выбранного подключения. Кнопка не сохраняет record.
- В ручном JSON mode — plain related snapshot input по runtime schema и локальная
  структурная проверка; никаких requests. Малые fictional fixtures доступны
  в quickstart/test vault.
- Существующий JsonInspector показывает основной issue либо related data по
  native selector. Переиспользуется тот же inspector shell/search/fold/copy,
  не добавляется второй полноэкранный viewer.

Изменение connection/key/mode/manual issue/source config инвалидирует related
sample и From Jira main/temporary results. Конфигурация source rows входит в
dirty draft и Save snapshot. Смена только To Jira value не запускает related fetch.
Изменение expression автоматически обновляет preview по текущему snapshot
с существующим 450ms debounce, но не запускает новые сетевые запросы.

Если основной fetched sample был получен с narrowed fields, explicit Fetch related
сначала запрашивает полный main sample через расширенный режим существующего
`MappingSampleController`, затем захватывает его новую revision и начинает related
preparation. Перезахват разрешён только для собственной успешной upgrade при
неизменных key/account/source-config intent; внешнее переключение отменяет действие.
Нельзя сохранять related snapshot под старой main revision или создавать второй
независимый main sample cache.

## 2. UI states

| Состояние                         | Представление и разрешённые действия                                            |
| --------------------------------- | ------------------------------------------------------------------------------- |
| Feature off                       | прежние controls и previews, ноль related requests                              |
| Config invalid                    | конкретная field validation; Save блокирован для недопустимой новой config      |
| Sample idle/stale                 | требуется explicit fetch или manual data; прежний результат не используется     |
| Loading                           | одна bounded state строка; поздняя публикация после смены intent запрещена      |
| Ready empty                       | явно «подходящих связанных задач нет», это не ошибка чтения                     |
| Ready values                      | source aliases, keys и локальные примеры, результат preview                     |
| Source failure                    | безопасная категория/status; preview с обращением к alias неуспешен             |
| Ambiguous `.one`                  | отдельная ошибка выбора; предложение уточнить predicate/использовать `.all`     |
| Future/corrupt persisted metadata | видимый unavailable record; raw не сбрасывается при открытии/сохранении соседей |
| Unsupported preview target        | текущая unavailable copy; редактирование и допустимый Save работают             |

Операционные успех/ошибка fetch/save — Notice, не постоянно добавляемый banner.
Inline остаются только актуальные validation, pending/stale/input error объяснения.
Trace — часть текущего результата preview, не история операций.

## 3. Guest protocol and parity

Расширить `PreviewRun` optional plain `relatedSnapshot` и `relatedEnabled`;
`prepare.ts` проверяет schema, own-data descriptors и **суммарный** input budget.
Публичный четвёртый аргумент создаётся внутри guest из pure shared accessor source.
Ни credentials, ни RequestContext, ни App, ни host callbacks в Worker не передаются.

Existing serializer возвращает значение плюс ограниченный plain trace/typed
related failure. Failure latch проверяется до return success, в том числе при
пользовательском `try/catch`. Сериализация/передача остаются tagged/bounded;
новые поля trace валидируются client protocol, не доверяются произвольному guest output.
`ambiguous-selection`, `ambiguous-source`, `unknown-alias` и `ambiguous-type` остаются отдельными
typed categories из data-model; их UI copy и runtime/guest assertions не
подменяются общим expression-error.
В preview protocol это `status: "related-error"` с полем `relatedFailure`,
содержащим один из `RelatedFailureCode`; runtime error использует тот же code.
Обычная ошибка пользовательского JS без related failure сохраняет прежний
`expression-error`. Client валидирует enum и bounded trace до публикации.
Helper/policy correlation обновляется для нового backend так, чтобы late old
responses не принимались текущим client. Legacy runtime authored identities
от этого не меняются.

Runtime и guest используют один authored pure accessor; shared build embedding
расширяет текущий `scripts/mapping-preview-build.mjs`. Сам compiler остаётся
trusted runtime only; preview не получает fallback на `safeStringToFunction`.
Новые helper resources офлайн входят в существующий main.js.

Изолированный fixed authored reference corpus проверяет `.all/.one`, predicates,
fallback, aggregation, empty/failure/ambiguity и caught-error latch; пользовательский
source никогда не выполняется в host ради сравнения результатов.

## 4. Suggestions and provenance

- Static completions объясняют `.all(alias?)`, `.one(predicate?)` и
  `.one(alias, predicate?)`; имя обязательно только при нескольких sources.
- Данные samples индексируются существующим `mappingCompletionIndex` по plain
  корню `related_data.<alias>[index]`, который явно обозначен как справочный
  индекс sample, **не исполняемый корень expression**. Вставляемые options для
  выражения используют реальный синтаксис `related.all("alias")[index]...`;
  статический accessor не вызывается ради completion.
- Partial/depth/option budgets и Tab/Enter/touch behavior сохраняются. Если
  source failed, никаких фиктивных field suggestions из прежнего snapshot.
- Показывать alias и рассмотренные keys; `.one` дополнительно даёт selected key.
  Для произвольного `.all().map/filter` не показывать недоказанную единственную
  задачу как «точный источник». Нет автоматической записи trace в frontmatter.

## 5. Native UI acceptance

До правок снять baseline существующего mapping modal. После **последней** UI-правки
лично проверить свежие screenshots реального Obsidian: EN/RU, light/dark,
normal и narrow modal, loading/empty/error/ambiguous/dirty-close. Проверить
Tab/Enter/Escape, кнопки fetch/remove, CM popup clipping, длинные alias/type labels,
scroll ownership, JSON expand/restore и modal disposal.

Мобильный UI проверять на фактическом устройстве по existing device harness;
desktop narrow screenshot не считается phone evidence. Не менять preview allowlist
по результату одного нового desktop теста. Unsupported platforms должны сохранить
редактирование/Save и ясную unavailable state.

Reuse owners: `MappingAuthoringModal.ts`, `MappingSampleController`,
`mappingRecords.ts`, `TemporaryTests`, `JsonInspector`, `inspectorLayout`,
`src/styles/{mapping-editor,json-preview}.css` и native Obsidian controls/Notice.
