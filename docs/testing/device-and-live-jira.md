# Проверки Android и реальных Jira

Этот документ описывает подготовку и передачу проверки. Генерация хранилища сама по себе не подтверждает работу на физическом устройстве и не запускает запросы в Jira. Выполненный 2026-11-11 отдельный desktop-прогон реальных Jira v2/v3 зафиксирован в [отчёте](../research/kanban-live-jira-20261111.txt): 27 основных и 11 restart/recovery/clear/concurrency проверок прошли. Для нового прогона область задач и credentials по-прежнему задаются отдельно, как описано ниже.

В [дополнительном прогоне custom fields](../research/kanban-live-customfields-20261111.txt) созданы текстовое, числовое и single-select поля на обоих стендах: 38 проверок прошли, 18 PUT подтверждены 18 отдельными событиями истории Jira. Для повторного использования предназначены `TEAMTEST-5` на Server и `KBSMOKE-1` в новом company-managed проекте Cloud; точные field/context/option IDs приведены в отчёте. После прогона значения всех шести полей очищены. Положительная проверка полей в team-managed `SCRUM` этим результатом не заявляется.

## Отдельное мобильное хранилище

Используйте bundle из известной изолированной сборки. Генератор не запускает сборку в рабочем хранилище и не читает его настройки:

```bash
node tests/e2e/prepare-device-vault.mjs \
  --plugin-dir /tmp/obsidian-board-e2e.J8HW9W/vault/.obsidian/plugins/jira-sync \
  --output /tmp/jira-mobile-smoke-vault
```

Путь output должен быть новым; существующее хранилище даже с пустой папкой не перезаписывается. Перед копированием можно сохранить `device-smoke-manifest.json`: в нём версия плагина, список файлов и SHA-256. Собственный хэш manifest в список не включён. От bundle копируются только `main.js`, `manifest.json`, `styles.css`. Его `data.json`, sourcemaps, локальные токены и другие файлы не переносятся; новый `data.json` создаётся с пустыми credentials и вымышленными адресами `.invalid`. Bundle с другим ID или `isDesktopOnly: true` отклоняется.

Передайте **всю** созданную папку, включая скрытую `.obsidian`, выбранным пользователем способом в отдельную папку на Android и откройте её как существующее хранилище Obsidian. Не объединяйте её с рабочим vault. Разрешите community-плагин Jira Issue Manager и включите основной плагин Bases. Откройте `START.md`: там последовательность физической проверки и ожидаемые файлы/статусы. При ограничениях файлового менеджера на скрытые папки копирование `.obsidian` нужно проверить отдельно.

Набор содержит Flat/Nested доски с источником только `Notes`, явными привязками подключений, родителя To Do и ребёнка Done, сироту, пустой статус, длинные поля, wikilink и внешнюю ссылку на example.com. Он не имитирует pending и не требует сети. Recovery проверяется отдельно после реального dispatch и управляемого сбоя. Проверка физического touch включает прокрутку без открытия/перемещения, точный файл родителя/ребёнка, независимые ссылки, отсутствие доступных drag handles и локализованную причину запрета изменений Jira на mobile.

## Android USB debugging: передача наблюдения

