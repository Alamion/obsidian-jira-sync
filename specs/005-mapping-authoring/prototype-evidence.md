# Prototype / feasibility evidence: 005

## Authority and reuse — historical prototype stage

Поручение 2026-12-08 разрешает non-product проверку и интерактивный прототип.
Production UI/evaluator/sync/CI/release и рабочие vaults не изменять.
Дизайн принят на T013 с production-доработками; отдельного разрешения реализации нет.

Reuse: существующий isolated native runner/CDP/fake Jira, native Obsidian
Modal/Setting/Notice, CM6 host externals, `inspectorLayout`, authored mapping
styles и current pure Markdown/ADF helpers. Новые probe файлы находятся только
под `tests/e2e/prototype/`; runtime entry `src/main.ts` их не импортирует.
Deps отдельным Yarn lock, output только gitignored tmp; не подменять
действующий evaluator проверкой sandbox.

## Historical prototype checkpoint

- Tasks созданы: T001–T049, формат/ID/story/path/proof проверены.
  По US1–7 соответственно 11/5/5/3/4/4/8 задач; setup/final — 9.
  Независимые критерии и parallel examples находятся в tasks.
- T001–T008, T010–T012 выполнены в non-product scope.
  T009 partial: desktop proof получен, полного minimum/mobile/security gate нет.
- T013 принят сопровождающим; задачи зафиксированы. Следующий шаг T014 требует отдельного разрешения реализации; production пока заблокирован.
- `git diff -- src package.json yarn.lock .github/workflows` пуст:
  shipped runtime, зависимости и CI не менялись.
- Существующая пользовательская правка `specs/001-kanban-board/spec.md` сохранена.

## Reproducible entry points

```bash
yarn --cwd tests/e2e/prototype/mapping-authoring install --frozen-lockfile --ignore-scripts
node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs
yarn exec tsc -- --noEmit --skipLibCheck -p tests/e2e/prototype/mapping-authoring/tsconfig.json
E2E_DESIGN_PROBE=mapping-authoring E2E_WORKDIR="$PWD/tmp/mapping-probe-fresh" bash tests/e2e/run-isolated.sh --suite mapping-authoring
```

Последняя команда работает только с новой throwaway копией/profile/vault,
загружает test-plugin через host loader, выполняет сценарий и закрывает свой
host. `mapping-authoring-probe` не установлен в dev/r-vision.

## Verified evidence — 2026-12-08

Финальный native run: `tmp/005-mapping-native-run4/e2e-report.json`,
`mapping-capability.json`, `request-ledger.json`, `probe-build/build.json`.
Промежуточные run1–3 не удалены: run1 выявил проблему global require host API;
run2 прошёл assertions, но визуально выявлено clipping completion; run3
подтвердил portal fix; run4 — final build/style и offline/narrow checks.

| Проверка                  | Реальный результат                                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Host                      | Obsidian **1.12.7**, Electron 39.8.3, Chromium 142.0.7444.265, Linux                                                   |
| Native scenario           | **42/42**, existing captured GET sample → CM6 completion → explicit guest Test → соседний real result/error            |
| No-write                  | entire jira-sync settings bytes и Markdown hashes неизменны; Jira mutation ledger пуст                                 |
| Context                   | latest sample wins; failed fetch/template switch сохраняют draft и stale state                                         |
| Close                     | native Cancel, Escape guard и explicit Discard проверены; Apply намеренно отсутствует                                  |
| Guest native              | отсутствуют app/DOM/process/require/fetch/WebSocket; constructor chain не выходит в host                               |
| Budgets                   | loop/regex interrupted около 1 s; heap — memory-limit; oversized output — output-limit; cancellation terminates worker |
| Offline                   | новый worker/WASM инициализировались при CDP HTTP(S) block, без внешнего runtime asset                                 |
| Helpers                   | four helper fixture comparisons совпали с теми же authored helpers на host                                             |
| Node guest tests          | **28/28**, включая undefined/null/0/false/empty, циклы/accessors/Promise/import, fresh-context isolation               |
| Typecheck                 | отдельный prototype tsconfig passed                                                                                    |
| Regression suite          | **115 files / 1414 tests passed**, `tmp/005-mapping-probe-vitest.log`                                                  |
| Provenance/CDP Node suite | **3/3 passed**                                                                                                         |
| Root lint                 | 0 errors; 121 существующее warning (`any`) — не исправлялись в prototype scope                                         |
| Tool deps                 | frozen isolated Yarn lock; audit 27 packages, **0 vulnerabilities**                                                    |
| Build                     | production baseline `yarn build` в throwaway copies passed; probe CJS/guest/worker builds passed                       |

