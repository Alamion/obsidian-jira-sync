# Корректировки после ручного review

## Verdict и authority

Текущий production UI **отклонён сопровождающим** после dev-установки.
Предыдущая приёмка cleanup не означает приёмку интерфейса. T016 evidence
сохраняет силу для проверенного backend/target, но T017 не закрыта и требует
переработанного сценария, а не только человеческих замеров.

Этот отзыв меняет прежнее требование явного Test: подсказки и preview должны
обновляться автоматически с debounce. Это не разрешение на host eval,
неограниченный JS, расширение target allowlist без native evidence или live
Jira testing агентом. Исправленный candidate реализован и проверен изолированно;
повторная человеческая приёмка ещё не получена.

## Обязательные корректировки

1. В настройках — компактный список соответствий и действия над выбранной строкой,
   по образцу Folder refresh. В модалке — редактор **конкретного** соответствия,
   не скрытый выбор `summary`/первого поля.
2. Issue key, выбранное connection и issue data — общее состояние сеанса
   настроек, сохраняемое между редакторами. Смена connection/credentials/config
   инвалидирует готовность sample, но не теряет введённые значения.
3. Убрать пользовательские подписи Draft/«Черновик» и служебные пояснения этапа.
   Внутренняя несохранённая модель и защита от потери изменений сохраняются.
4. Видны и редактируются оба направления: From Jira и To Jira.
5. Видимый caret, selection и keyboard focus в CM6; не только возможность
   вставки текста через automation.
6. Компактная desktop-компоновка: несколько связанных metadata controls в ряду,
   editor/result side-by-side; narrow — последовательные доступные блоки.
7. Понятно, откуда взяты подсказки, чего не хватает для их получения и почему
   preview недоступен. Не оставлять неактивную кнопку без объяснения действия.
8. Убрать Show suggestions/Test mapping как обязательные действия.
   Suggestions — автоматически на актуальном индексе; preview — debounced
   isolated execution. Отмена на каждом edit/context change/close, stale guards,
   бюджеты и приватность остаются обязательными.

## Исходное состояние и reuse decision до переработки

- `src/settings/components/AutomationSettingsComponent.ts` — существующий
  компактный список native Setting + pencil/remove и открытие одного modal.
  Переиспользовать паттерн/стилевые владельцы, не копировать store/scheduler.
- `src/settings/components/FieldMappingsComponent.ts` сейчас рендерит только
  кнопку. `MappingAuthoringModal.ts` выбирает `summary`/первую запись и содержит
  только fromJira; это ограничение текущей реализации, не пользовательский сбой.
- `src/settings/JiraSettingTab.ts` уже создаёт один `MappingSampleController`
  для Fetch issue и модалок. Modal constructor восстанавливает key/connection
  из опубликованного sample. Gap: текущий выбор до успешной загрузки/после
  ошибки хранится в modal, а не в session owner. Расширить существующий controller.
- `src/settings/mappings/preview/` уже поддерживает направления/typed inputs,
  Worker isolation, cancellation и correlation. Переиспользовать, не переносить
  auto-evaluator старой Test-секции в main realm.
- `preview/client.ts` разрешает только Linux/Obsidian 1.12.7/Electron 39.8.3.
  Наличие более новой ASAR в пользовательском профиле само по себе не доказывает
  текущую версию хоста. Проверить требуемую версию в isolated native harness
  перед расширением allowlist; рабочего приложения не касаться.
- `src/styles/mapping-editor.css` и host CM6 extensions — владельцы editor/caret
  layout; сначала проверить native drawSelection/cursor, а не рисовать второй
  самодельный caret. `src/kanban/inspectorLayout.ts` остаётся общим layout owner.
- `src/kanban/moves/propertyOwnership.ts` и serialized settings commit — owner
  guarded persistence. UI-правки не дают разрешения обойти T020 snapshot guard.

## Согласованное сохранение

Сопровождающий выбрал **отдельное сохранение**: save/remove выбранной записи
отдельно, как отдельное правило Folder refresh. Общего Apply списка не будет.
Не вводить скрытое autosave: debounce относится к preview, не к сохранению.
Внутри сохраняется existing whole-settings patch/ownership coordinator с
expected-snapshot проверкой; соседние записи и неизвестные настройки сохраняются.
Для первого исправленного сценария toJira использует явно показанное manual JSON
value; note/template reader остаётся отдельной задачей исходного backlog.

## Следующая приёмка

Первый рабочий сценарий: список → выбранная запись → оба направления →
один общий sample между записями → автоматические подсказки/результат →
явное guarded сохранение по согласованному варианту и readback.
Проверять в native Obsidian с актуальным target, настоящим клавиатурным вводом,
лично просмотренными screenshots, нормальной/узкой шириной, RU/EN, обеими темами.
Не обновлять открытый dev-плагин и не выкатывать неподтверждённый UI.

## Checkpoint исправленного candidate

Реализован inventory → выбранная запись → оба направления → общий sample →
автоматический preview → явный Save/readback. `mappingRecords.ts` расширяет
existing ownership coordinator, сохраняя neighbours/order/unknown metadata.
Manual JSON value — единственный текущий toJira input; `data_source` показан как
`{}`. Close предлагает Discard/Continue, delete требует подтверждения.

