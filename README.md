# TaskForge AI

**GB Solutions · Team leader: G Bharath · Innodata AI Hackathon, Track 1**

Generate. Verify. Package. Repeat.

TaskForge AI turns a pinned Python repository into feature-development task candidates, independently requests tests and reference implementations, and accepts a task only after all twelve validation gates pass. The initial target is Pallets Click.

**Current status: verified core, browser UI and manual Harbor integration, not a completed benchmark submission.** All **90 offline tests** pass in [Linux/Windows Python 3.12/3.13 CI](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159070), and [eight desktop/mobile browser test groups](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159248) pass with synthetic fixture data. A separate [real Harbor 0.25.0 smoke run](https://github.com/bharath0757/TaskForgeAI/actions/runs/46917674847) passed **Oracle 1.0 / NOP 0.0** without trial exceptions. No automatically generated Click tasks have been accepted; live generation and full Click validation remain pending. See [implementation status](IMPLEMENTATION_STATUS.md) for exact results and remaining work.

## Why it exists

Track 1 asks for a reusable strategy that generates clear requirements, reference implementations, feature tests and regression evidence from a supplied repository. TaskForge uses repository-derived API context, independent generation requests, behavioral fail-before/pass-after checks and deliberately incorrect variants. It retains rejection reasons instead of converting missing checks into successes.

## Architecture

```mermaid
flowchart TD
    R["Pinned repository"] --> I["AST index and discovery"]
    I --> S["Feature specification"]
    S --> T["Independent tests"]
    S --> P["Reference patch"]
    T --> V["Docker quality gates"]
    P --> V
    V --> H["Harbor Oracle and NOP"]
    H --> E["Accepted package"]
    V --> A["Rejection evidence"]
    H --> A
```

The test request never receives the reference patch. The patch request never receives generated tests. Repairs regenerate from baseline context, keeping artifacts separate. A reviewer checks novelty, alignment and leakage; this review is heuristic and is supported by executed gates, not treated as proof of security.

## Requirements and setup

- Python **3.12 or newer**, Git, and uv for package installation.
- Docker with Linux containers for validation.
- Harbor **exactly 0.25.0** for Oracle/NOP evaluations.
- A local clone of Click, a verified full baseline SHA, and a compatible live provider for actual task generation.

```bash
git clone https://github.com/bharath0757/TaskForgeAI.git
cd TaskForgeAI
# Until merged, check out the implementation branch:
git checkout feature/taskforge-core
uv sync --locked
uv pip install -r requirements-harbor.txt
uv run --no-sync taskforge doctor --json
```

The core has no third-party runtime dependencies. It uses typed dataclasses with strict recursive decoding and argparse. This is a deliberate offline bootstrap deviation from the proposed Pydantic/Typer stack: package downloads were unavailable during implementation. `uv.lock` locks the dependency-free core; optional development and Harbor requirements pin direct dependencies but their transitive dependency locks remain pending. Initial installation still needs access to the pinned setuptools build dependency unless it is cached. Use `uv run --no-sync` after installing optional tools so commands use the prepared environment; a later exact `uv sync` may remove packages outside the core lockfile.

Run the core directly without installation when package downloads are unavailable:

```powershell
$env:PYTHONPATH = "$PWD\src"
python -m taskforge --help
python -m unittest discover -s tests -v
```

Use your Python 3.12+ executable explicitly if `python --version` shows an older version. On POSIX shells, use `PYTHONPATH=src python -m taskforge --help`.

## Configure Click and the execution image

Clone Click separately; TaskForge never changes that original checkout:

```bash
git clone https://github.com/pallets/click.git ../click
git -C ../click rev-parse HEAD
docker build -f scripts/validation-image.Dockerfile -t taskforge-validation:dev .
docker image inspect taskforge-validation:dev --format '{{.Id}}'
```

Edit `configs/click.toml`:

- `repository_path` is resolved relative to the configuration file. The default `../../click` matches the sibling clone above.
- Set `baseline` to the complete 40-character SHA you actually verified.
- Keep `baseline_status = "provisional"` until the organizer confirms the SHA. No organizer baseline has been supplied or invented.
- Set `image` to the immutable `sha256:...` ID returned by Docker. The image must contain Python, pytest and Git, and any dependencies required by the selected Click baseline.
- For reproducible release builds, supply an immutable Python image digest using `--build-arg PYTHON_IMAGE=python@sha256:...`, and pin system packages. The development Dockerfile does not yet do the latter.
- Set `provider = "http"` and `model` to your provider's model identifier for live generation.

## Provider setup

The HTTP adapter accepts an HTTPS chat-completions endpoint returning JSON in `choices[0].message.content`. Configure environment variables in your shell; TaskForge does not load `.env` automatically:

```powershell
$env:TASKFORGE_API_URL = "https://your-provider.example/v1/chat/completions"
$env:TASKFORGE_API_KEY = "YOUR_KEY"
```

Do not commit keys. Requests enforce timeouts, a total request limit, a per-response token limit, capped transient retries and no redirects. Usage returned by the provider is recorded. Monetary pricing and hard spend caps are not implemented. Live API compatibility has not been exercised here.

## Workflow

```bash
uv run --no-sync taskforge analyze --config configs/click.toml --json
uv run --no-sync taskforge discover --config configs/click.toml --count 5 --json
uv run --no-sync taskforge generate --config configs/click.toml --count 3 --dry-run --json
uv run --no-sync taskforge generate --config configs/click.toml --count 3 --json
uv run --no-sync taskforge report --config configs/click.toml --output evidence/dashboard.html
```

`--dry-run` performs discovery only; with a live provider it can still make an API request. It never performs validation. The default mock provider produces deliberately synthetic development artifacts; they always fail the live novelty gate and cannot be accepted. Its helper is a fixture, not the automated feature-discovery strategy.

The live strategy proposes gaps from indexed public APIs, ranks by testability/usefulness/feasibility/compatibility/diversity (30/25/20/15/10), retrieves cited baseline files, generates a specification, makes independent test and patch requests, generates three mutants, and reviews the artifacts. Selection favors new feature families. Candidate budget is `3 × requested count`; the default permits two regeneration attempts per candidate. Execution is currently sequential; worker concurrency is not implemented.

Commands return `0` for successful completion and `2` for invalid configuration, blocked prerequisites or generation shortfall. `--json` returns machine-readable output; errors go to stderr. All output is plain text, so `--no-color` is supported without terminal color dependence.

## Validation gates

| Gate | Acceptance requirement |
|---|---|
| G01 | Strict artifact contracts, patch boundaries and test structure |
| G02 | Live generation and repository-informed novelty review |
| G03 | Baseline regression suite passes |
| G04 | Assertion failures before patch, covering every new criterion |
| G05 | Patch applies, changes declared files and parses as Python |
| G06 | Feature tests pass after patch |
| G07 | Original regression suite still passes |
| G08 | 3–5 distinct applicable behavioral mutants detected |
| G09 | Every criterion maps to asserting tests |
| G10 | Static restrictions plus leakage/alignment review |
| G11 | Clean repeated baseline and patched runs agree |
| G12 | Fresh complete Harbor Oracle=1.0 and NOP=0.0 trials |

Missing dependencies, collection errors, timeouts, skips and missing JUnit reports never prove feature absence. Only assertion failures count as fail-before evidence; tests should explicitly assert that a new API exists before invoking it. Small mutation sets do not prove complete correctness, and surviving mutants require review for equivalence.

## Harbor integration

The exporter was implemented against the **v0.25.0 tagged source**, including schema version `1.4`, `[task]`, `memory_mb` and `network_mode`. Generic older `version="1.0"` examples are not used. See [version-specific notes](docs/HARBOR.md).

Run the manually authored fixture before generating real tasks:

```bash
uv run --no-sync taskforge benchmark tasks/manual-smoke --output jobs/manual-smoke --json
```

The fixture is committed separately and never counts toward the 3-5 generated-task target. Its base image tag is provisional. The integration workflow runs on relevant pull-request changes or manual dispatch. [Its real hosted run](https://github.com/bharath0757/TaskForgeAI/actions/runs/46917674847), from source commit `f8dcde119eb1c8da136b102c4c242bdb438c21c1`, completed Oracle=1.0 and NOP=0.0 without trial exceptions. See [the result summary](docs/harbor-smoke-results.json). Reproduce the fixture on your intended demo host before evaluating generated tasks.

## Evidence and revalidation

Each run writes `evidence/runs/<run-id>/run.json`, discovery/rejection records, provider usage and per-attempt `bundle.json` and `validation.json`. Bundles contain private tests and solutions. Keep the evidence directory private. A validated package appears only in that attempt's `accepted-task/`; a `staged-task/` directory is not acceptance.

```bash
uv run --no-sync taskforge validate path/to/bundle.json --config configs/click.toml --json
uv run --no-sync taskforge resume path/to/run.json --config configs/click.toml --json
```

These commands reuse stored artifacts and rerun validation from clean snapshots without LLM calls. Resume requires the original configuration hash. Cache reuse applies only to repository analysis; execution results are never reused as current proof. Exact stochastic regeneration is not promised.

The static report reads actual reports, escapes text and excludes solution artifacts. For an interactive view of the same evidence, start the local dashboard:

```bash
uv run --no-sync taskforge serve --port 8765
```

Open `http://127.0.0.1:8765` in your browser. The dashboard includes run history, candidate filters, quality gates, mutations, Harbor results and provenance. It refreshes from a read-only loopback API; its workflow guide shows commands to run in your terminal. It does not start generation, expose API credentials or serve private bundle files. Keep generation running in a separate terminal when you want to watch its progress. Stop the server with Ctrl+C.

The UI uses semantic tables, keyboard focus, a skip link and responsive layout. [All eight browser smoke-test groups passed](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159248), including desktop interactions and all seven views at 375-pixel width. Tests use temporary synthetic data, so UI checks against actual generated-task evidence remain pending. No full WCAG conformance claim is made, and assistive-technology checks remain pending.

See the [machine-readable UI results](docs/ui-smoke-results.json) and [screenshot archive](https://github.com/bharath0757/TaskForgeAI/actions/runs/46919159248/artifacts/15626156612). The screenshot artifact expires on 2026-12-09; the committed summary remains available.

## Tests and known limits

```bash
PYTHONPATH=src python -m unittest discover -s tests -v
uv pip install -r requirements-dev.txt
uv run --no-sync ruff check src tests
uv run --no-sync ruff format --check src tests
uv run --no-sync mypy src/taskforge
uv run --no-sync pytest --cov=taskforge --cov-report=term-missing
```

The core CI passed **90 offline tests**, package installation and installed CLI checks on Linux and Windows with Python 3.12/3.13. The Harbor fixture also passed a separate actual hosted evaluation. Browser checks run in a separate Playwright workflow, and extended quality/security checks are manually dispatched. The 85% coverage target and clean lint/type/security scans have not yet been verified locally.

See [API contracts](docs/API.md), [validation semantics](docs/VALIDATION.md) and [reproduction steps](docs/REPRODUCIBILITY.md) for integration details. CI action references are pinned to verified commits; [CI.md](docs/CI.md) records their sources and remaining supply-chain work.

## Troubleshooting

| Symptom | Action |
|---|---|
| Python cannot import `tomllib` or newer typing features | Use Python 3.12+; check the executable selected by your shell. |
| `doctor` exits with code 2 | Read its `checks` object. This is expected until the baseline, image and evaluator are configured. |
| Docker engine or named pipe unavailable | Start Docker Desktop with Linux containers, or use a supported Linux Docker host. Confirm `docker info` succeeds. |
| `taskforge` or `harbor` command not found | Use the prepared environment with `uv run --no-sync`; install Harbor exactly 0.25.0 there. |
| Git cannot resolve the configured SHA | Fetch the commit into the separate Click checkout and confirm it with `git -C ../click rev-parse <full-sha>`. |
| Mock generation reports a shortfall | Expected: mock artifacts cannot be accepted. Configure a live endpoint and model for real candidates. |
| A task has only `staged-task/` | Read `validation.json`; staging is preparation for Harbor, not proof of acceptance. |
| Resume rejects the configuration | Use the original configuration, or use `validate` for an explicit new revalidation run. |

Security boundaries and limitations are detailed in [THREAT_MODEL.md](docs/THREAT_MODEL.md). Docker isolation is not sufficient for deliberately hostile workloads; use a disposable VM and independent trusted verification. Generated code shares a Python interpreter with pytest and may attempt to manipulate it. Harbor environment hardening needs an executed audit before real tasks are submission-ready.

There are currently **zero accepted generated Click tasks**. Actual Oracle/NOP rewards are available for the separate manual smoke fixture only. Remaining blockers are a confirmed Click baseline, live provider access, full Click task validation, local Docker/Harbor availability and final quality/security verification. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the exact continuation checklist.

## Team and attribution

- Team: **GB Solutions**
- Team leader: **G Bharath**
- Project: **TaskForge AI**
- Track: **Track 1 — Automated Feature-Development Task Generation for AI Coding Systems**

TaskForge code is MIT licensed. Click is maintained by Pallets and uses the BSD-3-Clause license. Harbor is Apache-2.0. Upstream repository snapshots retain their license files; TaskForge does not relicense them.
