# Quickstart / validation guide: 005

Guide для isolated implementation checks и исторического non-product spike.
Текущий production candidate: compact inventory, selected-record modal, оба
направления, automatic preview и explicit Save. Человеческое review принято с
timing disposition в `acceptance.md`. Authority: `review-refinements.md`.
Non-product §2 не является описанием текущего product UX.

Current native commands (fresh directory для каждого запуска, сериализованно):

```bash
E2E_APP_ASAR="$HOME/.var/app/md.obsidian.Obsidian/config/obsidian/obsidian-1.15.1.asar" E2E_WORKDIR="$PWD/tmp/005-review-fresh" bash tests/e2e/run-isolated.sh --suite v2-mapping-authoring
E2E_APP_ASAR="$HOME/.var/app/md.obsidian.Obsidian/config/obsidian/obsidian-1.15.1.asar" E2E_WORKDIR="$PWD/tmp/005-security-fresh" bash tests/e2e/run-isolated.sh --suite v2-mapping-preview
```

Для bundled 1.12.7 убрать `E2E_APP_ASAR`, задать
`OBSIDIAN_EXPECTED_VERSION=1.12.7`; проверить фактическую версию в report.
Runner использует owned Xvfb/X11, не пользовательский Wayland compositor.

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

**Минимальный сценарий**: inventory → selected record → fixture issue →
completion → automatic preview обоих направлений → explicit Save/readback.

Минимальные prerequisites: общий sample controller и captured read context,
one-row native Modal workspace, CM6 completion, proved G1 runner, result
provenance/stale states. Полные builtins каталоги и toJira note reader
не prerequisites первого сценария.

1. Через View raw issue mechanism загрузить `DEMO-1` с loopback fixture Jira.
   Issue: nested `fields.summary`, `fields.customfield_demo.value`, arrays,
   `0`, `false`, `null`, special-name keys.
2. Открыть editor, создать один draft, набрать `issue.fields.` и выбрать
   вложенный путь. Убедиться, что подсказки у cursor и source identity видна.
3. До Save проверить отсутствие записи mapping settings; preview исполняется
   только в QuickJS/WASM, не в host realm.
4. Дождаться debounced результата; manual JSON value проверяет To Jira.
5. Ввести неправильный путь/ошибку: получить понятную ошибку автоматически.
6. Сменить sample/connection во время pending fetch; draft не теряется,
   old completion/result stale, late response не подменяет current data.
7. Close с правками: Continue оставляет форму; Discard закрывает без Save.
   Затем Save/reopen проверяет точный readback; confirmed delete удаляет запись.
8. Сравнить before/after notes и settings **mapping payloads**: только явные
   выбранные операции меняют mappings, notes не меняются. Ledger допускает только sample/auth read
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

Реализация и initial QuickJS risk/target policy разрешены. Native
`v2-mapping-authoring` проверяет automatic preview/Save/readback/privacy/timing;
`v2-mapping-preview` проверяет production client/Worker через test-only corpus
driver, включая real modal cycles. Cleanup исправлен уменьшением guest stack
до 64 KiB; T016 security gate пройден. Index/completion timing измерены; T017
human review/SC-001 accepted with the documented exception, не три точных
≤180s прогона. Exact Android target принят; остальные targets не выводятся из него.
Решение:
`specs/005-mapping-authoring/preview-adoption.md`. Рабочий vault этим этапом
не обновлять; команды запускать только в fresh isolated workdir.

| Scenario                            | Expected / proof                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Per-record Save / Discard / failed save | exact expected-snapshot commit; no silent hide/init save; retained failed form                                                 |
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

### Lifecycle T060 / desktop portion of T022

```bash
E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/005-drafts-en" bash tests/e2e/run-isolated.sh --suite v2-mapping-drafts
E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/005-drafts-ru" bash tests/e2e/run-isolated.sh --suite v2-mapping-drafts
```

