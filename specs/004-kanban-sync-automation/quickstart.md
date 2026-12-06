# Quickstart / validation guide

Это план проверок будущей реализации. Новые test suites ниже ещё не созданы; успешное выполнение здесь не заявляется.

## Prerequisites and safety

- Независимый source checkout вне vault `.obsidian`; Yarn из `package.json`, Node 22+ для native runner.
- Native runner требует Obsidian, Xvfb и существующие prerequisites из `tests/e2e/run-board.sh`.
- Только свежие disposable vault/profile и loopback fake Jira, без рабочих credentials и live Jira mutations.
- Подготовка после реализации: `yarn install --frozen-lockfile`, `yarn build`. Если dependency добавляется впервые, сначала согласованное изменение `package.json`/`yarn.lock` через Yarn, а не frozen install старого lock.
- `E2E_WORKDIR` всегда новый абсолютный путь внутри workspace `tmp/`; native evidence сохраняется там.

## First complete scenario — import, not the full feature

**Минимальные prerequisites**: existing configured Jira/status board, один mode-select shell, import panel с prefilled connection, captured GET, shared filename/template mapper, create-only materializer, scoped cache stamp и confirmed board-binding. Не нужны scheduler, все cron presets или полный каталог indicator.

Предусмотренная новая native suite: `tests/e2e/board/v2-issue-import.mjs`. После её реализации:

```bash
E2E_WORKDIR="$PWD/tmp/004-first-import-01" bash tests/e2e/run-board.sh --suite v2-issue-import
```

1. Использовать текущий fixture server с вымышленным issue; requests идут через production HTTP path, не подменённый service callback.
2. Открыть добавление карточки в actual Obsidian, переключить select на импорт.
3. Убедиться, что connection уже выбран. Ввести только ключ, отправить.
4. Проверить request ledger: GET к выбранному account, ни одного issue POST/PUT/transition.
5. Проверить файл в effective board folder: default filename равен обычному `generateFilenameFromTemplate`, поля/sections получены из Jira.
6. Прочитать `.base` и plugin data: exact path/ctime binding и scoped stamp соответствуют выбранному account. Canonical status не равен принудительно исходной колонке.
7. Убедиться, что карточка отображается без unbound warning, если входит в фильтры; открыть заметку только явным действием.
8. После последней UI-правки снять и лично просмотреть normal/narrow, EN/RU, light/dark screenshots, включая focus mode-select/submit.

**Maintainer review point**: показать работающий импорт и readback/evidence, остановиться для приёмки этого slice, если сопровождающий явно не отменил этот review point. Остальные user stories всё ещё в полном scope.

## Subsequent functional scenarios

### Import/regressions

- Первый default A → вручную выбрать B → import → закрыть/открыть и plugin restart → default B.
- Поменять select на A и отменить: следующий default остаётся B. Jira-create и global connection change не меняют память import.
- Одинаковый key на двух accounts; custom filename; коллизия пути; existing note вне global issuesFolder; invalid key, 404/403, changed credentials, stale origin, mode switch и late response.
- Binding/stamp save failure после materialization: файл сохранён, partial result честный; retry/restart не создаёт дубль.
- Конкурентные board/ordinary/batch imports одного captured issue с разными destination folders: проверить оба порядка, общий reservation, максимум один новый файл, корректный stamp и отсутствие nested-lock deadlock. Same key разных accounts остаются независимыми.
- Existing local/Jira-create + unknown/recover suites проходят без ослабления.

### Indicator/routing

Предусмотренная новая suite: `v2-unbound-indicator`.

Показать local(no key), ordinary-with-key, stale/ambiguous и resolved рядом. Переключить view setting, reload Base, подтвердить неизменные capabilities. Проверить длинный title, timer, menu/diagnostics, nested/drag ghost.

Для routing использовать offered transition fake Jira и отсутствие local binding: мышь и keyboard move показывают missing-binding explanation без POST. Затем добавить binding и убрать offer: показывается transition-unavailable. Structural/ambiguity reasons не меняются.

### Automation without an open board

Предусмотренная новая suite: `v2-folder-automation`.

