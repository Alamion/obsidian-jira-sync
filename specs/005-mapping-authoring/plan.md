# Implementation Plan: Редактор маппингов, инспектор и готовность релиза

**Branch**: `005-mapping-authoring` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: `specs/005-mapping-authoring/spec.md`, FR-001–027.

**Status**: Исправленный selected-record scenario проверен изолированно; прежний
установленный UI отклонён. Требуется повторное человеческое review.
T016 backend принят на exact desktop targets; T017 остаётся открытой.
Current authority: [review-refinements.md](review-refinements.md);
dated evidence: [acceptance.md](acceptance.md).
Следующий review point — первый production сценарий T017, до расширения stories.
Результаты и незакрытые capability gates:
`specs/005-mapping-authoring/prototype-evidence.md`.

## Summary

Расширить существующие настройки, а не создавать второй механизм sync:
общий sample controller для Fetch issue и authoring; session-local черновики;
подсказки без выполнения кода; автоматический debounced isolated preview; Save записи через
существующий property ownership и очередь сохранения; полнотекстовый JSON
инспектор с Find/fold. Отдельные потоки — узкое исправление Timekeep и
расширение существующего release pipeline официальными scanner-проверками
и подтверждением доставки точной версии.

Выбраны CM6-компоненты host и QuickJS/WASM как направление **feasibility spike**.
Направление UI принято по результатам прототипа; новая production-зависимость
требует отдельного adoption gate T016. Небезопасного fallback нет. Исследования и альтернативы:
[research.md](research.md); интерфейсы: [contracts/authoring.md](contracts/authoring.md),
[contracts/timekeep.md](contracts/timekeep.md), [contracts/release.md](contracts/release.md).

## Technical Context

**Language/Version**: TypeScript 6.0.3; runtime bundle ES2018; Node 22+;
Yarn 1.22.22. Существующие Node build scripts остаются отдельными от runtime.

**Primary Dependencies**: Obsidian API (dev types 1.14.4, minimum host 1.10.1);
host CodeMirror 6 state/view/language/autocomplete/search; существующие
acorn, yaml, Markdown/ADF helpers. Планируемый небольшой language adapter
`@codemirror/lang-json`; `quickjs-emscripten-core` 0.32.0 + соответствующий
sync WASM variant — принятые pinned production preview dependencies.

**Storage**: существующий plugin data/settings через `saveSettings(update)`;
note content через Vault API. Драфты, samples, результаты и completion index
только в памяти. Release evidence — обезличенные файлы в specs/CI artifacts.
Новая settings schema для samples или drafts не требуется.

**Testing**: существующий Vitest; Node provenance/CDP checks; isolated native
Obsidian harness `tests/e2e/run-board.sh`; ручная проверка screenshots,
keyboard/touch и настоящих mobile/minimum-host targets. Моки не заменяют host.

**Target Platform**: desktop и mobile Obsidian, minimum host неизменен.
Capability проверяется фактически; неподдерживаемый preview явно unavailable,
редактирование/Save остаются доступны. Find пока backlog. Нельзя заявить физический mobile pass
по desktop mobile emulation.

**Project Type**: Obsidian plugin; без backend, нового scheduler или remote service.

**Performance Goals**: поиск в 1 МБ / depth 10 ≤1 s на зафиксированном desktop
acceptance устройстве; 100 mappings; completion UI ≤200 ms после готовности
индекса на этом fixture. Скролл-области не выше доступного окна.

**Constraints**: no host evaluation on input; automatic preview only in bounded
QuickJS Worker, 450 ms debounce/cancellation; no preview network/vault/DOM/Node;
3 release assets; offline engine loading; сохранение authored identity,
mapping fingerprints/order/salts и текущего production JS. Пределы preview:
64 KiB source, 2 MiB суммарных входных JSON-данных, 32 MiB guest heap,
64 KiB guest stack, 1 s guest execution, 3 s wall watchdog, 256 KiB output,
depth 32 / 10 000 output nodes; 5 s отдельный cold-init deadline.
Стек 64 KiB (не 512 KiB) выбран по результатам native acceptance: при 512 KiB
рекурсия на проверенном хосте приводит к host stack exception и последующему
assertion `JS_FreeRuntime` (`list_empty(&rt->gc_obj_list)`). При 64 KiB проверены
штатный `stack overflow`, чистый teardown, authored helpers и depth-32 serializer.
Это подтверждённый budget для данного target, не универсальная граница всех хостов.
Все лимиты централизованы в policy, не пользовательские настройки.
Это исходные консервативные параметры для spike, не измеренные показатели.

**Scale/Scope**: US1–7, FR-001–027; единый owner вместо повторной US9/US10
реализации из 001. Timekeep history search/filter и overhaul sync вне scope.
Каждая исходная категория Warning разбирается, не обещается механическая
замена всех `any`/CSS/Node tools независимо от риска.

## Constitution Check

