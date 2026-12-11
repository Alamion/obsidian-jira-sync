# Tasks: mapping authoring, инспектор и release readiness

**Post-readiness review checkpoint:** maintainer-requested subagent review from
published 1.9.0 to current 1.10.0 found six independently reproduced defects;
all fixed and re-reviewed. Final root unit **1556/1556**, clean Node **51/51**,
exact-runtime native matrix **337 checks / 5 runs**, scanner **0 Error**.
Current findings, hashes, screenshots and unchanged platform/release boundaries:
`specs/005-mapping-authoring/additional-release-review.md`. This supersedes older
candidate hash references below, not the retained human acceptance.

**Input**: `specs/005-mapping-authoring/{spec,plan,research,data-model,quickstart}.md`, `contracts/`.
**Tests** обязательны по acceptance/security/regression contracts.
**Authority**: T013 принят, `/speckit-implement` разрешён 2026-12-08.
Первый scenario и последующие stories приняты; текущая работа — T047/T065 и
финальный candidate T064/T048/T049. QuickJS 0.32.0/residual risk/initial verified-desktop policy
приняты сопровождающим («Да, принимаю… Давай будем работать с ними»).
Это не отменяет production adoption gate по authoring contract §8.
Push/publication требуют отдельного согласия; незавершённый этап не выкатывать
в другие рабочие vaults. Отдельно согласованная dev-установка указана в checkpoint.
Исторические M001–M006: `specs/005-mapping-authoring/planning-gates.md`.
Номера 001 не закрываются по факту переноса. `[P]` — disjoint file sets,
не разрешение на дополнительных агентов. Команды запускаются из repo root.
Новые команды/suites создаются предшествующими задачами, не считаются shipped.

**Historical rejected-UI checkpoint (superseded by accepted refinements below)**: установленный UI отклонён сопровождающим.
Переработка: `specs/005-mapping-authoring/review-refinements.md`; требуется
компактный список/редактор выбранной строки, оба направления, session context,
видимый caret и debounced suggestions/preview вместо обязательных кнопок.
Выбрано отдельное Save записи; общего Apply/autosave нет.
Рабочий Obsidian не перезапускать и открытый plugin не заменять.

**Follow-up superseding that rejection checkpoint:** сопровождающий прошёл
остальное review, запросил пять visual/keyboard corrections. Они реализованы;
native **62/62** (1.15.1/Minimal), **61/61** (1.12.7/default), full Vitest
**1460/1460**. Evidence/visual boundaries:
`specs/005-mapping-authoring/acceptance.md`, `review-refinements.md`.
Следующий review point — подтверждение этих corrections, без расширения backlog.
Exact-tested visual follow-up установлен в закрытый dev, settings/notes сохранены;
следующий шаг — пять пунктов в начале `specs/005-mapping-authoring/manual-review.md`.
Latest refinement: Tab chains direct child suggestions; Discard shares compact
native-title/body confirmation and narrow wrapping buttons. Native 70/70
(1.15.1/Minimal), 69/69 (1.12.7/default); full Vitest 1462/1462.
Evidence: `specs/005-mapping-authoring/acceptance.md`.

**Historical first-production checkpoint (superseded by release checkpoint below)**: inventory → selected record → оба направления →
общий sample → auto preview → Save/readback проверен: **37/37**,
`tmp/005-review-authoring4/`. Полный Vitest: **119 files / 1460 tests**.
Security + corpus на Linux/Obsidian 1.15.1 и 1.12.7/Electron 39.8.3:
**32/32 + 85/85** на каждом; `tmp/005-review-security115/`,
`tmp/005-review-security112/`. Сохранение/retry/delete, snapshot races,
unknown settings/order и debounce authority покрыты текущими owner tests.
Исправленная exact-tested сборка установлена в dev по запросу сопровождающего
при закрытом Obsidian; settings и остальные vault files сохранены.
Evidence: `specs/005-mapping-authoring/acceptance.md`.
Следующий шаг — повторное
человеческое review; T017 не закрыта. Note inputs/builtins/inspector/Timekeep/
release остаются в scope, но не расширяются до этого review.

**Historical backend checkpoint before UI rejection**: T016 закрыта для согласованного verified desktop. Guest stack
64 KiB / policy-v2 даёт штатную ошибку рекурсии и чистый teardown без skip/fallback.
Security: 32/32, corpus: 85/85, production UI/readback/privacy: 33/33;
constrained-host-stack/depth-32 регрессии также проходят.
T017 остаётся частично выполненной: human SC-001/device approval/index-build
timing unverified. Следующий шаг — first-scenario review и оставшаяся
приёмка T017 до US2+. Evidence: `specs/005-mapping-authoring/acceptance.md`.
Сопровождающий принял результат и отдельно разрешил dev-установку: exact-tested
runtime установлен при закрытом Obsidian, `data.json`/прочие vault files сохранены.
Ожидается ручной отчёт по `specs/005-mapping-authoring/manual-review.md`;
startup/human SC-001 не отмечать пройденными по факту установки.

## Phase 1: Setup / non-product environment

- [x] T001 Зафиксировать scope/reuse/baseline в `specs/005-mapping-authoring/prototype-evidence.md`; proof: `git diff --check`.
- [x] T002 Создать отдельный Yarn-pinned tool manifest/lock QuickJS 0.32.0 singlefile-browser и CM6 JSON adapter в `tests/e2e/prototype/mapping-authoring/`, без root lock/runtime изменений; проверить license/audit; proof: `yarn --cwd tests/e2e/prototype/mapping-authoring install --frozen-lockfile --ignore-scripts`, `yarn --cwd tests/e2e/prototype/mapping-authoring audit`.
- [x] T003 Добавить offline probe build `tests/e2e/prototype/mapping-authoring/build.mjs`, bundle текущих helpers `src/tools/{markdownHtml,markdownToAdf}.ts`, output только `tmp/005-mapping-probe/`; proof: `node tests/e2e/prototype/mapping-authoring/build.mjs`.

## Phase 2: Foundational — bounded guest experiment

- [x] T004 Реализовать non-product guest/worker boundary, limits/tagged output/cancellation в `tests/e2e/prototype/mapping-authoring/{guest,transport}.mjs`, без host bindings; proof: `node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs`.
- [x] T005 Проверить синтаксис, четыре helpers, error/loop/regex/heap/stack/output limits, constructor/import/network/prototype escapes и disposal в `tests/e2e/prototype/mapping-authoring/guest.test.mjs`; proof: `node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs`.
- [x] T006 Добавить allowlisted non-product probe в `tests/e2e/cdp-board.mjs`, guards в `tests/__tests__/kanban/sourceLayout.test.ts`; proof: `yarn test tests/__tests__/kanban/sourceLayout.test.ts --maxWorkers=2`.

## Phase 3: US1 — первый fromJira сценарий (P1 / MVP)

**Current independent test**: inventory → record → loopback GET → completion →
auto preview → explicit Save/readback; no note/Jira writes.
T007–T012 описывают исторический non-product explicit-Test прототип.

- [x] T007 [US1] Создать actual-host baseline/capability runner `tests/e2e/prototype/mapping-authoring.mjs`, reuse captured GET issue/context/generation; proof: `E2E_DESIGN_PROBE=mapping-authoring bash tests/e2e/run-isolated.sh --suite mapping-authoring` (далее native probe).
- [x] T008 [US1] Построить native Modal prototype с одним CM6 draft, cursor completion/provenance/result в `tests/e2e/prototype/mapping-authoring/ui.ts`, reuse host controls/layout/styles; proof: `node tests/e2e/prototype/mapping-authoring/build.mjs` и native probe.
- [x] T009 [US1] Actual desktop guest/no-network/no-write/capability проверены (T016/T017); exact Android capability и no-write — `phone-final.md`. Minimum/other targets остаются unverified/unavailable, не pass.
- [x] T010 [US1] Проверить real Test/error, keyboard completion, fetch race, close Cancel/Discard и сохранность draft в `tests/e2e/prototype/mapping-authoring.mjs`; proof: native probe.
- [x] T011 [US1] Проверить normal/narrow EN/RU light/dark, focus/scroll/popup edges, лично осмотреть fresh screenshots после последнего UI edit; evidence в `specs/005-mapping-authoring/prototype-evidence.md`; proof: native probe + visual verdict каждой capture.
- [x] T012 [US1] Обновить verified prototype workflow/limitations в `.opencode/skills/jira-sync/references/mapping-authoring.md` и design refinements `specs/005-mapping-authoring/plan.md`; proof: `git diff --check`.
- [x] T013 [US1] Показать working scenario и получить approval в `specs/005-mapping-authoring/prototype-evidence.md`; proof: ответ сопровождающего 2026-12-08 «В целом нормально… Сейчас же давай зафиксируем задачи», `git diff --check`; prototype принят с доработками в production, отдельное разрешение реализации ещё требуется.
- [x] T014 [US1] После approval внедрить captured sample controller `src/settings/mappings/sampleController.ts` и адаптер `src/settings/components/FetchIssueComponent.ts`, без нового transport; proof: `yarn test tests/__tests__/settings/mappingSample.test.ts --maxWorkers=2`.
- [x] T015 [US1] После T014 подключить принятый session/modal/completion в `src/settings/mappings/MappingAuthoringModal.ts`, `src/settings/components/FieldMappingsComponent.ts`, `src/settings/JiraSettingTab.ts`; до T021 entry работает без mapping saves, Apply недоступен и старые hide/init-save пути не вызываются; proof: `yarn test tests/__tests__/settings/mappingAuthoring.test.ts --maxWorkers=2`, `yarn build`.
- [x] T016 [US1] После T019 перенести preview backend в `src/settings/mappings/preview/` без изменения trusted sync; расширить existing native harness сценарием `tests/e2e/board/v2-mapping-preview.mjs`, до enable/adoption закрыть corpus/host-memory/disposal/packaging gate из `specs/005-mapping-authoring/contracts/authoring.md` §8 и записать decision/target matrix в `specs/005-mapping-authoring/preview-adoption.md`; proof: `yarn test tests/__tests__/settings/mappingPreview.test.ts --maxWorkers=2`, `yarn build`, `E2E_WORKDIR="$PWD/tmp/005-preview-adoption-run1" bash tests/e2e/run-isolated.sh --suite v2-mapping-preview`; непроверенный target остаётся unavailable, отступления требуют отдельного согласования. Final proof: `tmp/005-cleanup-security-corpus-final/` — 32/32, 85/85 parity; `tmp/005-cleanup-build-final.log`, `tmp/005-cleanup-vitest-final.log`.
- [x] T017 [US1] Production authoring/readback/prototype parity/privacy и completion/index timings проверены; `acceptance.md` содержит принятую человеческую оценку и явное исключение original three-run timing protocol. Numerical report: `tmp/005-release-readiness/technical-measurements.json`. Full clean-candidate gate остаётся T049.

## Phase 4: US2 — unsaved record / guarded Save (P1)

**Authority update**: review-refinements заменяет whole-list Apply выбранным
record Save и confirmed delete. Реализованные части T018/T020/T021/T022 проверены
`mappingRecords.test.ts` и `v2-mapping-authoring`; полные legacy parity/close-path
gates не считаются закрытыми только по этому slice.
**Independent test**: форма переживает context/fetch errors; Continue удерживает,
Save сохраняет запись, Discard не сохраняет, delete требует подтверждения.

- [x] T018 [US2] Завершить record snapshot/duplicates/order contracts в существующем `src/settings/mappings/mappingRecords.ts` (не создавать второй mappingDraft store); проверено owner unit tests и native T060 conflicts/lifecycle.
- [x] T019 [US2] Выполнить как prerequisite T016/T017 независимо от номера фазы: выделить pure normalization/syntax path в `src/tools/convertFunctionString.ts` (реализация `src/tools/mappingSource.ts`, re-export прежним owner), исключить Function-based validation on input/Test/Apply, сохранить authored identity и legacy semantics; проверить parser/normalizer на hostile input без host execution, compatibility fixtures — только authored trusted; proof: `yarn test tests/__tests__/tools/convertFunctionString.test.ts tests/__tests__/kanban/compiledMappings.test.ts --maxWorkers=2`.
- [x] T020 [US2] Расширить `src/kanban/moves/propertyOwnership.ts:applyMappings` expected-snapshot precondition внутри serialized commit и race tests; proof: `propertyOwnership.test.ts`, `mappingRecords.test.ts` и T060 native revalidation внутри callback.
- [x] T021 [US2] Separate Save/Discard/Continue и confirmed remove реализованы и приняты; no hide/init/autosave. Старые общие reset/defaults/validation controls признаны superseded сопровождающим в T063; selective builtin copy остаётся T057. Owners: `src/settings/components/FieldMappingsComponent.ts`, `src/settings/mappings/MappingAuthoringModal.ts`; evidence: T057/T060/T063 checkpoints.
- [x] T022 [US2] Desktop external settings/registry, Escape/backdrop/unload verified через `v2-mapping-drafts` (T060); authoring covers failed-save/retry. Physical Android Back/Continue/Discard/Save/readback accepted; final matrix/cold startup: `phone-final.md`. Full candidate reconciliation остаётся T064/T048.

## Phase 5: US7 — review / release delivery (P1, после MVP review)

**Independent test**: scanner Error/coverage failure блокируют candidate;
GitHub-only success не становится delivery confirmed.

- [x] T023 [P] [US7] E01 lookbehind исправлен с LF/CRLF/fence/markers regression coverage; evidence T052, owner tests входят в final unit suite.
- [x] T024 [P] [US7] Pinned scanner adapter/config и fail-closed contracts реализованы; evidence T050 и `release-review.md`.
- [x] T025 [US7] Scanner command/full inventory реализованы; final root 200/200 TS/JS + 22/22 CSS, 0 Error/1206 warnings/0 inconclusive, dispositions в `release-review.md`.
- [x] T026 [US7] Исправить все Error и приоритетные W platform/configDir/async/popout/language по owners из `specs/005-mapping-authoring/release-readiness.md`, без изменения min host/trusted mapping semantics ради green; proof: `yarn scanner:preflight`, `yarn test --maxWorkers=2`, `yarn lint`, `yarn build`.
- [x] T027 [US7] Разобрать остальные W dependency/types/CSS/settings-search/eval с fixed либо maintainer-approved risk disposition в `specs/005-mapping-authoring/release-review.md`; recommendations отдельно; proof: `yarn scanner:preflight` без Error/unknown coverage/new unaccepted warnings.
- [x] T028 [US7] Scanner gate включён в существующие оба workflows, local contracts/scanner/build проходят; publisher один. Remote CI не запускался без push consent.
- [x] T029 [US7] Bounded read-only verifier реализован: official native registry/rendered page, exact native disabled-install hash readback, typed states/deadline/history. Contracts 30/30; acquisition limitations в `docs/testing/release-delivery.md`. Actual delivery остаётся T030, не fixture pass.
- [ ] T030 [US7] Только после T029/T047/T048/T049 для всех US1–US7 и отдельного release consent проверить clean payload/draft hashes, опубликовать новую версию, подтвердить listing + clean-vault установку либо blocker в `specs/005-mapping-authoring/release-review.md`; proof: `node scripts/verify-obsidian-delivery.mjs --version <approved-version>` и native evidence, не GitHub-only статус; это post-publication gate, а не действие при достижении строки в Phase 5.

## Phase 6: US3 — оба направления / temporary tests (P2)

**Independent test**: manual/note field toJira, issue/data_source fromJira,
несколько independent tests; remove/reset не меняют applied mappings.

- [x] T031 [US3] Read-only note snapshot реализован в `noteInputs.ts`; unit `mappingNoteInputs.test.ts`, authoring native privacy/hash tests.
- [x] T032 [US3] API/data_source/value/manual JSON/note stamps реализованы в существующем `MappingTestInputs.ts`; обе стороны используют общий data_source (T054/T055).
- [x] T033 [US3] Independent temporary tests реализованы в `temporaryTests.ts`; execution автоматический debounced по принятому UX, removal/reset без сохранения (T056).
- [x] T034 [US3] API2/API3/directions/helper/typed/privacy/read-only проверки находятся в existing `v2-mapping-authoring`, `v2-mapping-preview` и guest corpus, а не несуществующем `v2-mapping-tests`; evidence T016/T054–T056.
- [x] T035 [US3] Legacy Test section/callers/styles/locales удалены после parity; T063 принят, sourceLayout/locales/final unit проходят.