1. Native settings: добавить disabled rule, явно выбрать fixture folder, валидный cron и catch-up; включить.
2. В папке: чистая Jira-note с proof/baseline, key-only note, локальная note, edited note, вложенная папка, другой captured account, pending note.
3. Закрыть все board leaves. Реально дождаться одного minute-boundary запуска (без monkeypatch service/clock для этого smoke).
4. Проверить production ledger и persisted file readback: только разрешённая note обновилась, no-op bytes/mtime не менялись; protected cases skipped с причинами.
5. Active editor/focus/cursor и набор вкладок не менялись; per-note notices отсутствуют; summary соответствует файлам и ledger.
6. Restart disposable plugin/host: правила/claim/history сохранены, обработанный slot не replay.
7. Для missed schedule native fixture cursor в прошлом допустим: catch-up on → один run, off → ноль GET до future slot. Отдельно проверить реальный unload/reload после claim и interrupted summary.
8. Во время запроса изменить rule/редактировать note; late response не записывает stale данные.
9. Ordinary converter field error при успешном command return и edit между frontmatter/body phases не создают baseline; readback одного позднего snapshot не разрешает background overwrite. Проверить complete verified receipt и отдельный no-op bootstrap.
10. Rule A получает 429/Retry-After; B того же account, включая после restart/delete/recreate A, не делает GET раньше not-before. Другой account продолжает; shorter header не сокращает pause. Проверить delta/date/invalid header и fail-closed cooldown save failure.
11. При catchUp=false обычные 30/45/60s evaluations и blur/focus не теряют due. В deterministic scheduler tests проверить границы gap 89999/90000ms и строго past/точно now; native smoke проверяет focus и настоящий unload/resume без подмены production dispatch.

### Cron/editor

Пять unit families, names/ranges/lists/steps, complex valid cron, impossible February 31, day 31 across months, DOM/DOW OR, секундные/Quartz extensions rejected.

Общие preview/runtime проверки в отдельных process timezone `Europe/Berlin`, `America/New_York`, UTC; spring gap и fallback civil dedup. Library-only probes из research — не замена тестам production adapter.

Native editor roundtrip simple→cron→simple сохраняет три даты; complex cron не теряется. Даты и timezone читаемы на узком экране; invalid draft не заменяет сохранённое правило.

## Targeted and completion commands

После появления новых tests:

```bash
yarn test tests/__tests__/automation
yarn test tests/__tests__/kanban/statusRoutingV2.test.ts tests/__tests__/kanban/statusRefresh.test.ts
yarn test tests/__tests__/file_operations/scopedImport.test.ts
```

Уже существующие native regression suites:

```bash
E2E_WORKDIR="$PWD/tmp/004-creation-regression-01" bash tests/e2e/run-board.sh --suite ordinary-import,v2-creation,v2-jira-creation,v2-routing-editor,v2-status-refresh
```

Финальные gates:

```bash
yarn test
yarn build
yarn lint
yarn validate_locale_once
node --test tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs
E2E_WORKDIR="$PWD/tmp/004-native-all-01" bash tests/e2e/run-board.sh --suite all
git diff --check
```

Существующие baseline lint warnings отличать от новых failures, не отключать правила/проверки ради зелёного результата. Scope integration API tests не запускать против live Jira без разрешения.

Повторить affected native flows на поддерживаемой host matrix 1.10.3/default и 1.15.1/Minimal, затем полную matrix согласно текущему project gate. Способ выбора host/profile брать из действующего runner/reference, не выдумывать environment switches.

## Evidence and completion

- Сохранить reports, request ledger, persisted file/settings comparisons и screenshots в `tmp/004-*`; краткий воспроизводимый итог в `docs/testing/kanban-sync-automation-20261201.md` (создать при фактической проверке).
- Лично просмотреть свежие screenshots после последней UI-правки; keyboard/focus, normal/narrow, EN/RU, light/dark, overlays/clipping/scroll.
- Измерить 60s due-start bound при свободной и освобождённой очереди; 1000 targets/20 rules, no-op mtime, no scan на idle ticks.
- Обновить `.opencode/skills/jira-sync/references/kanban.md` (creation/indicator/routing), `references/ordinary-sync.md` (shared pull/evidence) и сфокусированную automation reference с реальными owners/checks/limitations; добавить краткий routing link в skill entry. Обновить EN/RU user guides.
- Не объявлять feature complete по unit counts. Если host недоступен — visual acceptance unverified с точным blocker; rollout в рабочие vaults только для полностью проверенного согласованного runtime, не в рамках этого плана.
