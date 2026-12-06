# Tasks: Kanban и автоматизация обновления

**Final status (2026-12-06):** implemented, accepted and published in 1.9.0,
including T045 manual acceptance. Final evidence/publication:
`specs/004-kanban-sync-automation/release-preparation.md`.
The original planning/engineering checkpoints below are history, not a pending
implementation queue. Current cross-feature routing: `specs/backlog-reconciliation.md`.
Task audit: all 67 IDs retain completed status, backed by the final clean/native
and publication records above. Their create-only/JQL extension boundary is 006;
older existing-only and intermediate-review wording below is historical.
Exact minimum host, physical mobile and post-fix live workload were not tasks
quietly completed by this audit; their unverified scope remains explicit.

**Input**: `specs/004-kanban-sync-automation/` — согласованные `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/` и `quickstart.md`.

**Branch**: `004-kanban-sync-automation`, создана от `master`. Коммит, push и merge не входят в этот task list без соответствующего разрешения.

**Tests**: обязательны по acceptance scenarios/SC и проектным gates. Новые test paths/suites ниже — запланированные файлы, не уже выполненные проверки. Test-first задачи сначала должны воспроизвести отсутствие требуемого поведения, затем стать зелёными на story gate; expected initial red не считается успешной приёмкой feature.

**Organization**: user stories по приоритету. Foundation минимальна; Croner, scheduler и каталог расписаний не блокируют первый импорт.

## Format and execution rules

- Формат: `- [ ] Tnnn [P?] [USn?] действие; файлы; Проверка: команда`.
- `[P]` означает только независимый file scope внутри названной ниже группы; не разрешение на запуск subagents. По умолчанию работает текущий агент, один writer на файл.
- У каждой задачи есть проверочная команда; UI acceptance дополнительно требует лично просмотренных свежих скриншотов в actual Obsidian. Команда без этого не закрывает визуальную приёмку.
- Команды выполнять из корня workspace. Для `E2E_WORKDIR` указан пример нового пути; при повторе использовать новый suffix, не переиспользовать vault/profile и не удалять чужие artifacts.
- После изменений source/locale выполнять affected tests и build; generated root `main.js`/`styles.css` и compiled locale не править вручную.
- Review gate **T014** — обязательная остановка реализации для приёмки первого сквозного сценария, если пользователь явно не отменил её.
- Полный approved scope остаётся после T014. Задачи создания спеки/плана выполнены вне этого списка. Текущий first-scenario checkpoint и подтверждённые проверки — в `discovery.md`; сопровождающий явно принял первый сценарий после повторной ручной проверки.

## Phase 1: Setup

**Purpose**: проверить актуальность reuse map и исходные проверки перед кодом, не создавать новую инфраструктуру проекта.

- [x] T001 Сверить текущие owners/callers с согласованным design, проверить чужие изменения и ограничения рабочего окружения; обновить только фактический checkpoint в `specs/004-kanban-sync-automation/discovery.md`; Проверка: `git status --short --branch` и `git diff --check`.
- [x] T002 Зафиксировать исходный результат affected regression suites для `tests/__tests__/file_operations/scopedImport.test.ts`, `tests/__tests__/kanban/createServiceV2.test.ts`, `tests/__tests__/kanban/statusRoutingV2.test.ts` и `tests/__tests__/kanban/sourceLayout.test.ts` в `specs/004-kanban-sync-automation/discovery.md`; Проверка: `yarn test tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/kanban/createServiceV2.test.ts tests/__tests__/kanban/statusRoutingV2.test.ts tests/__tests__/kanban/sourceLayout.test.ts`.

## Phase 2: Foundational — только общий projector

**Purpose**: один необходимый owner projection для create-before-write импорта и будущего guarded pull. Не переносить сюда scheduler, dependency install или массовый рефакторинг.

- [x] T003 Выделить pure strict projection из `src/tools/mapObsidianJiraFields.ts`, сохранить обработку sections/reserved fields и обычный lifecycle writer; сначала добавить equivalence/no-op/converter-error проверки в `tests/__tests__/file_operations/jiraNoteProjection.test.ts`; Проверка: `yarn test tests/__tests__/file_operations/jiraNoteProjection.test.ts tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/kanban/statusRefresh.test.ts` и `yarn build`.

**Checkpoint**: общий projector работает без изменения existing import/refresh semantics; можно строить первый slice US1.

## Phase 3: US1 — три режима добавления и импорт (P1, MVP)

**Goal**: одно окно добавления, заранее выбранное подключение импорта, корректный create-only импорт в папку доски и сохранённая привязка.

**Independent Test**: actual Obsidian → select «Импорт из Jira» → только ключ → GET выбранного account → реальный Markdown → scoped stamp и `.base` binding readback; затем B/import/restart → default B.

### Tests before implementation

- [x] T004 [P] [US1] Добавить production service contract tests для default filename, create-only, exact context, GET-only и подтверждённого binding в `tests/__tests__/kanban/boardIssueImport.test.ts`; Проверка: `yarn test tests/__tests__/kanban/boardIssueImport.test.ts`.
- [x] T005 [P] [US1] Добавить проверки первого/default/последнего connectionId, submit-only памяти и opaque future payload в `tests/__tests__/kanban/importPreferences.test.ts`; Проверка: `yarn test tests/__tests__/kanban/importPreferences.test.ts`.

### Minimal complete import

