# TaskForge AI

## Current checkpoint - 4 December 2026

**GB Solutions · Team leader: G Bharath · Innodata AI Hackathon · Track 1**

Integrated codebase is reconciled on `main` in `D:\TaskForgeAI` with sibling Click
baseline `b2e30a175449cfda909ee4fbf4a29a6a071cad53` (provisional) in `D:\click`.
Windows Docker Desktop (`29.6.1`, `taskforge-validation:dev` image
`sha256:37c86c4c7b99d8efd0f64285caea374f40997aea43bf563d27d811ebe9a66934`), Harbor
`0.25.0`, and Ollama `0.40.20` (`gemma4:12b`) are verified live:

- **Manual Harbor 0.25.0 smoke (`tasks/manual-smoke` -> `jobs/manual-smoke-live`):**
  Oracle `1.0`, NOP `0.0` (manual fixture; excluded from generated-task counts).
- **Click baseline G03 regression inside Docker sandbox (`1686` tests):** `1686`
  executed, `0` failures, `0` errors, `25` upstream Linux skips, exit code `0`.
- **Live Ollama structured smoke (`scripts/ollama_smoke.py`):** passed in `61.21s`
  with `gemma4:12b`.
- **Live Click generation (`20261204T135229-4e960e95`):** discovered `3` diverse
  candidates across `formatting`, `termui`, and `exceptions`; candidate
  `tf-b175fd765886` passed specification and `tests` validation and was cancelled
  during `patch` generation at the owner's request to prioritize delivery. Genuine
  accepted Click tasks: **0**.
- **Recorded snapshot (`frontend/public/recorded-evidence.json`):** exported from real
  local evidence (`1` cancelled run, `3` candidates, `0` accepted, manual Harbor
  Oracle `1.0` / NOP `0.0`); `npm --prefix frontend run build` and `build:recorded`
  rebuilt cleanly.
- **Static checks:** `ruff check src tests`, `ruff format --check src tests`,
  `mypy src/taskforge`, `bandit -r src/taskforge`, and `scripts/check_secrets.py` pass.

Generate. Verify. Package. Repeat.

TaskForge AI discovers feature-development opportunities in a pinned Python
repository, generates specifications, independent tests and reference patches,
then validates candidates through twelve mandatory gates. TaskForge Studio is
the React interface for actual run evidence. Track 2 is outside this project.

Manual fixtures and mocks never count toward the proposed target of 3–5 accepted
generated tasks. Historical checkpoints below remain preserved for provenance.

## Current readiness checkpoint - 3 December 2026, 22:00 IST

GitHub contains integration/submission through
5ea43bc92d88eaf179423002535e4c169872c554. The subsequent working checkpoint fixes
discovery citation context and prepares audited dependency updates; inspect Git HEAD
for its exact identity. No generated task is accepted yet.

Real run 20261203T161937-07a17087 completed with shortfall in 93.17 seconds.
Gemma returned valid JSON in one call (3310 prompt tokens, 215 output tokens,
4.13 output tokens/second), but its candidate referenced a nonexistent file.
No candidate reached G01-G12. The original rejected candidate was not retained by
that version, so its exact citation cannot be reconstructed. Prompt taskforge-3
now preserves exact paths during context trimming, specifies citation syntax,
and retains rejected candidates privately. Validation strictness is unchanged.
Manual Harbor trials again completed Oracle 1.0 and NOP 0.0 at 16:18:31Z and
16:19:24Z (21:48:31 and 21:49:24 IST), excluded from accepted-task counts.

At 5ea43bc, fresh core CI passed on Ubuntu/Windows and Python 3.12/3.13.
Extended CI passed lint, format, strict types, coverage, source security and
package build. Dependency audit failed: pytest 9.0.2 and Starlette 0.50.0 have
reported advisories. Updated pins are pytest 9.0.3, FastAPI 0.137.2 and Starlette 1.3.1, including
the trusted validation image. All seven extended CI jobs now pass at f19dc0e,
including the dependency audit. The fresh installed-pin local suite passes
194 tests in 87.33 seconds with 86.19% coverage (2784/3230 statements).
One pre-existing collection warning remains; no failures, errors or skips.
The older UI smoke passed its first health check but timed out after saving
model settings; its five-second assertion raced the five-second polling cycle.
That assertion passed on the next CI run, which then reached the same timeout
on the offline probe. All three asynchronous health-transition assertions now
allow two polling cycles plus scheduling time (15 seconds); none were removed.

