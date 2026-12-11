# Review текущего candidate перед T053

Дата: 2026-12-10. База: `dd23859` + текущий незакоммиченный working tree.
Проверены новые mapping owners, изменения runtime-контракта, сборка preview,
scanner/CI, связанный UI diff и состав новых файлов. Это review candidate, не
атрибуция ошибок конкретной модели. Пользовательские изменения не откатывались.

**Первичный вердикт до исправлений: candidate не готов к коммиту.** Основа пригодна для развития;
полная архитектурная перепись не обоснована. Сначала устранить следующие дефекты.
T053 и feature implementation в этом review не продолжались.

## Подтверждённые findings

### R1 — P1: scanner не воспроизводится из обычного Git candidate

- `.gitignore:19` исключает все `*.cjs`, включая
  `tools/obsidian-review/.yarn/releases/yarn-4.10.0.cjs` и
  `tools/obsidian-review/stylelint.config.scanner.cjs`.
- Оба файла существуют локально, но отсутствуют и в tracked files, и в обычном
  untracked inventory. `git check-ignore -v` подтверждает правило.
- `package.json:24` непосредственно запускает первый файл; `.yarnrc.yml`
  также ссылается на него. `scripts/scanner-preflight.mjs:295` требует второй.
- Поэтому обычное добавление новых файлов оставит будущий checkout без
  обязательных зависимостей gate. Локальный зелёный запуск это не проверяет.
- Исправление: узкие Git exceptions для двух требуемых файлов; временный
  `yarn-stable-temp.cjs`, install-state и node_modules не включать. Проверить
  установку/gate на точном экспортированном candidate без локальных ignored files.

### R2 — P2: изменение data_source не инвалидирует основной To Jira preview

- `src/settings/mappings/MappingAuthoringModal.ts:152` связывает
  `onDataSource` только с `queue('fromJira')`.
- Основной To Jira использует тот же data_source, но не получает cancellation,
  новый token или новый запуск. Временные тесты при этом обновляются через
  `tests.refresh()`, создавая разные результаты в одной форме.
- Сценарий: получить To Jira результат для `data_source.version`, изменить только
  JSON version; старый success остаётся актуальным по виду. Поздний старый ответ
  также может опубликоваться после изменения.
- Исправление: инвалидировать оба основных направления на общем входе.
- Native coverage это пропускает: в
  `tests/e2e/board/v2-mapping-authoring.mjs:492–494` после JSON меняется выражение,
  которое отдельно запускает To Jira.

### R3 — P2: асинхронное чтение note не запускает пересчёт после ready

- `src/settings/mappings/MappingTestInputs.ts:125` передаёт note controller
  callback только `renderNote()`, без `options.onValue()`.
- Callback ввода пути запускает preview, пока файл ещё читается. Если чтение
  закончится после debounce, preview останется blocked, хотя label уже показывает
  успешно прочитанную заметку; требуется постороннее изменение выражения/входа.
- Воспроизведено с deferred `Vault.read`: значение перешло из `note-missing`
  в ready, число уведомлений `onValue` осталось 0.
- Исправление: один notification flow для всех переходов note state с
  invalidation/retest при завершении чтения, не только при вводе пути.
- Native-сценарий `v2-mapping-authoring.mjs:436–438` сначала ждёт label, затем
  меняет выражение и тем самым маскирует отсутствие notification.

### R4 — P2: временный тест принимает устаревший ответ

- `src/settings/mappings/temporaryTests.ts:168–172` при schedule не увеличивает
  token/revision и не отменяет активного клиента.
- Token увеличивается только в `run():199`, после early returns для blocked
  inputs и пустого source. `revision` после инициализации вообще не меняется.
- Воспроизведено на настоящих методах row с deferred client: старый run →
  новые invalid inputs → scheduled run сообщает `invalid-input` → старый ответ
  завершился → результат стал `success "OLD"` с provenance старых inputs.
- Исправление: отмена и новая revision на событии изменения, до debounce и любых
  blocked/empty веток. Проверять актуальность непосредственно перед публикацией.

### R5 — P2: note preview незаметно меняет тип frontmatter-строк