`.specify/memory/constitution.md` содержит незаполненный шаблон, не
ратифицированную конституцию. Не придумывать принципы или редактировать её
в рамках plan. Применяются действующие `AGENTS.md` и project skills.

| Gate                                          | До research              | После design                                                           |
| --------------------------------------------- | ------------------------ | ---------------------------------------------------------------------- |
| Проверить owners/callers до новых модулей     | PASS: discovery выполнен | PASS: reuse map ниже                                                   |
| Native UI/style reuse, no parallel framework  | PASS                     | PASS: CM6 + Setting/Modal/Notice, существующие CSS owners              |
| Scoped requests, no current-account switching | PASS                     | PASS: captured context + dispatch/generation guard                     |
| No-preview-writes, trusted sync compatibility | PASS                     | PASS по дизайну; runtime proof — G1                                    |
| Первый полный сценарий перед каталогами       | PASS                     | PASS: G1 → G2 → review G3                                              |
| Реальная visual acceptance после UI edits     | Не применяется к docs    | Desktop prototype выполнен; production/mobile G5 остаётся обязательным |
| Навигация с Apply/Discard/Cancel              | Риск host hide API       | Решение native Modal; real close-path proof G2                         |
| Remote/deploy boundaries                      | PASS                     | PASS: никаких push/tag/publish/deploy                                  |
| Новая зависимость с обоснованием              | PASS                     | PASS как кандидат spike; G1 до принятия в production                   |
| Current skills перед shipping                 | PASS                     | Обновить affected references в G5; не описывать план как shipped       |

Gate failures нельзя закрывать числом тестов. При провале G1 preview остаётся
unavailable; при невозможности доказать безопасный вариант — остановка для
решения сопровождающего, а не незаметное ослабление FR-010/011.

## Project Structure

### Documentation (this feature)

```text
specs/005-mapping-authoring/
├── concept.md                 # исходная история/маршрутизация
├── spec.md                    # требования и принятые уточнения
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── release-readiness.md        # исходный review и первичный discovery
├── contracts/
│   ├── authoring.md
│   ├── timekeep.md
│   └── release.md
├── checklists/requirements.md
├── planning-gates.md          # исторические M001–M006 и checkpoints
└── tasks.md                   # executable/provisional T001–T049 + approval gate
```

### Source Code (repository root)

Это owner map плана; `src/settings/mappings/` уже содержит sample controller,
completion index и draft-only modal. Preview и `src/settings/inspection/`
остаются planned; удалённые legacy owners отмечены ниже.

```text
src/settings/JiraSettingTab.ts               # composition/lifecycle
src/settings/components/
  FieldMappingsComponent.ts                 # settings entry, интеграция editor
  # FieldMappingItem.ts retired               # заменён record editor
  FetchIssueComponent.ts                     # shared sample + inspector adapter
  # TestFieldMappingsComponent.ts retired     # parity/удаление приняты в T063
  TemplateSuggest.ts                         # выбор файла, не expression completion
src/settings/mappings/                      # record Save, sample/completions/modal,
                                            # isolated auto-preview/temporary tests
src/settings/inspection/                    # shared CM6 JSON inspector
src/tools/convertFunctionString.ts           # trusted compiler, pure-source re-exports
src/tools/mappingSource.ts                   # pure legacy normalization / syntax
src/tools/sectionTools.ts                    # body parser reuse
src/kanban/moves/propertyOwnership.ts         # serialized Apply + expected snapshot
src/kanban/integrations/timekeepFormat.ts     # tolerant diagnostics, strict validator
src/kanban/integrations/timekeep.ts           # warning state + existing toggle path
src/styles/{settings,mapping-editor,json-preview}.css
src/styles/kanban/timekeep.css
src/localization/source/{en,ru}/             # authored YAML, compiled/ generated
.github/workflows/{check,release}.yml
scripts/                                    # scanner/report, bounded delivery verifier
tests/__tests__/                             # extension existing owner tests
tests/e2e/                                  # existing harness, new scenario modules
```

**Structure Decision / reuse**:

- `JiraSettingTab` владеет settings session; FetchIssue и authoring читают один
  immutable sample, а не два независимых fetcher или evaluator.
- Редактор открывается из Field mappings в native `Modal`, reuse
  `inspectorLayout`, `CollapsibleSection`, `Setting` и существующих CSS owners.
  Причина: `SettingTab.hide(): void` не предоставляет veto, а собственный
  `Modal.close()` позволяет удержать draft и предложить Continue/Discard.
  Record Save/persistence реализованы; whole-list Apply не является текущим UX.
- `getPropertyOwnership(plugin).applyMappings` остаётся единственным mapping
  commit owner; добавить optimistic precondition внутри его serialized commit.
  Никакой второй очереди/registry или перезаписи `plugin.settings` из DOM.
- Preview не импортирует production evaluator или plugin/App. Новый owner нужен
  для реальной отсутствующей границы изоляции, не для переименования старого теста.
