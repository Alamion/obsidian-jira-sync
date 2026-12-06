# Discovery and reuse checkpoint

## Maintainer acceptance / 1.9.0 preparation (2026-12-06)

The maintainer reports the installed feature looks/works normally, accepts the
combined manual review (T045) and requests preparation of **1.9.0**.
Follow `release-preparation.md` for current scope, reuse and preflight; remaining
unverified platform/live checks are not retroactively passed. No commit, merge,
push, tag or publication is authorized. The checkpoints below retain their
historical review states.

## Final engineering pass authorization (2026-12-03)

The maintainer authorizes T051 and T061–T067, followed by their own full review.
T045/manual acceptance and spec closure remain pending that review; no Git remote
write/publication or working Jira operations are authorized. Preserve 003/005 and
the retained 150-task dataset/history.

**Current checkpoint — ready for maintainer review:** T051/T061–T067 engineering
gates passed. Full all **51/51 suites, 562/562 assertions per actual host**:
`tmp/004-final-all-1151-05` (1.15.1/Minimal),
`tmp/004-final-all-real-1103-01` (1.10.3/default). Older affected fixture recheck
**18/18**, modern local-menu **9/9** before the full green run.
The trace proved native Notice animation intercepted the physical menu click;
reuse existing Notice-expiry waits, retain all assertions and bounded diagnostics.
Both corrected RU/light captures and two-host final visual matrix personally
inspected; limitations and requirements/security map are in
`docs/testing/kanban-sync-automation-20261201.md`. Full offline **1374/1374**,
typecheck/build/locales/Node/lint/format/diff gates pass (lint warnings retained).
All 102 native-suite artifact copies = root = installed dev:
`tmp/004-final-artifact-reconciliation.json`. No product changes, deployment or
working-vault writes in this final pass. **Next action belongs to maintainer:
manual T045/full-feature acceptance; spec remains open until that decision.**
No merge/push/publication. Progress entries below retain their original sequence
and are superseded by this checkpoint.

Manual-review deployment 2026-12-04: explicitly requested final payload in both
vaults, installed after user closed Obsidian. Dev already current (309 files
unchanged); r-vision changed only `main.js`/`styles.css` (1037 others unchanged).
Exact tested hashes verified; private backups retained. Record:
`tmp/004-review-vault-install-20261204T131207Z/installation.json`.
App not launched; T045/manual decision remains pending.

Post-review 2026-12-04: maintainer requested a test-vault screenshot preview of
Add inside expanded Folder refresh. Implemented using existing button/content
owners; removed unused description slot/CSS. Full offline 1374/1374; native Details
8/8 per actual host, modern folder 3/3 and editor 6/6; evidence and personally
inspected normal/narrow EN/RU dark/light captures in the testing document.
**Current review point:** show closed/open screenshots from
`tmp/004-collapsed-action-1151-02`; await design approval, no deployment yet.
Earlier installed hashes/full-all records remain evidence for the prior candidate,
not for this refined runtime. T045/spec closure still pending.

Reuse decision: keep existing scheduler/pull/editor/runtime owners. Extend the
existing bilingual guides and project skills rather than adding parallel docs.
Native default/all already isolates each suite in `tests/e2e/run-board.sh`.
The explicit folder→schedule matrix exposes a fixture assumption: schedule tests
expect no prior rules. Reuse production `AutomationStore.remove`, as the existing
calendar branch does, to retire preceding isolated fixture rules before taking the
schedule journey's baseline; keep all assertions and real timer/HTTP behavior.
Next: verify this composition on both actual hosts, then full native all, final
requirements/security/reachability review and personally inspected UI evidence.

Checkpoint: 1374/1374 full offline (111 files), targeted 260/260 (15 files),
typecheck/full lint/Node 3/3 pass. Bilingual guides updated with actual controls,
unreleased status and safety/calendar limitations. T063 extends the existing
retired-path guard; no product/runtime change. Modern composition passed 3/3
folder + 6/6 editor, but the added status fixture hit its 15s CDP guard under
globally 2s HTTP (12 serial reads); do not accept that whole report. All-runner
now uses per-suite known latencies and fresh profiles. Older composition rerun:
`tmp/004-final-composed-real-1103-02` (await completion notification).
Do not edit `run-board.sh` while a shell is reading it: an earlier in-flight
older attempt hit a parse error from shifted file offsets; `bash -n` is green.
Modern schedule modal/list + automation status/counts EN/RU light/dark 1440/520,
complex/invalid and real progress screenshots personally inspected; contact sheets
are in `tmp/004-final-visual-review`, originals in the composed run.
Next after older composition: sequential full 51-suite all runs on both actual
hosts, personally inspect remaining fresh indicator/drag/create/details states,
reconcile task/skill evidence, verify whether deployment differs from dev.
T051/T061–T067 remain open until their gates pass; manual T045/spec closure
awaits the maintainer, not an automatic checkbox.

Full modern all first pass `tmp/004-final-all-1151-01`: **49/51 suites,
551/553 assertions**. Two fixture assumptions are superseded by accepted 004 UI:
onboarding counted hidden retained import inputs as local fields; global-defaults
journey expected defaults to be the last section before automation was added.
Reuse existing visibility semantics to assert local mode + exactly one visible
input, and assert defaults directly precedes the final automation section.
No product changes or weakened behavior/geometry assertions. Rerun those suites,
then repeat clean full all on both actual hosts.

Second modern all `tmp/004-final-all-1151-02`: **50/51 suites, 558/559 assertions**.
Both original failures pass; local-menu times out opening its next menu after
the fifth recovery check. Unchanged standalone rerun
`tmp/004-final-local-menu-1151-01` passes **9/9**; investigate settling/menu
dismissal rather than infer a fixed defect. Actual older full all is running in
`tmp/004-final-all-real-1103-01`; do not edit the executing runner/suites.
Personal review also found the light-theme restoration was attached to the
preceding reload in `v2-unbound-indicator.mjs`, so its final missing-mapping
capture is still dark. Move restoration to the actual missing-mapping reload
after the run, then recapture. T065/T067 remain open.

Older full all completed **51/51 suites, 562/562 assertions**. Fixture reuse
decision: keep the existing physical Refresh click and all recovery assertions,
observe its real `refreshLocalFile` promise through the final `changed()` call.
The coordinator clears the uncertain marker before that handler finishes and
the ensuing render dismisses menus; marker disappearance alone is not handler
completion. No retry clicks, timeouts, coordinator or product code are changed.
Move light restoration to the later missing-mapping reload, not the no-offer case.

**Дата**: 2026-12-01. Начальная discovery ниже историческая; актуальное состояние
кода и проверки — в Implementation checkpoint в конце.

## Проверенные владельцы (исходное состояние до реализации)

