# Backend handoff

Team: GB Solutions. Leader: G Bharath. Product: TaskForge AI.

Backend branch `feat/codex-engine`, worktree `D:/workspace/taskforge-engine`.
Shared baseline `4ec36ca670081fc5d0557ead0a8b5a22b02614f1`.
Contract version 1.0.0: `contracts/openapi.json`, `contracts/events.schema.json`,
`contracts/API_CONTRACT.md`. Development API origin `http://127.0.0.1:8765`.

The contract is published before implementation. Use BACKEND_STATUS.md to check
what has actually been executed. Existing `/api/state` and local-AI routes are
preserved. New run endpoints and SSE are additive. Endpoint/schema/state/privacy
details are in API_CONTRACT.md. Never render private bundle/patch/test files.

Frontend ownership remains entirely with Gemini. Frontend worktree:
`D:/workspace/taskforge-studio`, branch `feat/gemini-studio`. No frontend components,
assets, clients or frontend-owned handoff/status files are changed by this work.

Required frontend integration: consume v1 run creation/cancellation/events when
available; handle nullable results; deduplicate event IDs on reconnect; preserve
legacy evidence rendering. Use same origin or a development proxy.

Current startup (compatibility server): `PYTHONPATH=src python -m taskforge serve
--config configs/click.toml --port 8765` using Python 3.12+. No API key is needed
for Ollama. Start Ollama on loopback with qwen2.5-coder:7b installed. Docker must
provide a Linux engine and an immutable trusted image; Harbor must be 0.25.0.

Known blockers and pre-fix tests are in BACKEND_STATUS.md. Final installation,
test evidence and backend head will be recorded after implementation.
