# Research: mapping authoring, Timekeep и release readiness

**Дата**: 2026-12-08. Read-only discovery; native spike/прототип не запускались.
Решения ниже — design, не описание shipped behavior.

## R1. Общий sample controller и scoped transport

**Decision**: единый session-local controller для raw issue и editor,
с immutable sample и монотонной generation. Reuse
`src/api/issues.ts:fetchIssue(plugin,key,context,fields,beforeDispatch)` и
`src/tools/kanbanConnection.ts:captureRequestContext/resolveContextConnection`.
Снимать fields/expand и connection до await; fetchIssue уже снимает expand при
вызове. На dispatch/retry проверять session generation и captured authority,
на completion — ещё source token. Смена connectionId/base/account/API/credentials
делает пример stale и запрещает его неявное использование в новом контексте.

**Rationale**: `FetchIssueComponent` сейчас fetches через активное подключение
и не отбрасывает поздние ответы. Механизм GET уже есть; дублировать auth/retry
или переключать глобальный currentConnectionIndex не нужно.

**Alternatives**: два связанных поля issue с отдельными fetchers дают races;
привязка только к DOM поля ломает lifecycle. Размещение UI не является identity.
Debounced read допустим; debounced execution выражения — нет.

## R2. Source data и note/template semantics

**Decision**: template читается как текст, не исполняется. YAML и body marker
discovery reuse `yaml` + `src/tools/sectionTools.ts`. Представление:
`frontmatter.<path>` и `body.<markerName>` в selector/context inspector;
в expression `toJira` поступает только выбранное `value`, а не выдуманный
параметр `note`. Его completion идёт по этому value. Для `fromJira`
`data_source` — отдельный видимый JSON object; template помогает выбрать
frontmatter/body context, но не подмешивается молча в аргументы.

**Rationale**: production contract — `(issue,api_version,data_source)` /
`(value,api_version)`. `commonPrepareData.ts` объединяет body с frontmatter,
где frontmatter имеет приоритет; `applyJiraDataToLocal` запускает отдельные
проекции frontmatter/body. Новый editor должен объяснять эти различия.

**Read-only implementation**: один `Vault.read` выбранной заметки, из тех же
bytes parse YAML/markers; source stamp path/ctime/mtime/size + generation.
Не вызывать `prepareJiraFieldsFromFile`: он использует processFrontMatter.
`readJiraFieldsFromFile` не пишет, но объединяет cached content/metadata;
для точного preview выбрать one-snapshot parser. Frontmatter duplicate keys,
unsafe aliases/unsupported values — диагностика, не угадывание.
При совпадении body/frontmatter имени selector показывает источники отдельно,
а combined production-like выбор явно показывает frontmatter precedence.

**Alternatives**: выполнение template engine и создание временной заметки
нарушают no-write; кеш без stamp скрывает другой вход. Arbitrary markdown
headings не считать body fields — только поддерживаемые Jira markers.

## R3. Draft, persistence и закрытие

**Decision**: draft — ordered rows со стабильным UI id, исходным persisted
snapshot и independent edit revision, не mutable settings. Не терять duplicate
names через Record до валидации. Add/remove/reset/Load Defaults/selective copy
меняют draft; Apply — единственная запись mapping settings, включая validation
toggle. Не сохранять на hide и initialization.

Commit reuse `PropertyOwnershipCoordinator.applyMappings`:
расширить необязательной expected-mapping precondition, проверить её внутри
`saveSettings(update)` под policy lock; сохранить unknown settings и сохранить
очередь глобальным single owner. Проверка только перед await недостаточна.
Нельзя менять salts/ordering `mappingContract.ts`.

**Rationale**: текущий hide вызывает save, reset/defaults записывают сразу,
collect из DOM теряет duplicate names; main.saveSettings публикует patch только
после saveData, что пригодно для failed-save сохранности.

**Close decision**: открыть единый authoring workspace из Field mappings
через native Modal с guarded close; inline settings оставляют entry и context.
Close/Escape/backdrop/mobile back → одна трёхвариантная native confirmation,
Apply await success, Discard explicit, Cancel stays. Reuse ConfirmModal layout,
расширив поддерживаемый вариант third action, не делать overlay вручную.
`SettingTab.hide(): void` не имеет public veto; не патчить private app.setting,
не перехватывать всю навигацию Obsidian DOM-listeners.
Forced unload не может обещать cancel: очистить samples/worker и не сохранять
черновик как действующий; crash recovery явно вне scope.

**Alternatives**: inline-only editor без close veto не удовлетворяет US2;
автосохранение в plugin settings или localStorage нарушает draft/privacy.
Modal направление прошло actual-host desktop prototype approval T013;
production Apply/Discard и target acceptance остаются будущими проверками.

## R4. CodeMirror вместо параллельного editor/viewer