- Timekeep и release не зависят от UI authoring и не требуют общей абстракции.

## Delivery order and acceptance gates

1. **G0 / этот plan**: дизайн/контракты/research. Известные gaps оформлены как
   проверяемые gates с безопасным исходом, а не как обещания готовой capability.
2. **G1 / M003**: отдельно согласованный non-product isolation spike в новом
   isolated fixture. Offline QuickJS/WASM + worker transport; hostile inputs,
   limits, helpers и packaging в actual host. Gate: capability report и
   dependency/license/audit/size решение. Нет production evaluator изменений.
3. **G2 / M004 — первый полный сценарий**: существующий GET sample по ключу →
    один fromJira draft → completion вложенного пути → автоматический preview →
   реальный результат/ошибка рядом. Никаких mapping saves/note/Jira writes.
   Desktop subset реально исполнен и проверен; это не полный G1/adoption.
   На target без evidence безопасного выполнения разрешён только явно
   помеченный UI-макет/unavailable, не имитация успешного Test.
4. **G3 / M005 — точка остановки для сопровождающего**: лично просмотренные
   actual Obsidian normal/narrow EN/RU light/dark screenshots, keyboard/scroll/
   portals/close choices/error states; демонстрация сценария, сохранности draft,
   реальных запретов эффектов. Получить явный approval перед production editor.
5. **G4 / M006**: после approval сверить/уточнить provisional implementation tasks:
   T019 pure normalization до T016 preview и T017 native acceptance; после
   первого production scenario review — оба направления и note reader, независимые тесты, builtins copy/conflicts,
    Save-races, Find/fold, полный bounded-area inventory; затем US6 Timekeep
   и US7 release hardening. E01 iOS-исправление — минимальная предпосылка
   измерений на затронутом iOS, а не повод выполнять весь release поток раньше G3.
6. **G5**: owner/unit/native/regression suites, real UI evidence, current skills,
   пользовательские docs, scanner review. Старую Test секцию удалять только
   после documented parity; generated CSS/locale JSON пересобирать, не править.
7. **G6 / T030 — только после G5/T047–T049 всех US1–US7 и с разрешением публикации**: clean candidate, draft hashes,
   publish, official review и exact-version delivery. Pending/blocked не success;
   ограниченный период ожидания описан в release contract.

Pre-release T049 не зависит от факта публикации T030: delivery contract до
публикации проверяется fixtures T029, actual installation — только после неё.
T028 проверяет scanner/CI локально и не требует завершения T049.
Измеримые gates completion/SC-001 и privacy приведены в quickstart §4 и
authoring contract §8–9; результаты не выводятся из одного unit/build pass.

## Verification and requirement routing

| Область                      | Требования         | Проверки                                                                                                     |
| ---------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------ |
| Sample/completions/inspector | FR-001–005,016–020 | captured fetch races; special keys; 1 MiB search/fold/copy; full settings inventory                          |
| Draft/Apply                  | FR-006–008,014–015 | no hide-save/init-save; duplicate names; serialized ownership/account/settings races; failed save            |
| Preview/value selection      | FR-009–013,020     | isolation attacks/budgets/helpers; note read-only hash; both API versions and directions; provenance/stale   |
| Timekeep                     | FR-021–022         | reversed interval fixtures, warning+sum+full cycle; strict copy guard regression; unchanged history values   |
| Release                      | FR-023–027         | E/W dispositions; official scanner JSON; existing CI; pending/rejected/exact-version delivery negative cases |

Команды, prerequisites и evidence: [quickstart.md](quickstart.md).
Не запускать несуществующие scenario names как будто это готовые команды.

## Non-product refinement

Поручение tasks разрешило desktop spike/прототип до approval. Выбран
singlefile-browser QuickJS variant 0.32.0: offline WASM/worker встроены в
test-plugin main.js; root dependencies и runtime не менялись.
Probe entry загружается штатным plugin loader только в throwaway vault,
чтобы использовать scoped `require('obsidian')` и host CM6 singleton.
CDP global require не даёт host API и не подходит для такого UI.
Completion portal вынесен из clipped editor в modal container.
По prototype review возвращены отдельные fieldName/jiraFieldName controls,
их изменения живут в draft. Раскрытый inspector показывает тот же сырой sample
JSON; native CM6 Find оформляется существующими host tokens и literal-search
variant, не отдельным viewer.
Guest cold-init имеет 5 s deadline, выполнение — 1 s interrupt + 3 s worker
watchdog. Фактические результаты, visual matrix и оставшиеся ограничения —
в prototype evidence; это не принятие engine как production dependency.

## Complexity Tracking

Нет исключений из действующих правил. Два осознанных расширения:
CM6 JSON adapter вместо самодельного DOM tree/search и изолированный guest engine
вместо выполнения JS в UI realm. Оба имеют alternatives/rationale в research;
вторая зависимость не принимается без G1. Полноценный backend, AST rewrite
пользовательских маппингов и generic store framework отвергнуты.