- `src/settings/mappings/MappingTestInputs.ts:51–64` применяет JSON.parse к
  строковым значениям заметки.
- `src/tools/mapObsidianJiraFields.ts:130–141` передаёт runtime mapping исходное
  значение frontmatter без такого преобразования.
- Воспроизведено: строки `"123"`, `"false"`, `"null"`, `"{\"a\":1}"` становятся в
  preview number/boolean/null/object. Например `typeof value` даёт другой результат.
- Это противоречит объяснению в `resolveNoteField`, что note value разрешается
  как в sync. `mappingInputs.test.ts:40–44` закрепляет преобразование, но не
  проверяет parity с runtime.
- Исправление: note mode сохраняет исходные типы; JSON parsing остаётся в явно
  ручном JSON mode. Если преобразование действительно нужно как отдельный
  инструмент, обозначить его явно, не выдавая за значение из note.

### R6 — P2: scanner evaluator не fail-closed для malformed records

- `scripts/scanner-preflight.mjs:156–160,205–213` заменяет отсутствующие/неверные
  messages, warnings и parseErrors пустыми массивами.
- Воспроизведено: ESLint record с верным filePath, `messages: "broken"` и
  `errorCount: 3`, exit 0 получает `ok: true`; Stylelint record только с source
  тоже считается чистым.
- Тест «malformed output» покрывает только внешний контейнер, не структуру records.
- Исправление: валидировать записи и severity, учитывать reported error/fatal
  metadata; unknown schema → inconclusive/block. Добавить отрицательные fixtures.

## Архитектурная оценка

Сохранить:

- `mappingRecords.ts` → existing property ownership / serialized save: одна
  точка изменения настроек, authored source, snapshot/ownership guards.
- Разделение `prepare` / client transport / Worker / QuickJS guest; offline
  embedding, budgets, terminate и отсутствие host-eval fallback.
- Read-only note snapshot и captured sample context; собственные stamps и
  generation вместо привязки к изменяемому active account после await.
- Вынос общей JSON-разметки и повторное использование native Setting/Modal.

Улучшить локально, без универсального framework:

- Основной modal и temporary rows независимо реализуют scheduling/cancellation/
  publication. R2–R4 показывают реальное расхождение инвариантов. Нужен небольшой
  общий lifecycle owner либо одинаковый проверяемый runner contract; presentation
  и input resolution не объединять с guest execution.
- `MappingAuthoringModal.ts` (784 строки) совмещает форму, sample provenance,
  parsing manual issue, completion, preview orchestration и save/close flow.
  Выделять сначала lifecycle/input model; размер файла сам по себе не ошибка.
- `noteFieldValue`/body namespace helper используется тестами, но не текущим
  To Jira UI. Не представлять тест этой вспомогательной функции как coverage
  пользовательского выбора namespace.
- Source-string assertions полезны как boundary guards, но не доказывают
  переходы async state. Добавить event-only и deferred-race tests.

## Состав будущего коммита

- Index пуст: staged candidate ещё нет. **Не использовать `git add .`.**
- Новые regression tests нужны; слово `temporaryTests` обозначает пользовательские
  временные выражения, а не случайный тестовый мусор.
- `tests/e2e/prototype/mapping-authoring/` нельзя удалить целиком как spike:
  `v2-mapping-preview.mjs` вызывает его build/adoption runner для production parity.
  Guest теперь делегирует production owner. Сначала отделить нужный acceptance
  harness от старого экспериментального UI; затем удалять только недостижимое.
- Старый `TestFieldMappingsComponent.ts` всё ещё реально отображается через
  `JiraSettingTab.ts:146–155` и исполняет введённый код в host. Это не новый
  regression, а незавершённый retirement, прямо записанный в tasks.md:395–396.
  После исправления R2–R5 и подтверждения parity завершить этот шаг; не заявлять
  полную изоляцию всех тестовых поверхностей до него.
- Scanner tools — оправданная tools-only область с отдельным lockfile; в runtime
  не импортируется. Включать только фиксированный toolchain/config/license provenance.
