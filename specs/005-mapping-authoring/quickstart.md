# Quickstart / validation guide: 005

Это guide для non-product spike и будущих implementation checks, **не инструкция
по запуску уже готового продуктового редактора**. Сейчас продуктовый код не изменён. Не запускать
отсутствующие команды/suites как готовые; существующие baseline команды ниже
отмечены отдельно.

## Prerequisites and safety

- Node 22+, Yarn 1.22.22, root checkout вне vault `.obsidian`.
- Existing native harness requirements: installed Obsidian, Xvfb, CDP,
  loopback fake Jira. Проверять реальный `environment.app.obsidian`, не
  название executable/ASAR.
- Новый приватный `tmp/005-<scenario>-<run>` под репозиторием для evidence,
  никогда не рабочие notes, profiles, credentials или live Jira.
- Read-only plan не разрешает installation в рабочий vault, restart приложения,
  push/tag/publish. Для feasibility/prototype получить отдельное согласие M003.
- Host screenshot inspection обязательна после последнего UI edit; если
  host/device недоступен, acceptance unverified, не mock pass.

## 1. Baseline commands — существуют сейчас

Из корня репозитория:

```bash
yarn install --frozen-lockfile
yarn test tests/__tests__/tools/convertFunctionString.test.ts tests/__tests__/tools/sectionTools.test.ts tests/__tests__/kanban/compiledMappings.test.ts tests/__tests__/kanban/userMappings.test.ts tests/__tests__/kanban/propertyOwnership.test.ts --maxWorkers=2
yarn test tests/__tests__/kanban/timekeepFormat.test.ts tests/__tests__/kanban/timekeepCards.test.ts --maxWorkers=2
node --test tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs
```

Это baseline/regression, не доказательство будущей feature. Перед первым
UI edit посмотреть действующие mapping/fetch/test settings в безопасном
изолированном host, сохранить краткую visual baseline, не redesign по памяти.

## 2. G1: preview feasibility — после разрешения эксперимента

Разрешение получено с tasks-поручением. Desktop probe теперь существует:

```bash
yarn --cwd tests/e2e/prototype/mapping-authoring install --frozen-lockfile --ignore-scripts
node --test tests/e2e/prototype/mapping-authoring/guest.test.mjs
yarn exec tsc -- --noEmit --skipLibCheck -p tests/e2e/prototype/mapping-authoring/tsconfig.json
E2E_DESIGN_PROBE=mapping-authoring E2E_WORKDIR="$PWD/tmp/mapping-probe-fresh" bash tests/e2e/run-isolated.sh --suite mapping-authoring
```

Последняя команда создаёт новый isolated vault/profile, выполняет интерактивный
сценарий и закрывает свой host; screenshots/report остаются в E2E_WORKDIR.
Directory должен быть новым. Probe также регистрирует команду
`Mapping authoring prototype: Open mapping authoring prototype` только в своём
throwaway vault; не устанавливать его в рабочий профиль.

Owner: `tests/e2e/prototype/mapping-authoring.mjs` в существующем isolated runner.
Standalone исчезнувший design-probes runner не восстанавливать.
`cdp-board.mjs` содержит allowlisted mapping-authoring probe с sourceLayout guard;
не разрешать произвольный путь/код из env variable.

Задачи probe:

1. Offline initialize embedded engine/worker, подтвердить отсутствие download.
2. Передать fixture issue и expression, получить реально вычисленный value.
3. Прогнать threat corpus из [authoring contract](contracts/authoring.md),
   проверить input/source/output/heap/stack/time limits и UI responsiveness.
4. Сравнить four helpers/builtin mappings с current production на тех же
   fixtures для API2/API3, без production writers; reference evaluation
   допускается только для authored trusted fixtures, не hostile snippets.
5. Проверить repeat/cancel/unload/context switch и leak-free disposal.
6. Измерить bundle increment, cold init, steady state; аудит license/dependencies.
7. Отдельно проверить desktop/minimum host/physical mobile capabilities,
   зафиксировать available/unavailable reasons.

Expected: capability report содержит реальные passes/failures и ограничения.
Нет current-host sandbox claim по одному upstream README или Node unit test.
Если G1 fail — UI probe может показывать макет с явным label, но не
«успешный тест». Изменять production evaluator до G3 нельзя.

## 3. G2: первый законченный пользовательский сценарий