## Phase 7: US4 — builtins без потери custom (P2)

**Independent test**: browse no-write; copy/rename/confirmed replace меняют draft;
originals immutable; только отдельный Save записи сохраняет (accepted UX, не whole-list Apply).

- [x] T036 [P] [US4] Добавить readonly authored catalog из `src/default/obsidianJiraFieldsMapping.ts` в `src/settings/mappings/builtinCatalog.ts`, сохраняя provenance; proof: `yarn test tests/__tests__/settings/builtinCatalog.test.ts --maxWorkers=2`, `node --test tests/e2e/builtin-mapping-provenance.test.mjs`.
- [x] T037 [US4] Добавить selective copy/name conflict native confirmation в `src/settings/mappings/MappingAuthoringModal.ts`; proof: `yarn test tests/__tests__/settings/builtinCatalog.test.ts --maxWorkers=2`, `yarn build`, native `v2-mapping-catalog`.
- [x] T038 [US4] Проверить browse/copy/cancel/replace/Discard/Save в `tests/e2e/board/v2-mapping-catalog.mjs`; proof: native suite в отдельных fresh workdirs EN/1.15.1 и RU/1.12.7; evidence в checkpoint T057 ниже. Maintainer scenario review остаётся отдельной stopping point.

## Phase 8: US5 — Find/fold и bounded settings (P2)

**Independent test**: 1 MiB/depth10, keys+values, folded reveal, full copy;
100 mappings и соседние settings доступны.

- [x] T039 [P] [US5] Реализовать shared readonly CM6 JSON viewer в `src/settings/inspection/JsonInspector.ts`, сохранить синтаксическую подсветку JSON (ключи, строки, числа, boolean/null) в обеих темах вместе с native scoped Find/fold/reveal/full copy; proof: `yarn test tests/__tests__/settings/jsonInspector.test.ts --maxWorkers=2`, `yarn build`.
- [x] T040 [US5] Интегрировать viewer в `src/settings/components/FetchIssueComponent.ts` и editor, заменить highlight-only после caller check без потери синтаксической подсветки; proof: `yarn test tests/__tests__/kanban/sourceLayout.test.ts tests/__tests__/kanban/styleIsolation.test.ts --maxWorkers=2`.
- [x] T041 [US5] Bounded inventory R6 реализован в existing style owners; desktop принят в T061. Proof: owner unit/build и native report/rule/layout scale checkpoints T061. Physical phone остаётся T064.
- [x] T042 [US5] Desktop 1 MiB JSON + 100 mappings, search/copy/folds/keyboard/scroll и лично просмотренная theme/locale matrix проверены и приняты в T058/T061. Proof: `tmp/005-t061-layout-final-{en,ru}/e2e-report.json`; physical phone остаётся T064.

## Phase 9: US6 — Timekeep warning / new timer (P2)

**Independent test**: reversed completed исключён из суммы; warning,
Start→Stop доступны; старая история неизменна.

- [x] T043 [US6] Добавить tolerant analysis отдельно от strict validTimerData в `src/kanban/integrations/timekeepFormat.ts`, сохранить note-copy validator; proof: `yarn test tests/__tests__/kanban/timekeepFormat.test.ts tests/__tests__/kanban/noteActionsV2.test.ts --maxWorkers=2`.
- [x] T044 [US6] Подключить warning/count/nonblocking toggle в `src/kanban/integrations/timekeep.ts`, tooltip/focus/touch explanation в `src/styles/kanban/timekeep.css` и locale YAML; proof: `yarn test tests/__tests__/kanban/timekeepCards.test.ts --maxWorkers=2`, `yarn build`.
- [x] T045 [US6] Проверить reversed/nested/multiple trackers/history/concurrent edit/future active cases в `tests/__tests__/kanban/timekeepFormat.test.ts`; proof: `yarn test tests/__tests__/kanban/timekeepFormat.test.ts tests/__tests__/kanban/timekeepCards.test.ts --maxWorkers=2`.
- [x] T046 [US6] Выполнить native warning→Start→Stop→reopen, fresh visual matrix/no-other-block-writes через `proveHistoryWarning`/`inspectHistoryWarning` в `tests/e2e/board/v2-timekeep-proof.mjs`, вызываемые карточным suite; proof: `E2E_WORKDIR="$PWD/tmp/005-timekeep-run1" bash tests/e2e/run-isolated.sh --suite v2-timekeep-card`. Standalone proof сохраняет third-party interop; touch — эмуляция, не physical mobile.

## Phase 10: Polish / acceptance

- [x] T047 Current guides/README/project skills/style-owner guidance обновлены; actual fictional screenshots заменены, limits раскрыты. Clean locales и diff-check pass; image inventory в `release-execution.md`.
- [x] T048 FR-001–027/SC-001–009 reconciled в `acceptance.md`, с human timing exception/Android clipboard limit и exact-target policy. Minimum/other hosts явно unverified; actual delivery 1.10.0 not-run, не fixture success.
- [x] T049 Local pre-release gate **1.10.0** пройден: clean frozen install/build/types, 1551 unit, 50 Node contracts, lint/locales/audit/scanner, native EN/RU 116+116, additional matrix 10/10; hashes/visual/privacy evidence в `acceptance.md`. Это не publication/store delivery или универсальная platform acceptance. T030 требует отдельного consent.

## Dependencies / parallel examples

```text
T001 → T002 → T003 → T004/T005 → T006 → T007–T012 → T013 STOP/approval
T013 + implementation consent → T014 → T015
T013 + implementation consent → T019 → T016 (adoption gate)
T014 + T015 + T016 + T019 → T017 (first scenario review)
T017 → T018 → T020 → T021 → T022
T017 + implementation consent → US7(T023–T029), US3(T031–T035), US5(T039–T042), US6(T043–T046)
US2 → US4(T036–T038)
все US1–US7 implementation/checks кроме T030 → T047 → T048 → T049 (pre-release)
T029 + T049 + отдельная publish authority → T030 (publication/delivery)
```

Stories сгруппированы по priority, а не по строгому порядку ID.
T019 исполняется перед T016/T017; T030 — последней, после T049.
После T017 показать первый production сценарий сопровождающему до расширения
остальных stories, если эта review point не отменена явно.
Публикация охватывает все US1–US7; меньший release scope требует отдельного
решения, не выводится из расположения Phase 5.
T009 без minimum/mobile proof остаётся partially verified; desktop prototype
можно показать без ложного полного G1 pass. Production backlog provisional:
после T013 уточнить filenames/разбиение до T014, сохраняя approved scope.
T013 — approval UI, не автоматическое принятие guest engine: T016 отдельно
требует закрытого G1/adoption proof либо согласованной явной unsupported-target
policy; незакрытые security/helper/memory проверки из prototype evidence не пропускать.

- US1: guest test execution и чтение fixture hashes независимы после build;
  один writer для probe/UI.
- US2: draft tests и ownership tests исполняются независимо; modal edits
  T021/T037 последовательны.
- US7: T023 и T024 — disjoint owners; root manifest/lock не менять параллельно.
- US3: note-reader tests и guest helper parity runs независимы после build.
- US4/US5: T036 и T039 — disjoint owners после prerequisites; интеграции
  одного modal/FetchIssue делать последовательно.
- US6: pure format tests и визуальная проверка cards независимы после T044;
  shared format edits — один writer.

## MVP / stopping point

Прототип согласован на T013 2026-12-08; задачи зафиксированы.
JSON-подсветка, отсутствующая в прототипе, обязательна в T039/T040/T042.
T014/T015/T019 выполнены в незавершённом draft-only slice.
T009 остаётся partial, T016 — pre-adoption evidence/review, T017 real Test/
timing/privacy acceptance ещё не выполнена. Следующий шаг — решение по
`specs/005-mapping-authoring/preview-adoption.md`, затем T016 → T017 и review
первого полного сценария. Старый Test UI сохранён до parity; рабочие vaults,
CI и releases не изменены.

## Phase 11: Convergence

Assessment текущего кода по `spec.md`, `plan.md`, T001–T049; без сравнения
веток/истории. Проверены 27 FR, 9 SC, 32 acceptance scenarios, 10 edge cases и
15 buildable решений плана. Конституция — незаполненный шаблон, checks skipped.
Сопровождающий **принял текущий production-сценарий**, включая Tab chaining и
Discard corrections, сообщением «Всё, замечательно, теперь принимаю».
Эта приёмка не означает выполнения отсутствующих US3–US7 или численных замеров,
которых сопровождающий не предоставлял.

Это delta-очередь для завершения исходных задач, а не второй набор реализаций:
продолжать указанные owners и проверки T001–T049, не создавать параллельные
store/editor/transport/CI. Реализованные sample controller, pure normalization,
QuickJS Worker, record Save/delete/snapshot guards, Tab chaining и native-title
confirmations сохраняются. Общий Apply, обязательный Test и autosave не возвращать.
Task IDs сохранены; статусы ниже reconciled по evidence, исходные findings —
исторические причины задач, не описание текущего отсутствующего кода.

Severity относится к полному scope 005; CRITICAL release gaps не означают
неработоспособность принятого редактора. Исходные T030/push/publication остаются
условными и требуют отдельного consent; этот проход ничего не публикует и не
разрешает реализацию автоматически.

- [x] T050 **CRITICAL / F01** Scanner adapter/full-coverage fail-closed gate и оба CI workflow реализованы; T024/T025/T028 и checkpoint «T050/T024/T028» ниже содержат evidence. Final root scanner: 200/200 TS/JS + 22/22 CSS, 0 Error/1206 warnings/0 inconclusive. Remote CI не выполнялся. Per FR-025 (**closed locally**).

- [x] T051 **CRITICAL / F02** Verifier реализован, latest contracts 30/30, оба workflow включают тесты. Typed pending/rejected/check-error/blocked/confirmed, deadline/rate/history/native hashes; operator acquisition limitations: `docs/testing/release-delivery.md`. Actual delivery 1.10.0 не запускалась; read-only 1.9.0 observation blocked/not-listed, не rejection. T030 остаётся условным (**implementation closed; delivery not confirmed**).

- [x] T052 **HIGH / F03** Lookbehind устранён без изменения LF/CRLF/fence/markers/copy guards; owner regression, build и checkpoint T052 ниже. Это синтаксическая коррекция, не автоматическая acceptance iOS/minimum host (**closed**).

- [x] T053 **HIGH / F04** Завершить T026/T027 по фактическому scanner inventory после T050: исправить все Error, разобрать W01–W21 из исходного release registry с file/rule evidence и fixed либо явно принятым reason/risk; сохранить в `specs/005-mapping-authoring/release-review.md`. Приоритетно проверить `src/automation/automationStore.ts`, `src/file_operations/getIssue.ts` (фиксированная `.obsidian`), `src/localization/translator.ts` (localStorage language), popout/global timers, async callbacks, settings-search/platform compatibility. Не превращать предупреждения в безусловный массовый рефакторинг и не удалять trusted JS ради green. Evidence: исходный gap закрыт; fixes/native/scanner evidence и maintainer risk acceptance 2026-12-10 в release-review. Proof: полный scanner coverage и повторные affected owner/native checks. Per FR-023–024, SC-008, US7/AC1, T026–T027 (**closed**).

- [x] T054 **HIGH / F05** Read-only snapshot/context реализован и проверен в `noteInputs.ts`/`MappingTestInputs.ts`. Final To Jira берёт frontmatter по имени текущего поля, без отдельного body selector (уточнённый sync contract). Evidence: части 1/2 ниже, T031/T032/T034 и authoring privacy/context-race tests (**closed**).

- [x] T055 **HIGH / F06** Visible editable shared `data_source` подключён к обоим guest-контрактам, validation/completion/invalidation сохранены. Evidence: часть 2 ниже, `mappingInputs.test.ts`, production authoring tests; host evaluation не добавлен (**closed**).

- [x] T056 **HIGH / F07** Independent automatic temporary tests реализованы в существующем isolated flow, add/remove/reset не сохраняют settings. Evidence: T056 checkpoint ниже и T033–T035; legacy Test удалён после parity/T063 (**closed**).

- [x] T057 **HIGH / F08** Добавить отдельный readonly authored builtin catalog и selective copy/rename/confirmed replacement, продолжая T036–T038 через `src/default/obsidianJiraFieldsMapping.ts`, `src/settings/mappings/builtinCatalog.ts` и существующий selected-record modal. Browse/copy/cancel не сохраняют и не мутируют original/neighbours; замена становится действующей только по отдельному Save, без возврата whole-list Apply/Load Defaults replacement. Evidence: реализация и инженерные проверки выполнены; сопровождающий проверил dev и принял текущий сценарий без дополнительных правок 2026-12-10. Proof: provenance/immutability/collision unit tests и native browse→copy→Discard/Save/readback/no-write checks. Per FR-014–015, US4/AC1–3, plan: builtin provenance/copy (**accepted**).

- [x] T058 **HIGH / F09** Реализовать и интегрировать shared readonly JSON inspector, завершив T039/T040 и JSON-часть T042 в `src/settings/inspection/JsonInspector.ts`, `FetchIssueComponent.ts` и authoring: host CM6 JSON syntax colors, scoped Ctrl/Cmd+F и видимая Find-команда, key/value next/previous/no-match, fold/unfold, reveal найденной скрытой ветки, full-copy независимо от поиска/folds. Evidence: инженерные checkpoints ниже; сопровождающий подтвердил JSON-пункт после dev review финальных icon/expanded-view refinements. Proof: actual 1 MiB/depth-10 fixture, полнота/control matches/copy equality, ≤1 s search и native EN/RU light/dark normal/narrow screenshots. Per FR-016–017, SC-004, US5/AC1–2,4–6, plan: shared CM6 inspector (**accepted**). 100 mappings/full settings inventory остаются T061/остатком T042.

- [x] T059 **HIGH / F10** Завершить T043–T046: отделить tolerant card analysis от строгого `validTimerData` в `src/kanban/integrations/timekeepFormat.ts`, подключить warning/excluded count/incomplete total и доступное hover/focus/touch explanation в `timekeep.ts`, existing CSS/locales; разрешить Start→Stop при reverse completed intervals, не менять старую историю и не ослаблять malformed/conflict/future-active/uncertain/note-copy guards. Evidence: T043–T046 проверены, tooltip-only refinement установлен в dev; сопровождающий подтвердил «Теперь Timekeep принимаю». Proof: format/cards/copy regressions и native warning→Start→Stop→reopen с exact preservation всех старых entries. Per FR-021–022, SC-007, US6/AC1–4, plan: tolerant-vs-strict Timekeep (**accepted**).

- [x] T060 **HIGH / F13** Desktop production acceptance проверена без изменения working Save: `tests/e2e/board/v2-mapping-drafts.mjs` покрывает mapping/ownership conflicts до и внутри serialized callback, dirty Escape/backdrop и forced unload с queued Save/late sample/real guest result. Форма и внешние данные сохранены; поздняя публикация запрещена. Unit 1541/1541, native EN/RU 12/12 каждый; evidence/checkpoint ниже. Physical mobile-back явно unverified (T022/T064); **accepted** сопровождающим («Замечательно, согласую»). Per FR-005–007,010, US2/AC1–6, T018/T020/T022.

- [x] T061 **MEDIUM / F11** Desktop bounded-settings inventory и scale реализованы/проверены: принятые Timekeep/Folder refresh/chevron, global layout 8 рядов/24 поля, native board-modal scroll, 100 mappings, 1 MiB JSON. Финальная layout-сборка установлена в dev; сопровождающий подтвердил «всё как надо, согласую». Physical phone остаётся отдельным обязательным pre-publication gate T064. Proof/checkpoint ниже. Per FR-018–019, SC-005–006, US5/AC3, T041–T042 (**accepted desktop**).