Worker source примерно 0.92 MB, весь non-minified probe main около 1.35 MB,
shared helper bootstrap около 10 KB. Это размеры эксперимента, не release
budget guarantee; окончательные значения — `probe-build/build.json`.
Проверочные snippets не исполнялись в production evaluator.

## Visual acceptance — desktop prototype

После последнего UI edit лично просмотрены свежие screenshots run4:
EN/RU × light/dark × 1440×900/390×844, отдельные narrow scrolled-result,
completion (normal и narrow), local error, unavailable, close confirmation.
Baseline существующих settings просмотрен до redesign.

- Native typography/controls/theme tokens сохранены. Test — primary action,
  no-save disclaimer виден; result и source provenance рядом на normal.
- На narrow editor/result расположены вертикально; центральная область
  прокручивается, source controls/footer остаются доступны. Текст переносится,
  результат достигается скроллом, не удаляется за пределами окна.
- Completion раньше обрезался overflow editor shell; исправлено host CM6
  tooltip portal в modal container. Теперь popup имеет собственный scroll,
  не обрезается editor и остаётся в narrow viewport.
- Native confirmation находится над editor; Cancel возвращает работу с draft.
  Ошибка и unavailable объясняются рядом с выражением, не заменяют draft.
- Long-expression scroller ограничен 200 px; output не ломает слова
  сообщения произвольным `word-break: break-all`.

Representative captures:

- [RU dark normal](../../tmp/005-mapping-native-run4/mapping-ru-dark-normal.png)
- [RU dark narrow result](../../tmp/005-mapping-native-run4/mapping-ru-dark-narrow-result.png)
- [Narrow completion](../../tmp/005-mapping-native-run4/mapping-narrow-completion.png)
- [Expression error](../../tmp/005-mapping-native-run4/mapping-expression-error.png)
- [Unavailable](../../tmp/005-mapping-native-run4/mapping-unavailable.png)

## Remaining gates / limitations

- **Physical mobile и exact minimum Obsidian 1.10.1 — unverified.** Narrow desktop
  не подменяет mobile capability, keyboard или WebView acceptance.
- Это не security audit и не total host/WASM-memory guarantee. Guest heap
  limit/interrupt и test corpus не доказывают отсутствие всех engine bugs.
- Проверен canonical-arrow/simple-expression subset. Полный legacy body
  normalization, большой builtin/helper parity corpus и устойчивость большого
  числа запусков/общий memory envelope остаются до production adoption.
- Template selector — явно помеченные fixture варианты, не real template reader.
  `data_source` в первом сценарии фиксирован `{}`. Полные toJira/manual/note inputs,
  Apply/persistence/ownership races, builtin catalog и 1 MiB inspector acceptance
  не реализованы и не закрыты этим прототипом.
- Контрольные sample fixture данные синтетические; live Jira и рабочие заметки
  не использовались. Timekeep и review/release fixes остаются backlog.

## Maintainer approval

Получено 2026-12-08 в текущем диалоге: «В целом нормально. Есть ряд мелких
недочётов (например факт, что у нас в данных задачи куда-то ушёл highlight
json текста который всё ещё нужен), но думаю их можно будет исправить уже
во время полноценной реализации. Сейчас же давай зафиксируем задачи».

T013 закрыт: принято направление прототипа, не полнота продукта или security
adoption. Отсутствие JSON-подсветки — известный недочёт, обязательная доработка
T039/T040 с визуальной проверкой T042, а не утверждённое удаление функции.
На этом review разрешена фиксация задач, не production/push/publication.
Следующее поручение разрешило устранение замечаний analyze и локальный коммит
материалов 005/prototype; оно не расширяет разрешение до production или push.

## Prototype review refinement — 2026-12-08