Integrated Studio CI passed locked installation, typecheck, lint, 12 Vitest
tests, production build, 3 Playwright tests and all 71 recorded browser checks
with zero reported accessibility violations or browser errors. Local backend
verification at 5ea43bc was 193 tests and 94 subtests, 86.17% coverage; this is
not a result for the new dependency pins. The discovery change passed 38 focused
tests and 54 subtests plus Ruff and strict mypy using the previous installed pins.
The wheel and source archive also built successfully offline from the existing
cache; the independent CI package build passed. Bandit has five documented
narrow suppressions and no remaining findings; the original scan is preserved.

https://taskforge-studio.vercel.app remains the approved recorded deployment,
with execution disabled and zero accepted tasks. The export in this checkout
contains the latest terminal runs and manual trial timestamps. Git-triggered
previews failed because the build root was the repository root; the Vercel
project is now configured for frontend, Node 22 and build:recorded. A new preview
must verify that correction. The new Git preview confirmed frontend was selected, then rejected the obsolete
public field in vercel.json. That field is removed; source privacy is configured
with publicSource=false in the project. Production was not changed. The updated
three-run recorded export passed 71 local browser checks without violations.
The latest genuine run 20261203T163106-62de533a is active; it is not an acceptance.

Verdict: demonstrable recorded interface, not a completed benchmark submission.
Remaining blockers: accepted genuine tasks through every mandatory gate, corrected legacy browser CI and a verified new preview.
The Click baseline remains provisional. Older sections below are historical
checkpoints and must not override these current results.

## Deployed recorded demo - 3 December 2026

Open **https://taskforge-studio.vercel.app**. This standalone Vite deployment shows
sanitized genuine evidence, export/execution timestamps, **0 accepted generated
tasks**, and manual Harbor Oracle 1.0 / NOP 0.0 in a separate section. Generation
is disabled; the local engine is not exposed publicly. Deployment protection is
unchanged; authenticated access was verified. The owner approved leaving this
recorded production site available.

Current code: `d43ec8bc3804921bc7deff27ad146ab500f6306b`, branch
`integration/submission`. Fresh results: backend **174 passed + 55 subtests**,
coverage **79.21%**, frontend **12 tests**, Playwright **3 tests**, recorded browser
**71 checks / 22 axe audits**. Ruff, TypeScript, ESLint and all frontend builds pass.
Mypy has 35 errors; Bandit reports 5 low/1 medium finding; dependency audit and
Python package build remain blocked. Docker's latest normal-terminal request
returns HTTP 500. See [the current report](FINAL_SUBMISSION_REPORT.md).

The original D: checkout is preserved. Changes are in the writable continuation
documented in [reproducibility instructions](docs/REPRODUCIBILITY.md); synchronize
that branch before following the original D: startup commands below.
No additional model download is needed: keep the installed `gemma4:12b`.

For static hosting only, use `frontend` as the deployment root, `npm ci`,
`npm run build:recorded` and output `dist`. It requires no Python backend.
Normal `npm run build` still builds the split and embedded local interfaces.



**GB Solutions · Team leader: G Bharath · Innodata AI Hackathon · Track 1**

Generate. Verify. Package. Repeat.

TaskForge AI discovers feature-development opportunities in a pinned Python
repository, generates specifications, independent tests and reference patches,
then validates candidates through twelve mandatory gates. TaskForge Studio is
the React interface for actual run evidence. Track 2 is outside this project.

**Current submission status: blocked on live execution prerequisites. Accepted
automatically generated Click tasks: 0.** The integrated application works, but
this is not a completed benchmark submission. See
[FINAL_SUBMISSION_REPORT.md](FINAL_SUBMISSION_REPORT.md) for measured checks,
commit identities and remaining work. Manual fixtures and mocks never count
toward the proposed target of 3–5 accepted generated tasks.

## Setup and startup

Use local branch `main` in `D:\TaskForgeAI` (with sibling Click checkout in `D:\click`).
With Python 3.12+, Git, Node/npm and Docker Desktop running:

```powershell
uv sync --locked
uv pip install -r requirements-api.txt -r requirements-dev.txt -r requirements-harbor.txt
cd frontend
npm ci
npm run build
cd ..
uv run --no-sync taskforge serve --port 8765
```

Open `http://127.0.0.1:8765`. The default transport is the dependency-free loopback
server. For FastAPI, install requirements-api.txt, then use
`taskforge serve --transport fastapi --port 8765`. The core lock consistency check
passed. Optional tools pin direct dependencies; complete transitive locking is
outstanding. Initial installation still needs setuptools 80.9.0, which is not
cached in this restricted session. API requirements are included in source packages.

Without installing the package, set `PYTHONPATH=src` and invoke
`python -m taskforge` with a Python 3.12+ executable. The default host `python`
may point to Python 3.9; select the newer executable explicitly.