- [x] T062 **MEDIUM / F12** Source-aware partial-index advisory реализован в existing index/modal/locales без нового CSS/runner. Ручной путь доступен; hint не запускает guest/fetch, Tab и 100-visible cap сохранены. Unit **1549/1549**, native **9/9 EN + 9/9 RU**, existing authoring **76/76**; screenshot/identity checkpoint ниже. Установлено в dev; сопровождающий подтвердил «Принимаю». Per plan → `data-model.md`: CompletionCandidate partial disclosure, FR-003–004 (**accepted**).

- [x] T063 **MEDIUM / F14** Сопровождающий подтвердил superseded disposition старых reset/defaults/validation controls («T063 — да, подтверждаю»). Принятый per-record Save/Discard/Continue/delete и selective builtin copy T057 заменяют старый whole-list flow; общий Apply/Reset/Load Defaults и переключатель validation не возвращаются. Неиспользуемый persisted `enableFieldValidation` сохраняется для совместимости без runtime-семантики; no migration/init-save/autosave. Это решение по контракту, не изменение кода; existing T057/T060 acceptance сохраняется. Per T021, FR-006–008 (**accepted disposition**).

- [x] T064 **MEDIUM / F15** Technical measurements, accepted human timing disposition, final Android engineering/cold startup and clean **1.10.0** local candidate reconciled in `acceptance.md`/`phone-final.md`. Minimum 1.10.1/other targets remain explicitly unverified/unavailable under the accepted exact-target policy; Android large clipboard limit remains, no export added. T049 local gates pass; actual delivery stays conditional T030 (**closed locally with disclosed limits**, not universal platform/store pass).

- [x] T065 **LOW / F16** README/EN/RU guides/project skills и public screenshots актуализированы; spec/plan/data-model/quickstart/adoption/acceptance/task statuses reconciled with per-record Save/automatic preview, accepted note-input refinement and human timing exception. Historical checkpoints marked historical, task IDs retained; current owners/limits/tests documented. T047/T048 evidence above (**closed**).

Execution routing: T052 до проверок затронутого iOS; T050 до полного T053/CI
gate; T054/T055 до полной T056 parity; T058/T061 до scale acceptance;
T063 разрешает только оставшиеся неясности controls, не блокирует уже принятую
реализацию Save. T060 расширяет existing owner tests, не создаёт новый coordinator.
T065 может начать reconciliation принятого slice сразу и повторяется для реально
добавленных возможностей. T064 final gate выполняется после всех затронутых
implementation/docs tasks; original T030 — только после него и отдельного release
consent. Следующая команда для выполнения оставшегося scope: `/speckit-implement`.

### Active implementation slice — preview inputs (T054/T055; T031/T032/T034)

Сопровождающий разрешил implement оставшегося scope и разбиение на части.
Ближайшая reviewable delivery: выбранная note/template → отдельно обозначенное
frontmatter/body field → только selected value в To Jira guest → результат;
видимый JSON data_source для From Jira. Native read-only/hash/privacy/lifecycle
evidence и maintainer review до расширения temporary tests/catalog/inspector.
Release tasks остаются обязательными для полного 005, но не prerequisite
Linux preview-input сценария; E01 исправляется до затронутых iOS проверок.

Reuse decision: `TemplateSuggest` — существующий file picker (добавить opt-out
диагностик selection только для private preview), `yaml` + `parseFileContent`
из `sectionTools.ts` — one-text parser, без logging helper
`extractAllJiraSyncValuesFromContent`. `mappingCompletionIndex` — безопасные
paths/types/segments для field selector и value completion, не второй evaluator.
Новый distinct owner `noteInputs.ts` — bounded parser/read snapshot/generation;
`MappingTestInputs.ts` — ephemeral native controls, composed в существующий
modal/Component lifecycle. `preparePreviewRun`/Worker/record Save остаются владельцами
execution/persistence. UI расширяет existing details/native Setting/scroll region,
не неподвижный giant form. Project ignores уже покрывают Node/build/tmp/private
config; npm publication/Docker/Terraform/Helm в этом slice отсутствуют.

Status 2026-12-09 — часть 1 реализована, ожидает maintainer review:

- `src/settings/mappings/noteInputs.ts` — bounded read-only snapshot (frontmatter/body,
  stamps, generation, invalidation на modify/rename/delete), без writers/logging.
- `src/settings/mappings/MappingTestInputs.ts` — ephemeral native controls: видимый
  JSON `data_source` (default `{}`), note/template picker через `TemplateSuggest`
  (selection diagnostics отключены), field selector `frontmatter.*`/`body.*`,
  видимые источник/значение/stamp и статус; ошибка JSON не запускает guest.
- `src/settings/mappings/MappingAuthoringModal.ts` — `data_source` и note-значение
  подключены к `preparePreviewRun`/`preview()`, completion объединяет `issue` и
  `data_source`, контролы живут в существующей scroll-области, ручной JSON
  отключается при выбранном поле заметки и возвращается при очистке.
- `src/settings/mappings/completions.ts` — `mergeMappingCompletionIndexes`.
- Локали EN/RU, стили `mapping-editor.css`: identity-поля — строка над двумя
  колонками внутри scroll-области, входные данные — свёрнутые спойлеры в своей
  колонке, в narrow всё в одну колонку.
- Evidence: `yarn build` (types+esbuild), `yarn vitest tests/__tests__/settings`
  54/54, `tests/__tests__/settings/mappingInputs.test.ts`, native
  `E2E_WORKDIR=tmp/005-layout-run4 bash tests/e2e/run-isolated.sh --suite
  v2-mapping-authoring` — 78/78: read-only hash, privacy-sentinel (включая
  невыбранную decoy-заметку), а также новые проверки «identity-поля скроллятся
  внутри body, а не в фиксированной шапке» и «у каждого направления входные
  данные лежат в свёрнутом спойлере» прошли; `--suite v2-diagnostics` — 7/7,
  включая геометрию тулбара доски (кнопки = высота и центр строки поиска);
  screenshot `tmp/005-layout-run4/mapping-review-inputs.png`; полный `yarn test`
  1479/1479, `yarn lint` 0 errors.
- Dev vault: артефакты установлены в `/home/JRCD/apps/obsidian/dev` (Obsidian был
  закрыт; его собственная сессия 17:00 переписала `data.json`, файл сохранён);
  backup `~/.cache/obsidian-jira-sync/005-layout-20261209T173705`;
  `main.js` sha256 `6f67653b2e542f6301924a7599f266a9de687e936600a9cb506507c1c71ea571`,
  `styles.css` sha256 `5dadaad0ca9c077613f0a5471500aed5a2033ca9bb6198f05930809fe0741c98`.
- Открыто до review: закрытие T054/T055 в задачах не выполнено сознательно;
  T031/T032/T034 formal status меняется после подтверждения сопровождающего,
  затем часть 2 — temporary tests (T056).

Status 2026-12-09 — часть 2 (входы по обе стороны) реализована, ожидает maintainer review:

- From Jira: `Issue source` (Jira-задача либо вставленный JSON задачи, без вызова Jira),
  `Extra values (JSON)` переехали в спойлер `Issue inputs`; JSON проверяется на
  размер/тип, `sourceRevision` руководства неотрицателен (1e6 + редакция).
- To Jira: `Value source` (`JSON value` | `Field from a note`), значение заметки
  берётся по имени `Field name in Obsidian` из frontmatter — проверено по коду:
  `localToJiraFields` вызывается только с frontmatter заметки, а секции тела —
  результаты From Jira (`projectSyncedSections`), поэтому выбора «frontmatter/body/
  default» в реальном sync не существует и `Look in` удалён (body-only поле
  докладывается как отсутствующее). Отдельный `Note field` удалён.
- `data_source` стал общим входом: `prepare.ts` передаёт его в оба guest-контракта,
  `MappingTestInputs` отдаёт одно и то же значение From/To Jira, completion
  объединяет `issue`/`value` с `data_source` в обоих направлениях.
- Оба редактора показывают сигнатуру доступных параметров в placeholder;
  `Suggestions from the loaded issue…` перенесён внутрь спойлера From Jira.
- Evidence: `tmp/005-inputs2-run14` (native `--suite v2-mapping-authoring`, 82/82),
  `tmp/005-inputs2-vitest3.log` полный `yarn test` 1481/1481 (121 файл),
  `yarn lint` 0 errors, `yarn build` exit 0; узкий/широкий layout проверен по
  `mapping-review-json-en-light-{normal,narrow}.png`.
- Ключевой регресс: `data_source.version` в To Jira (`'data_source' is not defined`
  из отчёта сопровождающего) закрыт guest/`prepare`/runtime tests
  (`mappingInputs.test.ts`, `localToJiraFields`).
- Dev vault: установлен `main.js` sha256 `d491689388cc9b967c35f225216e0914429792d3548b8441b2dcc0cfe19de3ac`
  (`styles.css` без изменений `5dadaad0…`), `data.json` (18:00, 78770 B) сохранён;
  backup `~/.cache/obsidian-jira-sync/005-inputs3-20261209T194958`. `r-vision`
  не обновлялся до review.

Status 2026-12-09 — T052 (lookbehind) закрыт:

- `src/file_operations/kanbanNoteActions.ts` больше не использует
  `body.split(/(?<=\n)/)`; строки режутся `match(/[^\n]*\n|[^\n]+$/g)`, поэтому LF/CRLF
  и отсутствие финального перевода строки сохраняются, а fenced-блоки, маркеры и
  exact-copy guards не ослаблены. В `src/**/*.ts` и в собранном `main.js`
  конструкций lookbehind нет.
- Evidence: `noteActionsV2.test.ts` 19/19 (новые кейсы CRLF/без финального `\n`
  и проверка отсутствия lookbehind), полный `yarn test` 1483/1483 (121 файл),
  `yarn lint` 0 errors, `yarn build` exit 0. iOS/минимальный target вживую не
  проверялся — снят только синтаксический блокер; T064 остаётся gate.
- Dev vault: `main.js` sha256 `074cf6066a38f471e6b5f8040734ef688edda4e09ff69dfca7321fbcd0b06f3e`,
  backup `~/.cache/obsidian-jira-sync/005-t052-20261209T200416`; `data.json` не изменялся.

Status 2026-12-09 — T056 (временные проверки) реализован в новом flow:

- Новый owner `src/settings/mappings/temporaryTests.ts`: в каждом направлении спойлер
  `Temporary tests` с независимыми строками (свой CM6 редактор, `MappingPreviewClient`,
  revision/token, результат и ошибка), `Add test`/`Reset tests`/удаление строки,
  автоматический запуск после 450 мс; добавление/удаление не сохраняет настройки.
- Входы резолвит сам модал через общий `directionInputs()` (используется и основным
  preview), поэтому временные проверки видят ту же задачу/значение/`data_source`,
  включая JSON-задачу и note-режим, и не дублируют исполнение в host.
- Изменения входа/сэмпла/заметки перезапускают строки (`queue()` → `tests.refresh()`),
  устаревшие ответы отбрасываются по собственным token.
- Evidence: native `tmp/005-t056-run7` — 85/85 (новые проверки: независимые результаты
  двух From-строк и To-строки, удаление одной не трогает соседнюю и основной preview,
  reset чистит только своё направление, `fieldMappings` не изменился); `run6` дал
  84/85 только из-за 200 ms тайминга completion под нагрузкой, повтор `run7` зелёный.
  Полный `yarn test` 1483/1483, `yarn lint` 0 errors, `yarn build` exit 0.
- Legacy `TestFieldMappingsComponent` пока оставлен: parity задокументирован, удаление —
  отдельным шагом после review.
- Dev vault: `main.js` `2253967e147703de23a053d4360e6f69ff2a31d4337724dfd44fde6bcc48a058`,
  `styles.css` `e85089235c459e470ec8bea386c8badb3ed0218c5ec8cb4eb45478a274529d70`,
  backup `~/.cache/obsidian-jira-sync/005-t056-20261209T201531`; `data.json` 18:00 (78770 B)
  сохранён.

Status 2026-12-09 — T050/T024/T028 (обязательный scanner preflight) реализованы:

- `tools/obsidian-review/` — tools-only pinned адаптер: ESLint 9.37.0,
  eslint-plugin-obsidianmd 0.4.1, typescript-eslint 8.61.1, Stylelint 17.6.0,
  stylelint-no-unsupported-browser-features 8.1.1, committed `yarn.lock`,
  Yarn 4.10.0 release и `.yarnrc.yml` только для этого каталога (корень остаётся
  Yarn 1.22.22); конфиги — снимок `obsidian-workflows@8167cae`, включая их
  ignore/rules/severity downgrades, без ослабления.
- `scripts/scanner-preflight.mjs` + `yarn scanner:preflight`: полный обход
  кандидатов (197 TS/JS, 22 CSS), исходная severity сохраняется, блокируют Error,
  fatal/inconclusive, malformed/empty output, частичный coverage, tool failure и
  nonzero exit без findings. ESLint идёт батчами по 25 файлов: type-aware
  projectService на этом TypeScript превышает heap одним процессом.
- Оба workflow (`check.yml`, `release.yml`) ставят `yarn scanner:tools` и запускают
  `yarn scanner:preflight` до сборки, отчёт `tmp/obsidian-scanner-report.json`
  грузится артефактом (`if: always()`); второго publisher/build не добавлено.
- По результатам сканера исправлены все 19 Error (16 static-style assignments →
  hidden/CSS-классы, 2 directive descriptions, 1 adapter ambiguity
  `allowDefaultProject`); инвентарь и приоритеты W — в
  `specs/005-mapping-authoring/release-review.md` (T025/T053).
- Evidence: `node --test tests/e2e/scanner-preflight.test.mjs` 9/9;
  `yarn scanner:preflight` exit 0 — 0 Error / 1380 warning / 0 inconclusive;
  `yarn test --maxWorkers=2` 1483/1483 (121 файл); `yarn lint` 0 errors;
  `npx tsc -noEmit -skipLibCheck` чисто; `yarn build` exit 0; native
  `v2-diagnostics` 7/7 и `v2-mapping-authoring` 85/85 после CSS/DOM правок.
- Dev vault: `main.js` `2ce63879a1eec6e69e0325974901a9f39134efc8b1b7dfc9d2ab2ad94d95183e`,
  `styles.css` `a0b5008f81356d3195f01bf965bb6d319b833041bd756dacf1712d5624b0ac71`,
  backup `~/.cache/obsidian-jira-sync/t050-20261209T204623`; `data.json` (18:00,
  78770 B) сохранён; `r-vision` не обновлялся.

### Checkpoint 2026-12-10 — review corrections перед T053

По запросу сопровождающего выполнено review и исправлены R1–R6:
`specs/005-mapping-authoring/code-review.md` содержит owners, причины,
regressions, exact candidate inventory и limitations. Reuse: текущие callbacks
inputs и lifecycle modal/temporary rows, без второго store/framework; scanner
evaluator расширен validation, rules/severity сохранены.

- Clean Git export: 111 delta paths, пользовательский
  `specs/001-kanban-board/spec.md` исключён и сохранён. Истинный index пуст.
- Полный suite 1495/1495, Node contracts 14/14, build/lint/locales/audit pass;
  scanner 197/197 + 22/22, 0 Error/0 inconclusive, 1276 warnings.
- Actual native 1.15.1 и 1.12.7: 89/89 каждый;
  `tmp/005-review-final-native115/`, `tmp/005-review-final-native112/`.
  Дополнительный visual run: `tmp/005-review-final-visual115/`, 89/89.
  Screenshots affected normal/narrow EN/RU light/dark и temporary success/invalid
  лично просмотрены. Runtime bytes clean/root/native совпадают.
- Dev/r-vision не обновлялись. Commit/push/tag/publication/live Jira не выполнялись.
- Следующая feature задача T053; этот пакет не закрывает остальные backlog gates.
  Перед реальным commit нужен отдельный version decision: existing
  `check-version.js` на alternate index отклоняет TS delta без manifest bump.

### Checkpoint 2026-12-10 — T053 priority corrections / risk review

