# Физическая проверка редактора сопоставлений

Только согласованный отдельный test vault, без настоящей Jira и credentials:
`JiraSync-Nightly-Test-20261125` для исходных authoring-фикстур либо
`JiraSync-Mobile-Acceptance-20261210` для отдельного Timekeep/scale-прохода.
Подготовка файлов не означает прохождение проверки. Существующие доски и заметки
сохраняются; не заменяйте `data.json` настройками из desktop vault.

## Первый сценарий

1. Запишите фактические версии Android, Obsidian, WebView и хэш сборки.
2. Откройте настройки Jira Issue Manager → пользовательские соответствия → Add.
   Имя поля: `mobile_value`. Пока не нажимайте Save.
3. В источнике Issue выберите ручной JSON и вставьте объект из
   `Mobile Test/Issue sample.md` (без Markdown-ограждений).
4. Для From Jira введите `issue.fields.summary`. Проверьте touch-подсказки,
   caret/выделение, доступность всего редактора при открытой экранной клавиатуре.
5. Для To Jira выберите заметку `Mobile Test/Mapping input.md`: значение берётся
   из её frontmatter `mobile_value`, не из тела. Выражение: `value.label`.
   Extra values: `{"version":"mobile"}`; проверьте пути `data_source.version`.
6. Если preview недоступен на фактическом target, должно быть явное объяснение,
   без небезопасного выполнения в host. Это **не pass работающего preview**:
   отдельно зафиксируйте ограничение target policy. Редактирование/Save доступны.
7. Если preview доступен: ожидаются `"Mobile sample"` и `"phone"`; измените ввод,
   проверьте обновление и отсутствие позднего устаревшего результата.
8. С правками нажмите системный Android Back: сначала учитывайте закрытие экранной
   клавиатуры/popup. Закрытие dirty-редактора должно предлагать Discard/Continue.
   Continue сохраняет форму; Discard не сохраняет запись.
9. Повторите Add → явный Save → reopen. Имя и исходники должны совпасть;
   соседние mappings не меняются. Удалите только созданную тестовую запись
   через подтверждение. Отмена удаления ничего не меняет.

## Остальные состояния

- Readonly builtin catalog → selective copy → Discard, затем copy → Save/reopen.
  Не должно быть общего Apply/Reset или старого validation toggle.
- JSON: Find, folding, полное Copy, expand/restore того же документа.
  Back закрывает вложенный экран, не теряя исходный draft.
  Android clipboard может отклонить большую запись: тогда Copy показывает ошибку,
  а не обрезает JSON. Проверяйте фактическое содержимое буфера. Доступность полного
  документа в инспекторе не доказывает возможность скопировать его в системный
  буфер; фиксированного переносимого лимита для всех устройств нет. Экспорт JSON
  в файл не реализован.
- Портрет/ландшафт, светлая/тёмная тема, RU/EN: переносы текста, кнопки,
  внутренние прокрутки, popup над editor, Save и Close доступны с клавиатурой.
- Длинные settings: Timekeep report, Folder refresh rules, layout и mappings.
  Scale 1 MiB JSON/100 mappings требует отдельной подготовленной фикстуры;
  маленький sample ниже этого не доказывает.
- Старый Kanban smoke: `START.md`, `Flat.base`, `Nested.base` и существующие
  `Nightly*.base`. Проверка пальцем и холодный запуск пользователем отдельны от CDP.
- Timekeep warning → Start → Stop → reopen проверяется отдельно с настоящим
  Timekeep runtime и подготовленной историей. Не устанавливать другой плагин
  и не подменять настройки ради такого результата без согласования.

## Результат

### Отдельные Timekeep / scale фикстуры

Для нового одноразового vault используйте `tests/e2e/prepare-android-acceptance.mjs`
с `--plugin-dir <проверенный-bundle> --timekeep-dir <Timekeep-runtime> --output <новый-vault>`.
Output не должен находиться внутри каталога bundle. Копируются только runtime
файлы плагинов; рабочие `data.json` не импортируются. Набор включает реальный
Timekeep, предупреждение/валидную/повреждённую историю и отдельные scale-данные.
Само наличие 100 mappings и длинного отчёта не означает прохождение их проверки.

После открытия выбранного vault на телефоне:

```bash
node tests/e2e/cdp-android-timekeep.mjs \
  --port 19337 \
  --vault-name JiraSync-Mobile-Acceptance-20261210 \
  --serial 1af85bc1 \
  --output tmp/005-phone-acceptance/timekeep
```

Port/serial/vault должны соответствовать фактически выбранному устройству.
Для просмотра 100 mappings/260 записей/24 полей используйте
`tests/e2e/cdp-android-settings-scale.mjs`; для 100 отключённых правил и локальных
настроек доски — `tests/e2e/cdp-android-final-inventory.mjs`; для уже открытого
native Timekeep — `tests/e2e/cdp-android-native-timekeep.mjs`. Все три принимают
те же `--port --vault-name --serial --output`. Inventory подготавливает отдельные
отключённые правила и локальную доску только в одноразовом fixture vault.
Native Timekeep дописывает/останавливает тестовые интервалы без сброса истории.
`tests/e2e/cdp-device-smoke.mjs` поддерживает обе offline-фикстуры и `--serial`
для надёжного ADB-скриншота. Для настоящего холодного запуска пользователь
останавливает Android-приложение и запускает его значком: смена процесса и
readback настроек/файлов проверяются отдельно от Page.reload.

Сценарий добавляет и останавливает один интервал в тестовой `Timekeep/Reversed history.md`,
не сбрасывая предыдущие записи. Делает WebView reload, но не холодный запуск Android.
Проверка пальцем и приёмка других scale-сценариев выполняются отдельно.

Для выбранного Android WebView есть отдельный сценарий реального production
редактора, использующий тот же CDP transport, что и Kanban smoke:

```bash
node tests/e2e/cdp-android-mapping.mjs \
  --port 19337 \
  --vault-name JiraSync-Nightly-Test-20261125 \
  --report tmp/005-android-preview/report.json \
  --shot tmp/005-android-preview/editor.png
```

Порт должен быть собственным forwarding к выбранному Obsidian WebView, не чужим
Chrome. Перед запуском закройте текущий draft самостоятельно. Сценарий проверяет
совпадение трёх runtime-файлов с текущими root artifacts, открывает только свой
несохраняемый Add draft и проверяет отсутствие записей settings/notes/Bases.
Он не устанавливает сборку, не делает Save и не заменяет проверку пальцем.

Записывайте pass/fail/unverified, шаги воспроизведения и скриншоты вне vault.
Не включайте credentials или рабочие заметки. CDP input не равен физическому
touch; эмуляция ширины не равна повороту устройства.

SC-001: три человеческих прохода «новая форма → путь через подсказку → результат
→ видимая ошибка `throw new Error("review"); return null;`», каждый ≤180 секунд,
без времени сети. При недоступном preview замер помечается unverified.