- [x] T006 [US1] Реализовать validated `kanbanImportPreferences` и first-available/last-import выбор в `src/kanban/creation/importPreferences.ts`, добавить optional opaque setting в `src/settings/default.ts`; сохранять до GET при валидном submit, не при смене select; Проверка: `yarn test tests/__tests__/kanban/importPreferences.test.ts`.
- [x] T007 [US1] Расширить `src/file_operations/getIssue.ts` общими vault-wide persisted lookup/materialization options; добавить `src/file_operations/issueImportCoordinator.ts` как reservation поверх existing coordinator для board/ordinary/batch независимо от папки, без nested non-reentrant acquisition; ordinary writer также входит до lookup, повторная проверка перед create и release после stamp/partial обязательны. Сохранить ordinary update semantics, создать полную projection до create и не открывать файл новым board materializer; добавить `tests/__tests__/file_operations/boardImportMaterialization.test.ts` и `tests/__tests__/file_operations/importConcurrency.test.ts` (оба порядка board-like/ordinary/batch, разные папки/подключения, busy не считается успехом); Проверка: `yarn test tests/__tests__/file_operations/boardImportMaterialization.test.ts tests/__tests__/file_operations/importConcurrency.test.ts tests/__tests__/file_operations/scopedImport.test.ts`.
- [x] T008 [US1] Извлечь exact-note binding из `src/kanban/creation/boardJiraCreation.ts` в `src/kanban/creation/noteJiraBinding.ts` с draft/save/readback и path/ctime guards; сначала добавить independent helper tests в `tests/__tests__/kanban/noteJiraBinding.test.ts`, сохранить Jira-create initial-status policy, не применять её к импорту; Проверка: `yarn test tests/__tests__/kanban/noteJiraBinding.test.ts tests/__tests__/kanban/createServiceV2.test.ts` и `yarn build` (не требует ещё не реализованного T009).
- [x] T009 [US1] Реализовать captured GET-only orchestration в `src/kanban/creation/boardIssueImport.ts`: валидация, preference save, общая reservation из T007 до lookup/GET и до конца stamp/bind/partial, opaque lease во вложенных helpers без второго захвата, verified existing result и typed partial result; Проверка: `yarn test tests/__tests__/kanban/boardIssueImport.test.ts tests/__tests__/file_operations/boardImportMaterialization.test.ts tests/__tests__/file_operations/importConcurrency.test.ts`.
- [x] T010 [US1] Извлечь существующую Jira-форму из `src/kanban/creation/JiraCardModal.ts` в `src/kanban/creation/JiraCardForm.ts` как дочерний Component; подключить через `src/kanban/creation/boardJiraCreation.ts`, сохранив metadata validation, create/unknown/recover и cleanup без второй копии формы; Проверка: `yarn test tests/__tests__/kanban/createFieldsV2.test.ts tests/__tests__/kanban/createServiceV2.test.ts tests/__tests__/kanban/creationJournalV2.test.ts` и `yarn build`.
- [x] T011 [US1] Встроить mode select и local/Jira-create/import panels в существующий shell `src/kanban/creation/LocalCardModal.ts`, подключить реальные callbacks в `src/kanban/V2BoardSurface.ts`; реализовать prefilled editable connection, key/optional name, per-mode drafts, disabled unsupported modes, sending/generation guards и явное open-note действие; Проверка: `yarn test tests/__tests__/kanban/boardIssueImport.test.ts tests/__tests__/kanban/localCardCreationV2.test.ts` и `yarn build`.
- [x] T012 [US1] Добавить EN/RU mode/import/validation/partial тексты в `src/localization/source/en/kanban.yaml` и `src/localization/source/ru/kanban.yaml`; расширить только `src/styles/kanban/creation.css`, используя существующий inspector layout и native controls/Notice; Проверка: `yarn compile_locale_once`, `yarn validate_locale_once`, `yarn build` и `yarn test tests/__tests__/kanban/styleIsolation.test.ts`.
- [x] T013 [US1] Создать минимальную native suite `tests/e2e/board/v2-issue-import.mjs` на существующих fixtures/loopback server: реальный select/GET, единственный key input, файл effective folder, scoped stamp и `.base` binding readback, ноль Jira mutations; Проверка: `E2E_WORKDIR="$PWD/tmp/004-first-import-01" bash tests/e2e/run-board.sh --suite v2-issue-import`.
- [x] T014 [US1] Принять первый сквозной импорт в actual Obsidian: personally inspect свежие normal/narrow EN/RU light/dark screenshots и keyboard flow после последней UI-правки; записать реальную evidence/ограничения в `docs/testing/kanban-sync-automation-20261201.md`, актуализировать shipped slice в `.opencode/skills/jira-sync/references/kanban.md` и checkpoint `specs/004-kanban-sync-automation/discovery.md`, затем показать пользователю и остановиться на review; Проверка: `E2E_WORKDIR="$PWD/tmp/004-first-import-review-01" bash tests/e2e/run-board.sh --suite v2-issue-import` и `git diff --check`; сверх команд — подтверждённый личный просмотр снимков и решение сопровождающего.

### Complete US1 after maintainer review

- [x] T015 [US1] Расширить fault/restart проверки в `tests/__tests__/kanban/boardIssueImport.test.ts` и `tests/__tests__/file_operations/boardImportMaterialization.test.ts`: path collision, existing note вне общей папки, same key/two accounts, ambiguous identity, mapping failure, cache/binding save failure, repeated submit, renamed/reused file; Проверка: `yarn test tests/__tests__/kanban/boardIssueImport.test.ts tests/__tests__/file_operations/boardImportMaterialization.test.ts`.
- [x] T016 [US1] Закрыть выявленные partial/stale paths в `src/kanban/creation/boardIssueImport.ts` и `src/kanban/creation/LocalCardModal.ts`: changed connection/origin/template, late responses после mode/close, отсутствие mutations и duplicate retry, created-but-not-visible result без подмены статуса; Проверка: `yarn test tests/__tests__/kanban/boardIssueImport.test.ts tests/__tests__/kanban/importPreferences.test.ts` и `yarn build`.
- [x] T017 [US1] Расширить `tests/e2e/board/v2-issue-import.mjs`: B/import/restart→B, ручной A, cancel select не меняет память, global/create не меняют память, custom name, hidden-by-filter result, existing/partial retry; вызвать реальные board/ordinary/batch entry points конкурентно при разных папках, подтвердить максимум один файл и отсутствие nested-lock deadlock в обоих порядках; Проверка: `E2E_WORKDIR="$PWD/tmp/004-import-complete-01" bash tests/e2e/run-board.sh --suite v2-issue-import,ordinary-import`.
- [x] T018 [US1] Проверить и при необходимости адаптировать к общему shell существующие native сценарии в `tests/e2e/board/v2-creation.mjs`, `tests/e2e/board/v2-jira-creation.mjs` и `tests/e2e/board/v2-review-creation.mjs`, не удаляя create/recovery assertions; Проверка: `E2E_WORKDIR="$PWD/tmp/004-create-regression-01" bash tests/e2e/run-board.sh --suite ordinary-import,v2-creation,v2-jira-creation,v2-review-creation`.
- [x] T019 [US1] Закрыть FR-001–010/SC-001–002 на affected native host matrix, повторить визуальные проверки изменённых состояний и обновить `docs/testing/kanban-sync-automation-20261201.md` и `.opencode/skills/jira-sync/references/kanban.md`; Проверка: `E2E_WORKDIR="$PWD/tmp/004-us1-accept-01" bash tests/e2e/run-board.sh --suite v2-issue-import,v2-creation,v2-jira-creation` и `git diff --check`.