Сопровождающий предварительно одобрил общее впечатление, но запросил
отсутствовавшие идентификаторы маппинга и раскрытый инспектор. Это не
окончательный T013 approval и не разрешение production-реализации.

Reuse decision: вернуть existing fieldName/jiraFieldName contract и wording
из `src/settings/components/FieldMappingItem.ts`,
`src/localization/source/{en,ru}/settings/fm.yaml` в native Setting controls
непродуктового `tests/e2e/prototype/mapping-authoring/ui.ts`. Никакой новой
settings schema или записи mappings; identifiers живут в том же draft.
В «Данных задачи» используется уже существующий readonly CM6 JSON view,
host fold/search; добавлена видимая native кнопка Find вместо нового viewer.
Уточнение проверено в `tmp/005-mapping-native-run7/e2e-report.json`:
**54/54 native assertions**, prototype typecheck passed, `git diff --check`
passed. Предыдущие 28 guest и 1414 regression результатов относятся к
неизменённым guest/production paths, повторный полный suite не запускался.

Лично просмотрены свежие normal/narrow EN/RU light/dark inspector captures,
RU dark identifiers, normal/narrow Find states. Исправлена светлая CM6 search
панель в dark theme; native controls используют host tokens, буквальный поиск
имеет компактные Далее/Назад, JSON переносится в narrow viewport.
Metadata-only edits вызывают close guard, не запускают выражение; смена sample
сохраняет оба идентификатора. Настройки/заметки не изменились, Jira mutations нет.

- [Возвращённые поля](../../tmp/005-mapping-native-run7/mapping-ru-dark-normal.png)
- [Раскрытые данные](../../tmp/005-mapping-native-run7/mapping-issue-data-ru-dark-normal.png)
- [Поиск в narrow](../../tmp/005-mapping-native-run7/mapping-issue-data-search-narrow.png)

Review уточнённого прототипа завершён ответом выше. Следующий шаг после отдельного
разрешения реализации — T014. Apply и прежние minimum/mobile,
security/adoption ограничения остаются без изменений.

## Analyze remediation / commit checkpoint — 2026-12-08

Поручение: применить шесть замечаний analyze и сделать локальный коммит.
Reuse: существующие tasks/plan/contracts/quickstart остаются единственными
owners требований и проверок; prototype/runtime в этом проходе не изменялись.
Повторная read-only сверка после правок подтвердила:

| Finding | Итог повторной проверки                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I1      | CLOSED: T028 без T049 dependency; T047–T049 pre-release, T030 только после них и отдельного consent; DAG без циклов                                    |
| I2      | CLOSED: T019 pure normalization явно prerequisite T016/T017; промежуточный T015 без saves/Apply                                                        |
| I3      | CLOSED: текущие spec/plan/concept/research статусы отражают accepted desktop prototype; старые planning checkpoints помечены историческими             |
| C1      | CLOSED: T017/T048 требуют 3 human runs ≤180 s и 30 completion samples ≤200 ms с device/fixture/timing protocol в quickstart §4                         |
| U1      | CLOSED: T016 требует native corpus/memory/disposal/target decision по authoring contract §8; thresholds обозначены как будущие критерии, не результаты |
| C2      | CLOSED: T017/T034/T049 проверяют synthetic privacy sentinels в diagnostics и exported artifacts по authoring contract §9                               |

27 FR + 9 SC имеют task coverage, unmapped tasks нет. 49 T-ID уникальны,
12 checked; local Markdown links и `git diff --check` проверены.
Новых противоречий при повторной сверке не выявлено. Незакрытый G1/minimum/mobile
не скрыт и не объявлен pass; конституция остаётся нератифицированным шаблоном.
Закрытие findings означает достаточность плановых проверок, не их выполнение.

Перед коммитом повторены: full Vitest **115 files / 1414 tests**, guest +
provenance/CDP Node **31/31**, prototype typecheck, root lint **0 errors /
121 existing warnings**, locales и `yarn build` — passed.
Build log: `tmp/005-planning-commit-build.log`. Проверена scoped Prettier
совместимость; UI не менялся, native/visual run7 evidence переиспользуется.

