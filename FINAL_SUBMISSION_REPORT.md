# TaskForge AI — final interface and demo handoff

## Current verified status - 4 December 2026

Generation was stopped at the owner's request. No run is active. Genuine accepted
Click tasks: **0**. Run `20261204T135229-4e960e95` discovered three diverse
candidates (`formatting`, `termui`, `exceptions`), passed specification and feature
`tests` validation on `tf-b175fd765886`, and was cancelled during `patch`
generation to conclude delivery on schedule. Manual Harbor 0.25.0 rewards on
`tasks/manual-smoke` (`jobs/manual-smoke` and `jobs/manual-smoke-live`) are
Oracle **1.0**, NOP **0.0** without trial exceptions.

Live runtime checks verified on `main` (`D:\TaskForgeAI`):
- Click baseline G03 Docker regression (`taskforge-validation:dev`,
  `sha256:37c86c4c7b99d8efd0f64285caea374f40997aea43bf563d27d811ebe9a66934`):
  **1686** executed, **0** failures, **0** errors, **25** upstream Linux skips.
- Live Ollama `0.40.20` (`gemma4:12b`) structured smoke (`scripts/ollama_smoke.py`):
  passed in **61.21s**.
- Recorded Studio snapshot exported to `frontend/public/recorded-evidence.json`
  (`1` cancelled run, `3` candidates, `0` accepted, manual Harbor Oracle `1.0` / NOP `0.0`);
  `npm --prefix frontend run build` and `build:recorded` rebuilt cleanly.
- Quality gates verified: `ruff check src tests`, `ruff format --check src tests`,
  strict `mypy src/taskforge`, `bandit -r src/taskforge`, and `scripts/check_secrets.py`.

Verified code checkpoint: **1dcc72cc1a577b0873410de989704823764b74f9** (historical
integration checkpoint) and **main** (`D:\TaskForgeAI`). Historical CI baseline:
194 passed (86.19% coverage), Ruff, strict mypy, Bandit, pip-audit, frontend
12 unit tests, 3 Playwright tests, 71 recorded browser checks, 22 dark/light
axe audits with zero violations.

Production: https://taskforge-studio.vercel.app (previously approved snapshot).
Verified Git preview: https://taskforge-studio-fxf0eo17l-bharath0757s-projects.vercel.app
(three terminal recorded runs, zero accepted tasks, execution offline).
HTTPS document, SPA route and snapshot return 200; tested API/private artifact
paths return 404. Protection remains enabled. Interactive preview verification
requires authorized access; temporary sharing was not approved. No backend is
publicly exposed. The preview has not been promoted to production.

The demo records the actual local recorded-mode build of the same source, with
captions and no fabricated results. Reproduce it with
`npm --prefix frontend run build:recorded`, then `node scripts/record-demo.cjs`.
It requires the installed Playwright Chromium browser. The video demonstrates
the working interface, not completed generation. This is an interface/demo
handoff; the benchmark challenge is **not complete**. Earlier checkpoints below
remain historical. Do not resume generation unless the owner asks.

## Remaining challenge requirements

- First genuine accepted task through every G01–G12 gate, then diversity targets.
- Full original baseline regression, behavioral fail-before/pass-after, valid
  mutants, independent tests/patches, repeatability and generated-task Harbor trials.
- Organizer confirmation of provisional Click baseline
  b2e30a175449cfda909ee4fbf4a29a6a071cad53.
- Owner-approved production promotion of the verified preview, if desired.

Repository: https://github.com/bharath0757/TaskForgeAI/tree/main.
No history was force-pushed.
The only external execution dependency is the owner's local Python/Ollama/Docker/
Harbor environment. Gemma gemma4:12b remains installed and selected; no additional
models, API keys or paid inference services were introduced.