- Исправлены live `Vault.configDir` guards, public host language, owner-window
  timers/frames (включая adoption Bases DOM в popout), async callback rejection,
  TFile narrowing и fail-closed version gate. Reuse/owners и W01–W21 dispositions:
  `specs/005-mapping-authoring/release-review.md`; affected project references
  актуализированы. Trusted JS/QuickJS isolation/per-record Save не менялись.
- Evidence: unit **1507/1507**, Node contracts **18/18**, build/types/lint/locales/
  audit/diff-check pass; scanner **197/197 + 22/22, 0 Error, 1216 warnings,
  0 inconclusive**. Native EN/1.15.1 **80/80**, RU/1.12.7 **76/76**, folder
  keyboard/1.12.7 **5/5**, final popout/preset Notice **4/4**.
  Final artifact hashes, paths and personally inspected screenshots — в review.
- **T053 остаётся открытой**: proposed retain не означает принятое сопровождением
  исключение. Следующее действие — review остаточных W-рисков, отдельно W17:
  совместимый manual settings UI без modern settings-search либо отдельная
  compatible migration. До решения не переходить к другим feature tasks.
- Уточнение 2026-12-10: сопровождающий принял W17 — сохранить совместимый
  manual settings UI, миграцию settings-search отложить. Остальные остаточные
  риски этим сообщением не приняты; T053 остаётся на review.
- Последующее решение 2026-12-10 supersedes предыдущий review-stop:
  сопровождающий явно принял остальные описанные риски и bounded follow-up.
  **T053 и исходные T026/T027 закрыты по evidence и этому consent.** W17 не требует
  feature code: совместимость сохранена, миграция отложена. Оставшийся release
  scope и проверенные пробелы — в
  `specs/005-mapping-authoring/release-review.md#remaining-work-before-release--assessed-2026-12-10`.
  Выполнена только оценка остатка; публикация/commit/version bump не выполнялись.

### Active slice — T057 builtin catalog

Сопровождающий разрешил начать каталог mappings. Первый reviewable сценарий:
inventory → read-only builtin → copy с новым именем либо подтверждённая замена →
существующий record editor → Discard или explicit Save/readback.
Без whole-list Apply/Load Defaults и без новых writers.

Reuse decision: `FieldMappingsComponent.ts` владеет entry/lifecycle;
`inspectorLayout.ts`, native `Setting`, `ConfirmModal` и `mapping-editor.css` —
каталог/подтверждения/scroll. `MappingAuthoringModal.ts` получает отдельный seed
draft и captured replacement target; `saveMappingRecord` и ownership coordinator
остаются единственным commit path с snapshot guards. Новый focused owner
`builtinCatalog.ts` хранит read-only authored records; существующий
`scripts/builtin-mapping-provenance.mjs` извлекает выражения из TS до минификации
(со снятием только TS-аннотаций), без Function.toString минифицированных helpers,
без ручной копии списка и без исполнения выражений при browsing/copy.
Сначала этот полный сценарий, native EN/RU normal/narrow light/dark evidence,
затем review; другие release features сейчас не реализуются.

### Checkpoint 2026-12-10 — T057 scenario ready for review

- Реализован inventory/editor → readonly каталог всех 19 authored mappings →
  копия с новым именем либо подтверждённая замена → existing editor →
  Discard/explicit Save/readback. При копировании материализуется исходный
  эффективный Jira tag: переименование Obsidian field не меняет Jira target.
- Frozen catalog не связан с custom settings. Build extractor снимает TS-аннотации,
  но сохраняет читаемые JS/helper names и optional/nullish syntax (без compiler
  temporaries). Builtin/runtime/helper fingerprint owner не переписывался.
  Node contract проверяет minified/non-minified strings, syntax и fixed
  builtin outputs обоих направлений/API2/API3.
- Snapshot захватывается до replacement confirmation. Изменения настроек во время
  подтверждения блокируют Save, редактор остаётся открытым. Просмотр/Escape
  сохраняют dirty draft; импорт в него отдельно подтверждает Discard.
- Full unit: **1512/1512**, 124 файла, `tmp/005-t057-unit-final.log`;
  Node contracts **19/19**, `tmp/005-t057-contracts-final3.log`;
  build/types `tmp/005-t057-build-final2.log`, lint 0 errors / 118 advisory warnings
  `tmp/005-t057-lint-final3.log`, locales/audit pass. Scanner
  **199/199 TS/JS + 22/22 CSS, 0 Error / 1216 warnings / 0 inconclusive**,
  `tmp/005-t057-scanner-final.log`; новых категорий/увеличения warnings нет.
- Final catalog EN/actual 1.15.1 и RU/actual 1.12.7: **41/41 каждый**,
  `tmp/005-t057-review-catalog-en115/e2e-report.json`,
  `tmp/005-t057-review-catalog-ru112/e2e-report.json`.
  Native проверяет readonly обе стороны всех entries, browser no-write/no-Jira,
  collision cancel/confirm, Discard, exact sources/aliases/neighbours после Save,
  dirty-editor import cancel/confirm, external conflict и keyboard PageDown.
- Existing authoring regression отдельно: **76/76**,
  `tmp/005-t057-final-authoring-en115/e2e-report.json`. Это payload перед
  последним build-only изменением каталога (снятие downleveling у source strings);
  affected catalog/Node checks повторены на финальном payload, shared editor
  code после этого не менялся. Не объявлять старые runtime hashes эквивалентными.
- Лично просмотрены final catalog EN/RU × light/dark × 1440/390 screenshots,
  RU replacement/seed editor и long-source keyboard scroll в двух review
  directories. Контролы/кнопки доступны, источники переносятся и скроллятся;
  cropped top long-source кадра — положение PageDown, не утрата исходника.
  Дополнительные visual runs `tmp/005-t057-visual-en115/` и
  `tmp/005-t057-visual-ru112/` — 41/41 каждый, тот же exact payload;
  лично просмотрены новые `catalog-dirty-import-{en,ru}-narrow.png`:
  длинный RU текст/кнопки помещаются, Continue остаётся доступным,
  overlay расположен над исходным draft editor.
  Minimum host/physical mobile не проверены и не объявляются проверенными.
- Root и оба final catalog vault payload byte-identical:
  `main.js` SHA-256 `8c383da8fdeb97fd9bc73439f7fe81c5c7510a152826a0b9c2cfff3c652ae441`,
  `manifest.json` `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
  `styles.css` `c6550883986fcac257636538816567d7c148a62c9073f6cdeea1533889566a1e`.
- Failed combined run `tmp/005-t057-native-en2/` не считается pass: каталог
  сохранял fixture rows перед authoring, чей final guard требует пустой исходный
  список. Раздельные fresh workdirs прошли без ослабления assertion. Первые
  unit/scanner background attempts имели ошибочно короткий 20s timeout;
  полные повторные прогоны выше завершились успешно.
- Обновлены affected project skill, style catalog и EN/RU field-mapping guides.
  T036–T038 инженерно закрыты; **T057 ждёт review первого сценария**.
  Следующий feature slice T058/inspector не начат. Commit/push/version bump/
  publication/live Jira и working-vault update/restart не выполнялись.

### Dev handover 2026-12-10 — T057 maintainer review

По явному запросу сопровождающего обновлён существующий dev vault.
Obsidian был закрыт (process/Flatpak checks), `yarn check:vault-layout` pass.
Установлены только отличающиеся `.obsidian/plugins/jira-sync/main.js` и
`.obsidian/plugins/jira-sync/styles.css`; manifest уже совпадал.
Root, оба review и оба visual native payload совпадают с installed hashes
из T057 checkpoint выше. **307 остальных файлов**, включая plugin `data.json`,
сохранены byte-for-byte; заметки/настройки/другие плагины не менялись.

Private backup, before/after hashes и `deployment-report.json`:
`~/.cache/obsidian-jira-sync/dev-005-t057-20261210T100545Z/`.
App restart/live Jira/commit/publication не выполнялись; r-vision не обновлялся.
Далее сопровождающий открывает dev и проверяет каталог из inventory и редактора,
новое имя/подтверждённую замену, Discard/Save и сохранность dirty draft.
T057 human review остаётся pending до его ответа.

### Maintainer acceptance 2026-12-10 — T057

Сопровождающий проверил dev и принял текущий каталог без дополнительных правок:
«Посмотрел, в целом нормально, смысла править тут что-то не вижу, уже хорошо
сейчас как есть». T057 закрыта; предыдущая pending review point завершена.
Это приёмка текущего сценария, не подтверждение minimum/mobile targets,
численных gates остальных features или разрешение публикации.
Следующая согласованная по очереди задача — T058 (JSON inspector); в этом
сообщении новый implementation slice не начат.

### Active slice — T058 shared JSON inspector

Сопровождающий разрешил T058. Первый полный сценарий: существующий issue sample →
общий read-only inspector в Fetch issue и authoring → локальный literal Find →
next/previous, в том числе внутри fold → full copy независимо от fold/search.
Review этого сценария до следующей release feature; scale fixture 1 MiB/depth-10
является проверкой самого инспектора, не разрешением всей T061.

Reuse decision: prototype `ui.ts` уже проверил host CM6 JSON/fold/search и верхнюю
панель; production owner `src/settings/inspection/JsonInspector.ts` объединяет
этот flow с native `Setting`/`Notice`, текущим `MappingSampleController` и стилями
`json-preview.css`. Не создавать DOM tree, свой search engine или новый fetch.
Root недостаёт dev type dependencies `@codemirror/lang-json`/`@codemirror/search`;
использовать проверенные prototype versions, host state/view/language/search
остаются externals, JSON grammar как существующий JS language — bundled.
`@lezer/highlight` — host external для themed token classes. Старый
`renderIssueJson.ts`/highlight.js после zero-caller проверки заменяются этим owner.
Fetch hide/rerender и modal disposal уничтожают EditorView; source revisions
обновляют только данные инспектора, не settings/sample/draft.

Native scale discovery: для длинных JSON strings сохранён non-wrapping code
scroll (как прежний pre/code renderer), не prototype wrapping variant.
Wrapping на 1 MiB приводил к дорогому/неточному estimated scroll при переходе
к далёкому folded match. Используем native horizontal scroll и centered CM6
scrollToMatch; данные не обрезаются. Parent modal close отдельно отдаёт Escape
сфокусированному Find, не закрывая весь editor.

Keyboard integration уточнена native проверкой: DOM capture недостаточен против
раньше зарегистрированного host keymap. Используется публичный Obsidian Scope
только на время открытого Find с локальным фокусом; blur/close/disposal его
снимают. Next/Previous сохраняют input focus; native проверяет смену маркировки
конкретного key/value match после paint, а не нестабильные viewport coordinates.
На 1.12.7 экспериментальный полный подсчёт совпадений удваивал scan и нарушал
≤1s. Не требуемый scope total count убран: native Find сам возвращает found/
no-match, пустой query выделен отдельно. Порог ≤1s и поиск полного документа,
скрытых веток, key/value next/previous не ослаблены; собственного search engine нет.

### Checkpoint 2026-12-10 — T058 scenario ready for review

- Общий `JsonInspector.ts` подключён в Fetch issue и authoring. Readonly CM6 JSON:
  literal Find, key/value next/previous, empty/no-match/found, native branch gutter,
  nested Fold all/Unfold all, reveal hidden match, full-copy и bounded scroll.
  Навигация/fold — native extra controls с локализованными labels, Tab/Enter/Space;
  Escape использует ограниченный по фокусу Obsidian Scope.
- `renderIssueJson.ts`/highlight.js после zero-caller search удалены. Новые root
  dev dependencies — JSON grammar/search/highlight types; state/view/language/
  search/Lezer shared modules остаются host externals. Для единого CM view
  types закреплён уже используемый 6.41.1; второго CM singleton нет.
- Profiling выявил большой synchronous unfold/render на 1.12.7, а не необходимость
  своего search engine. Финальный код оставляет native literal StringQuery и
  создаёт native folds всех уровней, сохраняя посторонние ветки свёрнутыми.
  Временные regex-adapter/profiling hooks в финальном коде/тесте не оставлены.
- Full unit: **1523/1523**, 125 файлов, `tmp/005-t058-unit-final.log`;
  Node contracts **19/19**, `tmp/005-t058-contracts-final.log`;
  build/types `tmp/005-t058-build-final.log`, lint **0 errors / 118 advisory**
  `tmp/005-t058-lint-final.log`, locales/audit pass (306 packages, 0 vulnerabilities).
  Scanner: **199/199 TS/JS + 22/22 CSS, 0 Error / 1216 warnings / 0 inconclusive**,
  `tmp/005-t058-scanner-final.log`. Один новый site `prefer-create-el` у detached
  owner-document CM panel относится к ранее принятому W09; DOM owner проверен,
  suppression/ослабления rules нет.
- Final native EN/actual 1.15.1 и RU/actual 1.12.7: **22/22 каждый**,
  `tmp/005-t058-clipboard-en115/e2e-report.json`,
  `tmp/005-t058-clipboard-ru112/e2e-report.json`. Фактический JSON — **1,111,356 B**,
  depth-10 fixture. Fold-all → current match/frame: **116.4 ms / 104.9 ms**,
  см. `inspector-timing.json`. Это измеренный сценарий на этих Linux/
  Electron 39.8.3 targets, не универсальная latency/device гарантия.
- Native проверяет complete canonical JSON, key/value traversal, unrelated folds,
  individual gutter fold/unfold физическим mouse input, narrow selected-match
  visibility, scoped keyboard/Escape, no extra Jira requests и unchanged
  settings/notes/Bases. Copy идёт через **реальный Clipboard API** из изолированного
  Xvfb; payload отдельно прочитан через Electron clipboard и совпал полностью.
  Capture wrapper делегирует native write, не подменяет успешный platform result.
- Сценарий автора не сломан: **76/76**,
  `tmp/005-t058-regression-authoring115/e2e-report.json`, тот же payload.
  Лично просмотрены EN/RU normal/narrow light/dark, found/empty/no-match/folded
  screenshots из `tmp/005-t058-final2-{en115,ru112}/` и финальные clipboard-run
  кадры. Syntax/search различимы, длинные значения доступны horizontal scroll,
  source и внешний modal scroll разделены, Save/Close достижимы.
- Root и native payloads byte-identical:
  `main.js` SHA-256 `df535438aae32c76839529709c903cc5f37cf7f8ee6def9a32adbb9f83c0c5c7`,
  `manifest.json` `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
  `styles.css` `1d1828318fefa3666986f7f7db30c6dd0f616002c6d0b4bfe7d9865b33376904`.
- Старые failed attempts не считаются pass. Помимо исправленных UI/perf findings,
  harness исправлен для 1 MiB control-request limit (pretty JSON остаётся >1 MiB)
  и native virtualized gutter: видимый marker физически кликается после
  scroll/frames/hit-test, не выбирается hidden measuring spacer.
- Project skill/style catalog/EN-RU guides актуализированы; **T058 ждёт human
  review**. Minimum/mobile/macOS и полный 100-mapping/settings inventory не
  объявлены проверенными; последние остаются T061/остатком T042.
  Dev/r-vision не обновлялись; commit/push/tag/publication/live Jira/user-app restart
  не выполнялись. Следующий шаг — показать этот сценарий сопровождающему.

### Current checkpoint — Android preview installed / first scenario review

**Current checkpoint — final Android engineering pass complete.**
Human SC-001 review point: visible isolated `JiraSync-SC001-Test` launched from
`tmp/005-sc001-human-20261211/`, same final candidate, actual desktop
Obsidian 1.12.7/Electron 39.8.3/RU/dark. Synthetic sample loaded, From Jira blank.
Hardware/environment/preparation and personally inspected ready screenshot saved;
details in `acceptance.md`. Maintainer now explicitly accepts human clarity/speed:
approximately 30–60s for a familiar workflow, acceptable 4–5min for first-time
learning/nontrivial JS. This closes the human review point with an explicit timing
disposition, not fabricated evidence of three independent ≤180s runs. No further
human stopwatch runs are pending; exact technical timings remain separate.
See `specs/005-mapping-authoring/phone-final.md` for exact final hashes, reviewed
screenshots, scenario results and known Copy disposition. RU/EN portrait/landscape,
light/dark scale, local board layout, 100 disabled rules, native already-open
Timekeep, existing flat/nested Kanban and real cold startup are verified.
User performed Force stop/relaunch; process 21370 → 29045, 18 files and settings
byte-identical after launch. Final source unit **1551/1551**, build/types/lint/
scanner and affected desktop suites pass. No publication or working-vault update.