The existing runner supplies 1000 ms fake-Jira latency for this suite unless
explicitly overridden. The GET must remain in flight when the plugin is unloaded.
Checks cover mapping/registry changes before and inside serialization, dirty
Escape/backdrop, queued Save cancellation and late real sample/guest delivery.
The guest result is genuinely executed before being held at its delivery boundary.
Compare exact plugin data and all note/Base hashes; inspect conflict/Discard
screens in both locales/themes at 1440/390. Already-dispatched filesystem writes
are not rollbackable; physical mobile-back still requires a real device.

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
Решение принято; непроверенные host targets остаются unavailable. Unsafe fallback запрещён.
Численные memory thresholds — запланированные критерии, не результаты run7.

T017/T034 добавляют synthetic privacy-sentinels и проверяют diagnostics/exports
по §9 того же контракта; T049 проверяет окончательный exported artifact set.
No-write hashes сами по себе не подтверждают отсутствие логирования.

## 5. Timekeep regression

### Large statistics report (first T061 scenario)

```bash
E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/005-report-scale-en" bash tests/e2e/run-board.sh --suite v2-settings-scale
E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/005-report-scale-ru" bash tests/e2e/run-board.sh --suite v2-settings-scale
```

Real note fixtures contain 20 periods, 80 groups and 1720 entries. Verify the
single report scroll region (448 px at the fixture viewport), Enter/Space group
toggles, PageDown scrolling, reachable final entry and following settings,
unchanged note/settings bytes and no Jira requests. Inspect both themes at
1440 and 800 px desktop viewports; the latter has approximately 392 px plugin
content alongside the real host navigation. This is not a mobile claim.
Physical-phone checks remain mandatory before publication. This report suite
does not close the automation/layout/100-mapping portions of T061.

Folder inventory and shared-chevron correction:

```bash
E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/005-folder-inventory-en" bash tests/e2e/run-board.sh --suite v2-settings-inventory
E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/005-folder-inventory-ru" bash tests/e2e/run-board.sh --suite v2-settings-inventory
```

Uses 100 persisted disabled rules and real folders, not scheduled/live requests.
Check the bounded rule list, Add outside it, PageDown, last-rule keyboard Edit
and native Cancel, Add/Cancel without saves; both shared-chevron directions,
a real transform transition and reduced motion. Preserve per-result Details/
search; do not conflate their scroller with the whole rule inventory.
Rerun `v2-settings-scale` after shared icon styles change to retain report parity.

Remaining layout/mapping scale:

```bash
E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/005-layout-scale-en" bash tests/e2e/run-board.sh --suite v2-settings-layout-scale
E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/005-layout-scale-ru" bash tests/e2e/run-board.sh --suite v2-settings-layout-scale
E2E_WORKDIR="$PWD/tmp/005-layout-regression" bash tests/e2e/run-board.sh --suite v2-us7
```

The scale suite uses 8 rows / 24 open fields with long preview values and
100 exact multiline mapping records. Verify global row/preview bounds,
PageDown and visible tails, outer add/Apply/Discard, draft-only keyboard reorder,
explicit Apply and persisted reopen. The board dialog must retain its actual
native modal scroll owner without another bounded row scroller; inspect the
ancestor, not an assumed `.modal-content` selector. Last-record keyboard Edit
must show exact full source rather than its clipped inventory excerpt.
Check both themes at 1440/800 desktop widths in each locale; physical phone
remains deferred until before publication. Keep the existing US7 drag/defaults/
conflict/lost-ack/Refresh/readback tests rather than duplicating their coordinator.
Rerun `v2-mapping-inspector` for current-candidate 1 MiB JSON/search/copy evidence.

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

Warning-cycle acceptance вызывается `v2-timekeep-card` через `proveHistoryWarning`
и `inspectHistoryWarning` из `v2-timekeep-proof.mjs`; standalone proof проверяет
взаимодействие с нативным Timekeep. Проверить актуальность screenshot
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