**Минимальный сценарий**: fixture issue → один fromJira draft → completion
вложенного поля → явный Test → соседний результат/ошибка без saves/writes.

Минимальные prerequisites: общий sample controller и captured read context,
one-row native Modal workspace, CM6 completion, proved G1 runner, result
provenance/stale states. Полные builtins каталоги, toJira note reader и Apply
не prerequisites первого сценария.

1. Через View raw issue mechanism загрузить `DEMO-1` с loopback fixture Jira.
   Issue: nested `fields.summary`, `fields.customfield_demo.value`, arrays,
   `0`, `false`, `null`, special-name keys.
2. Открыть editor, создать один draft, набрать `issue.fields.` и выбрать
   вложенный путь. Убедиться, что подсказки у cursor и source identity видна.
3. До Test проверить отсутствие expression execution и записи mapping settings.
4. Явно запустить Test: получить expected fixture value рядом.
5. Ввести неправильный путь/ошибку и снова Test: получить понятную ошибку.
6. Сменить sample/connection во время pending fetch; draft не теряется,
   old completion/result stale, late response не подменяет current data.
7. Закрыть через Escape/backdrop/back: Cancel оставляет draft; prompt Apply
   в non-product prototype не выполняет настоящий settings commit.
   Если Apply пока макет, явно указать, какие close-path проверки ещё не приняты.
8. Сравнить before/after note и settings **mapping payloads**; read-only flow
   не пишет ни mappings, ни заметки. Ledger допускает только sample/auth read
   requests существующего transport, но никаких Jira mutation calls или
   guest-initiated network. Не путать refresh session cookie с сохранением draft.

**G3 maintainer review point**: показать реальный scenario, ошибки/unsupported,
cancel/scroll/completion placement и evidence, остановиться для approval.
Прототип board из 001 не approval нового editor.

Visual matrix: normal 1440×900 и narrow около 390×844, EN/RU × light/dark.
Проверять hierarchy, wrapping, keyboard Tab/arrows/Enter/Escape, visible focus,
tooltip touch alternative, focus trap/return, popup portals at edges,
fold/search/scroll и disabled states. Physical mobile отдельно от narrow desktop.
Сохранить screenshots и лично просмотреть; не ограничиваться геометрией/DOM.

## 4. Production acceptance после G3 и отдельного разрешения

| Scenario                            | Expected / proof                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Apply / Discard / failed save       | exact expected-snapshot commit; no silent hide/init save; retained failed draft                                                   |
| Ownership/settings races            | commit-time revalidation; conflict preserved; unrelated settings intact                                                           |
| Builtin copy / collision            | original immutable; rename/confirmed replacement in draft; Cancel no changes                                                      |
| Both directions/API versions        | visible argument source; manual and selected note value; known helper parity                                                      |
| Note source                         | one snapshot read; no processFrontMatter writes; modify/rename/delete invalidation                                                |
| Independent temporary tests         | add/edit/remove/reset; no saved mappings changed                                                                                  |
| Missing/null/false/zero/empty       | distinguishable results; unsupported types explicitly labelled                                                                    |
| Inspector                           | 1 MiB/depth10, keys+values matches ≤1 s; folds reveal; copy full exact; JSON syntax colors и distinguishable matches в light/dark |
| 100 mappings / all growing settings | inventory bounds; all records/actions reachable; no portal clipping                                                               |
| No-data/error/unavailable host      | explanations, drafts retained, no unsafe fallback                                                                                 |
| Close/unload/popout                 | cleanup, no late publish; normal Cancel; forced unload no autosave                                                                |

Новые suites зарегистрировать в existing runner, выбрать names при tasks phase;
не вводить второй E2E framework. Только после parity удалить old Test component,
его стили/locales и проверить no callers через sourceLayout.

### Измерения T017/T048

- До измерений согласовать приёмочный desktop и записать CPU/RAM/OS,
  Obsidian/Electron/build revisions, viewport/theme/locale и fixture hash в
  `specs/005-mapping-authoring/acceptance.md`. Смена устройства не сохраняет pass.
- **SC-001 ≤180 s**: 3 независимых прохода из чистой authoring session с
  загруженным synthetic sample; старт — показ editor до ввода пути, конец —
  пользователь выбрал nested completion, увидел ожидаемый value, затем
  диагностируемую expression error рядом с тем же draft. Фиксировать каждый
  интервал и действия; все 3 ≤180 s. Sample fetch/login исключены явно.
  Это human interaction acceptance, автоматический script не заменяет её.
