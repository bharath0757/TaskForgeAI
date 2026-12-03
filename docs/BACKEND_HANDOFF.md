# Backend handoff

## Current readiness checkpoint - 3 December 2026, after GitHub push

The owner pushed integration/submission through
54cb3529f10a9a8c6dc06372b2b01d8064ccfcb3; GitHub confirmed the commit. Core CI passed
on Ubuntu/Windows and Python 3.12/3.13, including package installation and optional
FastAPI checks. Integrated Studio CI passed. The older browser smoke failed because
its model inventory fixture still named Qwen while the default changed to Gemma;
that fixture is corrected without removing assertions.

Fresh local backend verification after fixes: **193 passed, 94 subtests passed,
58.55 seconds; coverage 86.17% (85% target met)**. One existing collection warning;
no test failures, errors or skips. Strict mypy, Ruff lint and formatting pass.
Bandit has zero remaining findings with five explicitly reviewed, narrowly
suppressed rule instances; see docs/SOURCE_SECURITY_REVIEW.md (or
SOURCE_SECURITY_REVIEW.md from this directory). The original scan is preserved.
Extended quality CI now runs on integration pushes and checks all API/development/
Harbor requirements, package builds and the full API-enabled coverage suite.
Local audit/build access is still restricted; their fresh CI results remain pending.

Docker recovered after Docker Desktop restart and returned 29.6.1. Fresh manual
Harbor trials completed Oracle 1.0 and NOP 0.0 at 16:07:28Z and 16:08:08Z, excluded
from task counts. Real run 20261203T160824-e0dc58b8 failed after 142.50 seconds with
zero candidates/accepted tasks: one HTTP 500, then two schema-invalid discovery
responses. This is a failed terminal run, not running work or a gate success.

The generation schema now names all five required Candidate score fields and
their bounds, required nonempty collections, and acceptance criterion IDs. The
validator is unchanged in strictness. Private history retains bounded schema
diagnostics and invalid-output hashes; diagnostics are never fed to sibling
stages or public events. Prompt version is taskforge-2. A new live run must verify
this fix before any acceptance claim.

The hosted site remains the approved recorded deployment at
https://taskforge-studio.vercel.app with its labeled earlier snapshot and zero
accepted tasks. It has not been switched to live execution. The older checkpoint
details below are historical where superseded by this section.



## Current integrated handoff - 3 December 2026

The implementation is already integrated on `integration/submission`; do not
recreate either merge. Deployed code is
`d43ec8bc3804921bc7deff27ad146ab500f6306b`. The original ownership descriptions
below are historical. The owner explicitly authorized narrow frontend edits for
recorded evidence, offline controls and Gemma branding; existing layouts remain.

Fresh pinned full suite: 174 tests and 55 subtests passed, no skips/errors/failures.
Ruff 0.14.8 passed; coverage 79.21%; mypy 35 errors in 12 files. Bandit reports
5 low/1 medium finding. Dependency audit and package build remain blocked.
Read ../FINAL_SUBMISSION_REPORT.md and fresh-verification.json for scope and limits.

Latest source evidence: cancelled run 20261203T143842-c9076a84, zero attempts and
zero accepted tasks. The stale inference file is not a live request. The latest
owner retry stopped at Docker HTTP 500. The helper now validates Docker server
output before other preparation and exposes a configurable provisional Baseline.
No new generation, mutants or generated Harbor success is claimed.

The deployment at https://taskforge-studio.vercel.app has no execution API.
`scripts/export_recorded.py` consumes completed evidence, uses a conservative
public allowlist and refuses active/inconsistent accepted records. Private bundles,
solutions, hidden tests and raw logs remain local. Use the reproducibility guide
to synchronize this session's writable continuation back to the original checkout.

## Historical backend handoff



Team: GB Solutions. Leader: G Bharath. Product: TaskForge AI.

Backend branch `feat/codex-engine`, worktree `D:/workspace/taskforge-engine`.
Shared baseline `4ec36ca670081fc5d0557ead0a8b5a22b02614f1`.
Contract version 1.0.0: `contracts/openapi.json`, `contracts/events.schema.json`,
`contracts/API_CONTRACT.md`. Development API origin `http://127.0.0.1:8765`.

The contract is implemented with additive Studio compatibility aliases. Use BACKEND_STATUS.md to check
what has actually been executed. Existing `/api/state` and local-AI routes are
preserved. New run endpoints and SSE are additive. Endpoint/schema/state/privacy
details are in API_CONTRACT.md. Never render private bundle/patch/test files.

Frontend ownership remains entirely with Gemini. Frontend worktree:
`D:/workspace/taskforge-studio`, branch `feat/gemini-studio`. No frontend components,
assets, clients or frontend-owned handoff/status files are changed by this work.

