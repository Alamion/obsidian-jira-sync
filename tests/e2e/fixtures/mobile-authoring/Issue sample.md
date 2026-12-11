# Ручной Issue source

Вставьте только JSON внутри блока в ручной источник редактора.
Сетевые запросы и настоящее подключение Jira не нужны.

```json
{
  "key": "MOB-005",
  "fields": {
    "summary": "Mobile sample",
    "status": {"name": "To Do"},
    "labels": ["alpha", "beta"],
    "customfield_10000": {"value": "phone"},
    "zero": 0,
    "disabled": false,
    "empty": "",
    "nothing": null
  }
}
```
