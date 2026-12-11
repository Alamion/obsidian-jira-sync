# Preview adoption decision — T016

## Current disposition

The initial adoption decision below is retained as history. Production isolated
preview, per-record Save and automatic temporary tests are implemented and
accepted. Exact accepted targets are Linux / Obsidian 1.12.7 or 1.15.1 /
Electron 39.8.3, and Android 16 / Obsidian 1.15.1 / WebView 158.0.8127.92.
The phone decision/evidence is in `phone-final.md`; human speed acceptance and
its explicit timing exception are in `acceptance.md`. Minimum host 1.10.1 and
other targets remain unverified/unavailable for preview. Release/candidate gates
remain separate; no publication is authorized by adoption.

## Initial decision (historical)

**Candidate/risk/initial target policy accepted by maintainer**; production
wiring and its acceptance are in progress. This is not a full G1 pass.
The implementation request authorizes work, but authoring contract §8 explicitly
requires review of residual engine/security risk before preview becomes available.
Approval in this conversation: «Да, принимаю… Давай будем работать с ними».
This accepts QuickJS/WASM 0.32.0 with a disposable Worker and the initial
actually-tested desktop target. Minimum/mobile/other targets remain unverified
and unavailable until separately verified. It does not sandbox or replace trusted
sync, authorize publication, or waive final production checks.

Reuse decision before T016 code: move the guest engine owner from the experiment
to `src/settings/mappings/preview/`, keeping probe imports as adapters rather
than a second engine implementation. A build helper embeds the same authored
converters and singlefile WASM/Worker offline in `main.js`; MIT notices remain
inside that asset. The native modal calls a typed bounded client with source/
input preflight, correlation and lifecycle cancellation; no App/connection/
credentials enter the worker. The existing native suites exercise production
wiring; first full scenario review remains before US2+.

Candidate: offline QuickJS/WASM **0.32.0**, disposable dedicated Worker, bundled
authored helpers, no host function bindings; production normalization supplied
by `src/tools/mappingSource.ts`, not the legacy Function-based validator.
Both QuickJS packages have MIT metadata in the pinned isolated tool lock.
Root CM6 changes are dev-only singleton/type alignment, not guest adoption.

## Evidence scope

- `tests/e2e/board/v2-mapping-preview.mjs` builds/loads the existing ephemeral
  probe plugin only in a throwaway vault through the actual host plugin loader.
- Fixed authored `adoption.ts` corpus: **85/85** builtin/direction/API2/API3 and
  legacy fixtures matched trusted reference in run3. Only those fixed fixtures
  reach host reference compilation; arbitrary `.run(source)` enters QuickJS only.
- Run3: 10 warmup + 100 mixed success/error/timeout/cancel runs and 20 actual
  probe open/Test/close cycles passed; no still-active transport worker after
  terminal responses. Context/runtime disposal occurs before response publication.
- RSS sampled from Linux `/proc/<renderer-pid>/status` every 100 ms; main host
  JS heap through CDP Runtime.getHeapUsage. Same forced-GC/2-frame procedure at
  all settled checkpoints, peaks sampled separately. This fixture includes the
  renderer's Worker threads, not only the main JS heap.
- Run3 settled RSS spread across runs20/60/100 ≈1.1 MiB, heap spread <1 KiB;
  after close cycles RSS +16.4 MiB and heap +0.85 MiB versus post-warmup.
  Peak total renderer RSS **410.72 MiB**. These are whole isolated-host numbers,
  not a 32 MiB total-process bound.

Artifact roots: `tmp/005-preview-adoption-run3/` (successful initial memory
measurement) and subsequent runs below. Machine reports retain counts/statuses,
not source/input/output dumps. Exact host: Linux, Obsidian **1.12.7**,
Electron **39.8.3**, Chromium **142.0.7444.265**, i7-13700H / 32 GiB.

## Refinements and unverified claims

- The experiment initially returned a successful `non-finite` tag; the contract
  requires explicit unsupported output instead. NaN/±Infinity, including nested
  output, now produce `unsupported-output`. This modifies the guest worker;
  old matching-worker security evidence is not silently reused for this revision.