- `.opencode/skills/jira-sync/SKILL.md`, ссылки `references/kanban.md` и `references/ordinary-sync.md` — актуальные контракты kanban и обычного импорта.
- `src/kanban/V2BoardSurface.ts:1178` открывает `LocalCardModal`; переход к Jira доступен для Jira-доски по статусу.
- `src/kanban/creation/LocalCardModal.ts` — имя, эффективная папка, локальное создание и кнопка открытия отдельного Jira-окна.
- `src/kanban/creation/JiraCardModal.ts` — существующий выбор подключения/проекта/типа, метаданные, создание и восстановление. Не заменять создание упрощённым новым путём.
- `src/commands/getIssue.ts:fetchAndOpenIssue` — обычный импорт с захватом подключения до запроса.
- `src/file_operations/getIssue.ts:generateFilenameFromTemplate`, `createOrUpdateIssueNote` — имя, проверка принадлежности и запись. Текущий writer не является готовым API импорта в произвольную папку: переданный `filePath` требует существующий файл, новый создаётся в общей папке задач.
- `src/kanban/boardModel.ts:snapshotResultsV2` — существующее различение membership, issueRef и readOnlyReason; `src/kanban/config/jiraMembership.ts` — указанный им владелец определения привязки. Renderer: `src/kanban/cardRenderer.ts`.
- `src/kanban/moves/statusRouting.ts:resolveStatusCandidates` собирает статусы из сопоставлений, затем фильтрует доступные переходы; при пустом наборе статусов сейчас может вернуть общий `transition-unavailable`. `src/kanban/settings/routingDraft.ts` уже различает `unbound-target`.
- `src/settings/JiraSettingTab.ts` — существующие компоненты, общий callback сохранения и `CollapsibleSection`; переиспользовать их для новой секции.
- `src/kanban/StatusRefreshModal.ts`, `src/kanban/statusRefresh.ts`, `src/kanban/incrementalRefresh.ts`, `src/kanban/refreshBaselines.ts` — карта существующего безопасного full/changed-only refresh из проектного reference. Перед планированием фонового сценария нужно проверить реальные сервисные интерфейсы и требования к области/доказательствам, не переносить поведение модального окна в таймер.
- `src/styles/README.md` и модули `src/styles/` — владельцы существующих стилей; новый параллельный UI-слой не нужен.

## Reuse decision

Расширить существующее окно добавления общим выбором режима, сохранив владельцев локального и Jira-создания; импорт строить поверх существующих захваченных подключений, шаблонов имени, маппинга и проверки принадлежности. Реальный разрыв — импорт в эффективную папку доски с подтверждением board-binding, а не только в общую issuesFolder.

Обозначение выводить из существующей модели принадлежности карточки, а не угадывать сервер по ключу. Причину отсутствующего status-binding сохранить отличимой на всём пути мува, не менять текст общего transition-unavailable для всех ошибок.

Для автоматизации переиспользовать штатные компоненты настроек, сохранение, охрану идентичности/записи и подходящие refresh-сервисы после проверки их текущих callers. Реальный новый участок — жизненный цикл расписаний и взаимное представление cron/обычных настроек. Существующий пользовательский cron scheduler не найден; выбран Croner evaluator с дополнительным adapter, его ограниченные read-only probes описаны в research, продуктовая пригодность ещё требует реализации/проверок.

## Scope and next action (исторический planning checkpoint)

- Новая активная спека: `specs/004-kanban-sync-automation/spec.md`.
- `specs/003-scheduled-jql-refresh/concept.md` и пользовательские/параллельные файлы в `src/spike/` не изменять.
- Конституция `.specify/memory/constitution.md` содержит шаблон, не утверждённые принципы. Действуют реальные `AGENTS.md` и проектные skills.
- Hooks `.specify/extensions.yml` отсутствуют; активный spec-template разрешён командой `specify preset resolve spec-template`.
- Планирование и генерация `tasks.md` выполнены 2026-12-01; пользователь согласовал план и допущения. Создана локальная ветка `004-kanban-sync-automation` от `master`; merge/push не выполнялись. Первый analyze выявил U1/U2/A1/A2/I1, пользователь согласовал remediation. Исправлены spec/plan/research/data-model/contracts/tasks/quickstart; следующий gate — повторный read-only analyze. Установка новых зависимостей, продуктовый код/тесты, живые Jira-запросы и deployment не выполнялись.
- При планировании подтверждено: membership `ordinary` также может иметь Jira-ключ и не иметь board-binding; predicate индикатора не должен ограничиваться `unbound`/`ambiguous`. Обычный writer открывает заметку даже при `notify=false`; его нельзя вызывать из timer как готовый silent service.
- Проверен read-only реальный evaluator `croner@11.0.1`: DST gap переносит fixed-time запуск на 03:00, а interval в repeated hour повторяет civil slots. Плановый adapter обязан отфильтровать эти случаи по контракту спеки; продуктовая реализация пока не проверялась.
- Первый сквозной сценарий при будущей реализации: импорт одной существующей Jira-задачи по ключу с именем по умолчанию в папку доски, readback и подтверждение привязки в реальном Obsidian; показать сопровождающему до расширения на остальные сценарии, если этот review point не будет явно отменён.
- Приёмка UI пока **не проводилась**: UI не менялся. Будущий план обязан включить реальные скриншоты после последнего изменения, normal/narrow, EN/RU, light/dark и проверки клавиатуры.

## Remediation checkpoint (2026-12-01)

Все пункты ниже **адресованы документальными изменениями, ожидают подтверждения повторным analyze**, не являются выполненными product tasks:

| Finding | Design change | Implementation/test tasks |
| --- | --- | --- |
| U1 | Общая board/ordinary/batch reservation, opaque lease без reentrant acquisition, persisted recheck перед create | T007, T009, T017 |
| U2 | Complete verified PullCommitReceipt; swallowed errors/межфазные edits/unverifiable bytes не seed baseline | T031, T038, T048 |
| A1 | Root-level cooldown по captured account, max not-before, typed Retry-After, каждый rule/GET, restart/failure checks | T029, T035, T046, T048 |
| A2 | Heartbeat 30s/threshold90s; focus и jitter не пропуск, queued/running не теряются | T032, T040, T047, T048 |
| I1 | T008 имеет собственный binding-helper test и create regression, import service suite начинается с T009 | T008, T009 |

67 задач сохранены. Повторный analyze подтвердил закрытие пяти замечаний; пользователь разрешил implement до T014 review.

## Implementation checkpoint