- `styles.css` уже tracked и является текущим результатом штатной CSS-сборки.
  Самостоятельно удалять его из Git как «артефакт» нельзя: это отдельное решение
  о существующем workflow, а не cleanup 005.
- `specs/001-kanban-board/spec.md` содержит пользовательские изменения;
  не включать автоматически в feature commit и не откатывать.
- Пустые локальные `.agents/`, `.aws/`, `.codex/`, experiments/spike-cards и
  generated Husky `prepare/` не являются файлами будущего candidate по текущему
  `git ls-files --others --exclude-standard`. Не считать directory-only вывод
  доказательством утечки содержимого.

## Проверки и следующий шаг

- Targeted mapping tests: **56/56**.
- Source reachability / converter tests: **26/26**.
- Scanner contract tests: **9/9**, несмотря на R1/R6.
- `git diff --check`: pass.
- Deferred probes R3/R4 и malformed scanner probe выполнены в памяти, без
  добавления spike-файлов в source/tests. R5 подтверждён на current resolver.
- Полный suite/build/scanner и native UI повторно не запускались: production
  source в review не менялся. Новая visual acceptance не заявляется.

Следующий пакет: исправить R1–R6 и добавить поведенческие регрессии, затем
проверить точный Git candidate и affected native flow; после этого вернуться к
T053. Commit/push/tag/publication и live Jira не выполнялись.

## Correction slice — R1–R6

Сопровождающий разрешил исправления и проверку состава будущего коммита.
Reuse decision: расширить текущие callbacks `MappingTestInputs` и lifecycle
`queue`/`TemporaryTestRow.schedule`, сохранив одинаковый контракт «invalidate /
cancel до debounce, публикация только текущего token». Новый runner framework
или второй input store не нужны для этого ограниченного исправления.
Scanner сохраняет текущий evaluator/config; добавить строгую проверку records
и отрицательные fixtures, не менять rules/severity. Git exceptions только для
двух требуемых CJS. Проверки — existing mapping/scanner suites и расширенный
native authoring flow, затем явный manifest экспортированного candidate.
Legacy retirement, перенос prototype harness и T053 не входят в R1–R6:
сначала исправить и проверить этот пакет без расширения scope.

## Resolution R1–R6

Все шесть findings исправлены; первоначальные описания выше сохранены как evidence.
Это закрывает пакет review corrections, **не** весь scope 005 и не release gate.

| Finding | Фактическое исправление |
| --- | --- |
| R1 | Два точных CJS exceptions; clean export устанавливает root/tools dependencies без доступа к исходным node_modules |
| R2 | Shared data_source инвалидирует оба основных preview; native проверяет изменение только JSON и invalid JSON |
| R3 | Каждый publish note state уведомляет consumer; native чтение задержано на 800 ms, дольше debounce |
| R4 | Token/revision и cancel до debounce/early return; unit deferred replies до/после blocked state, empty/edit/dispose |
| R5 | Note values сохраняют исходные типы; пять JSON-looking strings сопоставлены с `localToJiraFields`; native quoted string |
| R6 | Строгие records/severity/error metadata; malformed/ignored/invalid-option reports → inconclusive/block |

Native выявил дополнительное следствие R4: add/remove вызывали refresh соседних
строк. Удалён неиспользуемый `TemporaryTestHost.changed` callback; новая строка
планирует собственный run, remove/reset не меняют соседей/основной preview.
Unit и native проверяют независимость. Первая native попытка
`tmp/005-review-fixes-native115/` — 88/89; её не считать принятой.

### Проверенный source candidate

Использован отдельный `GIT_INDEX_FILE`, затем `checkout-index` в новый scratch
export. Настоящий index не менялся и остаётся пустым. В экспорт **не** переносились
исходные node_modules, ignored CJS, main.js, compiled locales или vault settings;
зависимости установлены заново, runtime собран из выбранных исходников.

- Exact delta: **111 путей** (108 существующих текстовых файлов и 3 удаления).
  Экспорт: 713 файлов, включая неизменённую базу.
