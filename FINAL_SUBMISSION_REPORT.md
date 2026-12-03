# TaskForge AI submission readiness

**Team: GB Solutions · Team leader: G Bharath · Product: TaskForge AI**

Date: 2026-12-03. Track 1 only.

**Readiness: BLOCKED for benchmark submission. The integrated application works;
accepted automatically generated Click tasks remain zero.** No generated-task
Oracle/NOP rewards, mutation scores or all-gate successes are claimed.

## Code identity and integration

| Item | Commit / branch |
|---|---|
| Preserved shared baseline | `4ec36ca670081fc5d0557ead0a8b5a22b02614f1` |
| Published API contract | `08d7f47a906c41d4bd663c8be9d7793f4adce018` |
| Verified backend checkpoint | `000d7cf8549d7e8e41427caad152f8dbeb0c68c3` on `feat/codex-engine` |
| Gemini frontend | `c555dbe904ab9eb2fe23642b9809e3e998dfd5e2` on `feat/gemini-studio` |
| Merged integration ancestor | `20d1fdf` on `integration/submission` |
| Integrated worktree | `D:/workspace/taskforge-submission` |

Both workstreams descend from the exact shared baseline. Their owned files were
reviewed before merging; the merges had no conflicts. The user later explicitly
authorized the transition-only frontend accessibility repair. Only
frontend/src/index.css, frontend/src/state/StudioContext.tsx and generated embedded
assets changed for it; frontend-owned handoff/status documents were preserved.
The integration branch also fixes CLI interrupt persistence and resume leasing.
Use `git rev-parse HEAD` in the worktree for the final report-containing commit.
Nothing has been merged into main or published as a release. New branch work is
local and has not been pushed to GitHub.

## Executed checks

| Check | Actual result |
|---|---|
| Backend tests, Python 3.13.7 | 166 passed, 0 failures/errors/skips |
| Ruff 0.16.1 lint / formatting | Passed |
| Contract export consistency / API tests | Passed |
| Run creation, cancellation, restart recovery, replay, artifact denial | Passed in backend tests |
| TypeScript / ESLint | Passed |
| Vitest | 9/9 passed across 2 files |
| Vite split and embedded production builds | Both passed |
| Unchanged Playwright tests | 3/3 passed, exit 0, 12.1 seconds with Windows harness |
| Dark/light Overview axe assertions | Passed after approved theme-transition fix |
| CSP, CSRF, XSS, keyboard/responsive browser checks | Passed in executed browser tests |
| Actual browser/backend launch and evidence rendering | HTTP 202; real run blocked; events replayed; zero page errors |
| Core lock consistency | `uv lock --check --offline` passed with explicit Python/cache |
| Source credential-pattern scan | No matches; this is a limited heuristic scan |

Evidence: docs/verification.json, docs/studio-integration-results.json,
docs/integrated-browser-results.json and docs/runtime-verification.json.

Six backend tests used locally available FastAPI 0.111.0 / Pydantic 1.10.26 /
httpx 0.25.0 pure Python compatibility modules. They verify the adapter's behavior,
not installation of requirements-api.txt's pinned FastAPI 0.128.0 / uvicorn 0.38.0 /
httpx 0.28.1. The default core works without optional API dependencies. Frontend
checks reused Gemini's installed dependency tree after offline npm ci failed.
No clean reinstall claim is made. The browser harness changes process startup
and cleanup only; it does not modify tests, responses or assertions.

## Unavailable checks and release risks

- The operator installed pinned API/development tools and Harbor into `.venv`.
  A new full test/coverage run and static-check/build run were stopped by automatic
  approval review after an unapproved external telemetry connection was detected.
  An isolated mypy diagnostic reported errors and environment import mismatches;
  a normal virtualenv rerun remains required. No new check success is claimed.
  Bandit, pip-audit and package-build results remain unverified.
- Offline locked package installation failed because setuptools 80.9.0 is absent
  from the cache. Complete optional-tool transitive locks and a fresh package
  build remain outstanding. The 85% coverage target has not been measured.
- The embedded bundle is approximately 730 kB minified / 214 kB gzip. Vite emits
  the expected chunk-size warning; the separately built production bundle is split.
- Screen-reader testing and comprehensive multi-view accessibility certification
  remain unexecuted. Axe results cover the states actually checked.
- Harbor privilege separation and resource restrictions are implemented but have
  not been runtime-audited on this host. In-process Python/JUnit spoofing remains
  a known limitation; no hostile-code security guarantee is made.
- Alternative correct implementation checks and parallel validation workers remain
  unimplemented. Current validation concurrency is one.

## Actual live-generation shortfall

