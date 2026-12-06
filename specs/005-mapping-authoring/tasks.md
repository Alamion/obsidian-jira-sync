# Tasks: mapping authoring — planning gates

**Статус:** только discovery/актуализация задач. Product implementation не
разрешена этим списком. Scope-концепт: `specs/005-mapping-authoring/concept.md`;
межфункциональная сверка: `specs/backlog-reconciliation.md`.

## Унаследованные требования

Незавершённые 001 T009/T095/T096/T099–T101/T105–T116 переходят сюда без закрытия;
issue-inspector portions T098/T104 требуют выделения из history acceptance.
Актуальные dispositions всех ID: `specs/001-kanban-board/tasks.md`.
Номера 001 не перенумеровывать и не считать выполненными по факту переноса.
T097/T102/T103 и history portions T098/T104 остаются отдельным backlog.

## До feature code

- [x] M001 Сверить текущие owners, scope US9/US10 и shipped поведение.
      Проверено: textarea, highlighted JSON, hide-save, separate fromJira-only
      debounced tests; нет нового sample controller/editor/isolated preview/Apply UI.
      Доказательства: E9 и dispositions в `specs/001-kanban-board/tasks.md`;
      текущая карта `.opencode/skills/jira-sync/references/mapping-authoring.md`.
- [ ] M002 Согласовать открытые границы до фиксации implementation plan:
      обязательность fold при Find, исключение/включение отдельного Timekeep history,
      builtins read-only/selective import/name conflicts, явные тестовые входы обоих
      направлений/API/data_source. Зафиксировать решения в concept/spec, не ослаблять
      требования 001 молча. Gate: явное решение сопровождающего.
- [ ] M003 Подготовить specification/feasibility plan для isolated explicit preview:
      capability на поддерживаемых hosts, helper parity, cancellation/timeout/output
      limits и неподдерживаемые targets. Старый design-probes runner отсутствует;
      переиспользовать действующую изоляцию/harness и согласовать эксперимент.
      Gate: проверяемый контракт изоляции; никаких main-realm/bare-worker fallback
      утверждений о sandbox и никаких production изменений evaluator.
- [ ] M004 Подготовить и проверить в реальном Obsidian непродуктовый интерактивный
      прототип: sample → один fromJira draft с подсказками → явный тест →
      соседний результат/ошибка без saves/note/Jira writes. Если evaluator feasibility
      ещё не доказана, явно отделить макет результата от реального выполнения.
      Gate: свежие лично просмотренные normal/narrow EN/RU light/dark screenshots,
      keyboard/scroll/portal/error states, сохранность draft при сменах контекста.
- [ ] M005 Показать прототип и получить approval до production editor/evaluator.
      Старый board prototype и согласие выбрать 005 не являются таким approval.
- [ ] M006 После решений/прототипа составить полный implementation task plan:
      sample controller/completions, drafts/Apply, оба направления и временные тесты,
      builtin browsing/import conflicts, bounded inspector, real ownership UI-races,
      lifecycle/locales/mobile capability/no-save-no-write acceptance. Удалять старую
      test section только после parity. Уточнить technology/dependency по discovery,
      а не автоматически повторить устаревшие CM6/probe пути из 001.

## Порядок и точка остановки

M001 завершена. Далее M002, specification/feasibility M003 и prototype M004,
затем M005 → M006. Future implementation получает отдельное разрешение.
Текущий порученный проход заканчивается сверенной документацией и её локальным
коммитом; prototype, live Jira, установка/перезапуск рабочего Obsidian и push
не выполняются из этого task list автоматически.