Studio's existing `/api/runs`, cancel, events, repository, artifacts and logs
routes are supported. Its full launch payload must match the trusted repository,
baseline and saved model. Validation workers currently must be 1. No frontend
edit is required for these aliases. V1 named SSE events and Studio default message
events share event IDs. The frontend reconnect implementation does not persist its
cursor across manual reconnects, so its refresh callback must remain idempotent.
For Vite dev mode use the embedded production server for POST testing until the
proxy's Host/Origin handling is coordinated; do not relax backend origin checks.

Current startup (compatibility server): `PYTHONPATH=src python -m taskforge serve
--config configs/click.toml --port 8765` using Python 3.12+. No API key is needed
for Ollama. Start Ollama on loopback with gemma4:12b installed. Docker must
provide a Linux engine and an immutable trusted image; Harbor must be 0.25.0.

Installation with network access: `uv sync --locked`, then
`uv pip install -r requirements-api.txt -r requirements-dev.txt -r requirements-harbor.txt`.
FastAPI startup: `taskforge serve --transport fastapi --port 8765` (or use
`python -m taskforge` with PYTHONPATH=src). The dependency-free stdlib transport
remains the default. requirements-api.txt is included in source packages via
MANIFEST.in; API libraries are separately installed optional transport dependencies.

Test evidence: 166 local tests passed; Ruff lint/format passed. FastAPI tests
used local compatibility versions, not the pinned versions. See verification.json,
BACKEND_STATUS.md and runtime-verification.json for scope and blockers. The final
backend and integration SHAs will be listed in FINAL_SUBMISSION_REPORT.md.

Integration update: both branches merged without conflicts into
`integration/submission` at `D:/workspace/taskforge-submission`. The user
explicitly authorized a theme-transition accessibility fix after a measured
contrast failure. Only frontend/src/index.css, frontend/src/state/StudioContext.tsx
and their generated embedded assets were changed for this fix. Gemini's handoff
and status files remain unchanged. Dark/light colors and layout were preserved.

On restricted Windows hosts, scripts/run-browser-tests.cjs runs the unchanged
frontend browser tests with a directly owned Vite process and a numeric-loopback
URL. Set PLAYWRIGHT_BROWSERS_PATH to the real cache and TASKFORGE_TEST_PYTHON to
Python 3.12+; preload scripts/ci/python-launcher.cjs via NODE_OPTIONS if needed.

Model update: the operator selected `gemma4:12b` as the new default. Backend
configuration, live helper and adapter smoke use that model. The live helper
also accepts `-Model` for an explicit override. Studio already includes the
configured model in both selectors. Gemini should update its static Qwen default
recommendation/help text and offline fallback when next editing frontend copy;
those strings do not override the model supplied by the backend.

Runtime update: the operator installed the pinned optional API/development tools
and Harbor 0.25.0, cloned Click, built the trusted image and completed manual
Oracle 1.0 / NOP 0.0 trials without exceptions. These fixture trials do not count as
generated tasks. Live Gemma discovery then hit a native runner crash and timeout;
the run ended cancelled with zero accepted tasks. Future cancellation now clears
active inference statistics, verified by three focused telemetry tests. The helper
prints explicit Harbor/generation stage messages before long-running commands.
Fresh full-suite/coverage and build/security checks remain blocked by automatic
approval review of an unexpected external telemetry connection. See
live-runtime-progress.json and FINAL_SUBMISSION_REPORT.md for the exact scope.

Gemma compatibility update: the operator confirmed `OK` from the direct CLI test.
The structured adapter smoke also passed on Ollama 0.40.19 in 53.19 seconds,
recording 285 prompt tokens, 102 completion tokens and the actual model digest.
See ollama-structured-verification.json. Full task generation remains unverified.
To repeat the adapter check, run `.venv/Scripts/python.exe
scripts/ollama_smoke.py` in normal PowerShell. It uses the actual adapter with
context 4096 and thinking disabled, and records actual version/digest/usage.
`--expected-version` optionally enforces the CI pin; normal operator checks no
longer require historical Ollama 0.35.0. Optional `ollama.think` is a boolean or
null; null omits the parameter for existing configurations. The Click config
sets it false. Four focused transport/configuration tests and pinned Ruff pass.

The live helper defaults `-InferenceTimeoutSeconds` to 1200 (allowed 30–3600),
based on the observed 4.65 output tokens/second. It applies this only to model
request timeout; validation timeout remains 180 seconds. The Windows helper
command-double test verifies the generated configuration and passes. This is
helper verification, not evidence of a successful full generation run.