**Checkpoint**: US1 самостоятельна и проверена; автоматизация ещё не нужна. Gate T014 остаётся обязательным раньше T015.

US1 final evidence (2026-12-02): 1374/1374 offline; native expanded import
27/27 per actual 1.15.1/1.10.3, ordinary/local/Jira-create/recovery 25/25 per host.
Reports: `tmp/004-us1-complete-1151-05`, `tmp/004-us1-final-1151-02`,
`tmp/004-us1-final-real-1103-03`. Fresh form/partial/hidden EN/RU normal/narrow
light/dark screenshots personally inspected. Exact runtime installed into closed
dev; only `main.js` changed, all other 306 files unchanged:
`tmp/004-us1-dev-install-20261202T145609Z/installation.json`.
No working Jira operations or changes to the retained 150-task dataset/history.
Stop at the authorized US1 boundary; T051/T061 and final cross-story acceptance
remain separate.

## Phase 4: US2 — непривязанные карточки и корректный move reason (P2)

**Goal**: небольшой доступный warning без изменения permissions и отдельная причина отсутствующего status-binding на пути мува.

**Independent Test**: local/resolved/ordinary-with-key/stale/ambiguous карточки, view toggle/reload; offered transition + missing local binding даёт missing-binding текст без POST, missing offer при binding даёт другой текст.

- [x] T020 [P] [US2] Добавить model/codec/render contract checks default-on/false persistence, ordinary-with-key, stale/ambiguous/resolved и неизменных capabilities в `tests/__tests__/kanban/unboundIndicator.test.ts`; Проверка: `yarn test tests/__tests__/kanban/unboundIndicator.test.ts`.
- [x] T021 [P] [US2] Расширить `tests/__tests__/kanban/statusRoutingV2.test.ts` проверками offered transition + missing binding, other-account bindings, ambiguity/invalid target приоритетов и сохранения `transition-unavailable`/no-op/already-current; Проверка: `yarn test tests/__tests__/kanban/statusRoutingV2.test.ts`.
- [x] T022 [US2] Добавить optional view-only `showUnboundJiraIndicator` в `src/interfaces/kanban.ts` и `src/kanban/config/boardCodec.ts`, проверить roundtrip через `src/kanban/config/boardDraft.ts`; отсутствие → true, false не теряется, global defaults не расширяются; Проверка: `yarn test tests/__tests__/kanban/unboundIndicator.test.ts` и `yarn build`.
- [x] T023 [US2] Вычислять display warning из key/membership в `src/kanban/boardModel.ts`, передать через `src/kanban/V2BoardSurface.ts` и показать в `src/kanban/cardRenderer.ts` с keyboard-accessible объяснением; расширить `src/styles/kanban/cards.css` без перекрытий menu/diagnostics/timer/drag и без изменения readOnlyReason; Проверка: `yarn test tests/__tests__/kanban/unboundIndicator.test.ts tests/__tests__/kanban/styleIsolation.test.ts` и `yarn build`.
- [x] T024 [US2] Добавить native view-local toggle в `src/kanban/settings/BoardSettingsModal.ts` с существующим draft/apply/readback, не делать отдельный global presentation setting; Проверка: `yarn test tests/__tests__/kanban/unboundIndicator.test.ts` и `yarn build`.
- [x] T025 [US2] Провести `unbound-target` через `src/kanban/moves/statusRouting.ts`, `src/kanban/moveService.ts` и `src/kanban/moveMessages.ts`, сохранив отдельные ambiguity/invalid/stale/no-offer причины; Проверка: `yarn test tests/__tests__/kanban/statusRoutingV2.test.ts` и `yarn build`.
- [x] T026 [US2] Согласовать draft/move missing-binding смысл и indicator/toggle explanation в `src/localization/source/en/kanban.yaml` и `src/localization/source/ru/kanban.yaml`, без копирования расходящихся формулировок; Проверка: `yarn compile_locale_once`, `yarn validate_locale_once` и `yarn build`.
- [x] T027 [US2] Добавить `tests/e2e/board/v2-unbound-indicator.mjs`: все membership cases, live bind исчезновение, toggle/reload, nested/drag ghost controls, мышь/keyboard move reasons с request ledger; Проверка: `E2E_WORKDIR="$PWD/tmp/004-unbound-01" bash tests/e2e/run-board.sh --suite v2-unbound-indicator,v2-routing-editor`.
- [x] T028 [US2] Проверить FR-011–016/SC-003–004 в actual host matrix с personally inspected fresh normal/narrow themes/locales, зафиксировать evidence в `docs/testing/kanban-sync-automation-20261201.md` и обновить `.opencode/skills/jira-sync/references/kanban.md`; Проверка: `E2E_WORKDIR="$PWD/tmp/004-us2-accept-01" bash tests/e2e/run-board.sh --suite v2-unbound-indicator,v2-routing-editor` и `git diff --check`.

## Phase 5: US3 — фоновый pull по папкам (P3)