- T001: рабочая ветка `004-kanban-sync-automation`, чужой `specs/003-scheduled-jql-refresh/` не меняется. Ignore policies проверены: git/prettier/eslint исключают node_modules/build/dist/coverage/tmp; npm publication не используется.
- T002 baseline: `yarn test tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/kanban/createServiceV2.test.ts tests/__tests__/kanban/statusRoutingV2.test.ts tests/__tests__/kanban/sourceLayout.test.ts` — exit 0, 71/71.
- T003–T012: первый import pipeline и единое окно подключены. `JiraCardModal.ts` заменён единственным дочерним `JiraCardForm.ts` после проверки всех callers; `boardJiraCreation` теперь возвращает context для формы, не открывает вторую модалку.
- Ordinary/batch `createOrUpdateIssueNote` участвуют в общей reservation до vault-wide lookup. Completion observers отложены до освобождения issue lease: они сами захватывают тот же coordinator для удаления outdated diagnostics. Первоначальные 5 unit regressions устранены без изменения assertions.
- Cache owner `src/main.ts:setFilePathForIssueKey` получил optional expected TFile для защиты от replacement во время stamp persistence; existing callers совместимы.
- Native baseline `v2-creation`: exit 0, 7/7 на installer 1.12.7. Исходная форма лично просмотрена в `tmp/004-before-creation-01/v2-create-en-dark.png`.
- Первый новый native `tmp/004-first-import-01`: production GET/write/stamp/binding и фактический статус проверены (2 checks), затем harness navigation после reload упал на неготовом workspace. Suite теперь сохраняет layout и ждёт восстановленный Base; не ослаблены проверки импорта.
- Latest offline: `RUN_INTEGRATION_TESTS=false yarn test` — exit 0, 1128/1128; `yarn build` — exit 0; `yarn lint` — exit 0 (existing any warnings); locale validator — exit 0; builtin provenance/CDP Node regressions — exit 0, 2/2. После финального CSS — affected 129/129; дополнительная проверка разных board/ordinary folders — 17/17.
- T013: final import + Jira creation/recovery native matrix — 12/12 на каждом host: `tmp/004-first-import-1103-03` (default), `tmp/004-first-import-1151-02` (Minimal). Полная import EN/RU/light/dark/1440/520 матрица лично просмотрена на 1.15.1; normal dark/narrow light и Priority 520×540 лично просмотрены на 1.10.3. Short-height regression устранена bounded native controls scroll, а не ослаблением геометрических assertions.
- Дополнительные ordinary-import/review-creation регрессии перепроверены в отдельных свежих vaults на 1.15.1/Minimal: `tmp/004-isolated-ordinary-import-1151-02` — 5/5; `tmp/004-isolated-v2-review-creation-1151-02` — 3/3. Shared suite settings/locale и повторяющийся SHARED-1 в fixture мешали первому combined run. Ordinary fixture теперь использует отдельный key на обоих серверах, сохраняя scope/rename/restart/JQL assertions.
- T007/T011 оставлены открытыми консервативно: первый сценарий работает, но полное покрытие разных entry-point races и unsupported-mode/sending/generation поведения ещё не завершено. Проверенные отдельные задачи отмечены в tasks; это не заявка на полную US1.
- T014: первый сценарий подготовлен к приёмке; evidence в `docs/testing/kanban-sync-automation-20261201.md`, актуальная reuse map в project skill. Следующее действие — решение сопровождающего о первом сценарии. Остановка на согласованном review gate, не технический blocker. Полная спецификация не завершена, рабочие vaults не обновлялись; T015+ не начинать без решения.

### Ручная приёмка в dev

По отдельной просьбе пользователя после закрытия Obsidian установлен проверенный
candidate только в `dev`: заменены `main.js` и `styles.css`, 153 остальных файла
vault неизменны, включая настройки и заметки. Layout check прошёл; SHA-256 всех
трёх runtime artifacts совпадает с `tmp/004-first-import-1151-02`.
Резервная копия приватная; запись: `tmp/004-dev-install-20261201T085714Z/installation.json`.
`r-vision` не обновлялся; приложение не запускалось, живой Jira не проверялся.
Следующее действие — ручной отзыв пользователя, T014 по-прежнему открыт.

### Mapping feedback follow-up (maintainer report)

Пользователь подтвердил внешний вид, но сообщил generic mapping failure при
импорте, в том числе после удаления заметки. Read-only inspection dev settings:
сохранённые custom `assignee`/`reporter`/`parent_key` выражения dereference
nullable Jira objects без проверки. Не изменять их или strict all-or-nothing
projection молча. Reuse: `updateFieldFromJira` → `importBoardIssue` typed result →
`LocalCardModal.importProblem` → native Notice. Gap: поле теряется при переходе
от exception к reason. Добавить только безопасное имя поля, не cause/ответ Jira/
custom expression. Offline regression с null assignee и null-safe исправлением;
реальный TEAMTEST response не запрашивать без live-testing authorization.

Дополнение: пользователь явно разрешил обращения к обоим test stands. Выполнены
только GET: v2 TEAMTEST-10 → 200, null assignee/parent; v3 тот же ключ → 404.
Приватная read-only проверка сохранённых выражений на ответе v2 подтвердила
TypeError в `assignee` и `parent_key`. Никаких Jira mutations или изменений
настроек dev. Кандидат диагностирует имя поля через типизированный error/result,
не проглатывает conversion failure. Unit red→green, full 1129/1129; build и
scoped lint pass. Native 1.15.1/Minimal — 6/6, включая corrected null-safe
mapping и delete/reimport. Улучшение ещё не установлено в dev; его пользовательские
mapping expressions требуют отдельного согласия на изменение.
Финальный affected native 1.10.3/default — тоже 6/6:
`tmp/004-mapping-1103-02`; отдельный private display выбран после startup race
с другим runner, чужие процессы не трогались. Остановка — нужен выбор пользователя
о null-safe правке `assignee`/`parent_key` в dev; это не silent code fallback.

Пользователь разрешил правку двух mapping expressions. В закрытом dev обновлены
только `data.json` (ровно два `fromJira`) и tested diagnostic `main.js`, остальные
152 файла vault неизменны. Record:
`tmp/004-mapping-dev-install-20261201T094111Z/installation.json`.
Readback и конвертация ранее полученного реального v2 ответа проверены; значения
при непустом пользователе/родителе сохраняют прежний смысл. Дефолтные user mappings
уже null-safe; parent_key не является builtin. Existing regression расширен на
null/missing v2/v3 и recompilation, affected 22/22. Следующий шаг — повторная
ручная проверка импорта пользователем; T014 не закрывать автоматически.

### T014 acceptance / parent_key default

Сопровождающий повторно проверил импорт и явно принял первый сценарий.
Единственное новое уточнение — добавить `parent_key` в builtin mappings.
Reuse: `src/default/obsidianJiraFieldsMapping.ts` как единственный default owner,
существующий editor serialization/compiler и merge builtin→custom; шаблон заметки
и настройки пользователя не расширять молча. Mapping read-only (`toJira=null`),
`fromJira=issue.fields.parent?.key ?? ''`, для v2/v3. Проверки в существующем
`tests/__tests__/kanban/userMappings.test.ts`; дальнейшие US2/automation задачи
не входят в это небольшое уточнение.

`parent_key` default завершён: read-only alias `parent`, явный guarded ternary
для совместимости ES2018 bundle → mapping editor serialization → reload.
User overrides сохранены. Full offline 1133/1133, build/provenance pass;
native `tmp/004-parent-default-1151-04` — 7/7, новый default row лично просмотрен.
В закрытом dev обновлён только `main.js`, остальные 154 файла неизменны:
`tmp/004-parent-default-dev-install-20261201T095705Z/installation.json`.
Текущий запрос выполнен; T014 принят. Оставшийся approved backlog не объявляется
завершённым: T007/T011 coverage gaps и T015+ остаются открытыми.

### US2 implementation checkpoint

Пользователь явно разрешил второй сценарий (T020–T028), без scheduler/US3.
Reuse decision: membership/key уже вычисляются в
`src/kanban/boardModel.ts:snapshotResultsV2` и передаются через
`src/kanban/V2BoardSurface.ts` в `KanbanCard`. Добавить только display flag;
issueRef/readOnlyReason/permissions не менять. Header/action flex owner —
`src/kanban/cardRenderer.ts` + `src/styles/kanban/cards.css`; использовать
существующий clickable-icon, warning token и native Notice по активации
клавиатурой, не создавать отдельную tooltip/notification систему.
View-only option хранить на `BoardConfigV2`, валидировать existing codec и
сохранять existing draft/apply/readback. Global defaults не расширять.
Status resolver уже знает canonical bindings и все причины: добавить
`unbound-target` после существующих invalid/stale/ambiguity guards, провести
через current allowlists. Общий localized смысл missing binding будет у
move/draft feedback через `src/kanban/moveMessages.ts`; не копировать разные
формулировки в routing editor и modal.
Первый рабочий сценарий US2: ordinary-with-key warning + persisted view toggle
и move bound-card→missing-binding с реальными offered transitions, без POST.
Затем native матрица и maintainer review, оставшийся backlog US1 не теряется.