**Decision**: CM6 editor с JavaScript language и local completion source;
JSON inspector — read-only CM6 с JSON language, folding/search и full document.
Использовать externalized host state/view/language/search/autocomplete,
объявить используемые direct devDependencies явно, сохранить singleton state.
`@codemirror/lang-json` — небольшой оправданный language adapter; highlight.js
удалять только после проверки всех callers. Стили остаются у
`mapping-editor.css` / `json-preview.css`, без default full theme/basicSetup.

**Rationale**: пакеты CM6 уже есть, runtime externals прописаны в
`esbuild.config.mjs`; нет готового completion consumer. Нужны cursor completion,
accessible Find и syntax-aware fold; highlight.js только раскрашивает DOM.
Самодельное дерево потребовало бы собственного search/reveal/selection/copy/ARIA.

**Completion**: Acorn parsing / tolerant lexical prefix extraction, только
own JSON properties; paths хранить массивом сегментов, numeric indices явно,
не конкатенировать untrusted keys в JS. Dot только для допустимого identifier,
иначе bracket JSON escaping. Не обращаться к getters/prototype; ключи
`__proto__` отображать как данные, не записывать в обычный prototype-bearing map.
Пустые/null branches имеют тип, не выдуманную схему.

**Inspector**: отдельный immutable full JSON text, Find по буквальному
case-insensitive substring ключей/значений; prev/next цикличны, count виден,
Escape закрывает Find и возвращает focus. Ctrl/Cmd+F только внутри inspector;
touch toolbar видим. Reveal раскрывает ancestors и прокручивает match;
Copy full копирует original full text независимо от folds/search.
One full buffer/viewport drawing; индекс chunked и cancellable, не DOM traversal.

**Alternatives**: EditorSuggest для markdown не равно completion в Settings;
TemplateSuggest reuse только для file picker; новый UI framework/viewer не нужен.
Отдельный host без CM capabilities: текстовое редактирование сохраняет draft,
но Find/fold acceptance не закрывается fallback без полноценной проверки.

## R5. Изоляция preview: выбранный feasibility path, не security claim

**Evidence**: в source/dependencies нет interpreter/sandbox. Старый evaluator
`new Function` + `with(context)`; deny-list не является границей безопасности.
`validateFunctionStringBrowser` тоже выполняет выражение. Изолированный E2E
vault/profile — тестовая среда, не sandbox JS.

**Decision**: G1 spike — QuickJS/WASM в dedicated Web Worker. Сам worker —
transport/watchdog и защита UI от зависания, **не граница доступа**.
Untrusted JS выполняется только guest engine без bindings к host. Конкретный
кандидат: `quickjs-emscripten-core` 0.32.0 и одноимённой версии release-sync
variant; pin/integrity/license/audit перед экспериментом. WASM и worker source
embedded в main.js, loader получает bytes, не fetch/fs/CDN. Три assets сохраняются.
Пакет ещё не установлен и security audit проекта не выполнен.

**Rationale**: upstream поддерживает runtime memory/stack limit и interrupt
handler; нет host APIs по умолчанию. README прямо говорит, что библиотека
не проходила security audit; это кандидат с проверяемыми ограничениями,
а не обещание абсолютной защиты. Решение production adoption только после G1.

**Boundary**:

- input только plain serialized data + source + fixed policy/helper revision;
  no plugin/App/functions/credentials/path outside selected value.
- compile, execute, helper calls и output serialization внутри guest;
  no module loader, network bindings, timer/console host callbacks.
- shared normalization source извлечь как pure text operation из
  convertFunctionString, сохраняя exact current semantics для sync.
  Не использовать Function-based validator при вводе или Test.
- trusted conversion helpers собирать из тех же `markdownHtml.ts` /
  `markdownToAdf.ts` в guest-only source build; не вызывать их в host по callback
  с неконтролируемыми guest arguments. guest-local console no-op, не logger.
- `this`, constructor chains, eval/Function остаются внутри guest. Возможность
  guest-JS evaluation не даёт host-JS evaluation.
- политики/лимиты из plan применяются до входа, во время execution и сериализации;
  не применять безлимитный `dump` перед проверкой output size.
- Promise/function/symbol/BigInt/cycle/invalid JSON result → explicit unsupported
  output; undefined/null/nonfinite отмечаются разными tagged states.
- закрытие/смена inputs/новый Test отменяет operation, terminates worker при
  необходимости; late response не публикуется. Per-run context dispose;
  не переиспользовать изменённый guest state между тестами.

**Alternatives rejected**: main realm/iframe with same privileges, Node vm,
bare Worker с удалённым fetch, deny-list/AST blacklist — не выполняют FR-010;
iframe CSP без Node proof не достаточен. Самодельный AST interpreter требует
реализации значительной JS-семантики и helpers; только path evaluator ломает
совместимость. QuickJS release async/Asyncify не нужен для sync mapping contract.

