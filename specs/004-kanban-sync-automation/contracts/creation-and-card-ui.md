# Contract: creation, import, indicator and move reasons

## One modal / three modes

Owner shell: `src/kanban/creation/LocalCardModal.ts`; entry: `src/kanban/V2BoardSurface.ts`. Использовать native mode dropdown в верхних controls и один footer с mode-specific основным действием. Local/create/import panels — дочерние Components, не вложенные Modals. Existing Jira-create form извлекается, recovery сохраняется.

| Mode | Required user inputs | Optional inputs | Side effects |
| --- | --- | --- | --- |
| Local | имя | existing supported fields | локальное создание/размещение |
| Jira-create | existing project/type/required metadata | existing fields | existing durable create flow |
| Jira-import | Jira key; connection уже выбран | имя, изменение connection | GET + новая заметка + scope stamp + board binding |

Неподдерживаемые mode/scope видны с объяснением и disabled submit. Availability импорта не зависит от поддержки Jira POST transport. Selection change сам не делает Jira request; возможные async metadata previews не получают право на side effects.

При наличии доступного connection в import select нет пустого «выберите» как обязательного первого шага. Remembered id валидируется против актуального списка; fallback первый доступный. Память относится только к import и переживает restart. При нуле доступных подключений submit disabled и есть объяснение.

Draft mode switch не сбрасывает введённое без причины; старый generation не может менять новый panel. Sending disables mode switch/submit; close инвалидирует дальнейшие локальные commits, но не прячет уже возможный Jira-create unknown outcome из durable recovery.

## Import operation contract

1. Validate key (действующие Jira-key правила), safe optional filename, effective destination/template, board origin и selected context.
2. Durably remember selected import connection; capture credentials/account/base/API/mapping contract.
3. Acquire общую import reservation поверх existing scoped issue coordinator; captured context передаётся во все GET/mapper/stamp вызовы. Та же reservation обязательна для ordinary/batch import writer до первого lookup, а не только для board service.
4. Проверить existing same-scope note во всём Markdown vault, включая cache hints. Несколько/неоднозначные candidates блокируют create. При существующей корректной заметке вернуть `existing`, без update/rename.
5. GET issue; verify returned key, response scope и актуальность intent. Для канонического board status использовать фактический ответ, а не column value.
6. Resolve name через `generateFilenameFromTemplate`, если override пустой. Папка/шаблон — effective board creation settings; ordinary defaults переиспользуются без копирования.
7. Pure projection полного initial template выполняется до создания конечного файла. Не сначала создавать пустой template, а потом оставлять его при mapping error. Под той же reservation повторно проверить existing same-scope note во всём vault, path collision/origin/context/ownership непосредственно перед create.
8. Один `vault.create` конечного содержимого. Повторно читать точный файл, проверить key/status и semantic mapping result.
9. Save scoped exact path/ctime stamp через существующий cache owner; save board-binding через общий exact-note draft/save helper и подтвердить readback. Не требовать, чтобы реальный статус попадал в исходную колонку.
10. Только после stamps + binding → `confirmed`. При фильтрах/невидимом статусе сообщить, что заметка создана, но не видна в текущем представлении; не менять filters/status и не отправлять transition.

Не объединять Jira-create materialization с импортом так, чтобы проверка initialStatus/createMetadata блокировала существующие задачи. Shared helper binding извлекается из существующего `boardJiraCreation` и не копируется.

### Common import reservation

Owner: проектируемый `src/file_operations/issueImportCoordinator.ts`, тонкая оболочка над `getKanbanCoordinator`, не второй независимый lock registry. Scope — captured `(connectionId, issueKey)` с повторной проверкой account/base/API перед commit; destination folder не входит в ключ. Оболочка выдаёт callback-local opaque lease, проверяемую по object identity и scope; она не сериализуется.