US2 source review выявил shared accessibility gap drag ghost: Sortable fallback
копирует интерактивные header controls. Сделать только собственный clone inert/
aria-hidden через существующий `src/kanban/boardDrag.ts:onStart`, исходную
карточку не менять. Общая обработка должна покрыть и новый warning, и старое
меню/ссылки, без отдельной синхронизируемой копии CSS или ghost renderer.

US2 engineering gate завершён: T020–T028 отмечены, full offline 1146/1146,
build/scoped ESLint/locale/source/style checks pass. Native 1.15.1/Minimal —
15/15 (`tmp/004-unbound-1151-04`) и расширение nested/RU — 9/9
(`tmp/004-unbound-1151-05`); 1.10.3/default — 16/16
(`tmp/004-unbound-1103-01`), включая physical local-drag regression.
Лично просмотрены normal/narrow EN/RU light/dark board/settings, ghost, English
keyboard и RU narrow missing-mapping feedback; evidence в testing document.
Поддерживаются default-on и explicit false, другой view/global defaults/
permissions не меняются; glyph — supported `unlink`, события click/Enter/Space
дают native Notice. `routingReason` — единый owner draft/move wording.
В закрытом dev установлены только tested `main.js`/`styles.css`, остальные
153 файла неизменны: `tmp/004-us2-dev-install-20261201T102614Z/installation.json`.
Следующее действие — ручной отзыв сопровождающего о втором сценарии; остановка
на review работающего сценария, не технический blocker. US3 не начинался,
остаток US1 (T007/T011 coverage gaps, T015–T019) сохранён открытым.

### US2 review refinements

Пользователь просит три изменения: menu button в Card layout preview; Unlisted
notes и unbound toggle внутри Board appearance; unbound badge под menu button.
Reuse: inert `CardLayoutEditor` preview продолжает использовать `KanbanCard`
(передать no-op menu callback, не включать реальные actions). Общий appearance
owner — `SettingsEditor`, добавить view-only render slot вместо второго
appearance section и не расширять global defaults. Existing `BoardSettingsModal`
остаётся owner двух view-only draft полей. Header renderer скомпоновать в
вертикальный actions rail (menu → badge), diagnostics оставить независимым.
Не менять config schema, saved values, binding/permission semantics или note data.
Unit/native проверки должны утвердить новую позицию, preview inertness, реальные
Apply/restart и normal/narrow EN/RU light/dark screenshots после последней UI-правки.

Refinements реализованы и проверены: 1147 offline tests, build/scoped ESLint/diff
check pass; native 1.15.1/Minimal 22/22 (`tmp/004-us2-review-1151-02`),
1.10.3/default 17/17 (`tmp/004-us2-review-1103-02`). Свежие board/settings/preview
screenshots лично просмотрены. Найденный narrow RU select overflow исправлен
расширением существующих responsive Setting rules на Board appearance rows.
В закрытом dev обновлены только tested main.js/styles.css, остальные 153 файла
неизменны: `tmp/004-us2-review-dev-install-20261201T104312Z/installation.json`.
Следующее действие — ручная приёмка трёх правок; scheduler не начинался.

## US3 start — after accepted second scenario

Сопровождающий подтвердил сценарий 2 вместе с тремя refinements и разрешил
переход к сценарию 3. US2 больше не awaiting review. Активный review point —
T045: одно правило, реальный scheduled GET и guarded write без открытой доски.
US4 и pending US1 coverage не объявляются завершёнными.

Повторный поиск `cron|scheduler|schedule|setInterval` подтвердил отсутствие общего
calendar scheduler; существующие таймеры принадлежат pending recovery/UI и
переиспользовать их семантику нельзя. Reuse decision и реальные entry points
записаны в `.opencode/skills/jira-sync/references/automation.md`.
Сначала contract tests store/calendar/pull/scheduler, затем минимальный runtime.

Maintainer steering: появился пользовательский концепт спеки 005. Не изменять
его в рамках US3; когда придёт время коммита, включить концепт 005 вместе со всей
сделанной частью 004. Это не команда коммитить/публиковать прямо сейчас.

## Current US3 checkpoint — T045 review stop

- T029–T045 first background slice implemented/checked; full offline **1242/1242**
  (104 files), build, scoped new-module ESLint, locales, Node regressions 2/2 pass.
  Cron 27/27 in Berlin/New York/UTC; only exact `croner@11.0.1` added.
- Native real minute-boundary no-op/bootstrap → remote update → physical restart,
  no boards/focus/mtime/Notice churn: 3/3 each in `tmp/004-auto-first-1151-05`
  and `tmp/004-auto-first-1103-03`. Fresh actual empty/invalid/progress/result,
  normal/narrow EN/RU light/dark settings personally inspected. Fixed narrow
  button overflow and stale preview dates; screenshots now await paint.
- Ordinary + status/full/incremental regressions 5+12 per host in
  `tmp/004-auto-regression-{1151,1103}-01`; isolated import 7/7 per host in
  `tmp/004-auto-import-regression-{1151,1103}-01`. The earlier filename failure
  was test setup inheriting `{summary}`, not a writer regression; deadline
  failures under deliberately slow progress latency were rerun at normal latency.
- Installed exact tested main.js/styles.css into closed dev; other 153 vault
  files unchanged, no rule/settings/notes edits. Record:
  `tmp/004-us3-first-dev-install-20261201T115945Z/installation.json`.
- **Next:** maintainer manual review of first US3 slice; stop here before
  T046–T051 full fault/restart/cooldown/compatibility/workload acceptance and US4
  ordinary schedule editor. Basic cooldown code/tests are prerequisites, not
  completion of that later matrix. Pending US1 gaps remain open.
- Current owner/reuse guidance: `.opencode/skills/jira-sync/references/automation.md`.
  No live Jira, app launch, r-vision update, commit or push. Preserve user concept
  `specs/005-mapping-authoring/` for the eventual joint commit and the independent
  user edit in `specs/001-kanban-board/spec.md`.

## Current checkpoint — maintainer rejected cron-only settings UX

This supersedes the T045 manual-review stop above. Passing engineering/native
checks remain evidence of their asserted behavior, **not** accepted UI design.
The maintainer will review functionality only with the normal US4 editor present.
No runtime/UI code or working-vault artifacts changed during this review.

Confirmed discovery miss: automation used raw `Setting.addText` for Folder even
though `FolderSuggest` already has General settings and CreationSettingsEditor
callers. Early tasks named only broad native primitives, not the actual input/
draft/delete/intro owners. The settings reuse decision was therefore incomplete.