**G1 proof**: actual-host desktop/minimum host и physical mobile capability
matrix; constructor/this/Function/import/process/require/fetch/WebSocket escapes,
prototype pollution, infinite loop, regex stall, heap/stack/output abuse,
cancel/reopen, handle leaks, helper parity, bundle/offline startup.
Guest memoryLimit не считать доказательством total WASM/host-memory bound:
worker RSS/heap и disposal проверяются отдельно.
Если worker/WASM/CSP/required helper parity не проходит — preview unavailable
на этом target, никаких implicit JS substitutions.

**Sources** (прочитаны 2026-12-08, remote main изменяем):
<https://github.com/justjake/quickjs-emscripten>,
<https://registry.npmjs.org/quickjs-emscripten-core/latest>
(registry response 0.32.0, MIT). Upstream API docs не являются native evidence.

## R6. Bounded settings inventory

**Decision**: применять одну policy ограниченной высоты, но стили оставлять
существующим component owners. Inventory проверен по current renderers:

| Owner                                                     | Растущая область                                     | Действие                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| FieldMappingsComponent                                    | mappings, examples/builtins, temporary tests/results | bounded list/output, отдельные неподвижные actions                                             |
| FetchIssueComponent                                       | raw issue                                            | shared bounded JSON inspector                                                                  |
| TimekeepSettingsComponent                                 | all-periods-display / group entries                  | bounded outer content; без нового history search/filter                                        |
| AutomationSettingsComponent                               | rule list                                            | bounded list, не прятать Add                                                                   |
| KanbanSettingsComponent → SettingsEditor/CardLayoutEditor | layout/catalog rows                                  | inventory inner lists и bounds; не вкладывать второй бессмысленный scroll                      |
| ConnectionSettingsComponent                               | connection selector                                  | native select уже управляет списком; форма одной connection не является неограниченным списком |
| TemplateSuggest / JQL presets                             | popup/result lists                                   | native bounded suggestion/result owners; проверить edges/portals, не оборачивать всю форму     |

Не добавлять общий giant settings scroller поверх всех секций. Попап completions
привязан к ownerDocument/activeWindow, не обрезается overflow; cleanup lifecycle.

## R7. Timekeep: отделить warning от unsafe structure

**Decision**: сохранить exported strict `validTimerData` для caller
`src/file_operations/kanbanNoteActions.ts` (копирование/очистка заметки).
Добавить отдельный analysis result для card parser: readable-with-warnings
только для structurally valid leaf с finite start/end и end < start.
Не превращать отсутствующие поля, неверные даты, группы с timestamps,
превышение depth/count и unreadable JSON в управляемые данные.

**Rationale**: relaxed strict validator затронул бы не только карточки.
Сейчас `timerBlocks` делает data null при любом reversed interval, и UI
отключает action при !block.data. Нужен diagnostic-bearing parse, не
`Math.max(0, duration)` как маскировка повреждения.

**Decision**: сумма исключает warning leaves; warning count/path доступны
без payload в логах. Start добавляет root leaf; Stop оставляет current semantics:
завершает корректные активные листья выбранного счётчика, не другого tracker.
Старые завершённые (в том числе ошибочные) значения и unknown fields неизменны.
Future-start active не исправлять; stop остаётся blocked, как существующий test.
Raw expected block/index/count и vault.process сохраняются; error/uncertain
по-прежнему требуют refresh, не автоматически replay.

**Alternatives**: блокировать всё — отвергнуто сопровождающим; отрицательная
длительность уменьшает сумму — отвергнуто; автоисправление старых записей —
вне scope. Разрешить любое повреждённое JSON дерево для записи — unsafe.

## R8. Release research

Реестр источника и исходные observations:
[release-readiness.md](release-readiness.md).
Техническое решение и exact-version gate:
[contracts/release.md](contracts/release.md).
GitHub success не подменяет catalogue delivery.

### Public evidence 2026-12-08

Read-only research обнаружил public page
<https://community.obsidian.md/plugins/jira-sync>: Current version 1.9.0,
Review: Risks (1 high, 37 medium, 16 info), disabled Add to Obsidian.
High finding — iOS lookbehind; ссылки pinned к
`20fca9c9f47d89caec101dc03c979c49abfb015b`. Public API
<https://community.obsidian.md/api/v1/plugins/jira-sync> возвращает 404/not-found;
в mirror `obsidianmd/obsidian-releases/community-plugins.json` plugin ID отсутствует.
Совокупность подтверждает отсутствие installable listing, но **не доказывает
официальный rejected verdict или единственную причину отсутствия**.
Public per-version review 1.8.0 не найден; его статус неизвестен.
`Current version` и RSS отражают GitHub releases даже для unlisted plugin;
они не являются доказательством каталожной доставки.