**Goal**: правило папки с cron, enabled/catch-up, историей и безопасными background updates без открытой доски. Для независимости US3 содержит минимальный raw-cron редактор и полный безопасный календарный adapter; каталог обычных controls относится к US4.

**Independent Test**: native settings → rule → закрыть boards → реальный minute-boundary tick → production GET и файл/readback без focus/mtime/Notice churn; restart/catch-up не повторяет обработанный slot.

**Maintainer correction after first candidate**: cron-only UX rejected. T042,
T043 and T045 reopened; existing engine evidence is retained, not UI acceptance.
The next manual functional review is after the ordinary US4 editor is present.
Concrete reuse owners and pending save/apply decision are recorded in
`.opencode/skills/jira-sync/references/automation.md` and the UI contract.

### Contract tests

- [x] T029 [P] [US3] Добавить validation/persistence contract tests для optional/future/corrupt store, rule revision, folder/root, settings merge, claim-before-I/O и root-level accountCooldowns (max not-before, правило не владеет паузой, restart/delete/recreate не очищают её) в `tests/__tests__/automation/automationStore.test.ts`; Проверка: `yarn test tests/__tests__/automation/automationStore.test.ts`.
- [x] T030 [P] [US3] Добавить реальные evaluator adapter tests в `tests/__tests__/automation/cronSchedule.test.ts`: strict five fields, names/ranges/steps/DOM-DOW OR, impossible date, три accepted dates, DST gap/fold и clock/zone changes; Проверка: `TZ=Europe/Berlin yarn test tests/__tests__/automation/cronSchedule.test.ts`, повторить с `TZ=America/New_York` и `TZ=UTC`.
- [x] T031 [P] [US3] Добавить safe-pull contract tests в `tests/__tests__/automation/pullService.test.ts`: baseline/current/no-proof/local drift/pending/active editor/capture change, verified/unavailable receipt, отсутствие evidence при mapping-incomplete/intervening-edit, strict projection failure, no-op и silent feedback; Проверка: `yarn test tests/__tests__/automation/pullService.test.ts`.
- [x] T032 [P] [US3] Добавить scheduler contract tests в `tests/__tests__/automation/scheduler.test.ts`: durable claims, missed slots on/off, обычные 30/45/60s ticks при catchUp=false, heartbeat boundary 89999/90000ms, blur/focus без inactivity, cold start/genuine sleep, no parallel same rule, cancellation и interrupted restart; Проверка: `yarn test tests/__tests__/automation/scheduler.test.ts`.

### Minimal automatic scenario