- Board import получает lease до lookup/GET; ordinary `createOrUpdateIssueNote` — до lookup, в том числе при вызове из batch. Уже fetched ordinary payload не даёт права обойти reservation.
- Общие lookup/materializer/stamp helpers работают внутри lease. Nested вызов из board не захватывает non-reentrant coordinator второй раз: принимает только lease, выданную текущим owner, либо получает reservation на внешней границе.
- Reservation удерживается до завершения create/readback/stamp/binding или регистрации partial result. Busy вызов возвращает typed busy без создания файла; автоматического повторного GET нет. Ordinary/batch adapters передают busy существующему failure handler (writer rejects), не возвращают успешный void и не увеличивают счётчик импортированных задач.
- Property/ownership locks брать только для локального commit, не удерживать во время сетевых await.
- Ordinary completion observers выполняются после освобождения import lease: observer диагностики сам входит в тот же scoped coordinator. Mapper сохраняет обычные frontmatter/body phases; writer явно откладывает callbacks до завершения stamp/освобождения gate, чтобы не потерять восстановление outdated state из-за nested busy.
- Заметка, появившаяся между первоначальным поиском и create, выявляется повторной проверкой persisted identity; чужой файл не присваивается текущей операции.
- Проверить оба порядка гонки board vs ordinary и board vs batch при разных папках, а также два board imports. В каждом случае максимум один новый файл, верный scoped stamp, без nested-lock deadlock и без смешения одинаковых ключей разных подключений.

### Failure/partial contract

- До создания файла: typed blocked result, сохранённый draft для исправления, никаких дубликатов.
- После создания до подтверждения всех local stores: `note-created-unbound` с path/ctime и объяснением. Файл не удалять, пользовательские изменения не откатывать.
- Повторный submit или restart сначала обнаруживает существующий/неоднозначный файл; никогда не генерирует суффикс для тихого создания дубля.
- Импорт не разрешает background/автоматическое association чужой заметки. Неподтверждённую привязку исправляют существующим явным binding flow.
- Success/failure операции — native Notice; только актуальные validation и actionable partial recovery могут оставаться inline.

## Unbound indicator

Derived predicate в board model; renderer получает flag/reason, не ищет Jira connection самостоятельно.

- Jira-mode + issueKey + membership `ordinary`, `unbound` или `ambiguous` → warning при setting true.
- Без issueKey или membership `resolved` → нет warning.
- Не устанавливать новый readOnlyReason и не менять issueRef ради этого индикатора.
- View-local setting сохраняется в `.base`, отсутствие означает enabled. Общий global presentation default не создаётся.
- В `KanbanCard` использовать компактный штатный warning badge в зоне header/action, с Obsidian warning theme token, доступным текстом (`aria-label`/description и tooltip). Hover объяснение должно быть доступно и с клавиатуры; одна только native `title` недостаточна.
- Проверить совместное присутствие diagnostics, note menu, timer, drag handle, длинного title, nested cards и drag ghost; CSS owner `src/styles/kanban/cards.css`, не absolute overlay поверх кнопок.

## Move reasons

`resolveStatusCandidates` возвращает `blocked/unbound-target`, если после проверки некорректной колонки, stale identity и неоднозначных status bindings нет ни одного status binding для representedValues целевой колонки и connection.

Это значение должно пережить `statusRoutingPermission`, все `MoveService` resolution branches, reason allowlists в `moveService.ts` и `moveMessages.ts`, и локализацию native feedback.

- Missing binding → «Сначала сопоставьте значение этой колонки со статусом Jira…».
- Binding exists, no current matching offer → существующий `transition-unavailable`.
- Invalid column/stale/ambiguous binding сохраняют собственную причину; новый код не маскирует их.
- `no-op`/`already-current` сохраняют текущие семантики, без дополнительного запроса/dispatch.
- Routing draft validation и move feedback используют общий translation meaning; YAML sources EN/RU — единственный владелец новых текстов.

Проверки покрывают mouse drag и keyboard move, а не только вызов resolver.
