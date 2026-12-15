# Validation quickstart: related-issue mapping

**Status**: [Приёмка завершена](evidence.md#final-acceptance) с принятым ограничением по Obsidian 1.10.1. Матрица ниже —
инструкция для воспроизведения, а не отчёт о прохождении проверок.
Фактические проверки и ограничения: `specs/007-related-issue-mapping/evidence.md`.

## 1. Prerequisites and safe environment

- Node 22+, Yarn 1.22.22 и `yarn install --frozen-lockfile`.
- Существующий native runner `tests/e2e/run-isolated.sh`, fake Jira и Obsidian/CDP.
  Проверять фактическую версию через `environment.app.obsidian`.
- Все данные fictional, адреса только loopback и `example.test`.
  Рабочие Jira/account/vault settings не читать и не изменять ради сценария.
- До начала UI implementation снять исходный mapping modal. Не устанавливать
  preview сборку в работающий пользовательский Obsidian.
- Fixture generation, scripted command invocation, ledger и screenshots —
  расширения существующего e2e harness, не новый тестовый runtime.
- Перед любым suite выполнить T001: существующий `tests/e2e/run-isolated.sh`
  должен исключать private configs до копирования и очищать child environment
  явным allowlist, с `RUN_INTEGRATION_TESTS=false`. Bootstrap contract использует
  synthetic tree/env, не реальные secrets. Режим `--check` реализован в T001;
  он запускает проверки в той же безопасной копии
  без Obsidian. Credentials исходного repo не удалять и не редактировать.

## 2. First complete scenario — maintainer review gate

Минимальная fixture пара:

| Задача    | Содержимое                                                                                |
| --------- | ----------------------------------------------------------------------------------------- |
| `ENG-101` | основная задача; description содержит `https://docs.example.test/spec/fallback`           |
| `ANA-201` | связанная задача типа `Task`; `customfield_12345` = `https://docs.example.test/spec/full` |
| Связь     | `ENG-101.fields.issuelinks` содержит outward `Relates` → `ANA-201`                        |
| Template  | `spec_url: ""`, key/summary/status и `jira-sync-line-spec_url`, личный текст              |

API v2 description — строка; v3 fixture — корректный ADF. Source metadata в
существующем редакторе: kind link, type name `Relates`, outward; имя единственного источника скрыто.
To Jira для этого derived поля явно `null`. From Jira, пример пользовательского
mapping, **не реализация resolver**:

```javascript
(issue, api_version, data_source, related) => {
	const source = related.one((candidate) => candidate.fields.issuetype?.name === 'Task');
	const specification = source?.fields.customfield_12345;
	if (typeof specification === 'string' && specification !== '') return specification;
	const description =
		api_version === '3' ? adfToMarkdown(issue.fields.description) : jiraToMarkdown(issue.fields.description ?? '');
	return description.match(/https:\/\/docs\.example\.test\/spec\/[A-Za-z0-9_-]+/)?.[0] ?? '';
};
```

Это правило извлечения намеренно узкое для fictional fixture; оно не является
универсальным «найти полное ТЗ в любой description». Для рабочего проекта автор
mapping задаёт свой тип задачи, custom field и pattern/другую трансформацию.

### Проверяемый путь

1. В реальном authoring modal ввести source config и manual main/related JSON;
   получить `.../full` офлайн. Ledger содержит ноль запросов из preview.
2. Выбрать fictional connection/main key, явно Fetch related; проверить источник,
   result и read-only JSON. Набор links не порождает новые notes.
3. Save, закрыть и перезагрузить plugin в throwaway host. Reopen сохраняет точные
   source/expression; reload сам не исполняет выражение и не fetch источники.
4. Импортировать `ENG-101` **настоящей production-командой**. Проверить чтением файла:
   frontmatter и body содержат `.../full`, ключ принадлежит ENG, личный текст цел.
5. Изменить только field ANA на `.../updated`, не меняя ENG.updated; full refresh
   production-командой даёт новую ссылку.
6. Очистить поле ANA: next full refresh даёт `.../fallback`. Удалить подходящую
   связь и повторить: тот же разрешённый fallback.
7. Вернуть связь и настроить ANA GET → 403, 404, 429, network error и controlled
   delayed response за пределами deadline: каждый необходимый source failure
   оставляет все bytes существующей заметки прежними, не применяет fallback и не
   выдаёт success/verified baseline. Для нового импорта failure не создаёт note.
8. Восстановить источник и повторить: обновление работает без пересохранения mapping.
   Ledger: ноль issue mutations, ноль запросов к другому account, ноль notes ANA.
9. Проверить dirty-close/cancel/retry, switching sample/config во время запроса,
   late guest response и unload: нет позднего Save/result/Notice.
10. До MVP review проверить запрет related-derived status/key/move roles через
    ordinary status command, board move/recovery/creation readback: ноль mutations
    и local writes при отклонённой роли. Эти guards не откладываются до этапа C.

**Точка остановки**: показать этот работающий сценарий сопровождающему, включая
свежие screenshots и file readback/ledger. Только после принятия расширять parent,
subtasks, агрегации и background matrix. Отказ/поправки обновляют design/checkpoint,
а не обходятся зелёными unit-тестами.

### Authorized live v3 review fixtures

По отдельному разрешению сопровождающего созданы две тестовые задачи:
основная и источник. Их ключи указаны в локальном отчёте о подготовке данных.
Это исключение из offline-политики §1, только для этих synthetic issues.
Проверенная сборка установлена в закрытый `dev`; настройки и заметки не менялись.

1. Открыть `dev`, выбрать подключение **Dev Jira Cloud v3**.
2. Создать mapping `spec_url`; Jira field/tag оставить пустым, To Jira — `null`.
3. Включить related sources: type `Relates`, direction `outward`. Имя для одного источника не требуется.
4. From Jira:

```javascript
(issue, api_version, data_source, related) => {
	const source = related.one();
	const specification = source?.fields.customfield_10046;
	if (typeof specification === 'string' && specification.trim() !== '') return specification;
	const description = adfToMarkdown(issue.fields.description);
	return description.match(/https:\/\/specs\.example\.invalid\/[^\s<>]+/)?.[0] ?? '';
};
```

Обе задачи имеют тип `Task`. Для preview выбрать основную задачу, загрузить её,
затем явно **Fetch related**. На неподдерживаемой версии host preview может быть
недоступен; Save и runtime mapping от этого не отключаются.

Сохранить mapping. Для проверки результата в body добавить в свой тестовый template
маркер `` `jira-sync-line-spec_url` ``; импортировать/полностью обновить основную задачу.
Заметка источника автоматически создаваться не должна.

| Проверка                  | Действие и ожидаемый результат                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| Полная ссылка             | Исходное значение содержит `?rev=1&mode=review#acceptance` без обрезания                               |
| Только источник изменился | Изменить его текстовое поле `customfield_10046`, full refresh основной задачи должен увидеть изменение |
| Пустое поле               | Очистить поле источника: результат равен полному fallback URL из description основной задачи           |
| Нет связи                 | Удалить только тестовую связь: тот же fallback; затем восстановить                                     |
| Направление               | При выборе `inward` для основной задачи нет совпадений; вернуть `outward`                              |
| Ошибка alias              | В выражении указать другой alias: ошибка, существующая заметка не изменяется                           |
| Число `0`                 | Отдельный mapping с `related.one()?.fields.customfield_10047 ?? 99` возвращает `0`, не `99`            |

Две задачи не дают сценария неоднозначности с двумя источниками. Ошибки
403/404/429/timeout проверены изолированным suite; не имитировать их изменением
рабочих прав, credentials или удалением задач. URL fictional, открывать их не нужно.

## US2: ручное ревью без Jira

1. Открыть новый маппинг в настройках. Не сохранять, если нужен только просмотр.
   Выбрать режим JSON основной задачи, вставить
   `tests/e2e/fixtures/related-mapping/main.json`.
2. Включить связанные источники и настроить четыре:
   `upstream` — родитель; `parts` — подзадачи; `outbound` — `Relates`, outward;
   `incoming` — `Blocks`, inward.
3. В ручной связанный JSON вставить
   `tests/e2e/fixtures/related-mapping/related.json`. Для «В Jira» задать `null`.
   Для «Из Jira»:

```javascript
[
	related.one('upstream')?.fields.customfield_12345,
	related.all('parts').reduce((total, item) => total + item.fields.customfield_12345, 0),
	related.one('outbound')?.fields.summary,
	related.one('incoming')?.fields.summary,
].join(' | ');
```

4. Ожидается `Parent value | 8 | Outgoing | Incoming`. Проверить сворачивание
   источников, выбор основного/связанного JSON/`parts`, Copy и разворачивание.
   В отдельной временной проверке «Из Jira» ввести `related.all("parts").length`:
   ожидается `2`. В «В Jira» `typeof related` даёт `"undefined"`.
5. Проверить подсказки после `related.all("parts")` через Ctrl+Space/Tab:
   вставляются реальные пути `[0]`/`[1]`. Удалить один элемент из manual snapshot:
   временная проверка меняется на `1`, устаревшая подсказка `[1]` исчезает.
   Несовпадающие имена/некорректный снимок должны блокировать preview.
6. Закрыть и выбрать отказ от черновика: это ревью не требует новых сохранённых
   настроек или Jira-запросов. Save/restart/import отдельно проверены automated
   suite на loopback Jira; не выполнять импорт fictional ключей в рабочий Jira.

## 3. Planned targeted/native commands

Существующие regression owners доступны уже сейчас; безопасный способ запуска
ниже доступен после T001. `related_check` — сокращение вызова existing runner,
а не отдельная система тестирования.

```bash
related_check() { bash tests/e2e/run-isolated.sh --check "$@"; }
related_check yarn test tests/__tests__/settings/mappingRecords.test.ts tests/__tests__/settings/mappingPreview.test.ts tests/__tests__/settings/mappingAuthoring.test.ts --maxWorkers=2
related_check node --test tests/e2e/isolated-checkout.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs
```

После реализации создать **новую** suite
`tests/e2e/board/v2-related-mapping.mjs`; существующий
`tests/e2e/cdp-board.mjs:boardSuites()` автоматически обнаруживает `v2-*.mjs`.
Проверить присутствие имени в его списке; в shell runner второй registry не нужен.
Затем:

```bash
E2E_LOCALE=en E2E_WORKDIR="$PWD/tmp/related-mapping-en" bash tests/e2e/run-isolated.sh --suite v2-related-mapping
E2E_LOCALE=ru E2E_WORKDIR="$PWD/tmp/related-mapping-ru" bash tests/e2e/run-isolated.sh --suite v2-related-mapping
```

Новые run directories должны быть свежими. Suite должна лично проверяемыми
captures покрывать normal/narrow, light/dark, loading/empty/failure/ambiguity и
состояние после последней UI-правки. Новое имя не выдавать за уже существующий flag.
В итоговом gate повторить прежние `v2-mapping-authoring`, `v2-mapping-preview`,
`v2-mapping-drafts`, `v2-mapping-inspector` на свежих workdirs.

## 4. Remaining approved coverage

| Группа            | Обязательные проверки                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| Relations         | inward/outward, type filtering, parent, subtasks, no recursion, self/cycle                               |
| Collections       | `.all` aggregate, `.one` predicate, 0/1/2 matches, duplicates dedup, stable order                        |
| Failure semantics | failed alias vs ready empty, caught error latch, unused failed alias, no partial collection              |
| Limits            | 4/5 sources, 20/21 issues, 100/101 relation records, input bytes/depth/nodes, logical deadline           |
| Physical reads    | max 2 in-flight, timeout не освобождает permit, late response не пишет                                   |
| Scope             | same key two accounts, mismatch self/id, credential/base/API change, closed modal/rule/plugin            |
| Settings          | Save/reload, rename/remove, unknown metadata, future/corrupt schema, no builtin fallback                 |
| Legacy identity   | unchanged source functions/builtin digests/legacy signature arrays; no sources without feature           |
| Projection        | failure before any write, template change during fetch, file reuse/edit, ownership change, exact receipt |
| Refresh           | manual full, dependent changed-only, background full, local drift/editor/journal blocks                  |
| Imports           | ordinary/batch, board/folder materializer, partial main upgrade, no source notes                         |
| Narrow callers    | move/status/recovery rejects derived roles before mutation; unrelated roles unchanged                    |
| Post-create       | one scoped POST only, captured readback, failure reports created-but-incomplete without replay           |
| Privacy           | no credentials/raw samples in logs/persistence; no source URL fetch; report bounded codes                |

Helper parity проверяется только на fixed authored corpus; пользовательский JS
не исполняется в host как «эталон» preview. Изменения source selection metadata
должны менять fingerprint; unrelated saves не должны менять legacy fingerprints.

Post-create — отдельная regression проверка уже существующей команды создания:
один основной POST разрешён её явным запуском в fictional fixture, а не новым
related reader. SC-005 для чтения/preview/import по-прежнему требует ноль mutations;
related feature ни в одном сценарии не изменяет задачу-источник или связи.

## 5. Final engineering gates

```bash
related_check() { bash tests/e2e/run-isolated.sh --check "$@"; }
related_check yarn test --maxWorkers=2
related_check yarn lint
related_check yarn validate_locale_once
related_check node --test tests/e2e/isolated-checkout.test.mjs tests/e2e/related-mapping-parity.test.mjs tests/e2e/builtin-mapping-provenance.test.mjs tests/e2e/cdp-client.test.mjs tests/e2e/scanner-preflight.test.mjs tests/e2e/version-gate.test.mjs tests/e2e/obsidian-delivery.test.mjs
related_check bash -e -c 'yarn scanner:tools; yarn scanner:preflight'
related_check yarn build
related_check yarn audit
git diff --check
```

Scanner install/preflight выполняются в одной sanitized копии, чтобы не потерять
установленный toolchain между отдельными ephemeral invocations.

Build в safe checkout/изолированном runner; не переписывать runtime работающего
vault. Предусмотренные новые Node/contracts suites включить в существующие CI
job owners при реализации, не заводить параллельный workflow.

Physical Android, точный minimum host и live Jira Cloud/DC подтверждаются только
реальными отдельными проверками по `docs/testing/device-and-live-jira.md`.
Нужные разрешения запрашиваются отдельно; отсутствие такой evidence честно
ограничивает acceptance claim. Никаких испытаний на рабочих задачах по умолчанию.

## 6. Evidence and completion

Для Android подготовьте отдельный vault по `docs/testing/device-and-live-jira.md`.
В `tests/e2e/cdp-android-mapping.mjs` передайте `--runtime` с каталогом проверенной
сборки, `--port`, `--vault-name`, `--report` и `--shot`. На неподдерживаемой
комбинации версий явно добавьте `--expect-preview unavailable`. Для каждого
поворота и темы задайте отдельные имена отчёта и снимка. Вручную проверьте
касания переключателя, выбор источника и прокрутку. Сценарий CDP не подтверждает
физическое касание. Минимальный desktop проверяйте только с
`OBSIDIAN_EXPECTED_VERSION=1.10.1` и фактической версией приложения в отчёте.

Держать один checkpoint в этой feature: принятый сценарий, следующий этап,
suite/artifact paths, фактические host versions, status и ограничения.
Ephemeral fixture screenshots/ledger должны содержать только fictional данные.
Для UI оценить не только DOM geometry, но и иерархию, фокус, overflow, контраст,
длинные RU тексты и overlays. Физический mobile не заменять desktop viewport.

Перед объявлением реализации законченной обновить действующие project skills
и EN/RU guides фактическими contracts, entry points и проверенными pitfalls.
Spec/design описывают согласованный дизайн; сами по себе не доказывают shipped behavior.
