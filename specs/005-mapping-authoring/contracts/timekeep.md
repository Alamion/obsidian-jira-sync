# Contract: Timekeep warning вместо полной блокировки

FR-021/022; owners — `src/kanban/integrations/timekeepFormat.ts`,
`src/kanban/integrations/timekeep.ts`, существующий `kanban/timekeep.css`.

## Classification

1. `valid`: существующая полная structural/time validation.
2. `warning`: все обязательные поля/структура/depth/count/finite dates валидны,
   но один или несколько **завершённых leaf intervals** имеют end < start.
   data остаётся доступным, diagnostics по path/index.
3. `malformed`: unreadable JSON, отсутствующие поля, неверные timestamps,
   timestamps на group с subEntries, превышение limits или незакрытый fence.
   Нет writable data.

`validTimerData` strict export сохраняет старый контракт: caller
`kanbanNoteActions.ts` продолжает отклонять сомнительный tracker при copy-cleanup.
Cards получают отдельный tolerant analysis; не добавлять глобальный
`skipValidation` флаг или общий «любая ошибка допустима».

## Display and totals

- Warning icon рядом со счётчиком остаётся при start/stop.
- Tooltip/focus/touch explanation: есть ошибочные завершённые интервалы,
  они исключены из суммы, сумма неполная; можно исправить историю в заметке.
  По уточнению сопровождающего — одно всплывающее пояснение у значка, без
  дублирующего текста/кнопки × внутри карточки и без второго browser `title`.
  Обычная числовая длительность остаётся без поясняющего суффикса; неполнота
  явно объясняется в предупреждении.
- Корректные completed и допустимые active leaves входят в сумму.
  Reversed completed leaves не дают отрицательный вклад и не маскируются
  как valid zero. Count/path diagnostics не обязаны раскрывать private payload.
- Активность/current duration рассчитываются по существующим правилам.
  Никакого double counting group + children; warning не останавливает clock.
- Warning — durable actionable state, не временный success Notice.

## Start/Stop

- Start при отсутствии active leaf добавляет один новый root leaf, как сейчас.
- Stop завершает корректные активные leaves **выбранного** tracker, сохраняя
  существующее поведение; не выбирать другой tracker и не считать, что
  остановка затрагивает только interval, созданный текущей UI-сессией.
- Старые completed entries, reversed entries и неизвестные поля сохраняют
  значения. Реформатирование JSON внутри выбранного блока возможно по прежнему
  serializer; surrounding Markdown и другие блоки — byte-for-byte unchanged.
- Сохранить raw/index/count revalidation внутри `vault.process`, file identity,
  source version, busy guard и uncertain recovery. Нет automatic replay.
- Невалидный будущий start активного interval не «чинить» остановкой;
  прежний conflict test и безопасный отказ остаются.
- Отсутствие Timekeep plugin, file changed, read failure/uncertain —
  отдельные причины блокировки, warning их не снимает.

## Regression fixtures / expected outcomes

| Fixture                                        | Expected                                               |
| ---------------------------------------------- | ------------------------------------------------------ |
| good completed + reversed completed, no active | warning, sum good only, Start доступен                 |
| предыдущий fixture → Start → Stop → reopen     | новый completed существует; old entry values intact    |
| nested groups with good/reversed leaves        | warning diagnostic paths, no double count, good sum    |
| two trackers, warning only in selected         | selected new interval изменяется; другой raw unchanged |
| invalid date/missing field/non-JSON            | malformed, no write                                    |
| future-start active                            | stop conflict, no negative interval                    |
| concurrent raw edit/removal/reorder            | conflict/uncertain, no guessing/replay                 |
| examples/frontmatter/comments/outer fence      | не writable trackers                                   |
| note-copy of reversed tracker                  | strict validator по-прежнему rejects                   |

Существующий `timekeepFormat.test.ts` содержит отрицательный reversed fixture:
перенести его ожидание для card parser в warning-case, но сохранить отдельный
strict-validation/copy negative test. Не просто удалить неудобную проверку.