- Полный name/status: `tmp/005-review-candidate/changed-paths.txt`.
  Явный список для последующего отбора: `tmp/005-review-candidate/selected-paths.txt`,
  SHA-256 `a2b580a810d4b97d4d359a46e28f96b625458a00007e5579ab17265a9a3b80d8`.
  Список включает **весь текущий feature delta**, не только R1–R6.
- Full source hashes: `tmp/005-review-candidate/manifest.json`; inventory:
  `tmp/005-review-candidate/inventory-check.json`.
- Исключён `specs/001-kanban-board/spec.md`: user edit сохранён в working tree;
  в export этот файл строго из HEAD.
- Нет новых бинарников, screenshots/logs, `.env`, install-state, node_modules,
  temporary Yarn download или scratch probe source. Прототипный harness сохранён
  как реальная acceptance dependency, не как runtime. Legacy retirement остаётся
  отдельным незавершённым шагом.
- Поставляемый Yarn 4.10.0 (2,989,925 B) совпадает с официальным
  `repo.yarnpkg.com` distribution: SHA-256
  `2384c037cb81c4fa25062ce1c14b74a4a0933b3b90c2f99cdaa020dd476a95cc`.
  `.gitattributes` сохраняет значимые trailing spaces его template literals:
  исключение только для этого vendored файла, без форматирования/minify vendor.
- `git diff --cached --check` с alternate index: pass.
- **Commit policy ещё блокирует commit без решения о версии**:
  `check-version.js` на этом alternate index возвращает 1, поскольку TypeScript
  изменён, а manifest version не повышена. Версию не меняли и hook не обходили.
  Этот пакет определяет состав candidate, а не выдаёт разрешение на commit/release.

### Verification

В clean export:

- `yarn install --frozen-lockfile --ignore-scripts`: pass; `yarn scanner:tools`
  (`--immutable`): pass. У tools остаётся upstream YN0086 из-за необъявленных
  CM6 peers у `eslint-plugin-obsidianmd → obsidian`; нет YN0002 для TypeScript.
  Зависимости не расширяли ради косметического удаления предупреждения.
- `yarn test --maxWorkers=2`: **1495/1495**, 122 файла (`unit-final.log`).
- Node provenance/CDP/scanner contracts: **14/14** (`contracts-final.log`).
- `yarn build`, `yarn lint`, `yarn validate_locale_once`: pass; lint 0 errors,
  118 warnings. `yarn audit`: **0 vulnerabilities**, 301 packages.
- Scanner: **197/197 TS/JS, 22/22 CSS, 0 Error, 1276 warnings, 0 inconclusive**.
  Rules/severity не менялись; это не disposition оставшихся warning для T053.
- Native `tmp/005-review-final-native115/` и
  `tmp/005-review-final-native112/`: **89/89 каждый**, actual Obsidian 1.15.1 /
  1.12.7, Linux/Electron 39.8.3, isolated fake Jira, default theme.
  EN/RU × light/dark × normal/narrow screenshots лично просмотрены: доступны
  оба направления/Save, текст переносится, caret/selection и layering сохранены.
  Partial header в narrow To Jira кадре — текущее положение scroll, не clipping
  фиксированным footer. Physical mobile/другие targets не подтверждены.
- Повтор с дополнительными кадрами временных строк:
  `tmp/005-review-final-visual115/`, **89/89**. Лично просмотрены
  `mapping-review-temporary-tests.png` и `mapping-review-temporary-invalid.png`:
  независимые результаты, invalid input очищает все затронутые результаты,
  пояснения читаются, Save остаётся доступен, длинный список прокручивается.

Runtime одинаков в root build, clean candidate и обеих native copies:

- `main.js`: `2f4f1466c2ba5fd00c9f98f77c06547c55ccb9e7e3dc386a53f070f4a51fcd5d`
- `manifest.json`: `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`
- `styles.css`: `a0b5008f81356d3195f01bf965bb6d319b833041bd756dacf1712d5624b0ac71`

Рабочие dev/r-vision не обновлялись. Commit/push/tag/publication/live Jira не
выполнялись. Следующий feature шаг — T053; перед реальным commit отдельно решить
version policy, затем переснять exact candidate, если изменятся выбранные bytes.