Официальная [инструкция Obsidian Mobile development](https://docs.obsidian.md/Plugins/Getting%20started/Mobile%20development) описывает USB Debugging и remote inspection Android; Node/Electron API на mobile отсутствуют. Desktop mobile emulation не заменяет проверку Android WebView и физического touch.

1. Пользователь включает USB Debugging, подключает разблокированный телефон кабелем и подтверждает доверие компьютеру на телефоне.
2. На компьютере откройте `chrome://inspect/#devices`, включите Discover USB devices и найдите Obsidian WebView с **отдельным smoke vault**. Выберите Inspect. Это соответствует [официальному remote debugging Chrome](https://developer.chrome.com/docs/devtools/remote-debugging).
3. Для передачи агенту достаточно модели/версий Android, Obsidian, WebView, имени smoke vault и доступного target. При нескольких устройствах укажите выбранный serial; не выбирайте другое автоматически. Если используется adb, `adb devices -l` перечисляет устройства, но установка adb и доступ к телефону не считаются уже выполненными.
4. Начните с чтения Console/Elements/Network и подтвердите target отдельного smoke vault. Затем выполняйте подготовленный START.md: обычные reload, Runtime evaluation и input для этой проверки входят в сценарий. Можно проходить шаги вручную на телефоне, пока агент собирает ошибки и DOM/снимки. Не обращайтесь к другим личным хранилищам. Для измерения плавности отключите screencast: он влияет на частоту кадров.

При прямом CDP сначала определите **фактический** сокет Obsidian WebView через список targets/процессов. Не подставляйте `chrome_devtools_remote` из примера Chrome: это может выбрать браузер вместо Obsidian. После выбора устройства и сокета возможен локальный transport:

```bash
adb -s SERIAL forward tcp:9229 localabstract:ACTUAL_OBSIDIAN_WEBVIEW_SOCKET
curl --fail http://127.0.0.1:9229/json/list
# После работы удалить только собственное перенаправление:
adb -s SERIAL forward --remove tcp:9229
```

`SERIAL` и имя сокета — заполнители, не готовые команды. Сохраните target URL/ID и убедитесь, что это нужное тестовое хранилище; наличие порта само по себе этого не доказывает. При отсутствии target/adb используйте ручной сценарий отдельного vault: модель/версии, bundle hash, результат каждого шага START.md, текст ошибки и снимок экрана. Не называйте этот результат CDP- или автоматической проверкой. Данные основного пользовательского vault в отчёт не включайте.

## Автопроверка выбранного Android WebView

После создания forwarding к процессу Obsidian и открытия отдельного smoke-vault можно выполнить:

```bash
node tests/e2e/cdp-device-smoke.mjs \
  --port ACTUAL_PORT \
  --vault-name Jira-Kanban-Smoke-20261111 \
  --manifest /tmp/jira-kanban-device-vault-20261111/device-smoke-manifest.json \
  --report /tmp/jira-android-smoke-20261111/report.json \
  --shot /tmp/jira-android-smoke-20261111/screen.png
```

`ACTUAL_PORT` — порт собственного forwarding, а не чужого DevTools target. Клиент выбирает точный Android URL `http://localhost/`; desktop-клиент по умолчанию продолжает искать `index.html`. До действий проверяются имя vault и полный fixture manifest, затем SHA-256 установленного `main.js`. Глобальный Node/Electron `require` на mobile не используется.

Сценарий проверяет Flat/Nested, принадлежность ребёнка правильному родителю, его собственный статус, сироту/пустой статус, disabled mutation controls с локализованным объяснением, ссылки, DOM-активацию ребёнка и восстановление после reload. Заметки сравниваются byte-for-byte. `.base` сравниваются по всем распарсенным значениям: Obsidian Mobile может пересохранить JSON-подмножество в YAML без изменения конфигурации. Ничего в этих проверках не разрешает менять source или `jiraKanban`.

Отчёт явно содержит `humanTouchVerified: false`: DOM-активация не заменяет проверку пальцем, а Page.reload не заменяет холодный перезапуск Android-приложения. Окно CDP Network покрывает открытие досок и reload; оно показывает WebView-запросы и отдельно не наблюдает native HTTP bridge. Для физической приёмки пользователь выполняет START.md. Для настоящих Jira нужны отдельный сценарий и свидетельства со стороны стенда.

## Что нужно до настоящей Jira v2/v3

Для self-hosted Jira REST v2 и официальной Jira Cloud REST v3 сначала заполните отдельную карточку запуска. Одного URL недостаточно:

| Данные                | Что зафиксировать                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Сервер                | Полный base URL с context path, API `2`/`3`, доступ с тестового desktop, TLS/прокси/VPN особенности                                            |
| Учётная запись        | Тип auth и имя тестового пользователя; credentials только локальным файлом                                                                     |
| Область               | Project key и точный перечень одноразовых issue keys; конкретная parent/subtask пара, если проверяется вложенность                             |
| Разрешённые изменения | Для каждого issue: исходный статус, разрешённые переходы/конечные статусы и допустимые поля/значения; допустим ли возврат и кем он выполняется |
| Проверяемые поля      | Реальные priority/assignee/customfield ID, права, доступные workflow actions; имена колонок не заменяют эти ID                                 |
| Локальная область     | Отдельный vault, source `.base` и точные MD-пути; фильтр должен включать только согласованные задачи                                           |
| Свидетельства         | Версии/хэш bundle, исходные и итоговые canonical значения Jira и frontmatter, число фактических запросов изменения; без Authorization/cookies  |

Не выбирайте «первую найденную» задачу. Не используйте рабочие issue keys, не оговорённые владельцем. До согласования мутаций возможна отдельная проверка чтения identity/permissions/полей выбранных задач. Mobile на текущем этапе проверяет просмотр и запрет Kanban mutations; будущая Jira mutation-проверка выполняется на desktop через фактический production transport плагина.

Секреты храните в уже игнорируемом `tests/test-config.local.json`, используя точную структуру `tests/test-config.example.json`:

```bash
(umask 077; cp -n tests/test-config.example.json tests/test-config.local.json)
chmod 600 tests/test-config.local.json
git check-ignore tests/test-config.local.json
```

Заполните `connections[]`: `name`, `jiraUrl`, `apiVersion`, `authMethod`, `apiToken`, для Basic также `email`. Команда создания не перезаписывает существующий файл. Заполните секреты локальным редактором; не передавайте их в чат, CLI arguments, issue/PR или отчёт. Этот файл сам по себе не импортирует настройки в Obsidian: для подготовленного live-сценария настройте соответствующее тестовое подключение в отдельном vault. Project/issue keys и разрешённые действия фиксируются отдельно от secrets; не расширяйте незаметно формат существующего конфига.

Существующие `tests/__tests__/api/issues.test.ts` используют собственный `mockBaseRequest` с `fetch`, а также выбирают найденную задачу. Они обходят production mutation transport, scoped guards и запись заметки плагином. Даже при реальных HTTP-запросах их успех **не является** доказательством production Kanban mutations или безопасной приёмкой по перечисленным disposable issue keys. Их не следует автоматически запускать после заполнения secrets. Отдельный согласованный live-сценарий должен использовать реальный плагин и точный разрешённый список задач.
