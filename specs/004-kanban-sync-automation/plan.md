# Implementation Plan: Kanban и автоматизация обновления

**Branch**: `004-kanban-sync-automation`, создана от `master` по согласованию с пользователем; merge в `master` — после реализации и приёмки

**Date**: 2026-12-01

**Spec**: [spec.md](spec.md)

**Input**: `specs/004-kanban-sync-automation/spec.md`, включая уточнение пользователя о заранее выбранном подключении и памяти именно импортов.

## Summary

Объединить три режима добавления карточки в одном существующем modal-shell, сохранив текущий local/Jira create и добавив GET-only импорт. Подключение импорта всегда явно выбрано в select и запоминается отдельно от других операций. Обозначение непривязанных заметок выводить из уже имеющихся key/membership, не меняя разрешения. Исправить отсутствие status-binding как самостоятельную причину реального мува.

Автоматизацию строить как plugin-owned scheduler и folder runner, независимо от открытой доски. Переиспользовать текущие captured contexts, scoped identity, mapper, atomic guarded write, property ownership, issue coordinator и refresh baselines. Отделить общую безопасную pull-операцию от board-specific source/repair; не вызывать UI-команды из таймера. Отсутствие доказательств безопасности означает skip, не разрешение первого безусловного pull.

Cron — единственная сохраняемая модель расписания. Предусмотрен один новый runtime dependency `croner@11.0.1`, только как календарный evaluator без собственных таймеров. Адаптер ограничивает грамматику и приводит DST к контракту спеки; см. [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript `^6.0.3`, текущий `tsconfig.json`; Yarn 1.22.22.

**Primary Dependencies**: Obsidian API, native `Component`/`Setting`/`Modal`/`Notice`, YAML, существующие requestUrl/scoped transports; планируется точный pin `croner@11.0.1`, MIT, zero runtime dependencies. Сейчас dependency не установлена.

**Storage**: файлы Markdown и `.base`; plugin `loadData/saveData` через существующую очередь `saveSettings(update)`. Новые versioned opaque настройки автоматизации и предпочтения импорта; существующий `kanbanRefreshBaselines` остаётся единственным хранилищем pull-evidence.

**Remediation contracts**: общий import reservation для board/ordinary/batch поверх existing issue coordinator; baseline publication только по complete verified operation-local receipt; cooldown captured account в корне automation store для всех rules; ordinary tick/resume разделены heartbeat threshold 90s, focus сам не пропуск.

**Testing**: Vitest для production-функций; native isolated Obsidian через `tests/e2e/run-board.sh`, loopback fake Jira и request ledger; действующие Node regressions. UI-приёмка — лично просмотренные свежие native screenshots, не jsdom.

**Target Platform**: desktop и mobile-compatible plugin, minimum manifest Obsidian 1.10.1; существующие native regression hosts 1.10.3/default и 1.15.1/Minimal. Точное 1.10.1 и физический mobile не считать проверенными без отдельных запусков.

**Project Type**: Obsidian TypeScript plugin, один esbuild bundle.

**Performance Goals**: запуск свободного due-rule в пределах 60 секунд; один tick каждые 30 секунд; одна фоновая папочная синхронизация за раз, последовательные issue GET внутри неё. Существующую глобальную concurrency других Jira-операций не увеличивать. Проверить 1000 заметок и 20 правил без пересканирования vault на каждом tick.

**Constraints**: не менять global connection ради операции; не делать Jira mutations из импорта и scheduler; не создавать заметки в фоне; сохранять pending/uncertain состояния; не менять заметки с недоказанной безопасностью записи. Никаких фоновых вкладок/фокуса/per-issue Notice.

**Scale/Scope**: четыре user stories из спеки. Первый review slice — импорт одной Jira-задачи с настоящей записью, readback и board-binding. Плашки автоматизации, полный редактор расписаний и остальные состояния входят в последующие slices, не отменяются первым review.

## Constitution Check

`.specify/memory/constitution.md` — незаполненный шаблон, не утверждённые правила. Gate основан на применимых `AGENTS.md` и текущих project skills.

| Gate | До research | После design |
| --- | --- | --- |
| Проверены local skills, реальные owners/callers; reuse decision записано | PASS: discovery + targeted reads | PASS: `research.md`, контракт owners ниже |
| Нет параллельной формы/стилей/уведомлений | PASS | PASS: composition внутри существующих owners |
| Новый primitive/dependency обоснован до реализации | PASS: поиск scheduler завершён | PASS: решение и альтернативы Croner в `research.md` |
| Безопасность scope, pending и локальных правок не ослаблена | PASS | PASS: `contracts/pull-and-scheduling.md` |
| Первый полный сценарий и review point названы | PASS | PASS: Delivery 1 + `quickstart.md` |
| Реальная UI-приёмка обязательна после последней UI-правки | PASS | PASS: включена в каждый affected slice; сейчас UI не менялся |
| Guidance обновляется перед объявлением feature done | PASS | PASS: completion gate ниже |
| Планирование не подменяет реализацию, remote write или deployment | PASS | PASS: только design artifacts |

Нарушений gates нет. Новых вопросов, требующих решения до задач, не осталось; выбранные ограничения описаны в research и контрактах.

## Project Structure

### Documentation (this feature)

```text
specs/004-kanban-sync-automation/
├── spec.md
├── discovery.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── creation-and-card-ui.md
│   └── pull-and-scheduling.md
├── quickstart.md
└── checklists/requirements.md
```

`tasks.md` создан последующим этапом `speckit-tasks`; это исполнимое разбиение данного плана, не подтверждение реализации.

### Source Code (repository root)

Имена новых файлов ниже — проектируемые владельцы, не уже существующая реализация.

```text
src/
├── main.ts                          # wiring/cleanup, не бизнес-логика scheduler
├── settings/
│   ├── default.ts                   # optional opaque payloads + collapsed automation section
│   ├── JiraSettingTab.ts            # штатная новая секция
│   └── components/AutomationSettingsComponent.ts   # new, native controls
├── sync/                            # new: board-independent pull use case
│   ├── pullService.ts               # common guarded pull; board adapter остаётся в kanban
│   └── pullEvidence.ts              # key/contract/verified-baseline helpers, не второй store
├── automation/                      # new bounded context
│   ├── automationStore.ts           # validation + atomic settings updates
│   ├── cronSchedule.ts              # strict grammar, Croner adapter, civil-slot policy
│   ├── scheduleEditor.ts            # derived simple fields/native controls
│   ├── scheduler.ts                 # lifecycle, due claims, generation/cancellation
│   └── folderRefresh.ts             # capture existing notes, identity, runner
├── kanban/
│   ├── creation/
│   │   ├── LocalCardModal.ts         # existing shell → mode-select composition
│   │   ├── JiraCardModal.ts          # extract reusable Jira form, preserve recovery
│   │   ├── JiraCardForm.ts           # new extraction, no copied second form
│   │   ├── boardJiraCreation.ts      # existing create service adapter, bind extraction
│   │   ├── boardIssueImport.ts       # new GET-only import orchestration
│   │   └── noteJiraBinding.ts        # new small shared exact-note bind helper
│   ├── config/boardCodec.ts          # optional per-view indicator field
│   ├── settings/BoardSettingsModal.ts
│   ├── moves/statusRouting.ts
│   ├── moveMessages.ts
│   ├── boardModel.ts
│   ├── cardRenderer.ts
│   ├── statusRefresh.ts             # explicit board adapter to shared pull core
│   └── refreshBaselines.ts          # reuse existing persisted schema/key
├── file_operations/
│   ├── getIssue.ts                  # shared materialization/lookup, ordinary/batch участвуют в reservation
│   └── issueImportCoordinator.ts    # new thin existing-coordinator lease adapter, не второй lock registry
├── api/base.ts                      # allowlisted typed retry-after timestamp без raw headers/body
├── tools/mapObsidianJiraFields.ts     # pure projection extraction + silent/no-op policy
├── localization/source/{en,ru}/      # source strings only
└── styles/                          # extend current component owners only

tests/
├── __tests__/kanban/                 # creation, membership, routing, refresh regressions
├── __tests__/file_operations/        # scoped ordinary/new import regressions
├── __tests__/automation/             # new scheduler/cron/runner contracts
└── e2e/board/                       # new v2-* native suites, existing auto-discovery
```

**Structure Decision**: сохранить текущую структуру plugin, выделив лишь действительно новую автоматизацию и общий pull use case. Не переносить весь kanban-runtime, не делать отдельный transport, новый DI framework, отдельный UI preview или второй registry.

## Phase 0 — Research decisions

Результат: [research.md](research.md).

1. Единый modal-shell, Jira form как дочерний `Component`; mode generation изолирует async callbacks.
2. Импорт — create-only локальный сценарий поверх общего mapper/materializer, не вызов команды, которая открывает вкладки/обновляет существующее.
3. Prefill memory — stable connectionId, запоминается при подтверждённом старте валидного импорта до GET; ошибочный GET тоже считается использованием, отмена формы — нет.
4. Indicator — key + absence of resolved board membership, включая `ordinary` с ключом; permissions не меняются.
5. Общий pull core с двумя policies: явный board-refresh и консервативный background. Не фабриковать KanbanEnvironment для папки.
6. Croner через strict adapter; его фактическая DST-семантика отличается от спеки, поэтому проверка `match` и civil-slot dedup обязательны.
7. Scheduler claim сохраняется перед GET; at-most-once attempt per processed slot, без обещания транзакционного exactly-once между plugin data и сетью.
8. Все import paths используют общую lease до lookup/create/stamp; nested materializer не повторяет non-reentrant acquisition. Concurrent тесты не ограничиваются двумя board windows.
9. Ordinary success не доказательство чистого pull: `PullCommitReceipt` unavailable при mapping errors/межфазных edits/недоказуемых bytes; baseline не seed без полного verified result.
10. Cooldown — root-level per captured account, проверяется каждым rule перед GET и переживает restart/delete/recreate. Retry-After typed delta/date; fallback60s, persistence failure fail-closed.
11. Heartbeat tick 30s, inactivity threshold 90s; focus/visibility без gap не пропуск. Startup/gap policy касается только strictly past unclaimed slots, не выбрасывает queued/running.

## Phase 1 — Design

Результат: [data-model.md](data-model.md), [UI contract](contracts/creation-and-card-ui.md), [pull/schedule contract](contracts/pull-and-scheduling.md), [quickstart.md](quickstart.md).

### Delivery order / review gates

1. **Первый сквозной сценарий (US1)**: select → import → предзаполненное первое подключение → один ключ → default filename → файл в effective board folder → captured scoped cache stamp → confirmed board-binding → actual card/readback. Только необходимые extract/refactor и production/native проверки. В изолированном Obsidian loopback Jira выполняет настоящие GET, production mapper пишет настоящий файл. Показать сценарий сопровождающему и **остановиться на его приёмке**, если review point явно не отменён.
2. **Завершить US1**: память B после импорта/перезапуска, ручной выбор A, custom name, коллизии, существующая заметка, stale/cancel, partial binding failure, unavailable/unsupported scopes; regression local/Jira create + recovery.
3. **US2**: indicator + per-view setting; отдельная причина `unbound-target` проходит resolver → permission → move result → сообщения, не маскируя ambiguity/invalid target.
4. **US3/US4 — один минимальный автоматический сценарий**: правило папки с одним daily cron, evidence bootstrap/no-op, реальный GET и безопасная запись без доски, persisted due claim + result. Не ждать полного каталога редактора, чтобы проверить фоновые записи.
5. **Завершить расписания/автоматизацию**: все presets/roundtrips, сложный cron, DST, resume, overlapping rules, cancellation, stale settings, auth/429, local edits, pending, first-safe-pull, limits; полная native matrix.
6. **Completion gate**: required offline/build/lint/locales/Node/native проверки, personally inspected fresh UI evidence, reconcile project skills и пользовательских guides. До этого feature не объявляется готовой.

### Migration and compatibility

- Отсутствие новых optional payloads означает пустые отключённые правила и отсутствие preference; old settings сохраняются.
- Future/corrupt automation/import-preference payload не очищать при unrelated save; подсистема fail-closed, пользователь видит проблему.
- Настройка indicator — optional per-view boolean в `BoardConfigV2`, default true при отсутствии; расширить codec allowlist и draft serialization. Global defaults не получают новую настройку.
- Схема существующих baselines и pending/creation journals не переписывается. Их unknown/future payload блокирует небезопасную операцию, не «лечится» очисткой.
- Shared mapper extraction сохраняет обычный `processFrontMatter` lifecycle ручных команд; strict projection используется там, где уже нужна атомарная guarded запись.

### Verification coverage / requirements

| Slice | Requirements | Evidence |
| --- | --- | --- |
| Unified creation/import | FR-001–010 | production service tests + native import ledger/files/base/restart |
| Indicator and routing | FR-011–016 | model/codec/renderer/resolver tests + native DnD/keyboard messages |
| Folder automation | FR-017–029 | store/identity/pull/scheduler tests + native background with closed boards |
| Cron/editor | FR-030–036 | real pinned evaluator probes + deterministic timezone tests + native editor |
| Cross-cutting | FR-037–039, SC-001–010 | locales/build + normal/narrow EN/RU light/dark + backward settings/regression suites |

### Current checkpoint

План согласован пользователем; `tasks.md` подготовлен 2026-12-01. Создана локальная ветка `004-kanban-sync-automation` от `master`; merge/push не выполнялись. Пять замечаний первого analyze (U1/U2/A1/A2/I1) адресованы в design/tasks по явному согласованию; следующий gate — повторный read-only analysis этих исправлений. Product code и зависимости не менялись; первый runtime review point остаётся обязательным. Реализация — отдельный последующий этап.

## Complexity Tracking

Нарушений Constitution/AGENTS gates нет. Новая зависимость и выделение общего pull core обоснованы подтверждёнными разрывами: в проекте нет пользовательского cron-evaluator, а board-refresh не является папочным сервисом. Более простые варианты и причины отказа описаны в `research.md`.