Phone is back in portrait/RU. Desktop human review is accepted as described above.
Next authorized release-readiness work, if resumed: T051/T065 then remaining
numerical/target/clean-candidate T064/T048/T049. Do not equate phone engineering
completion with minimum-host/iOS acceptance or release consent. Earlier checkpoint
below is retained as historical progression, not current pending-phone routing.

**Historical stop — landscape keyboard refinement accepted / final phone inventory.**
Final phone pass authorized; human SC-001 timing explicitly moved to PC.
Reuse decision: device CDP/ADB transport and vault guard from existing Android
scale/timekeep runners; rule setup/browse assertions from
`tests/e2e/board/v2-settings-inventory.mjs`, board menu/native modal from
`tests/e2e/board/v2-settings-layout-scale.mjs`, native Timekeep external-write
proof from `tests/e2e/board/v2-timekeep-proof.mjs`. Add only a device acceptance
adapter, not product UI or another persistence path. Prepare disabled rules only
in the disposable vault, then take the browsing baseline after preparation.
Final landscape screenshots found an actual UI gap beyond authoring: expanded
JSON Find hides the document behind toolbar/search; catalog and automation modal
content is a tiny strip. Extend the existing shared inspector short-mobile
header/footer rule (move it from mapping CSS, no duplicate style owner); reuse
JSON's current toolbar/search row with a short-window horizontal variant and
remove only the duplicate expanded toolbar title. Automation draft help belongs
inside its existing scroll list, not a fixed height-consuming block.
The final focus regression also reproduced late preview/JSON layout shifting
To Jira above the scroll viewport after its initial focus reveal. Extend that
same reveal with a lifecycle-owned ResizeObserver on the shared direction grid;
only the focused editor responds in a short mobile window. Keep the heading/
source visibility assertion strict rather than accepting a partially clipped line.
Maintainer confirmed «Замечательно, всё как надо» and requested recording the
result and assessing remaining phone work. This accepts the current one-column/
active-direction reveal/compact-header refinement, not the whole T064 gate.
Timekeep warning/Start/Stop and stacked mobile layout panels are physically
accepted. Scale tests run in RU portrait 360×792 and physical landscape 792×360,
both themes: 100 mappings/exact first+last source, 260-entry report and 24-field/
8-row global layout, controls and no-write readback pass. Personally inspected
screenshots exposed cramped mobile layout panels and landscape authoring despite
passing geometry; fixes and rejected first attempt are retained below.

Current installed test-vault candidate:
main `f04bde40ae0a167c3b79d3c05ae6344e6d0f7e5428bc1e0172a1e5ced15e8f8c`,
CSS `78738e2d4917000dd259462e7640da2d80616e9951af4a81d321aac8060160fc`.
Only the separate `JiraSync-Mobile-Acceptance-20261210` was updated, plugin unloaded
first; notes/settings preserved and runtime/metadata hashes verified. Private
backup pointers are in `settings-scale/landscape-keyboard/installation-last.json`
under `tmp/005-phone-acceptance/`; original Nightly/dev/r-vision untouched.

Final direction variant: mobile one-column From/To; catalog first in scrolling
list, compact 44px landscape header (measured), existing native Save/Close beside
each other. Active To Jira is revealed at the top; source/list region is 182px
instead of the earlier near-zero region. Owner-window focus/resize handlers and
visualViewport listener use lifecycle cleanup. No keyboard settings changed.
Final phone preview/touch/focus/no-write **11/11**:
`settings-scale/landscape-keyboard/preview-report-last.json`. Prior full scale
**11/11** on the same final JS, with only final header padding subsequently
reduced. Full unit **1551/1551**, native desktop authoring **76/76**; final build,
scanner/style checks pass. Logs `tmp/005-mobile-keyboard-*`.

Preserved/restored the maintainer's unsaved test draft; no record Save. Left
focus in To Jira, native keyboard visible. Fresh ADB
`settings-scale/landscape-keyboard/ready-physical.png` personally inspected:
active text is now at the left/top, while Gboard remains a right-side floating
overlay (WebView reports no keyboard inset). Maintainer accepted keyboard usability
on this scenario; wide/docked IME remains a user-controlled mode, not a plugin toggle.
Remaining phone acceptance: final-candidate portrait recheck and EN/RU matrix;
board-local settings/rule-inventory coverage not established by global settings;
already-open native Timekeep UI interoperability (loaded-plugin/card proof is not
that scenario); real cold startup and post-start persistence/readback. Human
SC-001 timing still lacks recorded numbers and may be measured on phone or desktop;
do not invent timing from the informal UI approval. Clipboard-size rejection is an
accepted documented platform limitation, not an open export implementation task.

**Latest review point — separate phone Timekeep scenario.**
Maintainer accepted warning help and Start/Stop by finger and authorized the
remaining scale pass. Reuse existing `v2-settings-{scale,layout-scale}` owners
through selected-device CDP, not injected report DOM. Fixture correction:
the report reader scans `global.issuesFolder`, so point this disposable vault at
`Scale` (not the scaffold's `Notes`) and expand mapping/statistics only through
their existing persisted section state. Generator updated likewise. Snapshot
after this explicit fixture preparation; browsing must then preserve settings,
all 100 exact sources and notes. No change to original Nightly vault.

Scale pass: RU portrait device browsing checks passed (100 exact mappings,
260 report entries, 24 layout fields/8 rows, all controls reachable, no browsing
writes), but personally inspected screenshots exposed unreadably compressed
three-column **editor** controls. Do not equate geometry checks with visual pass.
Reuse decision: add a mobile variant in existing
`src/styles/kanban/card-layout-editor.css` that stacks editable field panels
inside each original row. Keep row headers/grouping, saved rows, native controls,
drag/drop-before semantics, actual preview columns and desktop appearance intact.
This extends the shared editor owner for global settings and board modal;
no separate renderer/store/style system. Add actual-device stacked/readable
panel assertions and repeat screenshots after the final CSS change.

Maintainer accepted the stacked mobile layout panels. Physical rotation confirmed
792×360 / landscape-primary / 90 degrees; browsing assertions pass in both themes.
Fresh landscape screenshot exposed another visual failure: authoring's fixed
catalog control plus native stacked Save/Close leaves a near-zero source region.
Reuse `inspectorLayout` list as the catalog's scroll owner (the catalog button
remains first and keeps its handler); arrange existing footer buttons side-by-side
only in short, wide mobile viewports. No new toolbar, hidden action or smaller touch
target. Add a minimum usable authoring-list height check, scroll actual source into
view, rerun native authoring plus phone preview/scale and inspect both orientations.

Maintainer rejected first landscape correction with keyboard: To Jira remained
covered. Actual ADB screenshot shows a **floating Gboard overlay on the right**,
while WebView stays 792×360, `visualViewport.height=360`, keyboard-height=0; the
page cannot observe that overlay's bounds. User proposed a wide keyboard with
text above and a reduced header. Refinement: all mobile direction editors use
one column (never pin To Jira to the obscured right side); short/wide mobile
header and footer spacing are compact without shrinking native touch targets.
Existing focus/viewport events reveal the focused direction heading at the top
of the same scroll region, guarded/cancelled through modal lifecycle. No IME
settings changes, host execution or separate fullscreen editor.
User opened `JiraSync-Mobile-Acceptance-20261210`; both exact jira-sync and actual
Timekeep 1.16.0 loaded. `tmp/005-phone-acceptance/timekeep-final/report.json`:
**5/5** on Android 16 / Obsidian 1.15.1 / WebView 158.0.8127.92:
malformed guard, touch/native tooltip, warning→Start→Stop→WebView reload,
all prior entries/second tracker/surrounding Markdown preserved, only intended
note changed, exact settings and other fixtures preserved, no observed WebView
Jira requests. Report does not claim native HTTP bridge visibility, cold startup,
or physical finger acceptance.

The first run's core cycle passed but CDP screenshot timed out after reload;
report retained as failed. One follow-up attempted comparison with pre-load
generated settings and failed on normal migration/default/compiled-metadata
serialization; it was not treated as settings-preservation proof. Shared proof
now snapshots actual before state and preserves every prior interval on repeat,
not only the first two. No test-note resets or discarded evidence.
Final run used ADB screenshots; warning tooltip and
`timekeep-final/stopped-reopened-visible.png` personally inspected. Two stopped
test intervals now remain in the note; the original good/reversed entries and
second tracker are unchanged. Desktop shared-proof regression **16/16**,
Node fixture/CDP contracts **5/5**, syntax/diff checks passed.

**Stop for the agreed first-scenario review:** left Reversed history visible,
timers stopped. Maintainer can tap warning and Start/Stop. After acceptance,
continue to 100-mapping/24-field/260-entry settings, physical rotation and cold
startup; those were prepared, not accepted. The original Nightly vault was
preserved during transfer; no product-code/artifact change was needed this slice.

Remaining phone acceptance: catalog (all 19 readonly sources), selective
copy→Discard/no write, real frontmatter input, 1,221,036-byte JSON folded Find,
and native Back restoring the same CM view/dirty draft passed. Full notes/Bases/
settings readback unchanged. `tmp/005-phone-inspection/run4/report.json` remains
**failed**, correctly: complete Copy of that JSON was rejected by the Android
clipboard and the plugin displayed a failure Notice; it did not silently truncate
or claim success. Direct clipboard diagnostics (no inspector) reproduced rejection
at 1,221,036 ASCII characters, while tested plain ASCII sizes up to 1,048,576
round-tripped. Do not infer a universal exact limit for arbitrary text/devices.
Evidence: `tmp/005-phone-inspection/clipboard-limits.json`.
Maintainer explicitly accepted documenting this platform clipboard limitation,
without adding JSON export. Do not turn the raw failed test into an all-pass suite.

Maintainer authorized a **separate disposable phone test vault** for actual
Timekeep runtime + 100-mapping/large-settings fixtures; preserve the existing
`JiraSync-Nightly-Test-20261125`. No live Jira, credentials, publication or working
vault changes. Catalog/JSON light/dark screenshots were inspected; a follow-up
stable-animation capture was blocked when phone slept. Current interaction:
user asks how to keep screen awake. Recommend Android developer "Stay awake while
charging"; user changes it themselves. Next: finish stable visual captures, then
prepare the authorized separate fixture vault using existing device generator,
Timekeep fixture owners and safe artifact allowlist, not a second plugin runtime.

User enabled stay-awake and authorized proceeding. Prepared a separate
`JiraSync-Mobile-Acceptance-20261210` with `prepare-android-acceptance.mjs`
composing the existing new-vault generator: exact accepted jira-sync, only the
three Timekeep 1.16.0 runtime artifacts (no working data.json), offline warning/
normal/malformed notes, 100 mappings, 24-field/8-row defaults, 260-entry report.
25 transferred file hashes match; original Nightly vault unchanged byte-for-byte.
Evidence `tmp/005-phone-acceptance/installation.json`, private backup recorded
there. User opened the new vault; both plugins load on actual Android. Board
renders three cases with expected valid totals/warning and disabled malformed
control. Next reuse `proveHistoryWarning` through the selected-device CDP adapter,
adding optional localized Start/Stop prefixes rather than duplicating its
preservation/readback scenario. First review point remains warning→Start→Stop.

Maintainer physically accepted touch chaining and authorized remaining phone
acceptance. Next bounded pass reuses the established native catalog/inspector
scenarios (`v2-mapping-catalog`, `v2-mapping-inspector`), the selected WebView
CDP client and offline note fixtures. Check readonly catalog→copy/Discard,
frontmatter note inputs, 1 MiB JSON Find/fold/Copy/expand/restore and native Back;
compare notes/settings before/after. Theme changes are transient DOM classes,
restored afterwards, not settings writes. Do not equate CDP metrics with a real
rotation or reload with cold startup. Phone currently has only jira-sync loaded;
Timekeep install and 100-mapping settings preparation need separate scope consent.

Touch refinement engineering/installation checkpoint: mobile option acceptance
now chains to children using the existing native insertion and matcher; leaves
close the popup. First candidate exposed capture→target microtask ordering;
pointer flag reset is now an owned zero-delay timeout, cleared on accept/dispose,
while the follow-up completion command runs after the accepted transaction.
Device gesture harness now waits for stable option/visualViewport geometry and
verifies the chosen path; a one-off early-coordinate tap selected `issue.key`
instead of `issue` during layout movement, so it was not treated as a chain pass.
Earlier failed reports retained under `tmp/005-android-touch/`.

Final main SHA-256:
`20448bdb181cffdc40fa7d8ca91064502a773d74ba69c365f58d0a1efbb8ed4a`.
Installed after plugin unload; only main and fixture artifact metadata changed;
24 other files (including settings/notes/Bases/CSS/manifest) preserved.
Private backup and hashes: `tmp/005-android-touch/installation-final.json`.
No app restart, dev/r-vision installation, live Jira or publication.
Checks after final code edit: unit **1551/1551**, build/lint/scanner pass;
native desktop authoring **76/76** (Tab chain/Enter preserved).
Actual Android suite **9/9**, repeated successfully:
`report-final.json`, `report-final-repeat.json`, `report-stable.json`,
`report-visual.json` in `tmp/005-android-touch/`. Last two include stable-geometry
touch and exact chosen-path checks. Root→fields→summary and
value→nested→label both passed; full preview/security/no-write checks retained.
Fresh `editor-visual-chain.png` personally inspected: children appear immediately
after accepting root, list is readable/in bounds; leaf behavior covered by suite.
Maintainer finger acceptance of this refinement is pending; Android preview
itself was accepted. This remains a representative scenario, not full phone gate.

Maintainer accepted the working Android preview. Next authorized refinement:
touch selection of a completion should chain to children like desktop Tab.
Reuse existing modal CM completion source/matcher, native option acceptance and
`startCompletion`; preserve desktop Tab/Enter, caret, lazy indexes and no autosave.
CM options accept on `mousedown`; tooltip is portalled to the modal. Narrow owner:
`MappingAuthoringModal.ts` captures only mobile pointer acceptance for the owning
editor (listbox `aria-controls`), then schedules the existing command after a
confirmed `pickedCompletion` transaction. No replacement option renderer or
custom insertion. Extend actual-device `cdp-android-mapping.mjs` with touch
root→fields→leaf, To Jira chaining and no-write checks; rerun desktop authoring.

After phone unlock, inspected the saved `mobile_acceptance_005` form (no new
edits), closed it normally and unloaded only `jira-sync`. Private backup:
`~/.cache/obsidian-jira-sync/phone-android-preview-20261210T192316Z/`.
Installed only differing `main.js` and refreshed fixture artifact metadata;
24 other files, settings/notes/Bases/CSS/manifest preserved. Exact hashes:
main `04f848477e2ab3ed58c01ee1090d0217d0433239cb272ae35563d69969b9b759`,
CSS `0d9fb0f439e09ca5f583000b12e77474cf1c6ae6ddc1f8b11834a2269cea8597`,
manifest `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`.
Installation: `tmp/005-android-preview/installation.json`.

Actual phone production suite **7/7**:
`node tests/e2e/cdp-android-mapping.mjs --port 19337 --vault-name JiraSync-Nightly-Test-20261125 --report tmp/005-android-preview/report.json --shot tmp/005-android-preview/editor.png`.
Exact root/installed artifacts checked; both automatic directions, shared
data_source, absent host/network bindings, expression error, bounded loop,
recursion teardown/recovery, unchanged settings/notes/Bases passed. Actual
RU portrait/dark From screenshot and `to-result.png` personally inspected.
This supersedes the earlier sleep-blocked/uninstalled checkpoint below.

First representative scenario is ready for maintainer acceptance: left a new
**unsaved** Add form with manual `MOB-005`, `issue.fields.summary` →
`"Android sample"` and `value.label` → `"phone"`, shared
`data_source: {"version":"android"}`. Preview never Save'd this form.
Review point: type/change expressions on the physical phone and confirm auto
results/error recovery. Do not expand to the remaining phone matrix or claim full
mobile acceptance from this single scenario. No dev/r-vision deployment, app
restart, live Jira or publication. Code checks already recorded below:
1551 unit, 32 native preview, 76 native authoring, build/lint/locales/scanner pass.