Verified owners/proposal are now in
`.opencode/skills/jira-sync/references/automation.md` and the settings contract.
Required corrections: existing folder suggest + lifecycle, vertical three-date
preview, field-local errors, coherent saved-rule statistics boundary, explicit
saved/draft distinction, compact delete action and shared noticeable descriptions
for every major settings section. Existing Apply/Discard and native Modal draft
patterns are available; no custom form/notification framework is needed.

Next decision: use a compact saved-rule list with a native Apply/Cancel editor
(recommended proposal), inline conditional Apply/Discard, or autosave/rollback.
Do not silently enable experimental valid cron drafts. After that decision,
complete the revised settings and US4 together before manual functional review;
T046–T051 backend acceptance is still required, not waived. Preserve 003/005 and
the user's independent edits; no commit/deployment in this review.

## Approved variant A — implementation checkpoint

Maintainer approved compact saved-rule list + native Apply/Cancel draft modal.
Reuse: existing FolderSuggest and owner cleanup; existing native Modal/Setting/
extra buttons and ConfirmModal (extend optional localized labels); shared
CollapsibleSection.setDescription for all 8 major settings sections; existing
store revision/save queue and single Croner adapter. New focused owners needed:
AutomationRuleModal (no existing generic rule modal), ScheduleEditor (no existing
user schedule editor; approved US4), and shared vertical date preview within it.
Do not copy BoardSettingsModal/legacy FieldMappings modal.

Add must not persist a default root placeholder before Apply. Existing rule
enabled toggles commit immediately; modal parameters remain draft-only with
optimistic revision guards. Cron remains the only persisted schedule; derive
minute/hour/day/week/month controls losslessly, require explicit replacement for
complex cron. Saved history stays inside each saved-rule card, not in the modal.
Concept 005 is not changed yet: the requested pattern note is conditional on
successful review of this implementation.

### Current checkpoint — revised editor installed; combined manual review next

- Implemented variant A with FolderSuggest, atomic configured add, draft Apply/
  Cancel, immediate saved Enabled, icon edit/localized confirmed delete, vertical
  preview and labelled saved history. Shared descriptions cover all 8 sections.
- Ordinary minute/hour/day/week/month controls preserve exact cron meaning;
  complex replacement is explicit. No second persisted schedule or elapsed timer.
- Final offline **1274/1274 / 106 files**, build/scoped ESLint/locales and Node
  **2/2** pass. Calendar/projection **48/48** each in Berlin/New York/UTC.
- Final native editor **6/6 each** in `tmp/004-schedule-A-1151-10` and
  `tmp/004-schedule-A-1103-05`, including day 31, zone change, native keyboard and
  normal/narrow EN/RU light/dark. Fresh final screenshots personally inspected;
  detailed exact evidence and earlier background **9/9 / 3/3** in the testing doc.
- Native ToggleComponent has different focus owners across hosts; assert its
  actual `is-enabled` state, not the modern checkbox's stale checked flag.
  Accessible names cover both focus targets. No parallel toggle implementation.
- Installed final tested `main.js`/`styles.css` into closed dev; other 153 files
  unchanged. Record: `tmp/004-schedule-A-dev-install-20261201T142719Z/installation.json`.
  Settings/notes unchanged, no enabled rules or working-app launch/live Jira.
- **Next / stopping point:** maintainer reviews the combined ordinary-editor UX
  and first background scenario (T045) before further expansion. T046–T051 remain
  open; T059 still needs native spring-gap/fall-back runtime acceptance beyond
  the current adapter DST tests and actual native zone-change preview.
  No full US3/US4/004 acceptance claim; US1 gaps preserved. Concept 005's pattern
  note still awaits that review. No commit/push/merge/publication.

### Maintainer targeted refinements

The revised design is substantially better; requested refinements are balanced
saved-rule heading padding, breathing room inside the modal's scroll boundaries,
and always-visible last-result counts. Reuse `AutomationSettingsComponent`'s
persisted `lastResult` and existing `automation.result` localized summary, following
`StatusRefreshModal`'s inline paragraph pattern; keep detailed problems expandable,
not the counts. Extend only scoped rules in `src/styles/settings.css`; do not
alter the shared inspector layout for unrelated dialogs. The time control is
the native `input type="time"` in `scheduleEditor.ts`; no custom picker to restyle.

Implemented targeted refinements: symmetric 12px header padding, 12px scroll-area
insets scoped to automation, and the persisted result's compact summary always
visible outside problem details. New three-case component regression passes;
full offline **1277/1277 / 107 files** (`--maxWorkers=4`), build/scoped ESLint and
format/diff checks pass. Both combined native suites **9/9** in
`tmp/004-schedule-refine-1151-01` / `tmp/004-schedule-refine-1103-01`.
Fresh modal/header and completed-result screenshots inspected. Additional
capture-only unchanged-runtime reruns passed **3/3 each** in
`tmp/004-schedule-refine-1151-02` / `tmp/004-schedule-refine-1103-02`; personally
inspected visible counters at normal/narrow EN/RU light/dark. Installed exact
tested main.js/styles.css into closed dev; all other 153 files unchanged:
`tmp/004-schedule-refine-dev-install-20261201T164146Z/installation.json`.
Next/stopping point: maintainer review of targeted refinements; do not expand
into the pending safety/DST/workload matrix before that review. No settings/
notes changes, live Jira, app launch, 005 edits or commit/publication.

## Live dev review — 2026-12-02

The maintainer accepted the targeted UX refinements and requested a separate
100+ issue Jira v2 dataset in dev to inspect a large automatic run. Read-only
connectivity recovered (HTTP 200); project totals were inspected once. Selected
150 new keys from RVIS, excluding keys already present in dev.

The maintainer explicitly authorized temporarily pausing the existing enabled
Kanban rule while preparing/running this test, then restoring its original state.
The bounded scratch harness is `tmp/004-live-large-20261202/prepare.mjs`, with
private checkpoint/backup pointers in that directory. It uses the installed
runtime in dev, a private native profile/display, production create-only import
helpers and the actual scheduler. Only the new rule is enabled for one run;
it is disabled afterward. Existing Markdown/Base hashes are checked unchanged
and original rule records restored on exit. Jira search/GET only; no issue writes.

This is the maintainer-requested representative live check, not authorization
to close the remaining full fault/DST/workload gates or publish. Do not rerun
the importer after interruption if the target folder already exists: inspect
the private checkpoint/current native job and restore the old rule first.

### Authorized live dev sample — 150 Jira v2 issues

The maintainer accepted the targeted refinements and requested a real 100+ issue
table in dev to inspect automatic-run details. Connectivity recovered (HTTP 200);
read-only project counts found RVIS has 6877 issues. Use 150 new RVIS keys,
excluding keys already present in dev, with production create-only import and
native table plus Kanban views. No Jira issue mutations are authorized.

The maintainer explicitly chose temporarily pausing the existing hourly Kanban
rule (catch-up enabled) during preparation/one sample run, then restoring its
original state. Only the new sample rule may run during verification; disable it
after one completed run and retain its real history for review. Existing notes
must remain byte-identical. Private backup and recovery checkpoint live under
`tmp/004-live-large-20261202/` / the cache backup it records; scratch runner uses
the current dev runtime and a private native profile/display, not a production
code change or a replacement for the pending broader fault/workload matrix.

Preparation stopped at the closed-app safety guard: working Obsidian is currently
open without the isolated automation interface. No rule/settings/note change or
import occurred. Next action is for the maintainer to close Obsidian; then run the
prepared scratch workflow. Do not start a second writer on the same vault or
force-close/restart the working application.

