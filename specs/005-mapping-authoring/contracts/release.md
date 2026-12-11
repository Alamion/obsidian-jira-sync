# Contract: scanner gate и подтверждение доставки через Obsidian

FR-023–027. Existing owners `.github/workflows/check.yml`,
`.github/workflows/release.yml`, release skill; no second publisher.

## 1. Preflight inputs / output

Input: exact candidate commit, root manifest/package/versions, built 3 assets,
official scanner snapshot revision/tool versions, accepted Warning dispositions.
Root build/install — Yarn 1 frozen; source/tool locks не меняются во время check.

Implemented runner `scripts/scanner-preflight.mjs`:

- Toolchain isolated от root eslint10, pinned через tools-only Yarn manifest/lock;
  configs reproduce official snapshot с attribution/source SHA.
- Run source ESLint + authored CSS scanner; generated root `styles.css` is excluded
  by the pinned upstream candidate policy and rebuilt from checked modules, never
  edited. Minimum-host CSS compatibility follows the pinned upstream config.
- Report JSON: candidate/revision, checks и coverage, originalSeverity,
  ruleId/file/line/message/fingerprint; не downgraded advisory summary.
- `exit 0`: full mandatory coverage, 0 Error/0 inconclusive. Warning approval is
  a separate maintainer gate recorded in `release-review.md`, not inferred from 0.
- `exit 1`: blocking Error/coverage/schema findings.
- `exit 2`: infrastructure/setup/parser/schema failure, unavailable/inconclusive/
  skipped mandatory scan. Отдельно от ошибки исходного кода, но также blocking.
- Recommendations report-only. Никакой Error baseline exemption.
- Existing Warning dispositions are reviewed by rule/owner/risk in
  `release-review.md`; no automated signature exemption/baseline is implemented.
  New findings still require explicit review; count-only approval is insufficient.
- Policy parser никогда не считает «пустой stdout»/«не найдено files» pass.

Tool compatibility с TS6 проверяется первой; если pinned official toolchain
не работает, обновить pins только через явный rules parity review.
Не отключать type-aware rules ради прохождения и не устанавливать root npm lock.

## 2. Existing CI integration

- Добавить preflight job в check; сохранить locales/lint/test/Node e2e/build/audit.
- Тот же gate для точного tag commit до draft creation в release workflow.
- Источники lint и опубликованные assets привязаны к одному commit; hashes
  accepted clean build = downloaded draft = native tested payload.
- Tag/version согласованность сохраняется. Исправление публикуется новой версией;
  уже опубликованные 1.8.0/1.9.0 tags и assets не перемещаются и не подменяются.
- Official action PR-mode может дать metadata parity, но advisory green и
  validation-passed без full coverage недостаточны. Не включать action
  release mode поверх существующего `gh release create --draft`.
- Attestations опциональны: если приняты, attest exact assets, permissions
  contents/id-token/attestations только нужному job; PR token read-only.
- Локальный review и green CI не дают разрешения push/tag/publish.

## 3. Post-publication verification

Ordering: implementation всех US1–US7 → T047/T048/T049 pre-release acceptance →
отдельное release consent → T030 publication/verification. T028 проверяется
локально без требования T049; T049 использует negative/positive fixtures T029,
не требует опубликованной версии и не объявляет actual delivery confirmed.
Смена candidate/assets после pre-release acceptance повторяет затронутые gates.

One-shot command/interface принимает `pluginId`, `targetVersion`, `tagCommit`,
accepted asset hashes, `publishedAt`, evidence output path.
Повторный запуск append/update evidence, но не публикует и не меняет release.

### Gate A — listing

Проверить официальный public record с правильным pluginId и активную возможность
установки (не disabled Add to Obsidian). Два источника фиксировать с временем.
Текущий verifier использует официальный native registry
`https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json`
и наблюдение actual rendered `https://community.obsidian.md/plugins/jira-sync`.
Ранее исследованный `/api/v1/plugins/jira-sync` теперь возвращает 404 и не
используется как надёжный schema adapter. Native registry и штатная установка
остаются обязательными; одна web-карточка не подтверждает доставку.
При изменении схемы — check-error, не эвристический confirmed.
GitHub Current version / RSS недостаточны; mirror index лишь дополнительное
listing evidence, не exact-version proof.

### Gate B — exact installed version

В новом isolated Obsidian vault/profile открыть Community Plugins, найти
Jira Issue Manager и выполнить **штатную установку** без sideload/BRAT
и без использования локального plugin artifact как installed proof.
Не включать plugin и не вводить Jira credentials. Прочитать manifest из
`vault.configDir/plugins/jira-sync` (не hardcoded `.obsidian`), сверить
id/version и SHA-256 main.js/styles.css с accepted published assets;
manifest runtime id/version/minAppVersion также должны соответствовать.
Фиксировать actual Obsidian version и artifact digests.

Working dev/r-vision vaults не используются. Автоматическое управление host
опирается на isolated native harness; внешняя авторизация/обязательное
подтверждение человека не обходятся. Установка в чистый тестовый vault —
проверка доставки, не live Jira testing.

### Status machine

```text
published → pending
pending → confirmed          only A + B pass
pending → rejected           only explicit official rejection evidence
pending → check-error        network/schema/login/verification failure
pending → blocked            publishedAt +24 h exceeded, still unconfirmed
check-error → pending/confirmed/rejected/blocked   after explicit successful recheck
blocked → confirmed          after explicit later verification, preserve history
```

`not-listed` — observed listing state, не синоним rejected.
`risks` scorecard — review state, не explicit rejection.
Version/hash mismatch — blocking check-error с отдельным code; не retry/rollback.
Если установлена прежняя версия без hash anomaly, pending с reason old-version.

Проверять не чаще 30 минут; deadline 24 h. Runner не sleep-loop:
каждый вызов делает один bounded check (HTTP timeout 30 s, один retry только
на transient transport failure; native install phase timeout 5 min).
Повторные scheduled checks, если включены после разрешённого publish,
реализуются существующим CI scheduling с evidence-aware stop, не новым
плагинным scheduler. На deadline job заканчивается blocker и next action.

На каждом исходе evidence содержит timestamps, version/commit, sources,
результат A/B, reason, next action; никаких working paths/accounts/secrets.
`confirmed` не должен появляться при skipped native installation, failed
download, несовпадении версии, отсутствии listing или одном лишь GitHub release.

## 4. Release completion boundary

Draft published / GitHub assets verified можно сообщить отдельно.
«Релиз доставлен через каталог Obsidian» — только confirmed.
Нельзя удерживать всю команду бесконечно ради внешнего review; на pause
сообщить текущий stage, blocker и точное следующее действие.
Отказ/задержка не разрешают automatic re-submit, tag mutation или rollback.

## 5. Verification fixtures

- raw scanner Error + advisory success → gate fails;
- Warning с/без accepted disposition; новый same-rule location не поглощается;
- malformed JSON/fatal/no files/coverage unknown → execution failure;
- immutable lock changes, dependency mismatch → failure;
- listing absent/404 → pending, not rejected;
- listing present + old installed version → pending;
- Current version target + disabled install → not confirmed;
- listing + exact version + accepted hashes → confirmed;
- explicit rejection, auth/handoff, deadline, hash mismatch — typed negative result.