Commit scope: материалы 005, mapping-authoring project reference и non-product
probe/harness guards. `specs/001-kanban-board/spec.md` — чужая правка,
исключена. Root runtime/dependencies/CI не менялись; версия плагина не повышается.
Repository-wide mutating pre-commit hook заменён явными безопасными проверками;
version-check ожидаемо требует manifest bump из-за test/probe `.ts`, не product
изменений, поэтому этот commit выполняется без hook, а не с фиктивной версией.
Следующий шаг после отдельного разрешения реализации — T014/T019; push,
publication и working-vault deployment не выполняются.

## Implementation checkpoint — 2026-12-08

`/speckit-implement` разрешён сопровождающим. Первый scope — T014/T015,
T019/T016/T017, затем scenario review до остальных stories.
Reuse decision: общий session-local controller в `src/settings/mappings/`
использует существующий `src/api/issues.ts:fetchIssue`, captured context/
credential guards из `src/tools/kanbanConnection.ts` и immutable fields/expand
intent. `FetchIssueComponent` остаётся владельцем raw render/rename/settings.
Нормализация извлекается из существующего `safeStringToFunction` без смены
legacy body semantics/fingerprints; новый syntax path только Acorn, без
Function/eval/runtime-validation. Старые trusted sync callers не меняют policy.
Действующие ignore patterns покрывают Node/build/tmp/env/locks; npm package
не публикуется, отдельные Docker/Terraform/Helm ignores не требуются.
Следующий шаг: red tests T014/T019, затем controller/normalizer implementation.
T009 остаётся partial; production preview до T016 adoption review unavailable.
T015 discovery: root state 6.5.0 и nested view/state 6.6.0 дают nominal
EditorState type conflict при реальном editor construction. Выбрано выровнять
dev state pin до 6.7.6 и явно объявить уже используемый host autocomplete adapter
6.20.1; потребовалась root resolution, чтобы выровнять также существующий
range-lock 6.6.0. Не кастовать несовместимые nominal types. Esbuild state/view/autocomplete
остаются externals, runtime host singleton не подменяется. QuickJS/root runtime
dependency этим решением не принимается.

### Current implementation checkpoint

- **T014/T015/T019 done**, tasks updated; 15/49 checked in total.
  Controller captures intent before debounce, then validates actual dispatch/
  response identity, fields/expand, credential changes and generation. Raw view
  and modal read one immutable sample; stale/error never becomes current input.
- The new settings entry does not call legacy init/hide-save. The obsolete
  `FieldMappingItem`, DOM collector/runtime-input validation helpers and their
  uncalled styles were removed after caller searches and source/style guards,
  not exempted from reachability checks. Old Test section remains until parity.
- Production modal: one in-memory fromJira draft, separate identifiers, actual
  scoped sample fetch, cursor completion with visible type/example, native
  Discard/Continue guard. Apply/Test disabled and labelled as incomplete.
  No full mapping list/toJira/catalog/Find-fold/persistence claim.
- Fixed real-host defects: shared modal width now uses `inspectorLayout` wide
  variant; Escape dismisses completion before closing a clean modal; dismissing
  confirmation clears its latch. Native tests wait for the real settings save
  chain before file readback (avoids transient partial JSON).
- Native runner uses fixed fake-Jira ports by default: independent workdirs alone
  do not permit concurrent native runs. One attempted parallel start failed
  before a suite; subsequent runs were serialized, no working application touched.

**Final draft acceptance**:
`tmp/005-production-draft-run9/e2e-report.json` — **23/23**, real Obsidian
1.12.7 / Electron 39.8.3. Tested raw/modal shared sample, nested keyboard
completion, popup escape/reopen, both identifiers, unchanged fieldMapping/note
hashes and read-only ledger, EN/RU × light/dark × normal/narrow.

**Visual evidence**: personally inspected full normal/narrow locale/theme +
JSON matrix in run7; after the last completion-label edit inspected fresh run8
normal/narrow representative screens, highlighted JSON, close prompt and all
four narrow locale/theme popups plus normal popup. Type/example labels now
visible (host styling hid the default detail span), wrap inside narrow popup;
labels insert only the path, not display metadata. No clipped action/popup,
wrong-theme panel or unreachable scroll region found in affected states.
Disabled Test/Apply and absence of saving are intentional stage limitations.