| Deliverable | Current evidence |
|---|---|
| Upstream Click SHA | Verified upstream as Click 8.4.2; configurable and provisional |
| Organizer baseline approval | Unconfirmed |
| Pinned local Click checkout | Present at D:/workspace/click; exact SHA resolves locally |
| Docker Linux engine | Operator's later normal-terminal run succeeded and returned version 29.6.1; restricted-session access remains denied |
| WSL2 in this restricted session | `Wsl/E_ACCESSDENIED` |
| Ollama coding model | gemma4:12b is installed and API-reachable; native runner crashed with 0xc0000409, followed by an inference timeout |
| Harbor 0.25.0 | Installed; real manual fixture Oracle 1.0 and NOP 0.0 completed with no trial exceptions |
| Actual generated accepted tasks | 0 |
| Generated-task Oracle / NOP rewards | Unavailable |
| Generated-task all-gate / mutation evidence | Unavailable |

One real CLI generation attempt exited 2 because the pinned Click checkout was
unavailable. The integrated browser also launched a real run, received genuine
events and rendered its blocked status. Neither attempt generated an accepted
task. The manual Harbor fixture's historical Oracle 1.0 / NOP 0.0 results belong
only to that fixture and are not included in generated-task counts.

Latest normal-Windows run `20261203T143842-c9076a84` completed as cancelled
after 607.85 seconds, with zero accepted tasks and three provider calls. The
first call returned HTTP 500, the second timed out, and the third was interrupted.
The native Ollama runner logged exit code `0xc0000409`; its cause is unconfirmed.
The fresh manual fixture results and runtime observations are summarized in
`docs/live-runtime-progress.json`. A cancellation defect left inference statistics
active after interruption; it is now fixed for future runs. Three focused telemetry
tests pass, covering both cooperative cancellation and KeyboardInterrupt, with no
retry or stale active request. Ruff 0.14.8 lint/format passes on the updated code.
The earlier 166-test full-suite result remains the last completed full run.

The operator subsequently confirmed `OK` from the direct Gemma CLI test. This
confirms basic inference, not structured JSON or full task generation. The adapter
smoke now accepts the installed Ollama version by default while retaining an
optional expected-version check for pinned CI. It and the Click configuration
disable thinking. Four focused transport/configuration tests pass. The operator
then completed the real structured adapter smoke successfully on Ollama 0.40.19:
53.19 seconds, 285 prompt tokens, 102 completion tokens, 4.65 output tokens per
second. Digest and source hash are recorded in
`docs/ollama-structured-verification.json`. This confirms a small structured
request, not full-context task generation. Accepted generated tasks remain zero.
This session's restriction on long-running verification remains unresolved.

## Exact continuation

1. Open Docker Desktop and wait until its Linux engine is running. In normal
   PowerShell, `docker info` must succeed. If it fails, inspect Docker Desktop's
   startup error and `wsl --status`; Windows feature/virtualization fixes may require
   an administrator and a reboot. Do not bypass validation to work around it.
2. Verify `ollama list` includes gemma4:12b and that the local service is
   reachable. Use `ollama pull gemma4:12b` if necessary; API keys are not used.
3. From `D:/workspace/taskforge-submission`, run
   `./scripts/run-live.ps1 -Count 1 -CandidateBudget 3` in normal PowerShell.
   The helper prepares the Python tools, Click checkout and immutable validation
   image, verifies prerequisites, runs the manual Harbor smoke, then attempts one
   automatically generated task through all twelve mandatory gates.
4. Inspect actual rejections and artifacts. Improve repository context or bounded
   structured generation when quality is insufficient. Never hand-author substitute
   tasks. Require valid 3–5-mutant detection and clean Oracle=1.0 / NOP=0.0 trials.
5. After one accepted task, target three, then five as resources allow. Preserve
   packages, private evidence and public summaries; revalidate without inference.
6. Complete pinned API installation, typing/security/build/coverage checks and
   fresh dependency installation. Re-run integrated checks, update this report
   with the measured task count and rewards, then request submission approval.

This checkpoint is reviewable engineering progress with explicit shortfalls.
It must not be presented as a completed generated-task benchmark submission.

## Ollama startup continuation

The operator's latest run verified Docker 29.6.1, then failed GET
`http://127.0.0.1:11434/api/tags`. The helper now starts an installed Ollama daemon
hidden, bound to loopback, with cloud disabled and inference concurrency one.
It reuses an existing service, restores the calling shell's environment, leaves
the user's model directory intact and reports startup log locations on failure.
The helper also normalizes CRLF configuration before inserting the image/budget
and invokes TaskForge through `uv run --no-sync` so installed Harbor is on PATH.
Five Windows helper scenario tests passed with command doubles; these are not
live model or Docker validation evidence. No task was accepted by these tests.