Native Obsidian 1.15.1: `tmp/005-review-authoring4/`, **37/37**. Проверены
failed-save/retry, reopen/cache, discard/delete, offline Worker, recursion/timeout,
privacy, no-note-write, 30 completion timings и index-build timing.
Лично просмотрены screenshots caret detail, inventory, completion и полная
EN/RU × light/dark × normal/narrow матрица editor/JSON, включая To Jira narrow,
после последних UI edits. Текст читается, popup не обрезан, caret виден,
оба направления достижимы прокруткой, Save остаётся доступен.
На 1.12.7 повторный authoring run также **37/37**:
`tmp/005-review-authoring112/`.
Candidate установлен в dev по отдельному запросу сопровождающего при закрытом
Obsidian; hashes/backup/readback: `specs/005-mapping-authoring/acceptance.md`.
Следующий stop — повторное review сопровождающим.

## Повторное review: bounded visual/keyboard corrections

Сопровождающий прошёл review: остальное работает; точные SC-001 длительности
не предоставлены. Остались: неоднозначный one-line summary/многострочный код,
смещение metadata labels и borders, нечитаемое выделение в dark, oversized
delete question, Tab accept / Enter accept-and-blur.

Reuse decision до feature edits:
- Расширить native Setting description в `FieldMappingsComponent.ts`: два
  отдельно подписанных компактных code excerpts, ограниченных независимо.
  Полный authored source остаётся в editor/persistence без преобразований.
- `mapping-editor.css` остаётся единственным style owner. Metadata — native
  Setting с выровненными grid rows; переопределить host sibling spacing/borders
  в узкой scoped области, не вводить вторую форму.
- CM6 `drawSelection` сохранить; selection layer использует host
  `--text-selection`/`--text-normal`, не стандартную светлую palette CM6.
- Расширить существующий `ConfirmModal` optional title + body вариантом только
  для mapping remove; другие callers сохраняют текущую разметку.
- CM6 acceptCompletion/keymap: Tab принимает активную подсказку без потери
  фокуса; Enter принимает и blur, только когда подсказка действительно принята.
  Без popup Enter остаётся обычным multiline edit, Tab — штатная навигация.
- Existing `v2-mapping-authoring` расширить production-like multiline fixture,
  keyboard/selection/layout/delete screenshots и exact save/readback. Проверить
  default + установленную Minimal theme изолированно; рабочий dev не менять.

Verification boundary: desktop Obsidian settings at 390 px leaves essentially
no content width beside its fixed native sidebar. Do not hide/override host chrome
to manufacture a screenshot. Inventory narrow check uses an 800 px window with
a narrow native content pane; plugin-owned editor/delete modals remain checked
at 390 px. Physical mobile is still unverified.

### Проверенный результат visual/keyboard corrections

Реализованы пять запрошенных corrections; готова повторная точечная проверка.
`tmp/005-polish-minimal3/`: 62/62, native 1.15.1 с подтверждённо загруженной
Minimal; `tmp/005-polish-default112-final/`: 61/61 на 1.12.7/default.
Полный Vitest 1460/1460; security/corpus 32/32 + 85/85 на 1.15.1.
Лично просмотрены свежие screenshots multiline inventory/editor, metadata,
selection обоих направлений light/dark, remove normal/narrow и EN/RU layouts.
Tab/Enter поведение и exact multiline Save/reopen подтверждены реальным вводом.
Next: maintainer checks only the requested corrections; no backlog expansion.
Verified artifacts installed in closed dev; settings and other vault files
unchanged. Current hashes/backup are in `specs/005-mapping-authoring/acceptance.md`.

### Tab path chaining refinement

Сопровождающий принял visual corrections; просит после Tab автоматически
открывать следующий раунд путей, чтобы пройти root → nested value стрелками/Tab.
Reuse: существующие CM6 `acceptCompletion`/`startCompletion`, текущий bounded
index в `completions.ts`; не добавлять второй popup, timers или evaluator.
После принятого Tab перезапустить completion на новом тексте. Для полного
совпадения пути показывать только непосредственных children через `.`/`[`, исключая сам путь
и одноимённые scalar siblings; на leaf подсказки заканчиваются.
Enter accept-and-blur и Tab без открытого completion остаются прежними.
Дополнение сопровождающего: Discard confirmation тоже должен использовать
существующий native title + paragraph вариант `ConfirmModal`, как remove.
Добавить проверку normal/narrow и сохранности Continue/Discard поведения.

Результат: native 70/70 на 1.15.1/Minimal и 69/69 на 1.12.7/default;
full Vitest 1462/1462, build/lint passed. Screenshots Tab root/nested и Discard
EN/RU light/dark normal/narrow лично просмотрены после последнего UI edit.
Выявленное обрезание RU Continue в узком окне устранено shared ConfirmModal
variant wrapping в `src/styles/kanban/dialogs.css`.
Evidence: `tmp/005-chain-minimal3/`, `tmp/005-chain-default112/`.
Exact-tested artifacts установлены в закрытый dev; settings/notes и остальные
305 файлов сохранены. Latest hashes/backup: `specs/005-mapping-authoring/acceptance.md`.