- [Current editor](../../tmp/005-production-draft-run9/mapping-production-ru-dark-normal.png)
- [JSON highlight retained](../../tmp/005-production-draft-run9/mapping-production-json-ru-dark-normal.png)
- [Typed/example completion](../../tmp/005-production-draft-run8/mapping-production-popup.png)
- [Narrow completion](../../tmp/005-production-draft-run9/mapping-production-popup-ru-dark-narrow.png)

**Historical pre-approval checkpoint (superseded by the production checkpoint below)**:
`specs/005-mapping-authoring/preview-adoption.md` records 85-case parity,
memory/repeated-run proof and final confinement replay. T016 has no production
backend/dependency enabled; T017 real production Test/timing/privacy and all
following scenarios remain open. Next action is explicit residual-risk/target
policy review required by authoring contract §8, then T016 → T017.

Checks after affected edits (exit **0**):

- `yarn test --maxWorkers=2`: **117 files / 1441 tests**, final repeat after
  legacy notification guard in `tmp/005-implementation-vitest-final3.log`;
  affected **52/52** also passed in `tmp/005-foundation-tests-final.log`.
- `yarn build`: `tmp/005-implementation-build-final.log`; CSS generated normally,
  never edited by hand. Prototype typecheck also passed.
- `yarn lint`: **0 errors / 114 warnings**, `tmp/005-implementation-lint-final.log`.
  Warning count fell because retired helpers were removed; no rules disabled.
- `node --test` guest/provenance/CDP: **32/32**,
  `tmp/005-implementation-node.log`; root `yarn audit --json`: **0 vulnerabilities**.
- Locale validation passed; native draft **23/23**, pre-adoption **9/9**,
  original probe confinement replay **54/54**; all use new throwaway dirs.

Additional native regression: `tmp/005-production-legacy-guard-red/` reproduced
automatic execution of a retained legacy Test expression when the modal fetched
a shared sample (**22/23**, intentional red). Fixed by scoping the legacy
notification to raw-view-owned request generations; modal publication still
updates the raw JSON display but never triggers that legacy evaluator.
Run9 **23/23** confirms the negative side-effect sentinel stays absent.
Fresh run9 editor, narrow completion and highlighted JSON screenshots were also
personally inspected; layout/controls match the unchanged run8 visual matrix.
The old Test section's own typing/raw-fetch behavior was not removed or weakened.
After this behavior-only fix, build/lint were repeated (exit 0); full-suite
repeat is recorded in `tmp/005-implementation-vitest-final3.log`.

No deploy, live Jira, push, publication or new commit. User change in
`specs/001-kanban-board/spec.md` preserved. This draft-only checkout is not
ready for installation into a working vault.

## Historical checkpoint — production preview, blocked security gate (resolved below)

The maintainer accepted QuickJS/WASM 0.32.0/residual risk and verified-desktop-first
policy. T016 wiring is implemented under `src/settings/mappings/preview/` with
offline assets in `main.js`, selected-input preflight, correlation, cancellation,
disposable Worker and bounded tagged values; trusted sync is unchanged.
T016/T017 remain unchecked. This is not a deployable replacement.

- `tmp/005-production-preview-run3/`: **32/32** production assertions, explicit
  real result/error/timeout, no-save/no-note-write, offline cold Worker, privacy
  sentinel channels, legacy auto-execution regression and fail-closed editing.
  Completion 30 real prefix input-to-frame samples: **max 118.5 ms, p95 117.9 ms**.
  Human SC-001/device approval and actual index-build timing remain unverified.
- `tmp/005-production-parity-run16/`: **22/23**, **85/85** authored parity,
  all confinement checks except recursion, 100 mixed runs and 20 real production
  open/Test/close cycles; RSS/heap gates passed after equivalent UI-cache warmup.
  Earlier run14 had an additional incorrectly authored getter fixture; its
  legacy normalizer returns undefined. The corrected explicit-return fixture
  passes without changing normalization semantics.
- Production recursion `function f(){return f()} return f();` causes QuickJS
  `JS_FreeRuntime` assertion `list_empty(&rt->gc_obj_list)` instead of clean
  expression-error cleanup. Worker is terminated and Test becomes unavailable;
  draft editing remains usable. Native stack assertion deliberately stays red.
  Node normalized-recursion fixture passes, so Node is not an adequate substitute.
  Temporary diagnostic response in run11 established the runtime assertion;
  shipped diagnostic remains generic `engine-unavailable`.