Authorized next slice: Android Back/Discard + Save/reopen, then Android preview.
Native Android Back dispatched through ADB opened dirty confirmation; Continue
retained draft/no write, second Back→Discard closed/no write and new Add was empty.
Explicit Save of `mobile_acceptance_005` → filesystem readback → reopen preserved
name and both expressions. Neighbour mappings, all settings outside fieldMapping,
notes and Bases unchanged. Evidence `tmp/005-phone-lifecycle/report.json`,
personally inspected `back-confirmation.png`; this is native Back, not a claim of
finger gestures. Saved test record is retained for review.

Android preview reuse decision: retain `preview/{client,worker,guest,prepare,policy}`
and embedded single-file QuickJS/WASM; first probe the unchanged production Worker
on the actual Android WebView without altering the installed allowlist. No host
evaluation, new runner, weakened budgets or dependencies. Only after capability/
security/timeouts pass, extend exact-target identification/gating in existing
`client.ts`, corresponding unit/native tests and platform failure wording.
Limit initial acceptance to the actual verified Android/Obsidian/WebView tuple;
do not infer iOS or arbitrary Android support. First production review scenario:
manual JSON → automatic From/To preview → error/recovery, no Save/Jira/note writes.

Android capability checkpoint: unchanged embedded production Worker succeeds on
the phone (normal result ~66–74 ms including cold start), guest host/network
bindings are undefined, infinite loop interrupts ~1001 ms, recursion reports
stack overflow and the next run succeeds. Evidence:
`tmp/005-phone-lifecycle/android-capability-corrected.json`.
Initial raw probe was invalid: its test bundle omitted the existing embedded
build plugin, so `prepare` stamped `unbundled-test` instead of the worker helper
revision. Worker correctly rejected it; this was not Android initialization
failure. Separate init diagnostics passed. Production build plugin is unchanged.

Candidate implementation: exact Android 16 / Obsidian 1.15.1 /
WebView 158.0.8127.92 gate in `preview/client.ts`, runtime detection distinguishes
Android WebView from plain Chrome; Android unsupported copy no longer asks for
Electron. Worker/guest/policy/budgets/persistence remain unchanged.
Added negative target/detection tests and
`tests/e2e/cdp-android-mapping.mjs`, reusing the existing CDP client and actual
unsaved modal, exact hashes and before/after note/settings readback.
Checks: **1551/1551** unit, **25/25** targeted, build/lint/locales/scanner pass;
desktop native preview **32/32** (85-fixture parity plus confinement evidence)
and production authoring regression passed. Logs:
`tmp/005-android-preview-{unit,targeted,build,lint,locales,scanner,desktop,authoring}.log`.
Current blocker: phone returned to `Dozing`; Android candidate is **not installed**
and production Android UI/visual acceptance is **unverified**. Do not mark this
feature complete or broaden other targets from the raw capability probe.
Next: user unlocks/foregrounds Obsidian; inspect/preserve current draft, back up
vault, unload only plugin, install exact candidate, run production phone scenario
and inspect fresh screenshot. Working dev/r-vision are not updated.

Phone review follow-up: maintainer reports invisible/unavailable JSON selection
and Find selecting the whole query after each character. Reuse decision:
extend shared `src/settings/inspection/JsonInspector.ts` and its existing
`src/styles/json-preview.css`, unit `tests/__tests__/settings/jsonInspector.test.ts`
and native inspector regression; no new renderer/search engine. Android computed
`user-select` is `none` on readonly CM content. Native CM `findNext` explicitly
calls `selectSearchInput`; our input handler calls it after every change.
Preserve query focus/caret/selection around navigation, avoid redundant input
value assignment, and enable native text selection only within readonly JSON.
Verify on the actual phone and desktop before updating the installed artifacts.

Fix evidence: input range/direction preserved around native match navigation;
readonly JSON CSS now enables native text selection. Unit **1550/1550**,
build/lint/scanner passed; native inspector **38/38 EN**, **40/40 RU** (RU
includes the added per-character caret and computed selection-style checks).
Normal/narrow light/dark EN/RU screenshots personally inspected.
Logs: `tmp/005-phone-json-{full-unit,build,lint,scanner,desktop,desktop-ru}.log`.
Phone was backed up, plugin unloaded, and only `main.js`/`styles.css` replaced:
24 other files unchanged, including settings. Fixture artifact metadata was then
refreshed separately. `tmp/005-phone-json/installation.json` records backup/hashes:
main `60ed687b93b13e12935ad29218f4c43cd53b86ca19910bd03db951092e5abab2`,
CSS `0d9fb0f439e09ca5f583000b12e77474cf1c6ae6ddc1f8b11834a2269cea8597`.
Phone went to sleep (`mWakefulness=Dozing`): load/reopen Runtime evaluation timed
out. No successful phone visual/long-press/caret acceptance is claimed for this
fix yet. Current stop: user unlocks phone and keeps Obsidian foreground; resume
by checking plugin state, restoring the captured unchanged sample-only Add form
from `tmp/005-phone-json/ui-before.json`, then actual-phone search/selection.
Dev/r-vision were not updated by this follow-up.

After user unlocked the phone, confirmed plugin loaded and restored the same
sample-only Add form without saving. Actual Android WebView `Input.insertText`
one character at a time produced `M → Mo → Mob → Mobi → Mobil → Mobile`;
focus stayed in Find, and both input selection endpoints stayed at each
successive string end. JSON content and its lines compute `user-select: text`,
with `contentEditable=false` preserved. Evidence:
`tmp/005-phone-json/search-report.json`; fresh physical screenshot
`tmp/005-phone-json/search-after.png` personally inspected with the real onscreen
keyboard visible. Left expanded JSON/Find open for maintainer's physical
long-press/selection-handle and typing review. That human acceptance remains
pending; CDP typing and computed styles are not proof of actual long-press handles.

Maintainer physically confirmed long-press selection now works fully as expected.
This closes the reported JSON selection defect; per-character search has actual
WebView evidence above. It does not close the remaining phone matrix: Android
Back/dirty Continue/Discard, record Save/reopen/delete, touch completion,
portrait/landscape with keyboard, light/dark and EN/RU, large JSON/inventory,
Timekeep history/timer and cold startup remain separately unverified.
Automatic preview remains unavailable under the current target policy, not a
mobile-preview pass. Next phone review should start with the dirty Back and
Save/readback scenario in `docs/testing/mapping-mobile.md`.

Maintainer accepted installed T062 and explicitly confirmed T063 superseded
controls. Authorized updating required Markdown fixtures and the current tested
plugin in the phone vault `JiraSync-Nightly-Test-20261125` for physical testing.
USB debugging approved; the named vault was backed up and updated with exact T062
artifacts while only `jira-sync` was unloaded. Reloaded only that plugin, not the
app. Actual target: CPH2653 / Android 16 / Obsidian 1.15.1 /
WebView 158.0.8127.92, native viewport 360×792 CSS px.
Added `Mobile Test/{Checklist,Issue sample,Mapping input}.md`; extended START and
refreshed fixture manifest. Existing notes/Bases and `data.json` preserved;
settings hash remains unchanged after plugin load and opening the editor.
Host naturally updated `.obsidian/workspace-mobile.json`; not restored.
Private backup: `~/.cache/obsidian-jira-sync/phone-005-20261210T183503Z/`.
Installation evidence: `tmp/005-phone-preparation.json`; first runtime evidence:
`tmp/005-phone/initial-report.json`. Settings/editor screenshots and actual ADB
`device-current.png` personally inspected; a later CDP capture timed out, so the
physical screenshot was taken through ADB instead.
Authoring opens, Kanban capability available, Save enabled; both automatic previews
are explicitly **unavailable** because the approved target policy is desktop-only.
UI currently mentions `Electron ?` on Android: record as mobile wording refinement,
not proof that an Electron runtime should exist. No allowlist expansion performed.
Manual JSON sample is loaded in the unsaved editor; no record Save dispatched.
Next review point: physical touch/keyboard/Back on this representative editor;
then remaining phone matrix. Phone acceptance is still incomplete, and functioning
mobile preview requires its own engineering/capability decision and evidence.
Remaining release scope: T051/T029 delivery verifier and fixtures (files still absent); T065 artifact/docs
reconciliation; T064/T048/T049 missing timing/target evidence and final clean
candidate checks. Choose release version and obtain separate Git/publication
consent. Physical-phone acceptance remains mandatory before publication.
`enableFieldValidation` currently occurs only in defaults/type/migration, not
runtime behavior; preserve it without restoring obsolete UI controls.

### T062 partial completion disclosure — accepted

Maintainer accepted installed T061 and authorized the next item. T062 reuse:
`completions.ts` remains the only own-descriptor index/matcher (depth 32, 50000
nodes, 100 visible options); extend its metadata with partial root namespaces,
not another walker or a larger budget. `MappingAuthoringModal.ts:createEditor`
keeps lazy token-cached indexing and existing Tab chain. Reuse its native
`setting-item-description` for a small per-direction source-aware advisory,
linked to the editor; clear obsolete hints on input/context changes. Only an
actual completion request computes the index. Rendering the hint must not call
preview/fetch/persistence; ordinary input-driven preview retains current behavior.
First complete scenario/review point: bounded deep/wide manual JSON → completion
hint naming issue/value/data_source → manual full path remains usable → smaller
context removes stale hint. Extend owner unit tests and the existing native
authoring runner for actual EN/RU normal/narrow light/dark screenshots and Tab
regressions. No live Jira, engine/coordinator rewrite or physical-phone claim.
Implementation verified; install/review pending. `partialRoots` metadata is
owned by the existing index/merge, not another traversal. The modal links a
native muted description to each editor and clears obsolete hints on input
changes; no preview/fetch/save is called by hint rendering. No style override,
budget increase or keymap change was needed.

Final evidence: actual Obsidian **1.12.7 / Electron 39.8.3**,
`tmp/005-t062-final-en/e2e-report.json` **9/9**,
`tmp/005-t062-final-ru/e2e-report.json` **9/9**.
Deep issue/value paths (38 child levels) still return the actual guest value;
wide data_source (50001 properties) discloses only affected namespaces. Explicit
completion requests leave guest-run counter and fixture ledger unchanged;
replacement inputs remove obsolete advisories. Exact notes/settings bytes and
network remain unchanged. Fresh EN/RU light/dark 1440/390 screenshots personally
inspected, including combined issue/data_source and To Jira value/source hints.
The first RU harness failed CDP startup before the suite began; a fresh isolated
profile/ports passed, without changing deadlines or claiming the failed run.

Existing `v2-mapping-authoring` rerun on identical payload: **76/76**
(`tmp/005-t062-authoring-regression/e2e-report.json`), including accepted Tab
chaining, caret/selection, Save/delete/Discard and privacy guards.
Full unit **1549/1549**, targeted **21/21**, Node **19/19**;
build/types/locales/lint passed; scanner **200/200 + 22/22**,
**0 errors / 1206 warnings / 0 inconclusive** (`tmp/005-t062-scanner.json`).
Project skill, data-model and EN/RU guides reconciled; `git diff --check` clean.

Root/all final native copies match. `main.js`
`544bba23dd8ce19f3fe7f75b83893e7d89c9fd894365b21e751a9d7e5b7fceba`;
CSS unchanged `947c1868dbba4228760a0c12d33622beea38bd3aa491a2b648f0ea4fffc48cf0`;
manifest unchanged `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`.
**Current stop:** vault-layout passed, but real working Obsidian is running
(`/app/obsidian`, normal user profile), so no dev artifacts were replaced.
After the maintainer closes it, recheck closed state/candidate/destination,
back up privately and install only differing exact-tested artifacts to dev,
preserving all other vault hashes. Existing dev remains accepted T061
`9b000311…` / `947c1868…`. Then maintainer reviews T062; do not begin T063 at this
review boundary. No working-app restart, r-vision update, live Jira or Git writes.

**Installation follow-up:** maintainer closed Obsidian and authorized the update.
Rechecked closed state, vault layout and exact root/native/destination hashes.
Private backup/full-vault before-after evidence:
`~/.cache/obsidian-jira-sync/dev-005-t062-20261210T152438Z/`.
Only `main.js` differed and was installed; CSS/manifest matched.
**306 other files**, including `data.json`, preserved byte-for-byte.
Installed hashes match the final T062 candidate above; summary:
`tmp/005-t062-installation.json`. No working-app restart, r-vision update or
live Jira. The running-host blocker is resolved. Current stop: maintainer can
open dev and review T062; T063 has not started.

### T061 bounded settings / scale — accepted desktop

Review correction: maintainer reported lost section-chevron rotation and the
unbounded Folder refresh rule list. Continue T061 with these explicit corrections.
Discovery: the shared `.jira-collapse-icon` presentation incorrectly lived in
`timekeep-report.css`; replacing its broad `.collapsed` rule for native report
details left `CollapsibleSection` without a closed-state transform.
Move shared icon presentation to `settings.css`, use the immediate header's
`aria-expanded` for section rotation, retain a separately scoped native report
state selector. `AutomationSettingsComponent.ts` already separates Add from
`.jira-automation-rule-list`: bound that existing list in `settings.css`, retain
all cards/actions and the existing per-result details/search. Reuse its native
region conventions, existing rule store, isolated runner and style contracts.
Verify 100 disabled real persisted rules, top/bottom edit and Add/Cancel without
settings changes, chevrons in both directions and reduced motion. No scheduler
or data-model change, no live Jira. Physical phone remains deferred until before
publication. The previous report-only checkpoint is historical, not full T061.

Correction implementation: shared transition/own-header state now lives in
`settings.css`; the existing circular badge appearance stays scoped to plugin
settings so standalone board dialogs do not acquire a new visual treatment.
Report native-group state remains in `timekeep-report.css`. Folder refresh
uses the existing rule-list element as a named focusable 28rem/50vh scroller;
Add and its dialogs remain outside. Native extra-icon edit/remove actions now
have tab stops and component-owned Enter/Space activation (native host extra
icons were not programmatically focusable in the first scale run).
No scheduler/store schema or rule-enabled state changed.

Verification owner: `tests/e2e/board/v2-settings-inventory.mjs` with 100 disabled
persisted rules/real folders, last-rule keyboard Edit + native Cancel, Add/Cancel,
actual chevron transform transitions in both directions and reduced motion.
Initial fixture failures (missing folders/optional collapsed-state key) are not
counted as acceptance; native Cancel is tested explicitly because FolderSuggest
can consume Escape while its input has focus.
Full unit **1544/1544**, focused post-style check **11/11**, prior owner/race
targeted **37/37**, Node contracts **19/19**, build/types/locales/lint passed
(lint 0 errors / 114 warnings). Final native **12/12 EN + 12/12 RU** (folder
inventory + report), actual Obsidian **1.12.7 / Electron 39.8.3**:
`tmp/005-t061-corrected-en/e2e-report.json`,
`tmp/005-t061-corrected-ru/e2e-report.json`. Existing Details/search suite rerun
unchanged: **8/8**, `tmp/005-t061-corrected-details/e2e-report.json`; its
legacy in-process locale switch is not independent RU-host proof (the new
inventory/report suites reload the host for real EN/RU). Fresh screenshots
personally inspected: both chevron states, normal/narrow 100-rule top/tail/Edit,
report parity and existing Details/search. Scanner **200/200 + 22/22**,
**0 errors / 1206 warnings / 0 inconclusive**:
`tmp/005-t061-corrections-scanner-final.json`.