- **Completion ≤200 ms**: на готовом индексе того же nested/special-keys fixture
  30 реальных keyboard prefix changes; начало — input event, конец — первый
  rendered frame с актуальными options для данного prefix/sourceRevision.
  Сохранить все интервалы, max и p95; каждый ≤200 ms, stale popup не считается.
  Время build индекса записать отдельно, не прятать его в warmup latency.
- T048 проверяет timing reports T017, а не только факт прохождения suite.
  Нет human/device evidence — критерий unverified.

### Adoption и приватность

T019 pure normalization предшествует T016. Для T016 добавить suite
`v2-mapping-preview` в существующий native runner и выполнить gate §8
[authoring contract](contracts/authoring.md): legacy/helpers corpus,
host-memory/repeated-disposal measurements, offline/limits и target matrix.
До принятого решения Test остаётся unavailable; unsafe fallback запрещён.
Численные memory thresholds — запланированные критерии, не результаты run7.

T017/T034 добавляют synthetic privacy-sentinels и проверяют diagnostics/exports
по §9 того же контракта; T049 проверяет окончательный exported artifact set.
No-write hashes сами по себе не подтверждают отсутствие логирования.

## 5. Timekeep regression

Fixture: correct completed 2 min + reversed completed interval. Expected
initial sum 2 min, warning с сообщением о неполноте, Start доступен.
Start → наблюдать current timer → Stop → reopen: новый корректный completed
period, старая история неизменна по значениям/unknown fields.
Дополнительно nested groups, два trackers, corrupt structure, concurrent edit,
future active start, strict note-copy: [contract](contracts/timekeep.md).

Существующие native команды (после изменений, новый evidence dir на каждый run):

```bash
E2E_WORKDIR="$PWD/tmp/005-timekeep-card-run1" bash tests/e2e/run-isolated.sh --suite v2-timekeep-card
E2E_WORKDIR="$PWD/tmp/005-timekeep-proof-run1" bash tests/e2e/run-isolated.sh --suite v2-timekeep-proof
```

Добавить warning-cycle acceptance в owner suites; наличие текущего suite не
означает, что он уже покрывает новый warning. Проверить актуальность screenshot
после последних UI edits. Wrapper использует собственную временную копию
checkout; не направлять его в working vault и не копировать приватные fixture data.

## 6. Release validation

Первый обязательный regression: `kanbanNoteActions.ts` lookbehind заменить
эквивалентным безопасным line split, проверить LF/CRLF, trailing/no newline,
markers, fence examples и strict tracker removal. Не менять minimum version.

Будущие `scanner:preflight` / delivery verifier ещё **не существуют**.
После реализации их callable interface и проверяемые exits соответствуют
[release contract](contracts/release.md); first scanner run фиксирует все
Error, Warning dispositions и coverage. Пропущенная проверка блокирует.
Новый release — новая версия, старые tags/assets immutable.

T028 заканчивается локальной проверкой scanner/CI, не требует T049.
T047–T049 — pre-release gate всех US1–US7, включая fixtures delivery verifier
T029; actual delivery в этот момент not-run. Только после T049 и отдельного
release consent выполняется T030. Публикация не prerequisite pre-release pass.

После разрешённой публикации: проверить listing; установить из Community Plugins
в чистый vault **без sideload и включения plugin**; сверить version и hashes.
Public page Current version, GitHub draft, RSS и green CI не доказательство
exact-version delivery. На отказ/задержку/сбой сохранить typed state и next action.
Через 24 h без confirmation — blocker, не бесконечное ожидание.

## 7. Final suite / evidence

Существующие команды для production gate, не выполняемые автоматически в plan:

```bash
yarn test --maxWorkers=2
yarn lint
yarn validate_locale_once
yarn build
node --test tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs
yarn audit
git diff --check
```

Evidence package:

- commit/tool/host versions, accepted payload hashes, actual capability matrix;
- tests, loopback request ledger и no-write before/after proof;
- personally inspected fresh screenshots + concise visual verdict;
- helper parity/budget reports, Timekeep before/after expected values;
- scanner raw report/dispositions и delivery evidence, если был publish;
- explicit unverified states (minimum host/mobile/live Jira не симулировать);
- updated current project skills и docs, без сырого issue/note content в публичных
  артефактах. Runtime fixture data только вымышленные.
