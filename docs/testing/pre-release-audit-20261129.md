# Предрелизный аудит — 2026-11-29

> Это исторический снимок **до исправлений**. После аудита согласован автономный
> hardening: `specs/001-kanban-board/pre-release-hardening.md`. Текущие исходники,
> проверки и ограничения описаны там; прежние bug-presence репродукции ниже не
> являются регрессионными тестами исправленного поведения.

**Вердикт: выпуск заблокирован до исправлений. Аудит завершён; рефакторинг ещё не выполнен.**

Основной набор из 1050 тестов зелёный, но отдельные репродукции выявили пробелы в
контрактах пользовательских маппингов, Cloud-пользователей и Timekeep. Зелёный набор
не означает, что эти случаи покрыты. Рабочая сборка не заменялась.

## База и границы

Последний опубликованный GitHub-релиз: [`1.7.5`](https://github.com/Alamion/obsidian-jira-sync/releases/tag/1.7.5),
2026-07-22T14:24:54Z. GitHub Git ref и локальный тег указывают на
`c079a40996216035c468abe240271ddae0c7f303`; `target_commitish: master` сам по себе
не использовался как точка сравнения. Проверен состав всего diff от этого тега
до рабочего дерева, включая untracked-код. HEAD:
`c6e2517c82ccbd0d08d65cabf29520cae9419a3c`.

Объём: 160 TS-файлов / 31640 строк против 67 TS-файлов в релизе; tracked diff —
351 файл / примерно 67 тысяч добавленных строк, включая тесты, спецификации и
инструменты. Дополнительно учтены 9 untracked runtime-файлов и 16 untracked
тестовых файлов. Это обзор всех областей и границ риска, а не формальная
построчная верификация каждого теста, исследовательского файла и документа.

CSS проверяется целиком: `styles.css`, `src/kanban/cardLayoutStyles.ts`,
inline-стили и отдельный прототип (не смешивать прототип с runtime).
Рабочие vault'ы не изменяются, live Jira не используется, публикация не выполняется.
Пользовательский `specs/003-scheduled-jql-refresh/concept.md` не изменялся.

### Карта проверенных областей

| Область                             | Основные владельцы / метод                                                                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lifecycle, настройки, совместимость | `src/main.ts`, `src/tools/migrateSettings.ts`, `src/kanban/registerKanbanView.ts`, stores/queues                                                                                   |
| HTTP/auth/account isolation         | `src/api/base.ts`, `src/api/auth.ts`, Node mutation transport, `src/tools/kanbanConnection.ts`, request/transport tests                                                            |
| Jira/local/ordinary moves           | `src/kanban/moveService.ts`, `src/kanban/moves/moveCoordinator.ts`, `src/kanban/moves/localMoveService.ts`, `src/kanban/pendingSyncStore.ts`, scoped writers                       |
| Создание и recovery                 | `src/kanban/creation/createService.ts`, `src/kanban/creation/creationJournal.ts`, `src/kanban/creation/boardJiraCreation.ts`, config origin verification                           |
| Refresh и mappings                  | `src/kanban/statusRefresh.ts`, `src/kanban/incrementalRefresh.ts`, `src/kanban/refreshBaselines.ts`, compiler/mapper, отдельные репродукции                                        |
| Rendering, hierarchy, drag, lazy    | `src/kanban/JiraKanbanView.ts`, `src/kanban/V2BoardSurface.ts`, `src/kanban/boardModel.ts`, `src/kanban/cardRenderer.ts`, `src/kanban/ProgressiveCardColumn.ts`, editor/board drag |
| Notes/Timekeep                      | `src/kanban/noteActions.ts`, `src/file_operations/kanbanNoteActions.ts`, оба timer-парсера и integration provider                                                                  |
| Весь CSS                            | PostCSS AST-инвентаризация, source/caller search, computed-style репродукция глобальной утечки; без изменения внешнего вида                                                        |
| Размер, зависимости, выпуск         | esbuild metafile + in-memory эксперименты, Yarn advisory snapshot, GitHub release/tag, workflow                                                                                    |

## Проверки и воспроизводимые свидетельства

Артефакты: `tmp/pre-release-audit-20261129/`.

| Проверка                                           | Результат                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `yarn build`                                       | Успех; production typecheck и компиляция locale включены                                          |
| `yarn test --maxWorkers=2`                         | 82 файла, **1050/1050**                                                                           |
| `yarn eslint .`                                    | 0 ошибок, 120 предупреждений `no-explicit-any`                                                    |
| `yarn validate_locale_once`                        | Успех; информационные сообщения о динамических ключах не трактовались как dead code               |
| Дополнительные `noUnusedLocals/noUnusedParameters` | 13 диагностик: 2 неиспользуемых владельца/метода, 11 callback-параметров; не штатный gate проекта |
| Audit-only repro suite                             | **6/6**: A01–A04, C01 и измерение P02                                                             |
| Production bundle/metafile                         | Пересобран в памяти, **байт-в-байт совпадает** с `main.js`                                        |
| `yarn audit --json`                                | Ненулевой exit: 72 сообщения по путям, **47 уникальных advisories**, включая 1 critical           |

**Важно:** audit-only тесты намеренно проверяют наличие дефекта, а не правильное
желаемое поведение. Они лежат вне штатного набора:

```sh
yarn vitest run --config tmp/pre-release-audit-20261129/vitest.config.ts --maxWorkers=2 --reporter=verbose
node tmp/pre-release-audit-20261129/inventory.mjs
node tmp/pre-release-audit-20261129/size-experiments.mjs
```

Основные файлы: `tmp/pre-release-audit-20261129/repros.log`,
`tmp/pre-release-audit-20261129/inventory.json`,
`tmp/pre-release-audit-20261129/bundle-metafile.json`,
`tmp/pre-release-audit-20261129/size-experiments.json`,
`tmp/pre-release-audit-20261129/baseline-write-amplification.json`,
`tmp/pre-release-audit-20261129/advisories-summary.json`.

## Находки

### A01 — P1: изменение пользовательского маппинга не меняет его fingerprint

**Подтверждено интеграционной offline-репродукцией. Новая ошибка контракта поверх старого compiler.**

- `src/tools/convertFunctionString.ts:220–257` возвращает обёртку, которая замыкает
  строку `body`. У разных выражений `fromJira.toString()` одинаков.
- `src/tools/mapObsidianJiraFields.ts:48–70` строит mapping signature из `toString()`;
  `src/kanban/statusRefresh.ts:102–117` использует то же представление для SHA-256
  contract. Криптографический hash не исправляет неполноту входных данных.
- Репродукция: штатный `safeStringToFunction(..., true)` компилирует `"Mapped A"`,
  полный refresh сохраняет A и baseline; выражение меняется на `"Mapped B"`, но
  `updated` задачи тот же. Следующий changed-only refresh делает только search,
  сообщает `current` и оставляет **A**, хотя новая функция возвращает B.
- Этот же signature участвует в guards/recovery; проблема не ограничена одной
  оптимизацией refresh. Проверить все callers, не только новый contract.

**Исправление:** дать compiler явную идентичность фактически скомпилированного
выражения/версии, включая raw source, направление, API и field name. Сравнение
runtime wrapper без provenance недостаточно. Инвалидировать старые optimization
baselines версией contract; существующие pending/uncertain записи не удалять и не
перепроигрывать. Regression-тесты должны использовать реальные скомпилированные
мappings, а не только вручную объявленные lambdas.

### A02 — P1: ошибка пользовательского converter становится ложным успехом full refresh

**Подтверждено. Старый compiler, новая строгая синхронизация ошибочно доверяет его результату.**

- Обёртки `src/tools/convertFunctionString.ts:225–254` ловят runtime exception и возвращают
  `null`. `updateFieldFromJira` в `src/tools/mapObsidianJiraFields.ts:299–315` видит не ошибку,
  а `null`, оставляет старое значение; `strict` снаружи уже не может поймать exception.
- Пример проходит validation на default issue с объектом assignee, но падает на
  реальном допустимом `assignee: null`. В репродукции status обновляется, связанное
  другое поле остаётся старым, операция сообщает `updated` и записывает baseline.
- Это **не** репродукция стирания поля в `null`: именно сохранение устаревшего поля
  с ложным успешным результатом. После baseline changed-only может его не перечитать.

**Исправление:** один явный error channel из compiled mapping до строгого writer;
не путать ошибку, намеренный skip и намеренное clear. При ошибке любой mapped
секции строгая операция не должна частично записывать заметку или продвигать baseline.
Сохранить отдельно согласованный legacy-режим, если он нужен.

### A03 — P1: built-in user mappings не учитывают Jira Cloud

**Подтверждено. Дефект существовал в 1.7.5, новый full refresh его наследует.**

- `src/default/obsidianJiraFieldsMapping.ts:47–58`: assignee/reporter/creator читают
  `.name`, а стандартный Cloud user имеет `accountId`/`displayName`, без `.name`.
  `toJira` для assignee/reporter тоже использует `{name: ...}` независимо от API.
- Репродукция с API v3 и Cloud user: full refresh оставляет `assignee: Previous user`,
  хотя ответ содержит нового пользователя; при этом baseline считается успешным.
- Existing native fixture и проверки статуса не доказывают корректность всех
  legacy field mappings для настоящих Cloud payloads.

**Исправление:** версионно-зависимый контракт identity/display для user fields,
согласованный с canonical users нового API-слоя и пользовательскими маппингами.
Не менять молча формат существующих заметок. Тестировать Cloud, Data Center,
неназначенного пользователя и round-trip отдельно.

### A04 — P2: копирование заметки несовместимо с поддерживаемым Timekeep JSON

**Подтверждено. Новое дублирование парсеров с несовпадающими контрактами.**

- `src/kanban/integrations/timekeepFormat.ts:20–47` принимает leaf с
  `subEntries: null` — это поддерживаемый текущей интеграцией формат.
- Второй `validTracker` в `src/file_operations/kanbanNoteActions.ts:81–94`
  требует array при наличии `subEntries`, поэтому отвергает `null`.
- Один и тот же остановленный tracker успешно читается timer provider, но
  `localNoteCopy` выдаёт `note-copy-unsupported`, вместо безопасного удаления
  tracker из создаваемой локальной копии.

**Исправление:** переиспользовать подтверждённый Timekeep parser/validator для его
формата, не смешивая с контрактом Super Simple Time Tracker. Не ослаблять отказ
на повреждённых/неизвестных блоках. Тестировать реальный JSON обеих установленных
веток Timekeep, а не только укороченные `entries` fixtures.

### C01 — P1: CSS плагина меняет чужие элементы Obsidian

**Подтверждено computed-style репродукцией; проблема есть и в старой части CSS.**

- `styles.css:61–65`: глобальный `.mod-warning` задаёт italic/margin/color.
- `styles.css:405–515`: глобальные `pre code.hljs`, `code.hljs`, `.hljs` и token
  selectors задают в том числе белый фон без ограничений на plugin root или тему.
- На элементе внутри `foreign-plugin`, не относящемся к Jira, подключение stylesheet
  меняет `font-style: normal → italic`, `margin-top: 0 → 4px`; чужому `.hljs`
  задаётся `rgb(255,255,255)`.
- Дополнительные глобальные names: `fadeIn`, `pulse`, `.is-editor-dragging`.
  Коллизии этих names возможны; конкретная чужая animation не воспроизводилась.

**Исправление:** namespace root для собственных settings/modals/preview, scoped
highlight theme и namespaced keyframes/state classes. Не пытаться решить это одной
вложенностью всех правил под `.jira-kanban`: портальные modals, global settings,
drag ghosts и legacy UI находятся в других DOM-контекстах.

### C02 — P2: CSS имеет несколько конкурирующих владельцев и повторную инъекцию

**Подтверждено инвентаризацией и callers.**

| Источник                                    |          Размер UTF-8 | Правила AST | Декларации | Повторные точные selectors в одном at-context |
| ------------------------------------------- | --------------------: | ----------: | ---------: | --------------------------------------------: |
| `styles.css`                                | 35476 B / 1821 строка |         266 |        914 |                                             7 |
| CSS-строка `src/kanban/cardLayoutStyles.ts` |               26911 B |         227 |        647 |                                             2 |
| Прототип, не runtime                        |               13801 B |         160 |        521 |                                             1 |

Счёт правил включает узлы внутри media/keyframes; это не число UI-компонентов.
Runtime CSS суммарно **62387 B**, а не мегабайты. TS-строка содержит не только
card layout, но также timers, board, settings, creation, activity и inspector.

- Каждый `V2BoardSurface` добавляет полный `<style>` (`src/kanban/V2BoardSurface.ts:292–297`), global settings
  добавляет ещё один (`src/settings/components/KanbanSettingsComponent.ts:35–37`).
  Это обычные глобальные стили, не scoped/shadow styles; размещение внутри div
  не ограничивает их действие. Несколько views дают несколько одинаковых наборов.
- `.button-view` имеет `gap: 1vw` и позже `gap: 12px`;
  `.jira-kanban-activity .jira-kanban-diagnostic-pages` имеет `gap: 10px`, затем 8px.
  Другие повторы чаще дополняющие, не обязательно ошибочные.
- `src/kanban/V2BoardSurface.ts` содержит статический layout вперемешку с необходимыми
  динамическими width/color/drag geometry. Переносить следует только статическое.

### C03 — P2: CSS cleanup должен учитывать доступность и реальных callers

**Подтверждено статически; дополнительные visual acceptance нужны при исправлении.**

- В static CSS 50 деклараций с literal colors; среди них highlight theme и JQL
  status palette. TS CSS почти полностью использует theme tokens — сохранить это.
- Есть `transition: all`, generic keyframes, нет `prefers-reduced-motion`.
  Не все анимации вредны, но нужен scoped motion policy, а не отключение всего UI.
- В legacy stylesheet 59 class tokens не найдены literal-поиском в TS. Значительная
  часть — **легитимные динамические highlight.js/host/state classes**.
  Это не список на удаление. `suggest-select-*`, старые Timekeep table classes и
  `test-mappings-header` — кандидаты для проверки callers/DOM.
- Media queries опираются на viewport, не ширину split pane; добавить реальную
  проверку узкого pane в широком окне, а не только window emulation 420px.
- Scoped `[hidden] !important` местами нужен против native/theme display rules;
  удалять все `!important` ради числа нельзя.

### P01 — P2: около половины JS bundle — все языки highlight.js ради одного JSON

**Подтверждено esbuild metafile и in-memory size experiment. Дефект размера старый.**

Единственный runtime caller: `src/settings/components/FetchIssueComponent.ts:7,175–181`;
он подсвечивает `language-json`, но импортирует полный `highlight.js`.

| Вариант            |    JS raw |     gzip |
| ------------------ | --------: | -------: |
| Текущий production | 2202702 B | 599620 B |
| Только core + JSON | 1143764 B | 293122 B |

Экономия **1058938 B / 48,1% raw** без удаления Kanban. Сам `src/kanban/` —
около 426812 B output, полный highlight.js — 1080107 B.
Эксперимент не изменяет исходники/артефакты и **не** является приёмкой будущего
рефакторинга. Сначала ограничить зарегистрированные языки реальным JSON caller;
не начинать с динамических чанков, несовместимых с поставкой одного `main.js`.

### P02 — P2: baseline bootstrap делает N полных сохранений настроек

**Подтверждено измерением реального `RefreshBaselines` в memory-only fixture.**

`src/kanban/refreshBaselines.ts:73–102` вызывает `saveSettings` на entry; успешный повторный
полный проход с прежней базой может делать `forget + put`. `src/main.ts:125–132`
при этом сериализует/сохраняет весь snapshot настроек.

| Entries | Calls для initial put | Суммарно сериализовано | Итоговый snapshot | Время fixture |
| ------- | --------------------: | ---------------------: | ----------------: | ------------: |
| 100     |                   100 |              1649140 B |           31291 B |   около 25 ms |
| 1000    |                  1000 |            151851490 B |          302191 B |     около 2 s |

Идентичности в fixture короче реальных; здесь **нет** дисковой задержки и Jira.
Это не benchmark пользовательского vault, но видно квадратичное усиление объёма.
Пакетный remote search уже полезен; metadata TTL 180 секунд не нужно менять.

**Исправление:** отдельная batch/checkpoint политика для необязательного cache,
с консервативным dirty/unverified состоянием и safe restart. Не применять такую
батчизацию к authoritative pending/creation journals: их pre-dispatch durability
и запрет mutation replay важнее скорости.

### Q01 — P1: релизный snapshot и автоматические gates ещё не готовы

**Подтверждено Git/workflow. Это операционный blocker, не дефект установленного bundle.**

- Принятая пользователем сборка содержит uncommitted/untracked runtime-код.
  Тег текущего HEAD не воспроизведёт эту сборку.
- `package.json`, `manifest.json`, `versions.json` требуют согласованного release
  version decision; рабочий nightly намеренно всё ещё называется 1.7.5.
- Единственный `.github/workflows/release.yml` выполняет install/build и создаёт
  **draft**, но не запускает unit tests, lint, locale validation или отдельный PR gate.
- Node `20.x` сам по себе не объявлен причиной отказа: текущие engines допускают
  современные 20.19.x. Однако project harness требует Node 22+, среду стоит
  зафиксировать согласованно. Не делать бессмысленный major upgrade ради аудита.

**Исправление:** сначала исправления и platform acceptance, затем явно утверждённый
snapshot/version/tag; добавить CI gates. Этот аудит не делает commit/push/tag/release.

### Q02 — P2: у dev/tooling зависимостей есть актуальные advisories

**Подтверждено registry snapshot на дату аудита.**

Yarn: 72 сообщения по dependency paths, 47 уникальных advisory; critical относится
к `concurrently → shell-quote 1.8.3`. Другие основные цепочки:
`vitest → vite → postcss/nanoid`, `jsdom → undici/css-tree/source-map-js`,
`obsidian → moment`, `vitest → @vitest/mocker`.

В реальном production graph этого bundle есть только package families
`yaml`, `sortablejs`, `acorn`, `lodash`, `highlight.js`; перечисленные advisory
modules в него **не включены**. Поэтому нельзя называть snapshot доказательством
«critical RCE в установленном плагине». Но build/test окружение тоже требует
patch-обновлений и повторной проверки; Yarn `devDependencies: 0` в summary не
использовалось для классификации runtime exposure.

### Q03 — P2: mapping compiler/preview — trusted JS, не sandbox

**Подтверждено исходниками; неизменённый legacy code.**

`src/tools/convertFunctionString.ts` использует `new Function` и `with(context)`, создаёт
скрытый iframe, но выполняет функции не в изолированной sandbox/worker. String
denylist не является security boundary. Нет deadline; ошибочная тяжёлая функция
может заблокировать main thread. Прямое исполнение бесконечного цикла не запускалось.
Runtime wrapper также создаёт `new Function` при каждом вызове, вместо compile-once.

**Исправление:** явно описать trusted-code модель, улучшить error channel (A02),
compile-once/cache с корректной identity (A01), затем отдельно спроектировать
ограниченный preview. Не объявлять произвольный existing JS «безопасным» только
из-за iframe или строки forbidden patterns.

### Q04 — P3: документация и cleanup требуют точной классификации

- Дополнительный TS gate нашёл unused `props` и `toLocalIso` плюс callback-параметры;
  это не 13 мёртвых подсистем и не причина механически удалять callbacks.
- Metafile не включает `src/spike/kanbanSpike.ts` и `src/kanban/config/migrateBoard.ts`.
  Они исследовательские/отменённые пути; `src/interfaces/*` тоже не включены как
  **type-only**, что нормально. V1 view/modals, напротив, reachable и нужны для
  уже сохранённых nightly Boards — не удалять их как «старый дубликат».
- У `src/kanban/V2BoardSurface.ts` 2963 строки и смешаны render/drag/settings/search/refresh
  orchestration. Нужны небольшие ownership-extractions с сохранением координаторов,
  а не второй параллельный UI или переписывание всего Kanban.
- Утверждение в прежнем agent guide «DEBUG всегда включён в production» **не
  подтвердилось**: текущий esbuild production minification подставляет production,
  `[DEBUG]` и `NODE_ENV` в собранном `main.js` отсутствуют. В dev logging действительно
  включён, а legacy `src/api/base.ts:186–204` передаёт целые request/response, включая headers.
  Редактировать секреты нужно на границе logging независимо от build mode.
- Пользовательские руководства ещё не описывают Kanban, changed-only ограничения,
  safe recovery и mobile matrix. Native evidence есть на 1.10.3/1.15.1; точная
  1.10.1 и физический mobile для финальной совокупности изменений не подтверждены.
  Scoped Kanban mutations намеренно desktop-only; это нужно отличать от совместимости
  самого плагина/чтения/старых команд на mobile.

## CSS: архитектура и план

### Рекомендация: делить исходники, оставить один поставляемый stylesheet

Деление исходников не должно менять контракт поставки Obsidian:
пользователю по-прежнему нужен один собранный `styles.css` без runtime-зависимостей
от дополнительных файлов.

Предлагаемая, **пока не созданная**, структура:

```text
src/styles/
  index.css                 # только упорядоченные build-time imports
  settings.css              # collapsible/native controls, общий namespace
  mapping-editor.css        # editor + preview; scoped JSON highlighting
  timekeep-report.css       # существующая статистика, не таймер карточки
  jql-preview.css
  markers.css               # Reading/Live Preview pointers
  kanban/
    board.css               # V1 base + поддерживаемые V2 variants
    cards.css               # layout, fields, tags, dates, timers
    drag.css                # ghosts/placeholders/target states
    settings.css            # layout/column/binding/routing editors
    dialogs.css             # inspector, refresh, creation, diagnostics/activity
```

1. Использовать существующий **esbuild**, не добавлять Sass/Tailwind/новый framework
   только ради import/nesting. Root `styles.css` сделать build output с понятным
   source banner; release по-прежнему прикладывает его вместе с `main.js`/manifest.
2. Сначала механический перенос с сохранением порядка/cascade и тестами, затем
   отдельные scoped исправления C01. Не смешивать перенос, переименование классов
   и редизайн в один непрозрачный diff.
3. Nesting использовать в исходниках для небольших component blocks, обычно до
   2–3 уровней. На выходе понижать синтаксис build target, проверенным для заявленных
   desktop/mobile engines. Не полагаться на native nesting только потому, что он
   работает на текущем desktop. Не раздувать specificity длинными вложенными цепочками.
4. Не вводить blanket `@layer`: unlayered Obsidian/theme styles могут получить другой
   приоритет. Сохранять stable публичные классы и CSS custom properties для snippets.
5. Убрать повторную per-view инъекцию общего stylesheet; обеспечить стили для порталов,
   modal-only и global-settings сценариев независимо от открытого Board.
6. Статический layout перенести в CSS; динамическую геометрию drag, пользовательские
   width/color и transaction-dependent состояния оставить с явным JS/CSS-variable
   контрактом. Inline CSS не всегда является мусором.
7. Consolidation/dedup и minification — разные задачи. In-memory minify всех runtime
   правил: 62387 → **53472 B**, gzip около **9245 B**. Это не обещание ускорения UI:
   главным первым резервом остаются большой JS graph и повторные style nodes.
8. Проверки: foreign warning/code isolation; settings/mapping preview; Timekeep
   report; JQL table; V1/V2 board; editor drag ghosts; body portals/confirmations;
   normal/narrow **pane** и viewport, EN/RU, light/dark, hover/focus/keyboard,
   reduced motion. После последней CSS правки — свежие лично рассмотренные скриншоты.

## Очередь исправлений и критерии выпуска

| Этап | Что делать                                                                | Приёмка                                                                                                                      |
| ---- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1    | A01/A02: compiler identity и явные ошибки; проверить все guards/baselines | Raw-expression edits, in-flight mapping change, non-status converter failure, baseline не продвигается; journals не теряются |
| 2    | A03/A04: Cloud user contracts и один Timekeep format owner                | Реальные API v2/v3 user shapes, null users; valid leaf/group JSON обеих Timekeep версий и safe local copy                    |
| 3    | P01 + Q02: narrow JSON highlight import и patch tooling                   | Сравнимые bundle metrics, preview UI, build/tests/audit; не утверждать отсутствие всех vulnerabilities                       |
| 4    | C01–C03: упорядоченный CSS source split и scoped cleanup                  | Сначала cascade-preserving перенос, затем isolation/theme/accessibility fixes; native visual matrix                          |
| 5    | P02 и точечные code extractions/Q03/Q04                                   | Измерения сохранений/read/render; cache можно потерять, recovery evidence — нельзя                                           |
| 6    | Q01: CI, docs, platform matrix, reproducible versioned snapshot           | Все gates, утверждённые ограничения, затем отдельное разрешение на публикацию                                                |

Обязательный pre-release gate остаётся **открытым**: анализ сделан, исправления,
рефакторинг и итоговая приёмка ещё нет. Автоматический refresh по расписанию остаётся
отложенным; audit не расширяет эту функциональность.

## Ограничения аудита

Статические проверки и целевые offline-репродукции не доказывают отсутствие всех
дефектов и не заменяют физический mobile/live-Jira acceptance там, где они заявлены.
Новую native screenshot-сессию для **неизменённого** UI в этом аудите не запускали:
CSS не редактировался. Использована ранее принятая пользователем сборка и её
source-matched native evidence (`tmp/kanban-v2/refresh-entrypoint-20261127/`, 12/12
на каждом host). DOM/CSS репродукция C01 не выдаётся за новое visual acceptance.

Production `main.js` после проверки совпадает с установленными dev/r-vision:
`636a232b3b6276c390067f36907bc0702357dec6badae27cbd0dc9f74f5e9ab9`.
Созданы только audit report/reproductions/metrics и обновлена проектная guidance;
исправления runtime/CSS, deployment, commit/push/tag/release не выполнялись.

## Disposition после авторизованных исправлений

| Findings | Текущее решение                                                                                                                                                                                                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01/A02  | Compiler provenance по исходному выражению/направлению; compile-once; ошибки доходят до strict writer. `tests/__tests__/kanban/compiledMappings.test.ts` проверяет смену source, in-flight guard, атомарный отказ и baseline.                                                                        |
| A03      | API v2 `name` / v3 `accountId`, пустые пользователи, без перезаписи custom/saved mappings. `tests/__tests__/kanban/userMappings.test.ts`.                                                                                                                                                            |
| A04      | Общий Timekeep `validTimerData`, включая leaf с `subEntries:null`; отдельный Simple Time Tracker validator сохранён. Unit/native local-copy checks.                                                                                                                                                  |
| C01–C03  | Build-time CSS modules и один stylesheet вместо инъекций; settings/JSON namespaces, state/keyframe names, scoped reduced motion, container-width wrapping. Проверка чужих элементов и реального host UI. Семантические цвета статусов JQL и необходимые dynamic inline geometry сохранены намеренно. |
| P01      | highlight core + JSON. JS около 1,12 МБ против 2,20 МБ; точные итоговые метрики в review manifest.                                                                                                                                                                                                   |
| P02      | Optional baseline batch: pre-invalidation, checkpoint 40, final flush; 1000 initial/repeat entries → 26 сохранений каждый. Authoritative journals не батчатся.                                                                                                                                       |
| Q01      | PR/release build/test/lint/locales/audit gates добавлены. Snapshot/version/tag/publication остаются отдельным maintainer release decision; отсутствие commit не скрыто.                                                                                                                              |
| Q02      | Обновлены tooling chains, текущий audit — 0 advisories (`tmp/pre-release-audit-20261129/dependency-audit-final.jsonl`). Это снимок registry, не гарантия отсутствия будущих уязвимостей.                                                                                                             |
| Q03      | Trusted-JS модель явно описана, iframe удалён, compile-once и ошибки исправлены. Изолированный deadline-limited preview **не реализован** и не заявляется; отдельный будущий дизайн, не скрытая sandbox-гарантия.                                                                                    |
| Q04      | HTTP debug metadata без payload/headers/URL; unused locals устранены, callback positions сохранены; общий compiler identity/CSS/cache owner. V1/recovery не удалены, wholesale V2 rewrite намеренно не делался. User/platform docs обновлены.                                                        |

Точные 1.10.1, физический mobile и live Jira не выдаются за проверенные. Эти
release-only ограничения не снимаются локальными тестами или готовностью к ревью.
