# Release readiness — исходные замечания и discovery

## Основание и приоритеты

Дополнение сопровождающего от 2026-12-08: автоматическая проверка 1.8.0/1.9.0
не прошла, плагин не виден в официальном каталоге. Это сообщение сопровождающего,
а не результат нашей независимой проверки статуса каталога или обоих релизов.
Исходник прочитан из `/tmp/obsidian_review.md`; ниже сохранён содержательный
реестр, чтобы планирование не зависело от временного файла. Номера строк в
исходном отчёте — подсказки, не гарантия совпадения с будущим кодом.

- **Error**: исправить все, обязательный gate.
- **Warning**: желательно исправить; каждую категорию разобрать. Оставшиеся
  случаи требуют причины, оценки риска и явного принятия сопровождающим.
- **Recommendation**: опционально; не превращать всё в обязательный рефакторинг.
- **Pass**: сохранить результат, не ослаблять проверку.

## Реестр отчёта

### Error

- E01: regex lookbehind не поддерживается на iOS до 16.4:
  `src/file_operations/kanbanNoteActions.ts:138`. Проверено в текущем коде:
  `body.split(/(?<=\n)/)`. Устранить без изменения поведения копирования заметки,
  обработки LF/CRLF, маркеров и удаления блоков учёта времени.

### Warning

- W01: прямой filesystem access; отдельно проверить runtime и инструменты сборки.
- W02: Node builtins `child_process`, `http`, `https`, `fs/promises`, `path`:
  недопустимые статические runtime-импорты на mobile; учитывать desktop guards
  и отличие build scripts от доставляемого кода.
- W03: CommonJS `require` в `check-version.js`, localization compiler/validator.
- W04: пустой catch/block в `check-version.js`.
- W05: лишние console logs в build/localization scripts и debugLogging.
- W06: замечания к зависимостям `builtin-modules`, `fs-extra`, `lodash`;
  оценить необходимость замены, не обновлять весь dependency graph автоматически.
- W07: `any` в API, mappings, settings, modals, tools и интерфейсах.
- W08: неквалифицированные setTimeout/clearTimeout/requestAnimationFrame,
  использование global/globalThis — корректность popout окон.
- W09: `document.createElement` вместо host helpers.
- W10: предположение о фиксированной `.obsidian` вместо `Vault.configDir`
  в automationStore/getIssue.
- W11: избыточные type assertions и небезопасные приведения к TFile.
- W12: async callbacks там, где ожидается void; необработанные promises.
- W13: определение языка через localStorage вместо getLanguage;
  прямое localStorage вместо vault-scoped host API.
- W14: eslint directive без пояснения.
- W15: отделённый от объекта метод с возможной потерей this.
- W16: статические inline styles вместо принятых host/CSS механизмов.
- W17: нет getSettingDefinitions для поиска настроек на новых hosts;
  не поднимать minAppVersion молча, сохранить поддержку старых hosts.
- W18: Function constructor / implied eval. Это существующий контракт доверенных
  custom mappings; не удалять его ради зелёного отчёта и не объявлять sandbox.
  Проверить допустимый способ устранения/обоснования с сохранением совместимости.
- W19: CSS multicolumn и совместимость с host.
- W20: CSS `!important`.
- W21: CSS `:has` и область invalidation/performance.

### Recommendation и Pass

- R01: отсутствуют attestations для main.js/styles.css.
- R02–R05: vault enumeration, clipboard access, local/session storage,
  dynamic code execution — поведенческие сигналы для разбора, не автоматически баги.
- R06: неиспользуемые error/getValue/relativePath.
- R07: deprecated setWarning и setDynamicTooltip.
- P01/P02: vault read/write через API допустимы.
- P03: release main.js воспроизведён byte-for-byte; сохранить воспроизводимость.

## Проверенные существующие владельцы и reuse

- `.github/workflows/check.yml`: Yarn frozen install, locales, lint, tests,
  Node e2e, build, review-runtime; отдельный audit job.
- `.github/workflows/release.yml`: tag → те же проверки, согласованность
  manifest/package/versions, GitHub draft с тремя runtime assets.
- `.opencode/skills/jira-sync/references/release.md`: чистый кандидат,
  реальные host-проверки, сравнение хешей и отдельная авторизация публикации.
- Расширять эти workflows и release owner, не заводить параллельный release pipeline.
  Сейчас в них нет scanner-equivalent gate и доказательства доступности версии
  через каталог Obsidian. Никаких CI/runtime изменений в этом проходе не сделано.

## Современный официальный кандидат — проверено 2026-12-08

Источник: <https://github.com/obsidianmd/obsidian-workflows>,
README прочитан из upstream main; это изменяемый источник, не выбранный pin.
Дополнительный источник правил: <https://github.com/obsidianmd/eslint-plugin>.

- Official action предоставляет scanner ESLint/Stylelint, metadata validation,
  build, attestations и создание draft.
- `scanner-lint` обязателен в release mode; policy findings по умолчанию advisory.
  Для обязательных ошибок нельзя полагаться только на зелёный job:
  требуется оценить `strict`/outputs и фактическую severity.
- README описывает auto-build через npm, тогда как проект требует Yarn.
  До принятия action проверить поддержанный custom build/build:false flow,
  lockfile, отсутствие второй несовпадающей сборки и права токена.
- Решение о reuse action целиком либо только scanner rules принять в research:
  сохранять существующие tests/audit/locales/provenance/hash checks и ручную
  авторизацию publish. Не копировать workflow вслепую.
- Action создаёт GitHub draft, но не доказывает принятие релиза каталогом.

## Контракт завершения релиза

GitHub publication, automated review и доступность пользователю в каталоге —
разные стадии. В evidence фиксировать точную версию, plugin ID, время проверки,
источник и результат: ожидается / отклонён / ошибка проверки / подтверждён.
Только последняя стадия разрешает назвать поставку через Obsidian завершённой.
Если каталог показывает прежнюю версию, простой факт наличия плагина недостаточен.

В планировании установить проверяемый способ чтения официального статуса и
получения точной версии через стандартный канал Obsidian; определить
ограниченный срок ожидания и дальнейшие действия. Задержка внешнего сервиса
не должна давать ложный success, бесконечное ожидание или автоматический rollback.
Публикация, повторная отправка и внешние изменения требуют отдельной авторизации.