- [x] T033 [US3] Добавить только `croner@11.0.1` exact dependency в `package.json`/`yarn.lock`, проверить bundled browser-safe evaluator без timer callback и без других dependency upgrades; Проверка: `yarn list --pattern croner`, `yarn install --frozen-lockfile` и `yarn build`.
- [x] T034 [US3] Реализовать strict grammar/paused unnamed evaluator/next accepted slots в `src/automation/cronSchedule.ts`; единая DST match/civil-dedup политика для preview/runtime, unreachable calendars rejected, timezone явно передаётся, нет library timer; Проверка: `TZ=Europe/Berlin yarn test tests/__tests__/automation/cronSchedule.test.ts`, повторить в New York/UTC и выполнить `yarn build`.
- [x] T035 [US3] Реализовать `src/automation/automationStore.ts` и optional `jiraAutomation`/collapsed automation в `src/settings/default.ts`: validated update через saveSettings, cursor/claim/result, root-level accountCooldowns по captured scope (missing=[], max merge, вне lifecycle правила), revision/cancel, preserve unknowns и disabled defaults; Проверка: `yarn test tests/__tests__/automation/automationStore.test.ts` и `yarn build`.
- [x] T036 [US3] Выделить общие baseline key/contract helpers в `src/sync/pullEvidence.ts` и общий explicit pull core в `src/sync/pullService.ts` из `src/kanban/statusRefresh.ts`; оставить board origin/repair adapter и единственный store `src/kanban/refreshBaselines.ts`, не менять schema/hash semantics; Проверка: `yarn test tests/__tests__/kanban/statusRefresh.test.ts tests/__tests__/kanban/incrementalRefresh.test.ts tests/__tests__/kanban/refreshBaselines.test.ts` и `yarn build`.
- [x] T037 [US3] Реализовать background policy в `src/sync/pullService.ts` и `src/tools/mapObsidianJiraFields.ts`: scoped coordinator + ownership lock, exact atomic revalidation, proof gate, no-op bootstrap только при равной projection, no-write при drift/no hash, silent typed results даже для внутренних конфликтов; Проверка: `yarn test tests/__tests__/automation/pullService.test.ts tests/__tests__/kanban/propertyOwnership.test.ts tests/__tests__/kanban/statusRefresh.test.ts`.
- [x] T038 [US3] Добавить completeness/operation-local PullCommitReceipt channel в `src/tools/mapObsidianJiraFields.ts`, не меняя ordinary phases/feedback; подключить verifier/seeding в `src/sync/pullEvidence.ts`, `src/file_operations/getIssue.ts` и `src/kanban/creation/boardIssueImport.ts`. Только complete verified receipt + matching readback/contract допускает baseline; swallowed mapping error, вмешательство между фазами/после commit и недоказуемые bytes → unavailable без late-snapshot fallback. Добавить `tests/__tests__/file_operations/ordinaryPullEvidence.test.ts` для этих negatives и guarded positive; Проверка: `yarn test tests/__tests__/file_operations/ordinaryPullEvidence.test.ts tests/__tests__/automation/pullService.test.ts tests/__tests__/file_operations/scopedImport.test.ts tests/__tests__/kanban/boardIssueImport.test.ts`.
- [x] T039 [US3] Реализовать folder snapshot/segment-aware descendants и последовательный runner в `src/automation/folderRefresh.ts`, используя `src/tools/cacheUtils.ts` со строгим evidence gate (не key-only single-account fallback), persistent frontmatter, exact identity и typed counts; добавить production checks в `tests/__tests__/automation/folderRefresh.test.ts`; Проверка: `yarn test tests/__tests__/automation/folderRefresh.test.ts tests/__tests__/automation/pullService.test.ts`.
- [x] T040 [US3] Реализовать `src/automation/scheduler.ts`: 30s tick и отдельный heartbeat даже при busy runner; gap <90s/blur/focus → ordinary due, startup/gap >=90s → catch-up только для strictly past unclaimed slots, queued/running не теряются; claim/save до GET, future cursor, one-or-none catch-up, interrupted/full success отдельно, long-run coalescing и revision predicates; Проверка: `yarn test tests/__tests__/automation/scheduler.test.ts tests/__tests__/automation/automationStore.test.ts`.
- [x] T041 [US3] Подключить readiness/start/registered tick/resume/unload в `src/main.ts` без бизнес-логики scheduler в entry point; не связывать запуск с board leaves и не менять существующий pending-recovery timer; Проверка: `yarn build` и `yarn test tests/__tests__/automation/scheduler.test.ts tests/__tests__/kanban/sourceLayout.test.ts`.
- [x] T042 [US3] Доработать native automation settings после UX rejection: в `src/settings/components/AutomationSettingsComponent.ts` переиспользовать `src/settings/components/FolderSuggest.ts` по callers `GeneralSettingsComponent.ts`/`src/kanban/settings/CreationSettingsEditor.ts` с owner cleanup и draft callback; применить согласованный draft/apply contract variant A, компактное удаление по existing native extra-button pattern, вертикальные три даты, field-local errors и явно принадлежащие правилу saved-state history/summary без разделяющей Save/Remove плашки. Не копировать board-specific editor или hand-built legacy modal; сохранить store revision/claim guards. Проверка: `yarn test tests/__tests__/automation/automationStore.test.ts tests/__tests__/automation/scheduleEditor.test.ts` и `yarn build`; native suggest keyboard/mouse/portal и saved/draft distinction вместе с US4.
- [x] T043 [US3] Доработать тексты/иерархию после UX rejection: через `src/settings/CollapsibleSection.ts`/`src/settings/JiraSettingTab.ts` добавить общий заметный короткий intro для каждой крупной plugin-settings секции, не использовать безымянный `Setting.setDesc` как section intro; existing paragraph precedent — `FieldMappingsComponent.ts`. Согласовать подписи в `src/localization/source/en/settings/sections.yaml`, `src/localization/source/ru/settings/sections.yaml`, `src/localization/source/en/kanban.yaml`, `src/localization/source/ru/kanban.yaml`; стили только у `src/styles/settings.css`, без параллельного form/notification framework. Проверка: `yarn compile_locale_once`, `yarn validate_locale_once`, `yarn build`, `yarn test tests/__tests__/kanban/collapsibleSettingsV2.test.ts tests/__tests__/kanban/settingsCompositionV2.test.ts tests/__tests__/kanban/styleIsolation.test.ts` и personally inspected all-major-sections normal/narrow EN/RU light/dark.
- [x] T044 [US3] Создать `tests/e2e/board/v2-folder-automation.mjs`: native settings rule, закрытые board leaves, настоящая minute-boundary работа без clock/service monkeypatch, loopback GET, verified file/stamp/baseline/history readback и unchanged tabs/focus/no per-note Notice; Проверка: `E2E_WORKDIR="$PWD/tmp/004-auto-first-01" bash tests/e2e/run-board.sh --suite v2-folder-automation`.
- [x] T045 [US3] Закрыть повторный settings/functional review только с обычным редактором US4: сохранить исходную minute-boundary engineering evidence, устранить замечания T042–T043, лично проверить иерархию/читабельность (не только отсутствие overflow), native suggest, vertical dates, saved/draft boundaries, preview/progress/results и получить review сопровождающего; обновить `docs/testing/kanban-sync-automation-20261201.md` и `specs/004-kanban-sync-automation/discovery.md`. По решению сопровождающего этот gate перенесён после T061; не просить принять ещё один cron-only вариант. Проверка: `E2E_WORKDIR="$PWD/tmp/004-auto-revised-review-01" bash tests/e2e/run-board.sh --suite v2-folder-automation,v2-schedule-editor` и `git diff --check`, плюс actual host visual review.

Maintainer acceptance (2026-12-06): installed functionality looks/works normally;
proceed to 1.9.0 release preparation. Existing 004/006 engineering/native evidence
is retained; no live/mobile/minimum-host/OS-sleep checks or publication authorization
are inferred. Current release gate: `release-preparation.md`.

### Complete background safety and durability