The maintainer closed Obsidian and preparation resumed. An initial scratch-helper
module-load attempt failed before import (`obsidian` is plugin-loader-only, not
Node's global require); preservation checks confirmed zero new files, unchanged
existing note bytes and restored rules. The revised workflow uses the actual
registered JQL batch command with an explicit 150-key allowlist, temporary
test-only folder/template/filename settings restored afterward, and the actual
automation store/scheduler. This avoids duplicate helper-module instances and
does not patch the installed runtime or load a second helper plugin.

The JQL batch command fetched the explicit allowlist but created zero notes:
`writeOrdinaryIssueNote` rejects standard numeric `issue.self` REST identities
through the note-provenance resolver, which expects a key in the URL. The
response origin/API prefix match the configured connection; this is not a
network or credential failure. Do not remove the scope guard or falsify API
responses to bypass it.

The first orchestration command hit its shell timeout while the native app
remained alive. The maintainer then closed that window and explicitly allowed
restart. Recovery preserves the private original settings backup; no import is
repeated blindly. `tmp/004-live-large-20261202/resume-ui.mjs` now uses the actual
board import controls with explicit connection/key/name, verifies each durable
binding and supports skipping already-confirmed sample imports. It retains a
long-enough bounded command deadline and restores old rules/settings on exit.
Any skipped/failed automatic outcomes must be reported honestly rather than
turning this sample into full background-safety acceptance.

### Live sample checkpoint — import complete, do not repeat it

All **150** selected issues were imported through the actual board dialog and
every persisted binding was checked. The Base has native table and status-grouped
Kanban views; screenshots of both were personally inspected in the real dev
theme. The first hand-off helper detached the last tab before creating a new one
and hit the native "No tab group found" error; it restored the original rule and
left all 150 notes intact. Later helpers never repeat the import.

Use only `tmp/004-live-large-20261202/finish-run.mjs` for the remaining one-run
check. Its result checkpoint is `tmp/004-live-large-20261202/run.json`; old-note
preservation and restored-rule evidence is in the corresponding handoff file.
Settings rendering is being diagnosed through the plugin's own native tab owner
rather than assuming every settings element belongs to the main document.
Do not treat helper-selection failures as a product refresh failure.

### Current checkpoint — sample ready; live identity blocker confirmed

The dev Base is ready with native table/Kanban views, 150 actual notes and 150
unique checked bindings. One real scheduled attempt is retained: **partial,
150 skipped / 0 updated / 0 current / 0 failed / 0 unprocessed**, all
`conflicting-provenance`. Raw numeric `self` IDs cause the current key-only note
resolver to reject identity before GET; 0.22s is not successful pull throughput.
The ordinary batch response guard also rejects numeric self before creation.

Personally inspected both Base views and the actual saved summary/expanded
details in the separate native settings window. The settings-window document
owner explains the earlier selector failures; no UI/runtime patch was made.
The last orchestration used `tmp/004-live-large-20261202/finish-run.mjs`.
`tmp/004-live-large-20261202/run.json` and `handoff.json` retain the result and
private-backup pointer.

New sample rule is off; original rule records are byte-equivalent as JSON,
active connection/global/fetch/remembered import settings restored, all original
Markdown/Base bytes unchanged. No Jira mutations, r-vision update or source/
runtime change. **Stopping point:** maintainer can inspect the 150-card data
and saved details now. Next engineering action is a security-preserving numeric
REST identity fix plus numeric-self regressions and repeat live verification;
successful background acceptance and the wider pending matrix are not closed.

### Follow-up checkpoint — numeric identity and compact Details review

Source refactor now separates numeric REST identity/base evidence from textual
keys with shared `src/tools/jiraIssueIdentity.ts`; original account/context/stamp/
baseline guards remain. 1305 offline tests pass; native numeric ordinary/JQL
journey passed 5/5 (`tmp/004-numeric-ordinary-1151-01`). Do not rerun dataset import.
The retained dev result still describes the pre-fix failure.

Maintainer refinements: Add beside description without its Setting strip;
collapsible, bounded/scrollable/selectable Details with native local search.
After the final narrow-button CSS fix, native UI passed all 8 EN/RU/theme/width
variants (`tmp/004-details-review-1151-04`); fresh screenshots personally inspected.
Numeric scheduled regression passed 3/3 in `tmp/004-numeric-auto-1151-03`.
The final legacy-link compatibility delta passed 19/19 combined native import/
schedule/Details checks in `tmp/004-final-identity-ui-1151-01`; its unchanged UI
was spot-inspected again. Exact-byte scheduled/ordinary regression passed **8/8**
in `tmp/004-identity-final-1151-02` (also preserving case-insensitive key lookup and
HTTP schemes). Installed into closed dev, only `main.js`/`styles.css` changed;
all other 305 files unchanged. Evidence/private backup pointer:
`tmp/004-identity-details-dev-install-20261202T102735Z/installation.json`.
Current stopping point: panel/refactor ready for maintainer review in dev; the
real 150-task post-fix run and wider pending acceptance remain unverified.

Maintainer acceptance (2026-12-02): the maintainer explicitly accepted the current
panel/refactor after deployment. This closes the manual UI review point, not the
unexecuted US1 safety matrix, US3 fault/cooldown/workload matrix, native DST checks
or final cross-story acceptance. The follow-up question asks for remaining scope;
it does not itself authorize starting another implementation or live Jira run.

### Active safety work — T046–T049 authorized

The maintainer subsequently authorized the recommended background-safety block.
Reuse: `src/api/base.ts` typed status/Retry-After, `src/api/auth.ts` scoped auth,
`src/automation/automationStore.ts` serialized claims/cooldowns,
`src/automation/folderRefresh.ts` serial target runner,
`src/automation/scheduler.ts` lifecycle and `src/sync/pullService.ts` atomic guards.
Extend their tests and the existing loopback/native runner; no second queue,
limiter, baseline store, settings UI or live Jira test is needed.

Discovery: cooldown is currently checked outside the pull, not at actual dispatch
after async hashing/authentication. Session authentication itself has no dispatch
predicate. A directly invoked folder runner can also ignore the store's latched
save-failure block. First reproduce these gaps, then add a shared dispatch check
through the existing callback channel. Exercise malformed Retry-After fail-safe
fallback, same/other accounts across rules/restart/delete/recreate, cancellation,
queue/time changes, uncertain saves and opaque legacy/future payload preservation.
No new workload/DST acceptance or real-server 150-task rerun is implied.

An additional red regression found that session-login 429 was reduced to a
generic auth failure, losing its durable cooldown. Share the existing Retry-After
parser via `src/api/retryAfter.ts` (re-export from `base.ts` for existing callers)
instead of introducing an auth↔base import cycle. Auth errors may carry only
allowlisted status/UTC deadline, never the response/headers/body.

Engineering checkpoint: red regressions reproduced pre-auth cancellation,
post-auth cooldown, dispatch after uncertain persistence, malformed header status
loss, login 429 status loss and a final bearer 401 masked by a newly opened editor.
These now pass through the existing callback/store owners; affected offline set
is 175/175 (12 files), with build and scoped ESLint (existing legacy `any` warnings
only). Native 1.15.1/1.10.3 already confirmed login/GET cooldown, other-account
continuation and four late-response protections; the full safety suite continues
after correcting fixture-only mistakes (ledger has no extended connection IDs;
custom FieldMapping.toJira must be a function returning null, not null).
Current pending full native runs:
`tmp/004-safety-1151-04` and `tmp/004-safety-1103-03`; no working-vault update yet.

Both safety runs passed 15/15, but actual IPC version in the nominal `1103` report
is **1.12.7**: the installed 1.12.7 launcher ignored the older ASAR. Keep that
evidence as 1.12.7, not 1.10.3. Extend the existing helper's host-version assertion
to initial connection and derive the requested version from E2E_APP_ASAR. Prepare
an official, SHA-256-verified 1.10.3 tarball under the private host cache and rerun
the agreed old-host checks with its separate binary and an explicit version
expectation. No changes to the installed user's application are authorized.

### T050 authorized — workload reuse decision

Reuse `FolderRefresh.run`, `automationPolicy`, `AutomationScheduler` and existing
`moveHarness` for deterministic bounds/idle/yield checks. Add the missing
`tests/__tests__/automation/automationPerformance.test.ts`; isolate mocked pull
results to dispatch-boundary tests, not platform acceptance. Extend the existing
native folder suite with an opt-in 1000-note/20-rule workload using actual
production scheduler/pull/files/loopback HTTP and real minute boundaries.
No second limiter, queue, baseline store, UI or live Jira operations. Preserve
the 150-task dev dataset/history. The maintainer accepted the installed safety
block before authorizing this task; broader 004 acceptance remains open.

Initial component workload exceeded its 30s guard: scheduler active predicates
fully revalidate every rule, including `parseSchedule(cron,'UTC',0)` and fresh
Intl formatters for each note. Extend the existing owners with bounded pure
calculation reuse: at most 100 successful fixed-epoch UTC grammar/reachability
validations and 8 explicit-zone civil formatters. These caches hold no rules,
permissions, claims, cooldowns or note evidence. Structural/state validation still
runs on every read, serialized mutations still revalidate; zone/date formatting
uses the requested instant. Add regression checks for mutation/fail-closed behavior.

T050 engineering checkpoint: 6 new component regressions passed; full offline
suite **1344/1344 in 111 files**, automation **166/166 in 11 files**, build and
scoped source ESLint passed. Real evaluator/projection tests passed **48/48**
per process timezone (Europe/Berlin, America/New_York, UTC). Native workload
passed on actual **1.15.1 and 1.10.3** in `tmp/004-workload-1151-01` and
`tmp/004-workload-real-1103-01`: each 1000 stamped notes, 20 rules, 1000 actual
read-only issue GETs, no note byte/mtime changes. Claim delays 7348/12875ms;
maximum 50ms renderer heartbeat gaps 240.6/1257.1ms while concurrent isolated
hosts ran. Last rule completed ~24.9s after its claim (includes queue wait).
Safety and ordinary minute-boundary/editor regressions of the exact new bundle
are running before finalizing T050/deployment. No working-vault update yet.

### Prior safety checkpoint — T046–T049 verified; installed into dev

Completed: **1338/1338 offline (110 files)**, **3/3 Node**, build, scoped ESLint
(zero errors; existing legacy warnings only). Actual **1.15.1 and 1.10.3** each
passed **15/15 safety, 48/48 ordinary import/move and 12/12 status/full/incremental
refresh**. Final host versions and artifact hashes were verified, not inferred
from filenames. Correct old-host evidence uses the official standalone binary:
`tmp/004-safety-real-1103-01`, `tmp/004-safety-regression-real-1103-01`,
`tmp/004-safety-refresh-real-1103-01`. The earlier nominal old-host reports remain
1.12.7 evidence only. Final host screenshots personally inspected; UI unchanged.

The installer stopped **before any backup/copy** because the working Obsidian is
open. No working notes/settings/rules, real Jira, r-vision or Git remote changed.
Ready installer/record: `tmp/004-safety-install.py`,
`tmp/004-safety-deployment.json`. Real minute-boundary reruns also passed **3/3
per actual host** (`tmp/004-safety-minute-1151-01`,
`tmp/004-safety-minute-real-1103-01`), covering no-op seed, positive atomic update
and persisted history without boards/focus/Notice/mtime churn. Install only after
working Obsidian closes, without re-requesting permission.
Deployment blocker cleared by the maintainer: installed the exact tested
`main.js` into closed dev, leaving all other **306 files** byte-identical.
Record/private backup pointer:
`tmp/004-safety-dev-install-20261202T123852Z/installation.json`.
The blocked attempt above is historical; no working-app launch or live Jira run.
Next feature work remains T050 workload/T051 broader acceptance; the real
150-task post-fix Jira run, retained US1 gaps and native DST are not accepted by
these safety checks.
Prior attempt's initial-pull-required was a seeded key-self/numeric-self
projection difference, not another response-scope rejection; fixture preparation
now reads the API's actual self instead of constructing a key URL.

### Current checkpoint — T050 verified and installed

The maintainer accepted the prior safety block, then authorized only T050.
Workload/limits and the pure-calculation optimization above are complete:
**1344/1344 offline**, **6/6 new bounds cases**, **3/3 Node**, build/scoped source
ESLint/formatting/diff checks. Each actual 1.15.1/1.10.3 passed **1000-note/20-rule
workload**, **15/15 safety**, **3/3 real-minute pull/restart**, **6/6 editor**.
Successful native profiles: `tmp/004-workload-{1151,real-1103}-01`,
`tmp/004-workload-safety-{1151,real-1103}-01`,
`tmp/004-workload-minute-{1151,real-1103}-01`,
`tmp/004-workload-editor-{1151,real-1103}-01`.
Earlier combined `tmp/004-workload-regression-*` attempts failed the editor's
one-rule fixture count after the minute suite retained its rule; reruns used
fresh separate profiles without weakening assertions. Combined/all-suite
isolation remains a T067 issue, not accepted evidence.

Installed exact tested main.js into closed dev with a private backup; all other
306 files, including notes/settings and the original real 150-task history, are
byte-identical. Record:
`tmp/004-workload-dev-install-20261202T125835Z/installation.json`.
No UI change, working-app launch, live Jira, r-vision update or Git remote write.
Stop at the end of authorized T050; suggested next block is native DST/T059,
then outstanding US1 and broader acceptance/documentation. T051/full 004
acceptance is not implied by this workload result.

### T059 authorized — DST reuse decision

Extend `tests/__tests__/automation/cronSchedule.test.ts` with fresh Node processes
under UTC/Berlin/New York using the actual TypeScript calendar adapter. Extend
the existing native schedule suite with an opt-in DST fixture mode. Use DevTools
renderer virtual time plus its existing timezone override in isolated profiles,
never OS clock changes or a replacement Date/evaluator/scheduler/runner. Exercise
the actual modal preview, persisted rule, production runtime and loopback HTTP
around 2027 gap/fold transitions in both zones. Separate fresh profile per
transition avoids virtual-clock resets and contamination from other suites.
Retain real-minute T050 evidence as the real-wall-clock check; virtual DST
fixtures are calendar acceptance, not proof of actual OS suspend/mobile behavior.

T059 test engineering: standalone-process adapter cases pass; initial native
gap/fold cases passed on 1.15.1, and New York gap/ Berlin fold also on actual
1.10.3. Corrected fixture-only pitfalls: CDP initial time is seconds, not ms;
paused older Electron needs frame budgets for screenshot and task budgets for
requestUrl IPC completion. No product changes have been necessary. Final
eight-case matrix is running with these frame/IPC controls and explicit saved
preview/cursor agreement after UTC rebase. An overloaded concurrent full-test
attempt timed out only the existing 30s workload guard; repeat the full suite
without native/process-zone contention, preserving its guard/assertions.

### Current checkpoint — T059 verified; no runtime change

All four DST/zone fixtures passed **3/3 per actual host 1.15.1 and 1.10.3**
(24/24), with separate real files and loopback HTTP. Exact preview dates,
spring skip, interval fall dedup, future UTC rebase/preview and preserved history
are verified. Full suite **1347/1347 in 111 files** passed after the loaded
attempt above; calendar/projection **51/51 per outer TZ**, each including
fresh-process UTC/Berlin/New York cases. No guard/assertion was weakened.
Evidence: `tmp/004-dst-verification.json`,
`tmp/004-dst-final-{berlin-gap,berlin-fold,ny-gap,ny-fold}-{1151,real-1103}-02`.
Additional rebase-card captures in `tmp/004-dst-final-berlin-fold-1151-03` and
`tmp/004-dst-final-ny-gap-real-1103-03` passed 3/3 each. Fresh preview/rebase
screenshots were personally inspected.

Only tests/guidance changed; installed dev runtime hashes already match the
tested T050 artifact. No working-vault write, OS clock change, working app
restart, real Jira, r-vision update, commit or remote write. CDP virtual-clock
fixtures are not OS suspend/mobile or months-long wall-clock evidence; retain
T050's actual minute-boundary scenario for ordinary timer behavior.
Stop at authorized T059 completion. Next recommended block: retained US1
T007/T011/T015–T019 fault/concurrency coverage; T051/T061 and final gates remain
open, not silently closed by this calendar acceptance.

### Remaining US1 authorized — T007/T011/T015–T019 reuse decision

The maintainer accepted T059 and authorized the remaining import matrix.
Reuse `issueImportCoordinator.ts`/`getIssue.ts` for board/ordinary/batch exclusion,
`boardIssueImport.ts` for captured GET-only orchestration, `LocalCardModal.ts`
retained panels and `JiraCardForm.ts` for the one native shell. Extend existing
materialization/concurrency/service and native import suites; keep existing
creation/recovery assertions. No second lock/registry/form/notification system.
Actual source review found a post-create receipt-read failure can escape before
the orchestration receives its created-file handle; first reproduce that partial
result regression, then preserve the exact handle via an operation-local callback.
Also check template drift, late close/scope changes, hidden-result feedback and
real command/batch races before declaring the already present owners complete.
No live Jira run, working-note/settings changes, publication or Git remote writes.

Hidden-result gap: the existing success Notice only mentions that filters apply;
it never distinguishes a confirmed binding from an actually absent card. Extend
the current result with optional observed visibility, supplied by the existing
surface's authoritative model/hidden set after metadata/render settling (bounded
1s). Observe after releasing the issue lease; do not evaluate native filters in
a second implementation or change columns/status. Reuse the native Notice/open
action and add only localized hidden-result wording, not another dialog/style.

