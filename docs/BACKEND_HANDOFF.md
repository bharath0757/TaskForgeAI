# Backend handoff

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
for Ollama. Start Ollama on loopback with qwen2.5-coder:7b installed. Docker must
provide a Linux engine and an immutable trusted image; Harbor must be 0.25.0.

Installation with network access: `uv sync --locked`, then
`uv pip install -r requirements-api.txt -r requirements-dev.txt -r requirements-harbor.txt`.
FastAPI startup: `taskforge serve --transport fastapi --port 8765` (or use
`python -m taskforge` with PYTHONPATH=src). The dependency-free stdlib transport
remains the default. requirements-api.txt is included in source packages via
MANIFEST.in; API libraries are separately installed optional transport dependencies.

Test evidence: 160 local tests passed; Ruff lint/format passed. FastAPI tests
used local compatibility versions, not the pinned versions. See verification.json,
BACKEND_STATUS.md and runtime-verification.json for scope and blockers. The final
backend and integration SHAs will be listed in FINAL_SUBMISSION_REPORT.md.