- [x] T046 [US3] Реализовать allowlisted typed status/retryAfterAtUtc metadata в `src/api/base.ts` без raw headers/body; в `src/automation/folderRefresh.ts`/`src/automation/automationStore.ts` проверять общий cooldown перед каждым GET всех правил, persist max Retry-After (delta/date; invalid fallback60s), при save failure прекращать dispatch. Auth/429 останавливает account в текущем run, остальные продолжают, cooldown skip завершает cursor/summary без retry при expiry. Добавить A→B same-account/other-account/restart/delete/recreate/shorter-header/failure cases в `tests/__tests__/automation/folderRefresh.test.ts` и `tests/__tests__/automation/accountCooldown.test.ts`; общий parser выделен в `src/api/retryAfter.ts`, login metadata/dispatch predicate — в `src/api/auth.ts`. Проверка: `yarn test tests/__tests__/automation/accountCooldown.test.ts tests/__tests__/automation/folderRefresh.test.ts tests/__tests__/automation/automationStore.test.ts`.
- [x] T047 [US3] Проверить существующий production scheduler и расширить `tests/__tests__/automation/scheduler.test.ts` для long-running jobs, очереди 20 правил, busy issue/ручной операции, suspend без DOM event, backward clock, timezone rebase, rule edit/delete/disable и settings-save failures; новые cases подтверждают существующую очередь без второго scheduler. Busy gate дополнительно проверен в `tests/__tests__/automation/pullService.test.ts`. Проверка: `yarn test tests/__tests__/automation/scheduler.test.ts tests/__tests__/automation/pullService.test.ts`.
- [x] T048 [US3] Добавить отдельную native `tests/e2e/board/v2-automation-safety.mjs`, сохранив реальную minute-boundary suite `tests/e2e/board/v2-folder-automation.mjs`: persisted restart/claim-interrupted, missed slots on/off, focus без sleep не теряет due при catchUp=false, local edit/active editor во время GET, ordinary incomplete receipt не даёт baseline, A/429→B same-account без GET до cooldown после restart, другой account продолжает; pending/ambiguous/key-only и отмена late response без записи. Проверка: `E2E_WORKDIR="$PWD/tmp/004-auto-safety-01" bash tests/e2e/run-board.sh --suite v2-automation-safety`; minute-boundary, ordinary/move и status/full/incremental regressions запускаются отдельно в свежих profiles. Actual host/version evidence — в `docs/testing/kanban-sync-automation-20261201.md`.
- [x] T049 [US3] Добавить upgrade/opaque/fail-closed regressions в `tests/__tests__/automation/automationCompatibility.test.ts`: actual plugin load/save не запускает Jira на старых настройках, unknown journals/baselines не очищаются, missing folder не создаётся. Existing defaults merge сохранён; unsupported pending/outdated journals получают typed skip в `src/sync/pullService.ts`. Проверка: `yarn test tests/__tests__/automation/automationCompatibility.test.ts tests/__tests__/automation/pullService.test.ts` и `yarn build`.
- [x] T050 [US3] Проверить workload bounds 1000 notes/20 rules, 10000 target cap, 200 details, yield/checkpoint каждые 20 и отсутствие idle scans в `tests/__tests__/automation/automationPerformance.test.ts` с native timing/no-op mtime дополнением в `tests/e2e/board/v2-folder-automation.mjs`; исправлены повторные pure calendar вычисления в existing store/adapter, без второго limiter. Проверка: `yarn test tests/__tests__/automation/automationPerformance.test.ts` (6/6) и `E2E_AUTOMATION_LOAD=1 JIRA_LATENCY_MS=5 E2E_WORKDIR="$PWD/tmp/004-auto-load-01" bash tests/e2e/run-board.sh --suite v2-folder-automation` (1000 actual GET/20 rules на actual 1.15.1 и 1.10.3). Evidence: `docs/testing/kanban-sync-automation-20261201.md`. Exact tested runtime установлен в закрытый dev, остальные 306 файлов без изменений: `tmp/004-workload-dev-install-20261202T125835Z/installation.json`.
- [x] T051 [US3] Закрыть FR-017–029 и runtime FR-031/035/036, SC-005–006/008–009 на actual host matrix; обновить evidence `docs/testing/kanban-sync-automation-20261201.md`, shared contracts в `.opencode/skills/jira-sync/references/ordinary-sync.md` и добавить проверенную automation reference `.opencode/skills/jira-sync/references/automation.md` с entry link из `.opencode/skills/jira-sync/SKILL.md`; Проверка: `yarn test tests/__tests__/automation` и `E2E_WORKDIR="$PWD/tmp/004-us3-accept-01" bash tests/e2e/run-board.sh --suite v2-folder-automation,v2-status-refresh`.

**Historical checkpoint (superseded by UX review)**: raw-cron slice passed engineering checks, but was rejected. T045 now requires the approved variant A and ordinary editor; raw-cron-only review is not sufficient.

## Phase 6: US4 — обычный редактор и cron roundtrip (P3)

**Goal**: обычные minute/hour/day/week/month controls являются точным представлением cron, а сложные выражения не теряют смысл.

**Independent Test**: настроить каждую семью расписания в native settings, перейти simple→cron→simple, получить те же три будущие даты; complex cron остаётся целым, invalid draft не заменяет правило.

