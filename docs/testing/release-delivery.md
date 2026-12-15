# Exact-version delivery verification

Release-maintainer workflow, not live Jira testing. GitHub publication and
Obsidian store delivery are different outcomes. Never enable the freshly installed
plugin or enter credentials for this check.

## Inputs

`scripts/verify-obsidian-delivery.mjs` accepts:

- `--candidate`: accepted published metadata JSON: `pluginId`, `targetVersion`,
  `minAppVersion`, exact 40-character `tagCommit`, UTC `publishedAt`, and `assets`
  with SHA-256 for `main.js`, `styles.css`, `manifest.json`.
  Use verified downloaded release assets, not an unreviewed working build.
- `--page`: fresh observation from rendered
  `https://community.obsidian.md/plugins/<pluginId>`. Fields: `source`, `pluginId`,
  UTC `observedAt`, `installEnabled` boolean, `reviewDecision`:
  `none|pending|risks|accepted|rejected`.
  Capture the actual installation control. `Risks` is **not** rejection.
  Use `rejected` only with explicit official rejection evidence.
- Optional `--native`: proof metadata from a fresh isolated Community Plugins UI
  installation: `source: "obsidian-community-plugins"`,
  `method: "standard-ui-install"`, `pluginId`, `cleanBefore: true`,
  `obsidianVersion`, UTC `startedAt`, `finishedAt`, `observedAt`, absolute
  `vaultPath` and actual vault-relative `configDir`.
  Installation must finish within five minutes; keep the plugin disabled.
- `--output`: evidence history JSON. Optional `--version` must equal the candidate.

The verifier fetches the official native registry itself. Page/native observations
must be current (within 30 minutes and after publication). A JSON flag is not proof
that a human/harness used the standard installer: retain the clean-profile
baseline, UI screenshots and native version capture alongside the metadata.
Never fabricate inputs or relabel sideloading as `standard-ui-install`.

Native readback hashes the real three runtime files and reads the enabled-plugin
list under the **actual** `configDir`. Supplied hashes/enabled flags are not trusted.
The public report omits local vault paths.

```bash
node scripts/verify-obsidian-delivery.mjs \
  --candidate tmp/release/accepted-published.json \
  --page tmp/release/official-page.json \
  --native tmp/release/clean-store-install.json \
  --version <approved-version> \
  --output tmp/release/delivery-history.json
```

Without `--native`, a listing can only be pending, never confirmed. Missing
listing/disabled installation may prevent the native phase from being attempted.
The verifier does not install plugins or mutate GitHub/review state itself.

## Outcomes and bounds

| State         | Meaning / next action                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `confirmed`   | Official listing + active installation + exact native version/id/minimum host + three accepted hashes match.              |
| `pending`     | Missing listing, disabled installation, older installed version or native phase not run; recheck after the recorded time. |
| `rejected`    | Explicit official rejection; inspect and agree corrections. No automatic resubmission.                                    |
| `check-error` | Transport/schema/auth/handoff, invalid proof, wrong identity/version or hash anomaly; resolve before explicit recheck.    |
| `blocked`     | 24-hour delivery deadline expired; report reason/next action rather than waiting indefinitely.                            |

Exit codes: 0 confirmed, 1 pending, 2 blocked/rejected/check-error or invalid input.
One bounded check per invocation: HTTP timeout 30 seconds; one retry only for
transport failures, never HTTP/WAF retries. No sleep/poll/schedule loop.
History enforces at least 30 minutes between checks and preserves earlier results;
atomic append refuses stale/concurrent replacement. Use separate history for a
different version/commit/payload. No result authorizes publishing, tag changes,
rollback or resubmission.

```bash
node --test tests/e2e/obsidian-delivery.test.mjs
```

Unknown official API/schema fails closed. Legacy `/api/v1/plugins/...` is not a
fallback that can manufacture success from 404. The official native registry and
rendered official page do not replace exact-version native installation proof.