US1 engineering checkpoint (completed and installed; historical debugging retained):
- Reproduced/fixed post-create receipt-read failure incorrectly reported blocked;
  edited/renamed readback incorrectly reported confirmed; template bytes changing
  after projection were not revalidated. Materializer now publishes its created
  handle/content immediately, validates exact file/readback/template and the
  orchestrator rechecks committed bytes before stamp/binding. Never delete or
  overwrite partial/user-edited notes. Import reuses scoped dispatch guards and
  modal lifetime generations; visibility is an observation after lease release.
- Build and scoped source ESLint pass; targeted service/import/creation/evidence
  checks **83/83 in 8 files** after the final canonical-key guard. Final full
  suite passed **1374/1374 in 111 files**:
  `tmp/004-us1-final-unit.log`; locales, scoped ESLint and CDP regressions pass.
- Native creation/regression journey **24/24 per actual 1.15.1/1.10.3**:
  `tmp/004-us1-create-regression-1151-01`,
  `tmp/004-us1-create-regression-real-1103-01`.
  Added unsupported-mode coverage passed **8/8 per host**:
  `tmp/004-us1-unavailable-{1151,real-1103}-01`.
- Expanded import matrix passed its first 14 assertions on both hosts, including
  account memory/restart, outside-folder existing note and post-create read/stamp/
  binding/edit faults with no duplicate retry. Full matrix NOT yet green.
  Debug `tmp/004-us1-complete-1151-03` exposed a fixture timing mistake:
  template mutation hit the preflight vault-wide scan (before projection), so a
  legitimate import succeeded. Target the second template read (materializer).
  Earlier external `.base` fixture writes also invalidated live native config:
  use the existing saveHost.setRaw/verify pair, not a parallel file save path.
  Binding fault injection belongs at saveHost.setRaw, not vault.process.
