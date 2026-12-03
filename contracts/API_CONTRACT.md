# TaskForge AI API 1.0.0

Implementation update: Studio compatibility aliases are now implemented for
`/api/runs`, `/api/runs/{run_id}`, cancellation and SSE. POST `/api/runs` accepts
the frontend's full `StudioRunRequest`: repository_url, baseline and model must
match the trusted saved configuration; requested_tasks is 1..20, candidate_budget
is requested_tasks..60, max_repairs is 0..5, validation_workers must be 1, and
dry_run is boolean. These fields cannot select an arbitrary checkout or image.
Compatibility errors use the legacy string error shape.

GET `/api/repository` returns recorded analysis only when its baseline matches.
GET `/api/logs?run_id=...` returns `{entries}` containing sanitized real events.
GET `/api/tasks/{candidate_id}/artifacts` returns available, candidate_id,
visibility_restricted, restriction_note and provenance; accepted tasks may also
include instruction_md. Tests and patches remain private. Candidate lookups use
the newest matching run. Studio SSE uses default message events for EventSource
onmessage; v1 keeps named event types. Both carry the same durable event IDs.

GB Solutions / G Bharath. Development origin: `http://127.0.0.1:8765`.
This contract is additive. `/api/state`, `/api/local-ai`, POST
`/api/local-ai/settings` and POST `/api/local-ai/test` retain their current shapes.
The initial contract commit is a specification; implementation/test status is in
`docs/BACKEND_STATUS.md`. No fabricated demo runs are returned.

## Integration

Use same-origin requests. The server binds to numeric loopback only and rejects
untrusted Host, Origin and Sec-Fetch-Site values. No wildcard CORS is enabled.
For a separate frontend development server, proxy `/api` to port 8765 and rewrite
Host/Origin consistently; production serves the existing packaged frontend assets.
GET `/api/v1/health` or `/api/local-ai` returns a per-process CSRF token. POSTs need
the exact server Origin, `X-TaskForge-Token`, `Content-Type: application/json`, and
a body no larger than 16 KiB. This is a trusted local operator application, not
multi-user authentication. Do not expose it to the LAN or internet.

Errors under `/api/v1` are `{ "error": { "code": "...", "message": "..." } }`.
Codes include invalid_request, forbidden, not_found, busy, conflict and unavailable.
Legacy endpoints retain their existing `{ "error": "..." }` responses.

## Routes

| Method | Path | Response / purpose |
|---|---|---|
| GET | `/api/v1/health` | Backend health, versions, CSRF token; not execution readiness |
| GET | `/api/v1/configuration` | Pinned repository identity, generation settings and limits |
| GET | `/api/local-ai` | `settings`, `status`, `checking`, `stats`, `csrf_token`; status includes reachable, ready, selected_model, installed_models, active_models, hardware, errors, checked_at |
| POST | `/api/local-ai/test` | Empty object; request asynchronous Ollama health refresh |
| POST | `/api/local-ai/settings` | Existing provider/model/ollama/policy schema; cannot alter validation policy |
| GET | `/api/state` | Existing sanitized project/environment/runs/candidates/summary/warnings snapshot |
| GET | `/api/v1/runs` | Paginated runs |
| POST | `/api/v1/runs` | `{ "count": 5, "dry_run": false }`; 202 durable queued run; 409 when busy |
| GET | `/api/v1/runs/{run_id}` | Run lifecycle and cancellation state |
| POST | `/api/v1/runs/{run_id}/cancel` | Empty object; 202 cooperative cancellation request; terminal runs return 409 |
| GET | `/api/v1/runs/{run_id}/events` | Replayable SSE stream |
| GET | `/api/v1/runs/{run_id}/logs` | Same stream of sanitized operational messages |
| GET | `/api/v1/runs/{run_id}/tasks` | Paginated public task summaries |
| GET | `/api/v1/runs/{run_id}/tasks/{task_id}` | Task detail including gates, mutation counts and Harbor rewards |
| GET | `/api/v1/runs/{run_id}/rejections` | Paginated rejection reasons |
| GET | `/api/v1/runs/{run_id}/evidence` | Run, public tasks and rejection summary |
| GET | `/api/v1/runs/{run_id}/tasks/{task_id}/export` | Acceptance/export availability and evaluated package hash |
| GET | `/api/v1/runs/{run_id}/tasks/{task_id}/artifacts/{artifact}` | Accepted tasks only; `instruction` (Markdown) or `validation` (sanitized Task JSON) |

`openapi.json` specifies v1 field types and required fields. Unknown request fields,
booleans used as numbers, duplicate keys and non-finite JSON values are rejected.
Count is 1..20, default 5; default candidate budget is 3 x count; max repairs is 2.
HTTP inputs cannot choose repository paths, shell commands, evidence paths or
validation images. Model setup/pulls are operator CLI actions.

## States, IDs and missing results

V1 statuses are queued, running, passed, failed, rejected, blocked, skipped,
cancelled. A dry-run completes as skipped; a generation shortfall is rejected;
unavailable infrastructure is blocked. Legacy gate states remain pass, fail,
infrastructure_error, skipped, not_run; do not confuse them with run statuses.
Task `passed` means all mandatory acceptance gates passed. Queued means not yet
evaluated. Reward and mutation fields are null until corresponding evidence exists.
Zero is a recorded value, not a stand-in for unavailable information.

Run IDs are generated UUID-based identifiers; task IDs are stable hashes of run
and candidate identity. Stage IDs are discovery, specification, tests, patch,
mutants, review, and validation.G01 through validation.G12. Timestamps use ISO
8601 UTC. Durations explicitly use seconds; legacy gate `duration` also uses seconds.
Cancellation is cooperative between generation/validation stages. An active
bounded request/container is allowed to finish and clean up before cancellation
becomes terminal. Cancellation never grants acceptance. Server restart marks
interrupted managed runs blocked; artifact revalidation remains a CLI operation.

## SSE and pagination

Every event includes event_id, run_id, positive sequence, event_type, timestamp,
nullable stage_id/task_id and payload with nullable status/message. Event types
are listed in `events.schema.json`. No private model content or test output streams
are exposed. Durable sequence IDs use `<run_id>:<sequence>`.

Reconnect with `Last-Event-ID` or `?after=<sequence>`; replay strictly later events.
An ID from another run or ahead of the journal returns 400. New clients start at
zero. Streams send comment heartbeats and close after terminal events are drained.
Replays can be delivered more than once across reconnections; deduplicate event_id.
Journal failure is an error, never invented progress. There are no synthetic
percentage-progress values. `/logs` is the same safe event feed.

Lists use `offset=0&limit=50`, max limit 100, and `{items, next_offset}` with null at
the end. Runs sort newest first; tasks sort by stable ID. Pagination is a live view,
not a snapshot transaction; clients should deduplicate IDs if runs arrive mid-page.

## Artifact visibility

Only allowlisted accepted instructions and sanitized validation summaries are
served over HTTP. Private bundles, patches, hidden tests, raw subprocess logs,
local paths and provider prompts are never exposed through artifact routes.
The full Harbor package remains an operator-controlled filesystem export.
Unaccepted or package-hash-mismatched artifacts return unavailable/conflict.
Missing evidence never makes a task exportable.
