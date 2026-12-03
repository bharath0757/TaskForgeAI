"""Framework-neutral routing for the published v1 local API."""

from __future__ import annotations

from typing import Any
from urllib.parse import parse_qs, urlsplit

from taskforge import __version__
from taskforge.api_contract import VERSION
from taskforge.models import ContractError
from taskforge.run_service import APIError, RunService, page


class BackendAPI:
    def __init__(self, state: Any, runs: RunService):
        self.state, self.runs = state, runs

    def dispatch(
        self,
        method: str,
        url: str,
        body: dict[str, Any] | None = None,
        last_event_id: str | None = None,
    ) -> tuple[int, Any, str]:
        parsed = urlsplit(url)
        parts = parsed.path.removeprefix("/api/v1/").split("/")
        queries = parse_qs(parsed.query, keep_blank_values=True)
        if any(len(values) != 1 for values in queries.values()):
            raise APIError(400, "invalid_request", "Duplicate query parameters")
        if set(queries) - {"offset", "limit", "after"}:
            raise APIError(400, "invalid_request", "Unsupported query parameter")

        def integer(name: str, default: int) -> int:
            value = queries.get(name, [str(default)])[0]
            if not value.isascii() or not value.isdigit() or len(value) > 9:
                raise APIError(400, "invalid_request", "Invalid pagination or event cursor")
            return int(value)

        offset, limit = integer("offset", 0), integer("limit", 50)
        value: Any
        status = 200
        if method == "GET" and parts == ["health"]:
            value = {
                "status": "passed",
                "contract_version": VERSION,
                "generator_version": __version__,
                "csrf_token": self.state.local_ai.csrf_token,
            }
        elif method == "GET" and parts == ["configuration"]:
            config = self.state.local_ai.config_snapshot()
            value = {
                "repository_url": config.repository_url,
                "baseline": config.baseline,
                "baseline_status": config.baseline_status,
                "provider": config.provider,
                "model": config.model,
                "accepted_target": 5,
                "candidate_budget": 5 * config.policy.candidate_multiplier,
                "max_repairs": config.policy.max_repairs,
                "run_concurrency": 1,
                "inference_concurrency": config.ollama.concurrency,
            }
        elif parts == ["runs"] and method == "GET":
            value = self.runs.list_runs(offset, limit)
        elif parts == ["runs"] and method == "POST":
            value, status = self.runs.create(body or {}), 202
        elif len(parts) >= 2 and parts[0] == "runs":
            run_id = parts[1]
            self.runs.get(run_id)
            if len(parts) == 2 and method == "GET":
                value = self.runs.get(run_id)
            elif parts[2:] == ["cancel"] and method == "POST":
                if body:
                    raise ContractError("Cancellation accepts an empty object")
                value, status = self.runs.cancel(run_id), 202
            elif parts[2:] in (["events"], ["logs"]) and method == "GET":
                after = integer("after", 0)
                if last_event_id is not None:
                    prefix = run_id + ":"
                    if (
                        not last_event_id.startswith(prefix)
                        or not last_event_id[len(prefix) :].isdigit()
                    ):
                        raise APIError(
                            400,
                            "invalid_request",
                            "Last-Event-ID belongs to another run or is invalid",
                        )
                    after = int(last_event_id[len(prefix) :])
                self.runs.events(run_id, after)
                return 200, self.runs.stream(run_id, after), "text/event-stream"
            elif parts[2:] == ["tasks"] and method == "GET":
                value = page(self.runs.tasks(run_id), offset, limit)
            elif parts[2:] == ["rejections"] and method == "GET":
                value = page(self.runs.rejections(run_id), offset, limit)
            elif parts[2:] == ["evidence"] and method == "GET":
                value = {
                    "run": self.runs.get(run_id),
                    "tasks": self.runs.tasks(run_id),
                    "rejections": self.runs.rejections(run_id),
                }
            elif len(parts) >= 4 and parts[2] == "tasks" and method == "GET":
                task_id = parts[3]
                if len(parts) == 4:
                    value = self.runs.task(run_id, task_id)
                elif parts[4:] == ["export"]:
                    value = self.runs.export(run_id, task_id)
                elif len(parts) == 6 and parts[4] == "artifacts":
                    data, mime = self.runs.artifact(run_id, task_id, parts[5])
                    return 200, data, mime
                else:
                    raise APIError(404, "not_found", "Route not found")
            else:
                raise APIError(404, "not_found", "Route not found")
        else:
            raise APIError(404, "not_found", "Route not found")
        return status, value, "application/json"