### Official tooling decision

**Decision**: оставить существующие check/release workflow owners. Scanner
gate — тонкий project adapter pinned official scanner rules/config, с raw
JSON и исходными severities, отдельной tools-only dependency областью.
Root Yarn 1 frozen install, lint/test/locales/audit/build остаются неизменными.
И toolchain устанавливать Yarn с отдельным committed lockfile, не npm в корне.
Tools source предполагается в `tools/obsidian-review/`, runner —
`scripts/scanner-preflight.mjs`; runtime bundle их не импортирует.
Нельзя игнорировать новые production paths или runtime WASM/worker build.

Reference action:
`obsidianmd/obsidian-workflows@8167caed39664214d82c86fdfa32e06d8d55f61d`
(исследованный v1.2.3). Подтверждено чтением `src/lint.ts`, `src/main.ts`,
`src/deps.ts` этого commit:

- scanner ESLint 9.37.0 / eslint-plugin-obsidianmd 0.4.1 /
  typescript-eslint 8.61.1; Stylelint 17.6.0 и compatibility plugin 8.1.1.
  Это reference pins, не доказательство совместимости с TS6 проекта.
  При несовместимости — gate failure и явное обновление toolchain/config с
  documented parity, не silently skip type-aware rules.
- advisory default меняет policy error → warning. `strict: true` сохраняет
  severity и блокирует **Error**, но **не делает Warning ошибками**:
  фактический `hasErrors` проверяет failed+error. Противоположное
  предположение initial research отвергнуто по source.
- fatal ESLint может стать recommendation/inconclusive; default action
  output validation-passed не гарантирует full coverage. Наш adapter обязан
  блокировать unavailable/inconclusive и malformed output независимо от severity.
- Yarn path upstream использует `--immutable`, тогда как проект на Yarn 1;
  root preinstall `--frozen-lockfile` обязателен. Не запускать повторный
  unfrozen install и проверять отсутствие lockfile drift.
- release mode делает собственный draft/attestations. Не использовать этот
  режим вместе с нашим draft creator: двойной publisher не нужен.

Adapter reuse: фиксированный upstream rules snapshot с attribution и source SHA,
не вручную упрощённый набор правил. Сохранять scanner's собственные severity
overrides, но не applyEnforcement advisory downgrade. Для обновлений — diff
snapshot + contract fixtures E01/Error/Warning/fatal/no-files/skip.
Warning dispositions привязаны к rule+file+содержательной сигнатуре и
сопровождающему; один глобальный allowance count не должен скрывать новые места.
Ни одна Error не может быть baseline exemption.
Official action в pr-mode допускается как дополнительная parity/metadata
проверка с `build:false`, `strict:true`, Node22 и preinstalled deps, но не
единственный gate и не дополнительный publisher.

**Alternatives**: замена root eslint10 на scanner eslint9 меняет существующий
lint и lockfile; action advisory-only даёт ложный green; полная копия workflow
теряет tests/audit/provenance и создаёт второй release owner.
Attestations остаются optional R01: если включать, только для exact accepted
assets с минимальными permissions, не ценой обхода mandatory gate.

### Delivery verification decision

**Decision**: две ступени: public listing + actual clean-host installation.
Public API и enabled install link подтверждают listing, но не version.
В изолированном vault через штатный Community Plugins UI установить plugin,
прочитать installed manifest/version и сравнить main.js/styles.css hashes
с accepted release assets; чужую рабочую установку не менять.
Верификация **не требует включать plugin или задавать Jira credentials**.
Если нужен login/CAPTCHA/approval — остановка с передачей сопровождающему.

Ожидание ограничить 24 часами с публикации, минимальный интервал повторной
проверки 30 минут. Runner делает одну проверку, не sleep-loop; повторные
запуски — existing CI scheduled mechanism/явно разрешённая automation.
После deadline pending истекает в blocked: deadline-exceeded; позднее можно
сделать явную повторную read-only проверку. Не объявлять rejection по отсутствию,
не публиковать повторно и не откатывать tag. Конкретный контракт — release.md.

**Sources**:

- <https://github.com/obsidianmd/obsidian-workflows/tree/8167caed39664214d82c86fdfa32e06d8d55f61d>
- <https://github.com/obsidianmd/eslint-plugin>
- <https://community.obsidian.md/plugins/jira-sync>
- <https://community.obsidian.md/api/v1/plugins/jira-sync>
- <https://community.obsidian.md/plugins/jira-sync/feed.xml>
- <https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json>
- <https://api.github.com/repos/Alamion/obsidian-jira-sync/releases>

Публичный статус — snapshot на дату research, не гарантия будущего каталога.