Installed exact tested artifacts to dev with Obsidian closed after vault-layout
check: only `main.js`/CSS changed, **305 other files** including `data.json`
unchanged; no restart, r-vision update, live Jira or Git writes. Private backup:
`~/.cache/obsidian-jira-sync/dev-005-t061-corrections-20261210T143603Z/`;
installation summary `tmp/005-t061-corrections-installation.json`.
Current `main.js` SHA-256:
`a48152fc5f9f9fa644b79bfa61dd8abe5257ac6a3c859ebd220ea4523d2698f7`;
CSS `7c44446255b2b19c2f8a0c00c669ea7ad3c051e2c0a5edbe7eb65a2c7988ec81`;
manifest unchanged `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`.
Root/native/dev match. These hashes supersede the report-only candidate below.
Maintainer accepted the chevron/Folder refresh corrections («Замечательно,
принимаю») and authorized continuation with the remaining T061 layout/scale.
Do not redo accepted automation changes. Physical phone remains pre-publication.

Next reuse decision: `CardLayoutEditor.ts` already has one sortable rowList and
separate title/add/new-row/preview owners; global `KanbanSettingsComponent.ts`
reuses it through `SettingsEditor.ts`, with Apply/Discard outside. Bound the
global rowList and preview in `card-layout-editor.css`, not the whole settings
section. The standalone board modal already has native modal-content scrolling:
verify it and do not add another nested row scroller there. Preserve existing
`sortableEditor` keyboard/drag, draft ownership and Apply/readback.
`FieldMappingsComponent.ts`/`mapping-editor.css` already bound the 100-record
inventory; verify full source/order/tail actions without adding a parallel list.
If native extra-icon keyboard access is missing, prefer native `ButtonComponent`
with the existing layout editor's `clickable-icon` pattern over copying another
custom key handler/store. Reuse existing US7 drag/persistence and T058 1 MiB JSON
coverage; add only scale-specific native assertions in the established runner.

Implementation checkpoint: global rows + inert preview are focusable bounded
regions (28rem/50vh) under the existing global settings owner; title/add/new-row
and Apply/Discard stay outside. Board dialog retains its actual native overflow
ancestor (current host uses the modal rather than assuming `.modal-content`).
Mapping inventory retains its existing bound; native ButtonComponent icon actions
and a named list region supply keyboard access without a parallel key handler.
Scale fixture: 8 rows / 24 open fields with long preview values + 100 exact
multiline mappings; draft-only reorder → explicit Apply → actual readback/reopen.
Final runs are recorded below; do not mark desktop T061 accepted before maintainer review.

Confirmed regression found by reusing `v2-us7`: uncertain global save showed
recovery text but kept Refresh at inline `display:none`. The existing uncertain
branch now clears `hidden` and calls native `HTMLElement.show()`, retaining the
write barrier and readback-only recovery. Do not assign a static inline display
value: scanner rejected the initial correction; that failed run is not acceptance.
The original native fault fixture now includes a recovery screenshot.
New scale test synchronizes native scrolling and compares preview tail geometry
on the captured 1px grid: integer scroll offset gave RU bottom 832 vs fractional
region 831.84375. Source data/count assertions remain exact.

Final layout/scale evidence:

- Actual Obsidian **1.12.7 / Electron 39.8.3**. Native
  `tmp/005-t061-layout-final-en/e2e-report.json`: **52/52** (14 scale +
  38 existing inspector checks, same vault contains 100 mappings);
  `tmp/005-t061-layout-final-ru/e2e-report.json`: **14/14**;
  `tmp/005-t061-layout-final-us7/e2e-report.json`: **7/7**, including actual
  drag/defaults/conflict/lost-ack/visible Refresh/readback/isolated restart.
- Global rows/preview **448 px** high instead of baseline **3847 / 5091 px**;
  all 24 fields/8 rows retained, PageDown and tails reachable, no horizontal
  overflow. Native board modal is the actual scroll owner (**763 px** height
  on the fixture); no second bounded row scroller. Exact multiline source for
  the last of 100 mappings survives Edit; browsing/Cancel do not save.
  Keyboard reorder stays draft-only until Apply, then exact disk settings and
  reopened editor match; note/Base bytes retained, no Jira requests in scale.
- Fresh EN/RU normal/narrow light/dark screenshots personally inspected after
  the last UI edit, including row/preview/mapping tails, native board modal,
  visible uncertain-save Refresh and current 1 MiB inspector.
- Full unit **1547/1547**, targeted **37/37**, Node **19/19**;
  build/types/locales/lint passed; scanner **200/200 + 22/22**,
  **0 errors / 1206 warnings / 0 inconclusive**
  (`tmp/005-t061-layout-scanner-final.json`). `git diff --check` clean.
- Current root and all three final native copies match. `main.js`
  `9b00031155592e13f8a34394e4a2c2ca6399999f75d6c1bbe110a290aae6df86`;
  CSS `947c1868dbba4228760a0c12d33622beea38bd3aa491a2b648f0ea4fffc48cf0`;
  manifest unchanged `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`.

**Current stop / next action:** vault-layout check passed, but the guarded dev
installation stopped **before any writes**, because real working Obsidian
(`/app/obsidian`, no isolated profile argument) is running. Do not terminate,
restart or hot-replace it. Once the maintainer closes Obsidian, repeat the safe
artifact/hash/backup/full-vault preservation checks and install only differing
runtime/CSS to dev. Existing dev remains the accepted correction payload
`a48152fc…` / `7c444462…`. Then maintainer reviews the remaining T061 layout.
No r-vision update, live Jira, commit/publication or physical-phone claim.
Do not begin T062 automatically at this review boundary.

**Installation follow-up:** maintainer closed Obsidian and authorized installation.
Rechecked closed state, vault layout, exact root/native candidate hashes and
previous destination identity; private backup/full-vault before-after evidence:
`~/.cache/obsidian-jira-sync/dev-005-t061-layout-20261210T145752Z/`.
Installed only differing `main.js`/`styles.css`; manifest matched.
**305 other files**, including `data.json`, preserved byte-for-byte.
Installed hashes match the final layout candidate above; summary:
`tmp/005-t061-layout-installation.json`. No working-app restart, r-vision update,
live Jira or Git writes. The earlier running-host blocker is resolved.
**Current stop:** maintainer can open dev and review layout/100-mapping behavior;
T061 awaits that acceptance, physical-phone checks remain pre-publication.

Maintainer authorized T061 after accepting desktop T060. All physical-phone
checks are deferred to a dedicated pass **before publication**, not waived.
First complete scenario/review point: actual Timekeep notes → a large report
with many periods/groups/entries → bounded report scrolling, keyboard expansion
and access to the last entry and following settings without data writes.
Review this scenario before expanding the remaining inventory.

Reuse/discovery: `TimekeepSettingsComponent.ts` already reads Vault notes and
renders `.all-periods-display`; `timekeep-report.css` owns its presentation but
has no outer height bound. Use that single report scroll owner, not nested
per-group scrollers or a whole-settings wrapper; retain native period/send
controls outside it and add keyboard access to existing group toggles.
Use native `details`/`summary` (already used by authoring spoilers) instead of
adding another click/key listener owner; retain report card classes/styles.
Baseline native report measured 7217 px high at normal width; 390 px desktop
viewport leaves only 35 px for content behind the host settings navigation.
Do not hide/rewrite the host sidebar to manufacture a mobile pass: use an
800 px desktop viewport with genuinely narrow plugin content and report it
separately from deferred physical mobile. Style report responsiveness against
the existing `jira-sync-settings` container, not the whole-window media query.
`json-preview.css` already bounds the shared raw inspector at 50vh (the old
T061 claim is superseded); standalone tests were retired in T056. Existing
`mapping-editor.css` bounds inventory/results, `settings.css` bounds automation
details but not `.jira-automation-rule-list`; layout rows remain to inspect.
Reuse `tests/e2e/run-board.sh` and add a focused scale scenario, never another
runner. Full remaining T061: automation/layout inventory and 100-mapping scale,
plus reuse of T058 1 MiB inspector evidence for unchanged code.
No live Jira, working-host restart, commit/publication or r-vision update.

First scenario implemented, desktop verified (maintainer review pending):
`TimekeepSettingsComponent.ts` uses a named focusable report region and native
group disclosure; `timekeep-report.css` owns its single bounded scroll and
container-responsive wrapping. Existing report reader/totals/send paths retained.
Native `tmp/005-t061-final-en/e2e-report.json` and
`tmp/005-t061-final-ru/e2e-report.json`: **5/5 each**, actual Obsidian **1.12.7 /
Electron 39.8.3**. Real Vault fixtures: **20 periods / 80 groups / 1720 entries**,
report **448 px** high, **690 / 392 px** content width at desktop **1440 / 800**,
no horizontal overflow. Enter/Space expansion, report PageDown, final entry and
following settings reachable; exact note/settings bytes and network ledger unchanged.
Fresh EN/RU normal/narrow light/dark screenshots personally inspected.
Full unit **1542/1542**, targeted **28/28**, Node contracts **19/19**;
build/types/locales/lint passed (lint **0 errors / 114 warnings**).
Initial native failures were fixture issues (querySelector vs querySelectorAll,
missing CDP Enter text, selecting a hidden tail in another group), fixed without
weakening assertions; no failing run is counted as acceptance.
The original baseline inspection switch has been removed from the acceptance suite.
Docs/style catalog/project skill updated for this scenario.

Candidate hashes: `main.js`
`fd90f782b7f90f40d433d30a430d046c70984184d4cfc338114a82942d0f7c83`,
CSS `0dc2e804ad86c440c5e928ccb1060280aa26d90b3ca6605ac55d253fb6880cc2`;
manifest unchanged `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`.
Native copies match root exactly. Scanner **200/200 TS/JS + 22/22 CSS,
0 errors / 1206 warnings / 0 inconclusive** (`tmp/005-t061-scanner.json`).
Verified dev installation after `check:vault-layout`, with Obsidian closed:
only `main.js`/`styles.css` changed, **305 other files** including `data.json`
preserved byte-for-byte; manifest matched. Private full-vault hashes/backup:
`~/.cache/obsidian-jira-sync/dev-005-t061-report-20261210T141510Z/`;
installation summary `tmp/005-t061-installation.json`. No app restart or r-vision
deployment. The dev UI can now be checked in statistics with existing notes;
large fictional fixtures remain only in isolated test vaults.
Stop at first-scenario review; remaining automation/layout and 100-mapping
acceptance are **not** complete. Physical phone remains required before release.

### T060 mapping lifecycle acceptance — accepted

Maintainer accepted the tooltip-only Timekeep scenario and authorized the next
slice. T059 is closed; its pending-review statements below are historical.
First complete scenario/review point: dirty editor → actual external mapping/
ownership changes (before and inside serialized Save) → refusal with intact
draft/external data; dirty Escape/backdrop → Continue/Discard without writes;
forced plugin unload with queued Save, in-flight sample and real worker result
held at delivery → no queued commit or late publication after disposal.

Reuse decision: preserve `mappingRecords.ts`, `PropertyOwnershipCoordinator`
and `JiraPlugin.saveSettings` as the sole snapshot/ownership/serialization path.
Existing `mappingRecords.test.ts` and `propertyOwnership.test.ts` own pure/race
checks. Add the already-planned `tests/e2e/board/v2-mapping-drafts.mjs` as a
focused suite in the existing auto-discovering native runner, rather than
expanding the 1000-line authoring scenario or creating another runner/store.
Use real native controls/Worker/Vault and bounded fault injection at transport/
serialized-callback boundaries; never evaluate user source in the host.
Queued Save cancellation is checked before `saveData` dispatch; do not claim
that a write already handed to the host filesystem can be undone on unload.
Physical mobile-back stays unverified without a real device.
Desktop scenario verified; no runtime/UI source edits or working-vault writes
were needed. Added two owner race tests and the focused native suite, plus its
fake-Jira latency default. Full unit **1541/1541**, targeted **63/63**, Node
contracts **19/19**, lint **0 errors / 114 warnings**, `git diff --check` clean.
Native EN/RU **12/12 each** with conflict/Discard screenshots personally inspected
in both themes at 1440/390: `tmp/005-t060-final-{en,ru}/e2e-report.json`.
Default-latency runner also passed **12/12** at
`tmp/005-t060-default-latency/e2e-report.json`.
Final strengthened unload assertion passed **12/12 EN + 12/12 RU** at
`tmp/005-t060-verified-en/e2e-report.json` and
`tmp/005-t060-verified-ru/e2e-report.json`; actual Obsidian **1.12.7 /
Electron 39.8.3**. Fresh representative normal/narrow EN/RU light/dark
conflict/Discard screenshots personally inspected. Recovery rerun of
`mappingRecords.test.ts`: **9/9**.
Root/native/dev payloads remain byte-identical to the accepted T059 tooltip/JQL
build; no rebuild/redeployment or live Jira used.

**Accepted:** maintainer confirmed desktop T060 («Замечательно, согласую»).
Next task is T061; not started. Current request is remaining-work inventory only.
Physical mobile-back and wider release gates remain open, not silently waived.

### T059 tolerant Timekeep history — accepted

#### Review refinement — one native tooltip only

Maintainer rejected redundant explanation UI. Reuse public Obsidian
`setTooltip` (hover) / `displayTooltip` (focus/activation, available since 1.8.7)
on the existing warning icon/count; remove the inline explanation, its ×,
browser `title` and textual incomplete-total suffix. One native tooltip states
excluded count/incomplete total, with an accessible label; no custom tooltip,
extra panel or layout shift. Keep tolerant parsing/Start/Stop safety unchanged.

JQL scope correction: hash verification confirms installed dev/root/T059 and
`tmp/006-key-only-fix-1796908723/` native `main.js` are all
`179508d3e3ef9ad250da6f54796eeb9f1c59383df54c67a31f733ccd439c6b8c`.
The earlier claim that this payload excluded the concurrent key-only fix was
incorrect. Existing defect/coverage owner:
`specs/006-jql-assisted-refresh/defect-2026-12-10-key-only-search.md`.
After the tooltip rebuild, rerun existing `ordinaryApiReview`, `v2-jql-addition`
and `v2-jql-folder` against the exact payload, and add their coverage to 005's
acceptance matrix; no duplicated test logic. r-vision must remain unchanged.

Refinement verified and installed in dev:
- Removed inline explanation/×, redundant browser `title` and textual total
  suffix. The ordinary duration plus warning icon/count remain; one native
  tooltip explains excluded intervals/incomplete total on hover/focus/activation.
  Public host APIs own the tooltip; no custom overlay or card-height change.
- Targeted Timekeep/copy/ordinary-API **66/66**, full **1539/1539** (125 files),
  Node contracts **19/19**; build/types, lint (0 errors / 114 advisory),
  locales and diff-check pass. Logs: `tmp/005-t059-tooltip-{targeted,unit,
  contracts,build,lint,locales}.log`.
- Scanner **200/200 TS/JS + 22/22 CSS**, **0 errors / 1206 warnings /
  0 inconclusive**, `tmp/005-t059-tooltip-scanner.{json,log}`; rules unchanged.
- Final Timekeep native **16/16**, actual **1.12.7 / Electron 39.8.3**,
  `tmp/005-t059-tooltip-final/e2e-report.json`; same payload also passed
  `tmp/005-t059-tooltip-native2/`. Native checks prove one matching native
  tooltip, no inline paragraph/×/title, no layout shift, keyboard/emulated touch,
  old-history/other-tracker preservation and Start→Stop→reopen/interop/safety.
  Personally inspected all eight EN/RU normal/narrow light/dark screenshots
  from native2 plus final EN/light/narrow and RU/dark/normal after tooltip
  transition completion. Native hover setup now waits for sidebar geometry to
  settle: the first two attempts hit the moving parent row and are failed
  historical evidence, not successful tooltip acceptance.
- Existing JQL native **12/12**, actual **1.12.7**, on the exact same payload:
  `tmp/005-t059-tooltip-jql/e2e-report.json`. `acceptance.md` links the existing
  ordinary-API/unit and board/folder native coverage to the 006 defect record.
  No duplicate regression tests, no live Jira requests.
