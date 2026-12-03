# Reproducing a run

## Current continuation and deployment

Deployed implementation commit: d43ec8bc3804921bc7deff27ad146ab500f6306b.
Branch: integration/submission. The original D:/workspace/taskforge-submission
was safely fast-forwarded to f19dc0ecb850d38f3c8f0115f85d59d44960789e.
Generation is now paused at the owner's request; do not restart it for the demo.
The writable continuation is:
C:/Users/BHARATH/Documents/Codex/2026-12-03/new-chat-2/taskforge-submission.

To transfer committed changes in normal PowerShell without overwriting work:

```powershell
Set-Location D:\workspace\taskforge-submission
git status --short
# Stop if this checkout contains uncommitted changes; preserve them first.
git fetch 'C:/Users/BHARATH/Documents/Codex/2026-12-03/new-chat-2/taskforge-submission' integration/submission
if ($LASTEXITCODE -eq 0) { git merge --ff-only FETCH_HEAD }
# Review the branch before a normal push; never force-push.
git rev-parse HEAD
```

The fast-forward merge refuses diverged history. Do not reset the original tree.
No merge into main is authorized.
The session's normal GitHub push failed DNS resolution. After the successful
fast-forward and review in normal PowerShell, publish only the integration branch
with `git push -u origin integration/submission`. No force option is needed.

Use the installed local Gemma model; no new model download is necessary. Once
Docker Desktop's Linux engine is healthy, the smallest continuation command is:

```powershell
docker info
if ($LASTEXITCODE -eq 0) { .\scripts\run-live.ps1 -Count 1 -CandidateBudget 3 }
```

The helper's default baseline is provisional
b2e30a175449cfda909ee4fbf4a29a6a071cad53; override with -Baseline only after selecting
the intended full SHA. Every mandatory gate must actually execute and pass.
Do not turn infrastructure failures, skipped checks or malformed mutants into
successful task evidence. Keep original full-regression outcomes, upstream
skips/expected failures, private artifacts and complete Harbor trial records.

To refresh recorded hosting after a terminal run, from the project root:

```powershell
$env:PYTHONPATH = 'src'
python scripts/export_recorded.py --source .
Set-Location frontend
npm ci
npm run build:recorded
Set-Location ..
node scripts/verify-recorded.cjs
```

Use Python 3.12+ with project dependencies installed. Playwright browser binaries
must be installed in an approved environment. The exporter refuses active or
inconsistent evidence. Review the sanitized JSON before uploading. Vercel root
is frontend, framework Vite, install npm ci, build npm run build:recorded, output
dist. Do not upload the backend, jobs, private evidence or task packages.
Request and verify a preview before future production changes. No source secrets
belong in frontend environment variables.

Fresh pinned backend verification used the installed D: .venv interpreter with
PYTHONDONTWRITEBYTECODE=1, DO_NOT_TRACK=1, OTEL_SDK_DISABLED=true and
HF_HUB_DISABLE_TELEMETRY=1. Unapproved telemetry stayed blocked. Run the full
pytest suite with --cov=taskforge, Ruff check/format, strict mypy, Bandit,
scripts/check_secrets.py, pip-audit and python -m build. See the final report
for failures and unavailable checks; do not reuse historical results as fresh.



Use the exact TaskForge commit, a Python 3.12+ environment, a separate Click clone, a verified full Click commit SHA, and an immutable validation image ID. The organizer-approved SHA is still unknown; a developer-selected SHA must remain labeled provisional.

1. Run `uv sync --locked` for the core. The pinned build dependency must be available from the package index or cache.
2. Install Harbor using `uv pip install -r requirements-harbor.txt`. Retain the complete installed dependency listing for a real evaluation; transitive optional dependencies are not yet locked by this repository.
3. Set the baseline and immutable image in `configs/click.toml`. The default repository path is `../../click`, resolved from the configuration directory.
4. Run `uv run --no-sync taskforge doctor --json`. Resolve each failed prerequisite before a live benchmark.
5. Run the manual Harbor fixture. Preserve the actual Oracle and NOP result files; source inspection alone is insufficient.
6. Configure the approved live endpoint and model, then run generation. Retain the private run directory and all per-attempt artifacts.
7. Revalidate a saved `bundle.json` with `taskforge validate`. This reruns gates without another generation call.

Repository indexing is cached by baseline SHA, source directory and generator version. Validation is rerun; cached execution results are never substituted for fresh evidence. Resume requires the original configuration hash and creates a new run from saved bundles. It does not reproduce missing model responses or continue a half-written provider request.

Artifact-level reproduction means rerunning the same saved tests and patches against the same baseline and environment. It does not guarantee that a later stochastic model call generates byte-identical artifacts. Provider/model, settings, prompt version, artifact hashes, Python version, baseline and image identity are retained where the corresponding stages execute.

The development Dockerfiles use mutable base-image tags and package repositories. For a submission, pin image digests, record system package versions, lock tool transitive dependencies, and preserve the relevant image. A local image ID identifies the existing image; it does not by itself make that image available on another machine.

`uv run --no-sync` uses the prepared environment without updating it. A subsequent exact `uv sync` can remove optional packages outside the core lock. This behavior is documented in [uv's locking and syncing guide](https://docs.astral.sh/uv/concepts/projects/sync/).