- Later matrix runs `tmp/004-us1-complete-1151-04` and
  `tmp/004-us1-complete-real-1103-02` passed **19 assertions per host**, including
  template drift and both real ordinary/batch race orders. They stopped at CDP
  serialization of the saved Modal object, not at an import assertion; return
  null explicitly when capturing native object handles.
- Added red→green tests for an aliased board key whose custom canonical `key`
  converter returns another issue: materializer now validates both canonical
  and aliased keys before creating a note. Open-note callbacks also preserve
  the modal generation across their awaited workspace navigation.
- Final-runtime evidence now green: **50/50** combined import/ordinary/local/Jira
  create/recovery on actual 1.15.1 (`tmp/004-us1-complete-1151-05`) and **25/25**
  complete import on actual 1.10.3 (`tmp/004-us1-final-real-1103-01`).
  Added native collision/corrected-name and ambiguity cases also pass **27/27**
  on 1.15.1 (`tmp/004-us1-final-1151-02`). Personally inspected fresh normal/narrow
  EN/RU light/dark forms and new partial/hidden states on both actual hosts.
  Final runtime SHA-256: `ab6ac7ef4bb05bae72405bb7615efc999a7fa138f581118153c04513df456ffa`.
- Older combined rerun `tmp/004-us1-final-real-1103-02` retained all **25/25**
  ordinary/create/recovery checks, but import setup raced host layout after reload:
  openLinkText saw an unparented leaf. Fixture home now waits for existing native
  layoutReady/rootSplit/parent before navigating, as other suites already do.
- Final `tmp/004-us1-final-real-1103-03` passed **52/52** on actual 1.10.3,
  including all 27 expanded import and 25 ordinary/create/recovery assertions.
  Exact artifacts verified and installed into closed dev:
  `tmp/004-us1-dev-install-20261202T145609Z/installation.json`.
  Only `main.js` changed; other **306 files** unchanged, including the 150-task
  dataset and original automatic-run history. T007/T011/T015–T019 are complete.
  Stop at the authorized US1 boundary; T051/T061 and cross-story/final acceptance
  remain separate. No real Jira operation, r-vision deployment or Git remote write.