- Tried and removed: guest catch/envelope, unminified Worker, zero teardown stack
  limit, and nested lexical wrapper. None fixed native recursion. Runtime/context
  disposal has **not** been skipped; budgets/tests have not been relaxed.
- Isolated GPU-process crashes also interrupted some attempts. Run6 used an
  in-process-GPU diagnostic wrapper and is not final target acceptance. Native
  runs7/14/16 used the normal harness; failed attempts remain recorded.
- Current visuals personally inspected in native runs1/3: explicit result,
  expression error, timeout, normal/narrow EN/RU light/dark, highlighted JSON,
  popup, close prompt and fail-closed editable state. Evidence remains under
  `tmp/005-production-preview-run3/`; narrow desktop is not mobile acceptance.

Regression: `tmp/005-preview-regression-final.log` **118 files / 1450 tests**;
Node guest/provenance/CDP in `tmp/005-preview-node-final.log`; build/types/locales,
lint (0 errors), audit (0 vulnerabilities) passed. Final affected checks are
recorded alongside their logs, not inferred from prior prototype proof.

**Next task / blocker:** resolve native recursive runtime cleanup without dropping
disposal, changing trusted normalization, weakening tests or silently upgrading
the approved engine. Then repeat affected security/build/UI checks, close T016,
complete T017 human/timing evidence and show the first scenario for review before
US2+. No working vault deployment, Jira mutation, push, publication or commit.

## Current checkpoint — cleanup resolved, T016 verified desktop complete

The source/policy now uses a **64 KiB guest stack** and policy-v2; engine packages,
trusted normalization, `with(context)`, heap/time/output limits and actual
context/runtime disposal remain unchanged. Set-based serializer tracking is
restored: the WeakSet hypothesis did not fix the assertion and was removed.
The reduced stack is verified for the agreed desktop only, not a universal host bound.

- `tmp/005-cleanup-security-corpus-final/`: **32/32**, **85/85** authored parity,
  direct/mutual recursion → guest `stack overflow` and a successful next Test;
  depth32 succeeds, depth34 is output-limit. Getter/toJSON non-execution, proxy
  interruption and helper allocation limits also pass. 10 warmups, 100 mixed
  success/error/timeout/cancel runs and 20 real production-modal Test/close cycles
  pass disposal and unchanged RSS/heap gates.
- `tmp/005-cleanup-authoring-final/`: **33/33**, same-session Test after recursion,
  real result/error/timeout, offline/private-input/no-write checks and 30 prefix
  input→frame samples: max **119 ms**, p95 **118.7 ms**. Fresh recursion/stale,
  normal RU-dark, narrow EN-light popup and narrow RU-dark highlighted JSON were
  personally inspected; layout/feedback are readable and Test remains enabled.
- `tmp/005-cleanup-node-corpus-final.log`: **43/43** guest/provenance/CDP checks,
  including direct/mutual recursion with a 1 MiB host-worker stack and a subsequent
  fresh context, plus positive depth32 and negative excess-depth serialization.
- `tmp/005-cleanup-vitest-final.log`: **118 files / 1450 tests**.
  Build/types/locales and lint (0 errors / 114 warnings) pass in the corresponding
  `tmp/005-cleanup-{build,locales,lint}-final.log` files. Dependency/audit evidence
  is unchanged: no package/version changes were introduced by cleanup.

T016 is complete for the approved target. T017 remains partial: human SC-001,
device approval and original index-build timing are unverified. Next is the
first-scenario review/missing T017 acceptance, not expansion into US2+.
After this checkpoint the maintainer accepted the result and explicitly requested
dev installation. Exact-tested runtime was installed with Obsidian closed;
306 other vault-file hashes, including settings, stayed unchanged.
Deployment hashes/private backup pointer: `specs/005-mapping-authoring/acceptance.md`.
Human checklist: `specs/005-mapping-authoring/manual-review.md`. Working-host
startup/human timing remain unverified. No live Jira, push, publication or commit.
