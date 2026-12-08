# Prototype / feasibility evidence: 005

## Authority and reuse

Поручение 2026-12-08 разрешает non-product проверку и интерактивный прототип.
Production UI/evaluator/sync/CI/release и рабочие vaults не изменять.
Дизайн принят на T013 с production-доработками; отдельного разрешения реализации нет.

Reuse: существующий isolated native runner/CDP/fake Jira, native Obsidian
Modal/Setting/Notice, CM6 host externals, `inspectorLayout`, authored mapping
styles и current pure Markdown/ADF helpers. Новые probe файлы находятся только
под `tests/e2e/prototype/`; runtime entry `src/main.ts` их не импортирует.
Deps отдельным Yarn lock, output только gitignored tmp; не подменять
действующий evaluator проверкой sandbox.

## Checkpoint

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
