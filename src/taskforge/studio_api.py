"""Additive compatibility endpoints for Gemini's committed Studio API client."""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass
from typing import Any, Iterator
from urllib.parse import parse_qs, urlsplit

from taskforge.evidence import read_json
from taskforge.http_api import BackendAPI
from taskforge.models import ContractError, parse
from taskforge.run_service import APIError
from taskforge.security import contained


@dataclass(frozen=True)
class StudioRunRequest:
    repository_url: str
    baseline: str
    model: str
    requested_tasks: int
    candidate_budget: int
    max_repairs: int
    validation_workers: int
    dry_run: bool


class StudioAPI:
    def __init__(self, api: BackendAPI):
        self.api = api

    @staticmethod
    def matches(path: str) -> bool:
        return path in ("/api/runs", "/api/repository", "/api/logs") or path.startswith(
            ("/api/runs/", "/api/tasks/")
        )

    def dispatch(
        self,
        method: str,
        url: str,
        body: dict[str, Any] | None = None,
        last_event_id: str | None = None,
    ) -> tuple[int, Any, str]:
        route = urlsplit(url).path
        if route.startswith("/api/runs"):
            if route == "/api/runs" and method == "POST":
                request = parse(StudioRunRequest, body)
                config = self.api.state.local_ai.config_snapshot()
                if (
                    request.repository_url != config.repository_url
                    or request.baseline != config.baseline
                ):
                    raise ContractError(
                        "Studio repository and baseline must match the trusted operator configuration"
                    )
                if request.model != config.model:
                    raise ContractError("Save the selected model in Local AI before launching")
                if type(request.validation_workers) is not int or request.validation_workers != 1:
                    raise ContractError("This backend supports one validation worker")
                if not request.requested_tasks <= request.candidate_budget <= 60:
                    raise ContractError(
                        "Candidate budget must be at least requested tasks and at most 60"
                    )
                run_config = dataclasses.replace(
                    config,
                    policy=dataclasses.replace(
                        config.policy,
                        max_repairs=request.max_repairs,
                        candidate_budget=request.candidate_budget,
                    ),
                )
                value = self.api.runs.create(
                    {"count": request.requested_tasks, "dry_run": request.dry_run},
                    config=run_config,
                )
                return 202, value, "application/json"
            status, value, mime = self.api.dispatch(
                method, url.replace("/api/runs", "/api/v1/runs", 1), body, last_event_id
            )
            if mime == "text/event-stream":
                # Studio's EventSource listens onmessage. V1 retains named events.
                def stream() -> Iterator[bytes]:
                    for chunk in value:
                        yield b"\n".join(
                            line for line in chunk.split(b"\n") if not line.startswith(b"event: ")
                        )

                return status, stream(), mime
            return status, value, mime
        if method != "GET":
            raise APIError(404, "not_found", "Route not found")
        if route == "/api/repository":
            config = self.api.state.local_ai.config_snapshot()
            path = contained(self.api.runs.root, "analysis.json")
            if not path.is_file():
                raise APIError(404, "not_found", "Repository analysis has not been recorded")
            raw = read_json(path)
            if raw.get("baseline") != config.baseline:
                raise APIError(
                    409, "conflict", "Repository analysis belongs to a different baseline"
                )
            return (
                200,
                {
                    key: raw[key]
                    for key in ("baseline", "files", "symbols", "documents", "tests", "source_hash")
                    if key in raw
                },
                "application/json",
            )
        if route == "/api/logs":
            queries = parse_qs(urlsplit(url).query)
            if set(queries) - {"run_id"} or any(len(values) != 1 for values in queries.values()):
                raise ContractError("Invalid logs query")
            run_ids = queries.get("run_id") or [
                run["run_id"] for run in self.api.runs.list_runs(limit=100)["items"]
            ]
            entries = []
            for run_id in run_ids:
                for event in self.api.runs.events(run_id):
                    stage = event["stage_id"] or "system"
                    mapping = {
                        "discovery": "candidate_discovery",
                        "specification": "specification_generation",
                        "tests": "test_generation",
                        "patch": "patch_generation",
                        "mutants": "mutation_testing",
                        "review": "deterministic_validation",
                    }
                    stage = mapping.get(
                        stage,
                        "harbor_evaluation"
                        if stage == "validation.G12"
                        else "deterministic_validation"
                        if stage.startswith("validation.")
                        else "system",
                    )
                    entries.append(
                        {
                            "id": event["event_id"],
                            "timestamp": event["timestamp"],
                            "level": "error"
                            if event["payload"]["status"] in ("failed", "blocked", "rejected")
                            else "info",
                            "stage": stage,
                            "run_id": run_id,
                            "message": event["payload"]["message"] or event["event_type"],
                        }
                    )
            return (
                200,
                {
                    "entries": sorted(entries, key=lambda item: (item["timestamp"], item["id"]))[
                        -5000:
                    ]
                },
                "application/json",
            )
        parts = route.split("/")
        if len(parts) == 5 and parts[1:3] == ["api", "tasks"] and parts[4] == "artifacts":
            candidate = parts[3]
            matches: list[dict[str, Any]] = []
            for run in self.api.runs.list_runs(limit=100)["items"]:
                matches.extend(
                    task
                    for task in self.api.runs.tasks(run["run_id"])
                    if task["candidate_id"] == candidate
                )
            if not matches:
                raise APIError(404, "not_found", "Candidate not found")
            task = matches[0]
            run_path = contained(self.api.runs.directory(task["run_id"]), "run.json")
            provenance = read_json(run_path).get("config", {}) if run_path.is_file() else {}
            export = self.api.runs.export(task["run_id"], task["task_id"])
            result = {
                "available": export["available"],
                "candidate_id": candidate,
                "visibility_restricted": True,
                "restriction_note": "Only accepted instructions are public. Hidden tests and reference patches remain private.",
                "provenance": {
                    "baseline": task["baseline"],
                    "artifact_hash": task["artifact_hash"],
                    "package_hash": export["package_hash"],
                    "provider": provenance.get("provider", "unavailable"),
                    "model": provenance.get("model", "unavailable"),
                },
            }
            if export["available"]:
                data, _ = self.api.runs.artifact(task["run_id"], task["task_id"], "instruction")
                result["instruction_md"] = data.decode()
            return 200, result, "application/json"
        raise APIError(404, "not_found", "Route not found")