`npm run build` creates both `frontend/dist/` and the embedded assets in
`src/taskforge/web/`. `cd frontend; npm run dev` starts Vite on port 5173.
Use the same-origin embedded server for POST integration: the current Vite proxy
does not rewrite Host/Origin to satisfy the backend's strict policy.

## Ollama, Docker, Click and the first real task

No paid API account or API key is required. The provider is Ollama, endpoint
`http://127.0.0.1:11434`, default model `gemma4:12b`, concurrency 1.
Optional models are `qwen2.5-coder:14b` and `qwen3-coder:30b`. Start locally:

```powershell
$env:OLLAMA_HOST = '127.0.0.1:11434'
$env:OLLAMA_NO_CLOUD = 'true'
ollama serve
# In another normal terminal:
ollama pull gemma4:12b
```

After the direct Gemma test responds, check structured JSON through TaskForge's
actual adapter in normal PowerShell:

```powershell
cd D:\TaskForgeAI
.\.venv\Scripts\python.exe .\scripts\ollama_smoke.py
```

This small check uses a 4096-token context, disables thinking, records the actual
Ollama version, model digest and measured usage, and validates the review schema.
Results are saved to `.taskforge/ollama-smoke/results.json`. This is adapter
verification and never counts as an accepted generated task. The Click generation
configuration also disables thinking; validation gates are unchanged.

The recorded Gemma adapter check passed on Ollama 0.40.19 in 53.19 seconds,
using 285 prompt tokens and 102 completion tokens. Actual digest, usage and
source hash are in `docs/ollama-structured-verification.json`. Full generated-task
acceptance still requires every G01–G12 gate; accepted generated tasks remain zero.

Start Docker Desktop with Linux containers. Harbor must be exactly 0.25.0.
The configurable provisional Click baseline is
`b2e30a175449cfda909ee4fbf4a29a6a071cad53`, independently verified upstream as
Click 8.4.2. Organizer approval is unconfirmed.

From a normal Windows PowerShell terminal:

```powershell
cd D:\workspace\taskforge-submission
.\scripts\run-live.ps1 -Count 1 -CandidateBudget 3
```

The helper starts the installed Ollama daemon on loopback if it is not already
reachable, then checks the selected model. It does not change the model directory
or download models automatically. Startup failures point to `.taskforge/live/` logs.
It defaults to `gemma4:12b`; use `-Model <installed-model>` to select another model.
Model requests in this helper have a 1200-second bound, adjustable with
`-InferenceTimeoutSeconds` (30–3600). The measured adapter rate was 4.65 output
tokens per second; full tests and patches may need longer than the small smoke.
The separate validation timeout remains 180 seconds.

The helper checks model/engine readiness, installs tools, clones Click into the
sibling `click` directory, resolves the baseline, builds the trusted validation
image, records its immutable ID, runs the manual Harbor smoke and starts automated
generation. It writes ignored `configs/live.local.toml`. Every gate remains
mandatory. Shortfalls return nonzero. Increase to three tasks and a budget of nine,
then five if resources permit. These are engineering targets, not official rules.

```powershell
taskforge doctor --config configs/live.local.toml --json
taskforge analyze --config configs/live.local.toml --json
taskforge discover --config configs/live.local.toml --count 5 --json
taskforge generate --config configs/live.local.toml --count 1 --json
taskforge serve --config configs/live.local.toml --port 8765
```

## Reusable strategy and validation

Git objects and AST analysis index public APIs, signatures, docstrings, existing
tests and documentation. Discovery proposes testable behavior gaps citing actual
files. Candidates are ranked for testability, value, feasibility, compatibility
and diversity; near duplicates are rejected. Selection favors different families.
Final feature tasks are not hard-coded. Mock artifacts cannot pass live acceptance.

The structured specification has unique acceptance-criterion IDs. The test
generator receives specification/baseline context without the reference patch.
The patch generator receives specification/baseline context without hidden tests.
Mutants and reviews use separate stateless requests. Bounded repairs preserve
these boundaries. Context fitting retains required artifacts and labels excerpts.

| Gate | Required evidence |
|---|---|
| G01 | Typed artifacts, valid test structure and allowed patch paths |
| G02 | Repository-informed novelty review and live provider identity |
| G03 | Full original baseline regression passes |
| G04 | Feature assertions fail before, covering every criterion |
| G05 | Exact-baseline patch applies and parses as Python |
| G06 | Independent feature tests pass after |
| G07 | Full original regression still passes |
| G08 | All 3–5 selected valid behavioral mutants are detected |
| G09 | Criteria-to-asserting-tests traceability |
| G10 | Static restrictions and solution-leakage review |
| G11 | Repeated clean executions agree |
| G12 | Completed Oracle=1.0 / NOP=0.0 Harbor trials without exceptions |