- Run4 passed all 85 parity cases and four non-finite checks, then Electron's
  async `process.getProcessMemoryInfo()` hung at the CDP timeout. The measurement
  driver now uses synchronous renderer PID + OS RSS/CDP heap directly; it does
  not waive memory coverage. Final repeat evidence must be recorded below.
- Tests establish a measured corpus/envelope, not an absolute sandbox guarantee:
  upstream QuickJS/WASM bugs, total host memory pressure and untested syntax/
  helper inputs remain residual risks. Guest heap/stack/output/time budgets
  do not prove a hard bound on all renderer/WASM allocations.
- Physical mobile, exact minimum Obsidian **1.10.1**, other desktop OS/host
  versions are **unverified**. They must not be declared available based on
  this Linux run; any narrower initial target policy requires explicit approval.
- Root dependency/packaging adoption, host-side pre-transfer budgets, final
  production preview lifecycle and T017 real Test/timing/privacy acceptance
  remain implementation tasks after the decision. Experimental proof is not
  shipped production proof.

## Accepted review outcome

The maintainer accepted this candidate/residual risk and verified-desktop-first
policy in the conversation quoted above. Do not request that approval again.
Production gates still apply: no unsafe fallback, relaxed budget, skipped
disposal or weakened test has been accepted.

## Final desktop repeat

`tmp/005-preview-adoption-run5/e2e-report.json`: **9/9 assertions**, **85/85**
parity cases, four non-finite negative cases, 10 warmup + 100 mixed runs and
20 open/Test/close cycles. No measurement waiver was needed.

| Metric                                   | Final measured value                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Settled RSS spread (runs20/60/100)       | 2.51 MiB, limit 32 MiB                                                                           |
| Settled main JS heap spread              | <1 KiB, limit 8 MiB                                                                              |
| Post-close RSS vs post-warmup            | +15.70 MiB, limit 32 MiB                                                                         |
| Post-close main JS heap vs post-warmup   | +0.85 MiB, limit 8 MiB                                                                           |
| Peak whole renderer RSS (100 ms samples) | 412.26 MiB                                                                                       |
| Non-minified experimental Worker         | 921,947 bytes                                                                                    |
| Non-minified test-plugin main            | 2,682,460 bytes; includes both UI and reference/adoption drivers, not a production size forecast |

Final guest confinement/offline/budget/helper replay:
`tmp/005-mapping-native-implementation-run1/e2e-report.json`, **54/54**.
Both replay and adoption run5 used the same Worker SHA-256:
`bd1026971cc39d2289c4d6c8e2ae28c91b11cfaf5fe65c6f8c3b5f030b5f3408`.
Guest + provenance/CDP Node checks: **32/32** (29 guest, 3 existing Node checks).

Measured experiment gates passed on this desktop; risk/initial policy review
is accepted above. Production backend tests must pass before T016 is checked.
No evidence here claims minimum/mobile support.

## Production checkpoint — resolved

`src/settings/mappings/preview/` owns bounded preflight/protocol/client/guest/Worker.
Root QuickJS dependencies are pinned to 0.32.0; the existing esbuild pipeline uses
`scripts/mapping-preview-build.mjs` to embed offline Worker/WASM/helpers and MIT
notices in `main.js`, tracking the watched input graph. There is no fourth release
asset or remote loader. The prototype guest is an adapter to the product owner.
The exact target predicate is desktop/Linux/Obsidian 1.12.7/Electron 39.8.3.

### Resolution

Cleanup follow-up reuse decision: keep the existing policy/guest owners and
native suites; add constrained-host-stack and depth-bound regressions to the
existing guest tests. Remove the unsuccessful WeakSet hypothesis rather than
attributing the fix to it. Do not remove `with(context)`, skip disposal, change
the engine dependency or relax timeout/memory acceptance.

Observed failure: at 512 KiB guest stack, recursion raises a host
`Maximum call stack size exceeded`, followed by the `JS_FreeRuntime`
`list_empty(&rt->gc_obj_list)` assertion. An isolated Node reproduction showed
the same problem with and without `with(context)`; it was not a serializer Set
or `with`-scope diagnosis. Its interrupt count was 1, not zero. At 64 KiB the
same expression raises the managed guest `stack overflow` and teardown succeeds.
Smaller tested values also worked; no claim is made that 64 KiB is the exact
largest safe threshold or that it is sufficient on every possible host.