- [x] T052 [P] [US4] Добавить таблицу точных simple↔cron преобразований, calendar-reset labels, weekday/month-day/month-step, сложного nonrepresentable cron и calendar preview equality в `tests/__tests__/automation/simpleScheduleProjection.test.ts`; Проверка: `yarn test tests/__tests__/automation/simpleScheduleProjection.test.ts`.
- [x] T053 [P] [US4] Добавить component contract tests draft/switch/replace confirmation/invalid preservation и keyboard control semantics в `tests/__tests__/automation/scheduleEditor.test.ts`; Проверка: `yarn test tests/__tests__/automation/scheduleEditor.test.ts`.
- [x] T054 [US4] Расширить `src/automation/cronSchedule.ts` точными simple projection/build/description helpers по согласованному subset; не хранить второе расписание и не предлагать неподдерживаемые elapsed N-week intervals; Проверка: `yarn test tests/__tests__/automation/simpleScheduleProjection.test.ts tests/__tests__/automation/cronSchedule.test.ts`.
- [x] T055 [US4] Реализовать native `src/automation/scheduleEditor.ts` с выбором simple/cron, unit/step/time/weekdays/month-day, derived controls, три принятые даты/zone и явной заменой сложного cron; сохранять исходный draft и validation errors, не копировать evaluator; Проверка: `yarn test tests/__tests__/automation/scheduleEditor.test.ts tests/__tests__/automation/simpleScheduleProjection.test.ts` и `yarn build`.
- [x] T056 [US4] Подключить общий editor вместо raw-only controls в `src/settings/components/AutomationSettingsComponent.ts`, сохранив store revision/claim/draft semantics и component cleanup; Проверка: `yarn test tests/__tests__/automation/scheduleEditor.test.ts tests/__tests__/automation/automationStore.test.ts` и `yarn build`.
- [x] T057 [US4] Добавить точные календарные подписи/ошибки/complex warnings в `src/localization/source/en/kanban.yaml` и `src/localization/source/ru/kanban.yaml`, адаптировать controls в `src/styles/settings.css` без parallel design; Проверка: `yarn compile_locale_once`, `yarn validate_locale_once`, `yarn build` и `yarn test tests/__tests__/kanban/styleIsolation.test.ts`.
- [x] T058 [US4] Добавить native `tests/e2e/board/v2-schedule-editor.mjs`: все five unit families, roundtrip трёх дат, complex replace/cancel, impossible cron, day 31, DOM/DOW explanation и keyboard selection; Проверка: `E2E_WORKDIR="$PWD/tmp/004-schedule-editor-01" bash tests/e2e/run-board.sh --suite v2-schedule-editor`.
- [x] T059 [US4] Проверить общий production adapter для native previews/runtime timezone на spring gap/fall-back и zone change, расширив `tests/e2e/board/v2-schedule-editor.mjs` без подмены evaluator; дополнить process-isolated cases в `tests/__tests__/automation/cronSchedule.test.ts`. Проверка: `TZ=Europe/Berlin yarn test tests/__tests__/automation/cronSchedule.test.ts tests/__tests__/automation/simpleScheduleProjection.test.ts` с повторами New York/UTC (51/51 каждый); `E2E_AUTOMATION_DST=berlin-gap E2E_WORKDIR="$PWD/tmp/004-schedule-zone-01" bash tests/e2e/run-board.sh --suite v2-schedule-editor` с отдельными fresh profiles для berlin-gap/berlin-fold/ny-gap/ny-fold на actual 1.15.1 и 1.10.3 (24/24). Renderer virtual time — только fixture, production scheduler/evaluator/HTTP не заменены. Real-minute evidence T050 переиспользована: runtime не менялся. Hash/host record: `tmp/004-dst-verification.json`.
- [x] T060 [US4] Описать фактически поддержанные presets, limitations и calendar-reset/DST правила в `.opencode/skills/jira-sync/references/automation.md`, сверить с примерами `specs/004-kanban-sync-automation/contracts/pull-and-scheduling.md`; Проверка: `yarn test tests/__tests__/automation/simpleScheduleProjection.test.ts tests/__tests__/automation/cronSchedule.test.ts` и `git diff --check`.
- [x] T061 [US4] Закрыть FR-030–036/SC-007 и schedule UI SC-010 на actual host matrix; лично просмотреть final normal/narrow EN/RU light/dark screenshots, сохранить evidence в `docs/testing/kanban-sync-automation-20261201.md`; Проверка: `E2E_WORKDIR="$PWD/tmp/004-us4-accept-01" bash tests/e2e/run-board.sh --suite v2-schedule-editor,v2-folder-automation`.

## Phase 7: Polish & cross-cutting acceptance

- [x] T062 Обновить пользовательские примеры и ограничения создания/indicator/автоматизации в `docs/kanban_en.md`, `docs/kanban_ru.md`, `docs/how_to_en.md` и `docs/how_to_ru.md`, с реальными названиями controls и без обещаний unverified mobile/closed-app cron; Проверка: `yarn compile_locale_once`, `yarn validate_locale_once` и `git diff --check`.
- [x] T063 Проверить reachability/caller cleanup и обратную совместимость в `tests/__tests__/kanban/sourceLayout.test.ts`, `tests/__tests__/automation/automationCompatibility.test.ts` и `src/kanban/creation/JiraCardModal.ts`: не оставлять неиспользуемую вторую форму/стили, не удалять действующий legacy/recovery; Проверка: `yarn test tests/__tests__/kanban/sourceLayout.test.ts tests/__tests__/automation/automationCompatibility.test.ts` и `yarn build`.
- [x] T064 Сверить shipped owners/behavior/checks/limitations в `.opencode/skills/jira-sync/SKILL.md`, `.opencode/skills/jira-sync/references/kanban.md`, `.opencode/skills/jira-sync/references/ordinary-sync.md` и `.opencode/skills/jira-sync/references/automation.md` с итоговым кодом; убрать или пометить superseded guidance, оставить AGENTS routing кратким; Проверка: `git diff --check` плюс адресная сверка entry paths/check commands с `specs/004-kanban-sync-automation/plan.md`.
- [x] T065 После последней UI-правки повторить affected native flows и лично просмотреть свежую полную visual matrix: header/indicator/drag portal, три creation modes, automation empty/error/progress/result, schedule complex/invalid/focus; evidence в `docs/testing/kanban-sync-automation-20261201.md`; Проверка: `E2E_WORKDIR="$PWD/tmp/004-final-ui-01" bash tests/e2e/run-board.sh --suite v2-issue-import,v2-unbound-indicator,v2-folder-automation,v2-schedule-editor` на обоих agreed hosts, плюс личный просмотр снимков.
- [x] T066 Выполнить final diff/security/requirements review по FR-001–039/SC-001–010: Jira mutations отсутствуют в import/automation, нет scope fallback/secret logs/per-note Notice, preservation старых настроек и safe cancellation; свести evidence/ограничения и актуальный checkpoint в `specs/004-kanban-sync-automation/discovery.md` и `docs/testing/kanban-sync-automation-20261201.md`; Проверка: `git diff --check`, `yarn test tests/__tests__/automation tests/__tests__/kanban/boardIssueImport.test.ts tests/__tests__/kanban/unboundIndicator.test.ts tests/__tests__/kanban/statusRoutingV2.test.ts`.
- [x] T067 Финальная приёмка всего scope с актуальными skills и real-platform evidence, записать точные результаты и blockers в `docs/testing/kanban-sync-automation-20261201.md`; Проверка: `yarn test`, `yarn tsc --noEmit --skipLibCheck`, `yarn lint`, `yarn build`, `yarn validate_locale_once`, `node --test tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs`, `E2E_WORKDIR="$PWD/tmp/004-final-all-01" bash tests/e2e/run-board.sh --suite all` на agreed native matrix и `git diff --check`; не объявлять done при непроверенной визуальной приёмке или ослабленных assertions.

## Dependencies & execution order

