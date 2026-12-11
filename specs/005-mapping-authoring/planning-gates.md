# Historical planning gates: mapping authoring

Текущий executable backlog: `specs/005-mapping-authoring/tasks.md`.

**Статус:** discovery, clarify и Phase 0/1 design выполнены. Product implementation не
разрешена этим списком. Scope-концепт: `specs/005-mapping-authoring/concept.md`;
межфункциональная сверка: `specs/backlog-reconciliation.md`.

## Унаследованные требования

Незавершённые 001 T009/T095/T096/T099–T101/T105–T116 переходят сюда без закрытия;
issue-inspector portions T098/T104 требуют выделения из history acceptance.
Актуальные dispositions всех ID: `specs/001-kanban-board/tasks.md`.
Номера 001 не перенумеровывать и не считать выполненными по факту переноса.
T097/T102/T103 и history portions T098/T104 остаются отдельным backlog.

## До feature code

- Дополнение 2026-12-08: US7/FR-023–027 — release readiness и подтверждение
  доставки через Obsidian. До реализации включить в research/plan:
  проверить статусы 1.8.0/1.9.0 и причину отсутствия в каталоге;
  устранить все Error, разобрать Warning, оценить официальный CI;
  спроектировать pre-release scanner gate и post-publication проверку точной
  версии с ограниченным ожиданием и явным blocker вместо ложного success.
  Реестр исходного отчёта, owners/reuse и upstream discovery:
  `specs/005-mapping-authoring/release-readiness.md`.
  Это не авторизация публикации или изменения remote.

- Дополнение scope от 2026-12-07, исправленное сопровождающим: US6/FR-021 в
  `specs/005-mapping-authoring/spec.md` — воспроизвести и исправить блокировку
  управления Timekeep при ошибке завершённого интервала (startTime > endTime).
  Показывать предупреждение, сохранять запуск/стоп новых корректных интервалов,
  не менять старую завершённую историю. Согласовано: сумма только корректных
  интервалов, предупреждение об исключённых ошибочных и неполноте суммы (FR-022).
  Текущие владельцы: `src/kanban/integrations/timekeep.ts`,
  `src/kanban/integrations/timekeepFormat.ts`;
  регрессии: `tests/__tests__/kanban/timekeepFormat.test.ts`,
  `tests/__tests__/kanban/timekeepCards.test.ts`.
  `validTimerData` сейчас отвергает весь набор при endTime < startTime;
  кнопка отключается при отсутствии block.data. `toggleTimer` при остановке
  завершает все активные листья выбранного счётчика, а не только созданный
  данной сессией интервал; старые завершённые листья не меняет.
  Первоначальная гипотеза о nested отозвана. Это не расширение Timekeep history.

- [x] M001 Сверить текущие owners, scope US9/US10 и shipped поведение.
      Проверено: textarea, highlighted JSON, hide-save, separate fromJira-only
      debounced tests; нет нового sample controller/editor/isolated preview/Apply UI.
      Доказательства: E9 и dispositions в `specs/001-kanban-board/tasks.md`;
      текущая карта `.opencode/skills/jira-sync/references/mapping-authoring.md`.
- [x] M002 Согласовать открытые границы до фиксации implementation plan:
      обязательность fold при Find, исключение/включение отдельного Timekeep history,
      builtins read-only/selective import/name conflicts, явные тестовые входы обоих
      направлений/API/data_source. Зафиксировать решения в concept/spec, не ослаблять
      требования 001 молча. Gate: явное решение сопровождающего.
      Решения: `specs/005-mapping-authoring/spec.md`, Clarifications 2026-12-07–08.
      Find + fold обязательны; отдельный Timekeep history исключён;
      builtins read-only + selective copy с переименованием/подтверждением замены
      в черновике; оба источника toJira, существующий fetch issue для fromJira,
      видимые API/data_source входы. Отдельно включено исправление FR-021/022.
- [ ] M003 Подготовить specification/feasibility plan для isolated explicit preview:
      capability на поддерживаемых hosts, helper parity, cancellation/timeout/output
      limits и неподдерживаемые targets. Старый design-probes runner отсутствует;
      переиспользовать действующую изоляцию/harness и согласовать эксперимент.
      Gate: проверяемый контракт изоляции; никаких main-realm/bare-worker fallback
      утверждений о sandbox и никаких production изменений evaluator.
- [x] M004 Подготовить и проверить в реальном Obsidian непродуктовый интерактивный
      прототип: sample → один fromJira draft с подсказками → явный тест →
      соседний результат/ошибка без saves/note/Jira writes. Если evaluator feasibility
      ещё не доказана, явно отделить макет результата от реального выполнения.
      Gate: свежие лично просмотренные normal/narrow EN/RU light/dark screenshots,
      keyboard/scroll/portal/error states, сохранность draft при сменах контекста.
      Desktop evidence: `specs/005-mapping-authoring/prototype-evidence.md`.
      M003 остаётся partial (minimum/mobile/full adoption proof); M005 закрыта ниже.