Fix: `previewPolicy.stackBytes` lowered **512 KiB → 64 KiB** and
`previewPolicyRevision` bumped to `mapping-preview-policy-v2`. All guest
Node and native regressions pass at 64 KiB. Authored helpers and the explicit
depth-32 serializer case succeed; this does not prove arbitrary complex helper
inputs always fit the reduced budget.

Initial fix evidence (superseded by the final Set-based replay below):

- `tmp/005-production-parity-stack64/`: **23/23** native production security
  assertions. `stack` is now `expression-error` / `stack overflow`, not
  `unavailable`. **85/85** authored parity, 10 warmup + 100 mixed runs and
  20 real production-modal open/Test/close cycles meet settled RSS/heap gates.
  RSS spread 3.34 MiB (limit 32 MiB), heap spread 2.26 KiB (limit 8 MiB),
  post-close RSS −1.32 MiB / heap −0.20 MiB.
- `tmp/005-production-preview-stack64/`: **32/32** native production
  authoring; `recursion is classified without disabling Test and the draft
  stays editable`; 30 completion input→frame samples ≤200 ms.

Earlier `run1–run17` attempts remain historical failed evidence; the set of
tried-and-removed fixes (unminified Worker, guest catch envelope, teardown-only
zero stack limit, extra lexical arrow frame, WeakSet `seen`) was superseded by
the stack-size root cause. Runtime/context disposal was never skipped and
normal-launcher runs still use the standard harness; isolated GPU-process
failures were not adopted as launch flags.

### Final cleanup replay and target decision

The final code restores Set-based cycle tracking and removes the failed WeakSet
explanation. `tmp/005-cleanup-security-corpus-final/` passes **32/32** native
assertions and **85/85** authored parity fixtures. Direct and mutual recursion
are guest errors; without a capability recheck, the next explicit Test succeeds.
Depth32 serialization, excess-depth rejection, getter/toJSON non-execution,
proxy deadline and helper allocation limits are covered. No cleanup is skipped.

| Metric | Final measured value |
| --- | --- |
| Settled RSS spread (runs20/60/100) | 3.07 MiB, limit 32 MiB |
| Settled main JS heap spread | 0.91 KiB, limit 8 MiB |
| Post-close RSS vs warmup | −2.72 MiB |
| Post-close main JS heap vs warmup | −0.21 MiB |
| Peak whole renderer RSS (100 ms samples) | 433.53 MiB |
| Embedded Worker | 891,514 bytes |
| Root production `main.js` | 2,453,645 bytes (includes the full plugin) |

Worker SHA-256:
`e539e79aa63f0390d2c1e7897eb8c3efed3c1dfd88b25f5f4372bf57211df180`.
Authored helper revision:
`9357b7f30a9679fc854be0d323433375f853f6df58837f04e6db1bab50487b67`.
The code revision matches `tmp/005-cleanup-security-final/`'s worker report;
the later corpus replay adds tests, not different worker code.

`tmp/005-cleanup-authoring-final/` passes **33/33** production scenario/privacy
assertions; completion max 119 ms, p95 118.7 ms. Guest/provenance/CDP checks
pass **43/43** including a 1 MiB host-worker-stack regression; Vitest passes
**118 files / 1450 tests**. Build/typecheck/locales and lint pass. These are
measured envelopes, not absolute upstream-engine/host-memory security guarantees.

| Target | Evidence / policy |
| --- | --- |
| Desktop Linux, Obsidian 1.12.7 / Electron 39.8.3 | Available; native security/parity/scenario/memory replay above |
| Exact minimum Obsidian 1.10.1 | Unverified; unavailable |
| Physical mobile | Unverified; unavailable |
| Other OS/host versions | Unverified; unavailable |

T016 is complete for the explicitly approved desktop-first scope. T017 still
requires human SC-001/device approval and original index-build measurement;
first production review precedes US2+. No rollout or publication is authorized
by this checkpoint.