- Root, final Timekeep/JQL native copies and installed dev all match SHA-256:
  main `3f370ec8f12c54af76b5e0f79edb46fbc0ae5b724545f4dccda653e765eaddec`,
  manifest `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
  CSS `4627e0cfa601c9690aebc568c442bb4e40be2daf9924a8b9af12b3d98a6f6195`.
- Safe dev update after process/Flatpak/layout checks: only differing main/CSS
  replaced, **307 other files including data.json** byte-identical.
  Private backup/full-vault snapshots/report:
  `~/.cache/obsidian-jira-sync/dev-005-t059-tooltip-20261210T134556Z/`.
  Obsidian not started/restarted; **r-vision untouched**. No Git publication.

Current stopping point: maintainer reviews the simplified warning in dev;
T059 remains pending acceptance. Earlier inline-help acceptance claims below
describe the superseded candidate, not the current UI. Kanban skill, contract,
style catalog and EN/RU guides reflect the tooltip-only refinement.

#### Initial T059 candidate — historical UI superseded above

Maintainer authorized T059 after accepting JSON. First complete review scenario:
good + reversed completed history → visible incomplete-total warning/count →
Start → Stop → reopen, preserving every old entry and other tracker/Markdown.
Reuse `timekeepFormat.ts` for bounded classification and transaction validation,
`timekeep.ts` for existing row lifecycle/actions/cache/uncertain recovery,
`kanban/timekeep.css` and existing EN/RU `v2.timekeep` locales for warning UI.
Keep `validTimerData` strict for `kanbanNoteActions.ts` copy cleanup; add a
separately named tolerant analysis, not a bypass flag. Only reversed completed
leaves are warnings; malformed structure/dates/limits and future-active Stop
remain blocked. Extend existing unit and native Timekeep suites, no new runner,
dependency, synchronization architecture or Timekeep history browser.
Baseline native `tmp/005-t059-before/` passed; its existing card screen was
personally inspected before UI edits. T043–T046 engineering now verified:

- `analyzeTimerData` classifies only reversed completed leaves as warnings with
  paths/count; structural/date/depth/entry limits remain strict. `timerState`
  excludes warning leaves; selected Start/Stop keeps all old/unknown values,
  other tracker raw and surrounding Markdown. `validTimerData` remains strict
  for note-copy. Card warning/count/incomplete-total and persistent explanation
  use existing lifecycle, native buttons, styles and locales.
- Native discovery fixed a real interaction bug: automatic inline-help collapse
  on blur/mouseleave moved neighbouring controls between pointer-down/up.
  Explanation now stays open until explicit × or row replacement. Focus returns
  safely on close. `tmp/005-t059-native1/` is failed historical evidence, not pass.
- Final targeted **55/55**, `tmp/005-t059-targeted3.log`; current full unit
  **1539/1539**, 125 files, `tmp/005-t059-unit-current.log`; Node contracts
  **19/19**, `tmp/005-t059-contracts.log`. Build/types, lint (0 errors /
  114 advisory), locales/diff-check pass:
  `tmp/005-t059-{build2,lint-final,locales-final}.log`.
- Final scanner **200/200 TS/JS + 22/22 CSS**, **0 errors / 1207 warnings /
  0 inconclusive**, `tmp/005-t059-scanner-final.{json,log}`. New DOM-factory
  preference site on the text-only warning span follows existing Timekeep DOM
  creation and accepted W09 guidance; no rule/suppression/coverage weakening.
- Final actual **Obsidian 1.12.7 / Electron 39.8.3 / Timekeep 1.16.0** native
  **16/16**, `tmp/005-t059-native-final/e2e-report.json`: warning → Start →
  Stop → reopen, exact old values/other tracker/prefix+suffix, expected total,
  malformed/nested/multiple trackers, two boards, native Timekeep interop,
  restart/unavailable guards, zero Jira requests/settings/journal writes.
  Warning explanation additionally checks keyboard, explicit close and emulated
  touch in EN/RU. Physical mobile/new third-party versions remain unverified.
- Personally inspected all eight final `timekeep-warning-{en,ru}-{light,dark}-
  {1440,520}.png` screenshots. Count/warning/incomplete label, wrapping,
  focus and contrasts are readable. Long RU explanation uses the existing
  column scroll; the native close activation scrolls to the reachable ×,
  rather than clipping/removing text or disabling timer actions.
- Parallel unrelated key-only search work changed `src/api/issues.ts` and added
  tests during checks. A transient foreign `tmp-live-key-only.test.ts` broke
  `tmp/005-t059-unit-final.log`, then disappeared; it was not edited/deleted here.
  The full suite was rerun without exclusions and passed above. The tested
  T059 payload was initially assumed to predate that API fix. Subsequent
  byte-for-byte comparison with the JQL run disproved that assumption: it includes
  the fix. See the review-refinement correction and cross-feature matrix in
  `acceptance.md`; the retained payload is `tmp/005-t059-tested-payload/`.
- Tested payload SHA-256:
  `main.js` `179508d3e3ef9ad250da6f54796eeb9f1c59383df54c67a31f733ccd439c6b8c`,
  manifest `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
  CSS `7dc0d40c47d1a4a6bc60a17f26316e1073b0465afdf7468a8072dbdb3669c908`.
  Root and final native copies matched at verification; any later concurrent
  rebuild must be rechecked, not assumed equivalent.
- Standing-authorized dev handover: layout check passed; working Obsidian was
  closed (the sole remaining process tree belonged to the parallel task's
  isolated `tmp/006-key-only-fix-1796908723/userdata` native profile, verified
  by ancestry; no working profile touched). Updated only dev `main.js` and CSS
  from the exact tested payload; manifest already matched. Destination hashes
  were guarded against concurrent replacement. **307 other files**, including
  `data.json`, preserved byte-for-byte; installed hashes equal the above.
  Private backup/full-vault before-after hashes/report:
  `~/.cache/obsidian-jira-sync/dev-005-t059-20261210T132110Z/`.
  No working-app restart, r-vision update, live Jira or Git publication.

**Historical review point (subsequently accepted):** maintainer checked the
warning/new-timer scenario and authorized T060; see the active checkpoint above.
Kanban skill/style catalog/EN-RU guides and quickstart describe current behavior.

### Inspector review — icon toolbar and expanded JSON

Maintainer confirmed KBSMOKE-3 loads after replacing an expired token; no API
transport repair or permission change is needed. Next review slice: replace
Find/Copy text controls with native icon actions (`search`, `copy`) and offer a
wide JSON view from the narrow mapping panel.

Reuse decision: keep `JsonInspector.ts` as the sole CM6/search/fold/copy owner,
reuse its keyboard-accessible `iconAction`, native `Modal` and the existing
`inspectorLayout({wide:true})` used by `BuiltinCatalogModal.ts`. Move the same
inspector DOM/EditorView into that modal and restore it on close, retaining
search/folds/scroll instead of serializing another document or issuing a fetch.
`json-preview.css` owns the expanded inspector's fill-height variant; shared
modal dimensions remain in `kanban/dialogs.css`. No new modal/layout primitive,
dependency, sample controller or persistence path. Close/unload must dispose the
owned expansion without closing/discarding the parent mapping draft.
Verified implementation:
- Find/Copy are native `search`/`copy` icons with translated tooltips,
  accessible names and keyboard activation. Fold/unfold remain unchanged.
- Expand/restore uses `JsonInspectorModal.ts` and the existing wide native
  inspector layout. It moves the same DOM/EditorView, retains search/folds and
  uses the complete source for copy. No new request or settings/note writes.
  Close/restore returns focus to the inline action; Clear/parent destroy closes
  the owned expansion. Escape closes Find before the expanded modal and leaves
  the underlying mapping draft open.
- Full unit **1532/1532**, 125 files, `tmp/005-inspector-expand-unit.log`;
  inspector regressions **13/13**, `tmp/005-inspector-expand-unit-targeted.log`;
  Node contracts **19/19**, `tmp/005-inspector-expand-contracts.log`.
  Build/types, lint (0 errors / 114 advisory), locales and diff-check pass;
  `tmp/005-inspector-expand-{build-final,lint,locales}.log`.
- Final full scanner: **200/200 TS/JS + 22/22 CSS**, **0 errors /
  1206 warnings / 0 inconclusive**,
  `tmp/005-inspector-expand-scanner-final.{json,log}`. A CSS-only attempt
  (`tmp/005-inspector-expand-css-final.log`) failed closed because the gate still
  requires ESLint output; it is not acceptance evidence. The final full command
  passed without changing scanner rules or weakening coverage.
- Native inspector **38/38 EN + 38/38 RU**, actual **1.12.7 / Electron 39.8.3**:
  `tmp/005-inspector-expand-final-{en,ru}/e2e-report.json`.
  Native authoring regression **76/76**, same host/payload:
  `tmp/005-inspector-expand-authoring/e2e-report.json`.
  Expanded view is >1.5× inline width at 1440, preserves view identity/query,
  fits 1440/390 light/dark, copies the full real 1,111,356-byte JSON, and restores
  through Escape, toggle and footer without extra network or persistence.
- Personally inspected all eight final `inspector-expanded-*` EN/RU normal/
  narrow light/dark screenshots, plus final inline EN/normal/light and
  RU/narrow/dark. Icons, localized footer, search and selected matches remain
  visible; bounded native scroll handles long/deep JSON. RU narrow toolbar wraps
  naturally; no hidden controls or clipped footer. Search-to-frame remains
  **145.1 ms EN / 143.8 ms RU** on the fixture/host, not a universal guarantee.
- Root, both final inspector targets and authoring runtime copies are identical:
  `main.js` SHA-256 `78e963f118d90a3cf223746f6688f5b42bbde99a8f3b46e9bf1e80bb5c87b564`,
  manifest `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
  CSS `6db9fa02cb98fcfdea8a3bc14902edd13fadd390f38afc4997c6f17031a4d707`.
  Mapping skill, style catalog and EN/RU guides describe the resulting behavior.

**Review/install point:** working `/app/obsidian` is open, so dev was not
hot-replaced and no working application was closed/restarted. Maintainer closes
Obsidian before the standing-authorized backed-up/hash-verified dev installation.
r-vision, notes/settings and Git publication remain untouched. Human acceptance
of these inspector refinements remains pending; no further feature started.

Dev handover after maintainer closed Obsidian: process/Flatpak checks and
`yarn check:vault-layout /home/JRCD/apps/obsidian/dev` passed. Installed only
differing `.obsidian/plugins/jira-sync/main.js` and `styles.css`; manifest already
matched. All three installed hashes equal the exact final inspector/authoring
payload above. **307 other vault files**, including the newly updated token in
plugin `data.json`, remain byte-identical to their pre-install snapshot.
Private backup, before/after hashes and deployment report:
`~/.cache/obsidian-jira-sync/dev-005-inspector-expand-20261210T130023Z/`.
No app restart, r-vision update, live Jira request or Git publication. Maintainer
can now open dev to review icon actions, expanded JSON and removal of the
standalone Test field mapping section; human acceptance remains pending.

Maintainer acceptance: «Всё, офигенно, работает как надо. Подтверждаю выполнение
JSON пункта». **T058 accepted and closed**, including the final icon toolbar
and expanded-view refinements installed in dev above. Earlier pending-review
statements are historical and superseded by this acceptance. T039/T040 and the
JSON portion of T042 are complete; 100-mapping/full-settings scale remains
T061/the remainder of T042. Next queued slice is T059 (Timekeep), not started
by this acknowledgement. No further installation, code change or publication.

### Review follow-up — legacy test removal and sample failure diagnosis

Reuse decision: remove the redundant `TestFieldMappingsComponent` registration,
renderer and zero-caller styles/locales; retain temporary tests in
`MappingAuthoringModal.ts` / `temporaryTests.ts`. Preserve legacy persisted
`collapsedSections.testFieldMappings` without migration. Extend the shared
`sampleController.ts` with bounded HTTP/auth failure metadata and one shared
localized presentation helper for Fetch issue notices and authoring status.
Keep existing scoped API/auth transport and captured dispatch guards unchanged.

Maintainer-authorized read-only v3 GET of KBSMOKE-3 returned HTTP 404 with Jira's
standard missing-issue-or-permission error, both with configured Origin and with
Accept JSON/no Origin. No raw payload/credentials recorded, no remote writes.
Browser visibility does not establish access for the configured API identity.
Implementation verified:
- Removed redundant settings section, its trusted host evaluator, callbacks,
  zero-caller CSS and EN/RU locales. Both directions' isolated temporary tests
  remain inside the mapping editor. Legacy persisted collapse data is untouched.
- Shared localized failure presentation shows typed HTTP status / authentication
  failures without raw error bodies, connection secrets or speculative retries.
  HTTP 404 explicitly retains the missing-issue OR permission ambiguity.
- Full unit **1530/1530** (125 files), `tmp/005-review-sample-unit.log`;
  final retired-path guard **6/6**, `tmp/005-review-sample-layout-final.log`;
  Node provenance/CDP contracts **6/6**, `tmp/005-review-sample-contracts.log`.
  Build/types, lint, locales and `git diff --check` pass. Logs:
  `tmp/005-review-sample-{build-final,lint,locales}.log`.
- Scanner **199/199 TS/JS + 22/22 CSS**, **0 errors / 1206 warnings /
  0 inconclusive**, `tmp/005-review-sample-scanner.{json,log}`. Rules and
  coverage remain unchanged.
- Native inspector **27/27 each**, actual **Obsidian 1.12.7 / Electron 39.8.3**
  EN/RU: `tmp/005-review-sample-final-{en,ru}/e2e-report.json`.
  Includes v3 missing-issue 404, successful recovery, matching raw-view Notice,
  stale JSON hidden, no settings/note writes, absent legacy section, plus the
  existing complete 1 MiB search/fold/clipboard scenario.
  Authoring regression **76/76** on the same host/payload:
  `tmp/005-review-sample-authoring/e2e-report.json`.
- Personally inspected all final `sample-404-*` screenshots: EN/RU, normal
  1440/narrow 390 modal, light/dark, readable wrapped error and accessible
  Save/Close, raw-view Notice at 800. Initial failure screenshots captured a
  collapsed input section; the final runs open it before capture. No product
  styling workaround or screenshot-only UI override was introduced.
- Root and all final native copies match SHA-256:
  `main.js` `281541ccc27830777f637d3dba628474e7057f565543ae1463e03fbc8822b7b1`,
  `manifest.json` `ebb4d7eed78748553bdd379a727c43a758a3b52067fa5a57b241068ebf458245`,
  `styles.css` `ac2c2626ba29fd804defdf354c419a427e1bac3c1eb06d0eb945694ca3e96a05`.
  Project skill, style catalog and EN/RU guides reflect the current behavior.

**Handover blocker:** working Obsidian is running (`/app/obsidian`, working
Flatpak profile), so no hot-replace or app restart was attempted. Dev remains the
previously installed T058 payload; r-vision untouched. Next: maintainer closes
Obsidian, then safe dev installation with private backup/full-vault hash check.
At this checkpoint API access to KBSMOKE-3 remained unresolved; the maintainer
subsequently confirmed an expired token and successful loading after rotation
(see Inspector review above). The diagnostic change itself did not grant access.
No remote writes/commit/publication performed.

### Dev handover 2026-12-10 — T058 maintainer review

По запросу сопровождающего обновлён dev: Obsidian закрыт, process/Flatpak checks
и `yarn check:vault-layout` pass. Заменены только отличающиеся
`.obsidian/plugins/jira-sync/main.js` и `.obsidian/plugins/jira-sync/styles.css`;
manifest уже совпадал. Installed hashes соответствуют T058 checkpoint и обоим
clipboard/native targets плюс authoring regression. **307 остальных файлов**,
включая plugin `data.json`, сохранены byte-for-byte.

Private backup, before/after hashes и `deployment-report.json`:
`~/.cache/obsidian-jira-sync/dev-005-t058-20261210T122030Z/`.
App restart/live Jira/commit/publication не выполнялись, r-vision не обновлялся.
Далее сопровождающий открывает dev и проверяет JSON inspector в Fetch issue и
редакторе: Find/Enter/стрелки, folds/reveal, полный copy, Escape без закрытия modal.
T058 human review остаётся pending.
- Старый 111-path clean candidate исторический; перед разрешённым commit нужны
  fresh explicit inventory/clean export и version decision. User edit
  `specs/001-kanban-board/spec.md` сохранён; рабочие vaults не обновлялись,
  commit/push/tag/publication/live Jira/restart не выполнялись.