- [x] M005 Показать прототип и получить approval до production editor/evaluator.
      Старый board prototype и согласие выбрать 005 не являются таким approval.
- [x] M006 После решений/прототипа составить полный implementation task plan:
      sample controller/completions, drafts/Apply, оба направления и временные тесты,
      builtin browsing/import conflicts, bounded inspector, real ownership UI-races,
      lifecycle/locales/mobile capability/no-save-no-write acceptance. Удалять старую
      test section только после parity. Уточнить technology/dependency по discovery,
      а не автоматически повторить устаревшие CM6/probe пути из 001.
      План T001–T049 зафиксирован; открытый G1/adoption явно остаётся prerequisite
      T016. Это завершение планирования, не разрешение реализации.

## Порядок и точка остановки

### Tasks/prototype checkpoint — 2026-12-08

Текущее поручение разрешило non-product spike и prototype при генерации tasks.
Создан `specs/005-mapping-authoring/tasks.md`, 49 T-ID; настоящая desktop
демонстрация и результаты — `specs/005-mapping-authoring/prototype-evidence.md`.
T013/M005 согласованы 2026-12-08 с переносом мелких недочётов (обязательная
JSON-подсветка T039/T040/T042) в реализацию. Задачи зафиксированы, отдельное
разрешение production ещё не получено; M003 и production adoption не
объявлены завершёнными на основании desktop run.

### Historical plan checkpoint — 2026-12-08 (до desktop prototype)

- Phase 0/1 артефакты: `specs/005-mapping-authoring/plan.md`,
  `specs/005-mapping-authoring/research.md`,
  `specs/005-mapping-authoring/data-model.md`,
  `specs/005-mapping-authoring/contracts/authoring.md`,
  `specs/005-mapping-authoring/contracts/timekeep.md`,
  `specs/005-mapping-authoring/contracts/release.md`,
  `specs/005-mapping-authoring/quickstart.md`.
- M003 planning portion подготовлена. Практическая feasibility не выполнялась,
  поэтому M003 не закрыта: следующий шаг — согласованный non-product isolation
  spike G1 и первый сценарий G2, затем явный review/approval G3 (M005).
- Выбор дизайна: native Modal workspace из Field mappings для guarded close,
  CM6 editor/JSON inspector; QuickJS/WASM только кандидат spike, не утверждённая
  production dependency. Старый evaluator/validator не использовать как sandbox.
- Release research: 1.9.0 имеет public Risks scorecard и недоступную установку,
  явный rejected verdict не доказан; review 1.8.0 неизвестен. Preflight сохраняет
  raw Error severity/coverage; доставка требует listing + exact-version native install.
- `.specify/memory/constitution.md` — незаполненный шаблон; соблюдены реальные
  AGENTS/skills, конституция не выдумана. Runtime/CI/host не изменялись.
- Evidence текущего этапа — repository/source и public read-only research,
  проверка связности документов и `git diff --check`; visual/runtime acceptance
  **не выполнялась**, это документационный этап.

### Specify checkpoint — 2026-12-06

- Активная ветка: `005-mapping-authoring`; активная feature SpecKit переключена на 005.
- Подготовлены `specs/005-mapping-authoring/spec.md` и
  `specs/005-mapping-authoring/checklists/requirements.md`.
- Проверены текущие owners/callers: `src/settings/JiraSettingTab.ts`,
  `src/settings/components/FieldMappingsComponent.ts`,
  `src/settings/components/FieldMappingItem.ts`,
  `src/settings/components/TestFieldMappingsComponent.ts`.
  Будущее расширение переиспользует существующие контракты маппингов,
  подключения и native settings; отдельный preview требует новой проверки
  безопасности, а не переноса текущего evaluator.
- Clarify завершён 2026-12-08: FR-017 согласован — Find и fold обязательны,
  поиск раскрывает выбранное совпадение в свёрнутой ветке; копирование полное.
  Checklist: 16/16. Следующий шаг — M003: план и feasibility безопасного preview.
  M002 закрыта; feasibility M003, прототип M004 и approval M005 не выполнены.
- Clarify 2026-12-07: FR-009 согласован — fromJira переиспользует получение
  issue по ключу из View raw issue data, без обязательного связывания UI-полей;
  toJira получает ручное значение или поле существующей заметки только для чтения.
- FR-015 согласован: выборочное копирование builtins в черновик; при конфликте
  новое имя или явное подтверждение замены. Действующие настройки меняет только Apply.
- Feature code, прототип, deployment и live Jira не выполнялись.

Текущий итог: M001/M002/M004/M005/M006 завершены, M003 partial.
Согласованы desktop prototype и задачи; `/speckit-implement` теперь разрешён,
T014/T015/T019 выполнены. T016 ожидает engine/target review, T017 открыт;
T030 выполняется после T049. Live Jira, установка/перезапуск рабочего Obsidian
и push не выполняются из этого task list автоматически.