```text
T001 → T002 → T003
  → US1: (T004 || T005) → T006…T013 → T014 REVIEW STOP
         accepted → T015…T019
  → US2: (T020 || T021) → T022…T028
  → US3: (T029 || T030 || T031 || T032) → T033…T044 first background engineering check
         → T046…T051
  → US4: (T052 || T053) → T054…T061 → reopened T045 combined manual review
  → T062…T067
```

- Последовательный порядок выше — delivery policy, не заявление, что US2 зависит от US1 по данным. US2 можно независимо проверить на existing fixtures, но общий first-scenario review не обходить.
- US3 переиспользует projector T003 и seeding/import owners US1; US3 не требует indicator US2 и работает без досок.
- US4 требует store/evaluator/settings US3. После UX rejection gate T045 перенесён на совместный review variant A и ordinary editor US4; raw-cron-only candidate недостаточен.
- Внутри implementation chains порядок по ID; test-first группы могут писаться параллельно, затем implementation делает их зелёными. Native suites/build/shared locale writers выполнять последовательно.
- T014 после T013, до T015 и любых later story expansion. Сообщение о выполнении теста, checkbox или commit не заменяет maintainer acceptance.
- T008 зависит только от helper/create проверок и больше не запускает import service tests будущего T009; общий import suite становится обязательным gate с T009.
- U1 реализуется T007/T009 и проверяется T017; U2 — T031/T038/T048; A1 — T029/T035/T046/T048; A2 — T032/T040/T047/T048; I1 закрывается исправленной проверкой T008. Это remediation согласованного analyze, не дополнительные user stories.
- T067 зависит от всех задач и закрывает полный scope, а не только MVP.

## Parallel examples

Только file-disjoint test-authoring группы, без общего formatter и без параллельной правки product owners:

| Story | Independent tasks         | Separate file scopes                                                                                               |
| ----- | ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| US1   | T004 + T005               | `tests/__tests__/kanban/boardIssueImport.test.ts`; `tests/__tests__/kanban/importPreferences.test.ts`              |
| US2   | T020 + T021               | `tests/__tests__/kanban/unboundIndicator.test.ts`; `tests/__tests__/kanban/statusRoutingV2.test.ts`                |
| US3   | T029 + T030 + T031 + T032 | отдельные automationStore/cronSchedule/pullService/scheduler test files                                            |
| US4   | T052 + T053               | `tests/__tests__/automation/simpleScheduleProjection.test.ts`; `tests/__tests__/automation/scheduleEditor.test.ts` |

`src/settings/default.ts`, source locales, shared mapper, `.base` codec, `src/main.ts` и native fixture server не назначаются параллельным writers. `[P]` не подразумевает автоматическое использование агентов; отдельное разрешение на delegation сохраняется.

## Requirement coverage

| Requirements / outcomes | Main tasks                                               |
| ----------------------- | -------------------------------------------------------- |
| FR-001–003              | T010–014, T018–019                                       |
| FR-004–006              | T004–006, T009, T011, T017                               |
| FR-007–010              | T003, T007–009, T013–017, T019                           |
| FR-011–014              | T020, T022–024, T026–028                                 |
| FR-015–016              | T021, T025–028                                           |
| FR-017–018              | T029, T035, T040–045, T048–051                           |
| FR-019–022              | T031, T036–039, T044–046, T048–051                       |
| FR-023–025              | T032, T035, T040–041, T047–051                           |
| FR-026–029              | T031–032, T037–051                                       |
| FR-030–036              | T030, T033–035, T040, T047, T052–061                     |
| FR-037–039              | T012–014, T019, T026–028, T043–045, T049, T051, T057–067 |
| SC-001–002              | T013–019                                                 |
| SC-003–004              | T027–028                                                 |
| SC-005–006              | T044–051                                                 |
| SC-007                  | T052–061                                                 |
| SC-008–009              | T031–032, T037–051                                       |
| SC-010                  | T014, T019, T028, T045, T051, T061, T065–067             |

## Implementation strategy and current checkpoint

MVP/review scope — T001–T014: настоящий импорт с подтверждённой привязкой, не placeholder UI и не один unit helper. Режимы local/create сохраняют работоспособность. После приёмки — завершение US1, затем independent US2, минимальный и полный US3, ordinary editor US4 и общий acceptance.

Исторический checkpoint до реализации: на момент remediation было **0/67**
implementation tasks. Последующая реализация разрешена сопровождающим; первый
импорт, US2 и переработанный settings UX/обычный редактор с refinements приняты.
T046–T049 закрыты: 1338 offline tests, 15 native safety cases на actual 1.15.1 и
1.10.3, дополнительные import/move/refresh regressions. Safety runtime установлен
в закрытый dev: изменён только plugin main.js, остальные 306 файлов без изменений.
Record: `tmp/004-safety-dev-install-20261202T123852Z/installation.json`.
T050 также закрыт: workload/limits, 1344 offline tests, 1000 real loopback GETs на
каждом actual host; новая сборка установлена в закрытый dev, без изменения UI,
заметок/настроек. T059 закрыт: native DST/zone matrix 24/24, process-isolated
calendar checks, full suite 1347/1347; runtime/UI изменений не потребовалось.
Final engineering checkpoint 2026-12-03: US1 matrix и T051/T061–T067 закрыты.
Полный offline — **1374/1374 (111 files)**; actual native **1.15.1/Minimal**
и **1.10.3/default** — по **51/51 suites, 562/562 assertions**. Skills,
requirements/security map и personally inspected visual evidence сверены.
Runtime совпадает с установленным dev; переустановка не нужна.
Этот engineering checkpoint исторический: T045 впоследствии принят 2026-12-06;
004/006 опубликованы в 1.9.0. Финальные проверки/разрешение/публикация:
`specs/004-kanban-sync-automation/release-preparation.md`.
Текущая межфункциональная очередь: `specs/backlog-reconciliation.md`.
Актуальная evidence и checkpoint:
`docs/testing/kanban-sync-automation-20261201.md`, `discovery.md`.
Разрешения на будущий merge/push/live Jira этим документом не выдаются.