Empty/skipped suites, syntax/import errors, collection failures and timeouts do
not establish feature absence or a valid mutation kill. Equivalent mutants are
excluded from valid kills. A small mutation set does not prove exhaustive
correctness. An alternative-correct-implementation check remains unimplemented.
Only all-pass live candidates are published atomically; rejected candidates keep
their available evidence. Missing evidence never grants acceptance.

## API, provenance and reproducibility

See [API_CONTRACT.md](contracts/API_CONTRACT.md),
[openapi.json](contracts/openapi.json) and [events.schema.json](contracts/events.schema.json).
Legacy `/api/state` and `/api/local-ai*` remain supported. `/api/v1/runs` provides
typed run creation/listing/status/cancellation, events, tasks, gate/mutation/Harbor
results, rejections, evidence and allowlisted artifacts. Studio's `/api/runs`,
`/api/logs`, `/api/repository` and candidate-artifact routes have additive adapters.
HTTP inputs cannot select arbitrary filesystem paths, commands or validation images.

Runs have stable IDs, ISO UTC timestamps and durations in seconds. SSE journals
support Last-Event-ID/after replay; Studio receives default EventSource messages.
One generation lease protects each evidence directory. Cancellation is cooperative
between bounded operations; interrupted runs become blocked after restart.
POSTs require same-origin requests and a local CSRF token. The service is for
trusted loopback use. No wildcard CORS or private test/patch HTTP access is enabled.

`evidence/runs/<run-id>/` retains config/baseline identity, provider/model digest and
usage where available, private bundles, gate commands, exit codes, durations,
mutants, Harbor results and rejections. Staging is private. `accepted-task/` is
created only after all gates and package identity checks pass.

```powershell
taskforge validate path/to/bundle.json --config configs/live.local.toml --json
taskforge resume path/to/run.json --config configs/live.local.toml --json
taskforge report --config configs/live.local.toml --output evidence/dashboard.html --json
```

Revalidation uses saved artifacts without another inference call. Artifact hashes
support artifact reproducibility; exact stochastic regeneration is not promised.
Evidence is local trusted data, not signed attestation. Never publish private bundles.

## Verification, security and accessibility

```powershell
python scripts/verify.py
ruff check src tests
ruff format --check src tests
mypy src/taskforge
pytest --cov=taskforge --cov-report=term-missing
bandit -r src/taskforge
pip-audit -r requirements-api.txt -r requirements-harbor.txt
python scripts/check_secrets.py
python -m build
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

Actual results are in [verification.json](docs/verification.json),
[runtime-verification.json](docs/runtime-verification.json) and
[integrated-browser-results.json](docs/integrated-browser-results.json).
The historical [Harbor fixture](docs/harbor-smoke-results.json) is manually authored
and does not demonstrate generated Click tasks. See the final report for current
checks and unverified targets rather than interpreting CI definitions as success.

Generated Python executes only in restricted Docker workloads. The Harbor verifier
uses a trusted reward-writing parent and unprivileged pytest children. Its new
hardening still needs Linux runtime auditing. Generated Python can manipulate its
own interpreter/reporting; hostile-code containment is not proven. See
[THREAT_MODEL.md](docs/THREAT_MODEL.md).

Gemini's handoff records keyboard support, reduced motion, responsive layouts and
zero axe violations on tested dark/light Overview states. Comprehensive WCAG
conformance and NVDA/JAWS testing are not claimed.

## Troubleshooting and attribution

- Missing Docker pipe / WSL access denied: run prerequisites and run-live.ps1 from
  normal PowerShell. Services outside a restricted session may remain inaccessible
  inside it, even after the operator starts them.
- Missing model or DNS failure: install the coding model using host network access;
  verify `/api/tags`. Do not expose Ollama to untrusted networks or containers.
- Missing Click baseline: clone/fetch the configured commit; a SHA string alone is
  not a locally verified checkout.
- `py -3.13` unavailable in browser tests: set TASKFORGE_TEST_PYTHON and preload
  scripts/ci/python-launcher.cjs through NODE_OPTIONS. The shim selects the real
  Python executable without changing tests or server responses.
- Cached browser not found: set PLAYWRIGHT_BROWSERS_PATH to the actual cache or
  run `npx playwright install chromium` with network access.

Project license: [MIT](LICENSE). Upstream Click: Pallets, BSD-3-Clause. Harbor:
Apache-2.0. Preserve upstream notices in exported snapshots. No deadline, approved
baseline or additional organizer submission rule has been invented.
