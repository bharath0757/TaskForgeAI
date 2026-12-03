"""Versioned HTTP contract, independent of the optional web framework."""

from __future__ import annotations

from typing import Any

VERSION = "1.0.0"
STATUSES = ["queued", "running", "passed", "failed", "rejected", "blocked", "skipped", "cancelled"]
EVENT_TYPES = [
    "run.queued",
    "run.started",
    "run.cancel_requested",
    "run.finished",
    "stage.started",
    "stage.finished",
    "task.validated",
]


def obj(properties: dict[str, Any], required: list[str] | None = None) -> dict[str, Any]:
    return {
        "type": "object",
        "additionalProperties": False,
        "properties": properties,
        "required": list(properties) if required is None else required,
    }


def nullable(schema: dict[str, Any]) -> dict[str, Any]:
    return {"anyOf": [schema, {"type": "null"}]}


TEXT = {"type": "string"}
NUMBER = {"type": "number", "minimum": 0}
INTEGER = {"type": "integer", "minimum": 0}
TIMESTAMP = {"type": "string", "format": "date-time"}
STATUS = {"type": "string", "enum": STATUSES}
IDENTIFIER = {"type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$"}


def event_schema() -> dict[str, Any]:
    return obj(
        {
            "event_id": TEXT,
            "run_id": IDENTIFIER,
            "sequence": {"type": "integer", "minimum": 1},
            "event_type": {"type": "string", "enum": EVENT_TYPES},
            "timestamp": TIMESTAMP,
            "stage_id": nullable(TEXT),
            "task_id": nullable(TEXT),
            "payload": obj({"status": nullable(STATUS), "message": nullable(TEXT)}),
        }
    )


def schemas() -> dict[str, Any]:
    gate = obj(
        {
            "name": TEXT,
            "status": TEXT,
            "expected": TEXT,
            "actual": TEXT,
            "reason": nullable(TEXT),
            "duration": NUMBER,
        }
    )
    run = obj(
        {
            "run_id": IDENTIFIER,
            "status": STATUS,
            "requested": INTEGER,
            "accepted": INTEGER,
            "dry_run": {"type": "boolean"},
            "mock": {"type": "boolean"},
            "created_at": TIMESTAMP,
            "started_at": nullable(TIMESTAMP),
            "finished_at": nullable(TIMESTAMP),
            "duration_seconds": nullable(NUMBER),
            "cancel_requested": {"type": "boolean"},
            "reason": nullable(TEXT),
        }
    )
    task = obj(
        {
            "task_id": IDENTIFIER,
            "candidate_id": IDENTIFIER,
            "run_id": IDENTIFIER,
            "title": TEXT,
            "family": TEXT,
            "status": STATUS,
            "mock": {"type": "boolean"},
            "baseline": nullable(TEXT),
            "artifact_hash": nullable(TEXT),
            "mutation_total": nullable(INTEGER),
            "mutation_killed": nullable(INTEGER),
            "mutation_score": nullable(NUMBER),
            "oracle_reward": nullable(NUMBER),
            "nop_reward": nullable(NUMBER),
            "gates": {"type": "array", "items": gate},
        }
    )
    return {
        "RunRequest": obj(
            {
                "count": {"type": "integer", "minimum": 1, "maximum": 20, "default": 5},
                "dry_run": {"type": "boolean", "default": False},
            },
            [],
        ),
        "EmptyRequest": obj({}),
        "Error": obj({"error": obj({"code": TEXT, "message": TEXT})}),
        "Health": obj(
            {
                "status": STATUS,
                "contract_version": TEXT,
                "generator_version": TEXT,
                "csrf_token": TEXT,
            }
        ),
        "Configuration": obj(
            {
                "repository_url": TEXT,
                "baseline": TEXT,
                "baseline_status": TEXT,
                "provider": TEXT,
                "model": TEXT,
                "accepted_target": INTEGER,
                "candidate_budget": INTEGER,
                "max_repairs": INTEGER,
                "run_concurrency": INTEGER,
                "inference_concurrency": INTEGER,
            }
        ),
        "Run": run,
        "Task": task,
        "Event": event_schema(),
        "RunPage": obj(
            {"items": {"type": "array", "items": run}, "next_offset": nullable(INTEGER)}
        ),
        "TaskPage": obj(
            {"items": {"type": "array", "items": task}, "next_offset": nullable(INTEGER)}
        ),
        "RejectionPage": obj(
            {
                "items": {
                    "type": "array",
                    "items": obj(
                        {
                            "candidate_id": nullable(TEXT),
                            "attempt": nullable(INTEGER),
                            "reason": TEXT,
                        }
                    ),
                },
                "next_offset": nullable(INTEGER),
            }
        ),
        "Evidence": obj(
            {
                "run": run,
                "tasks": {"type": "array", "items": task},
                "rejections": {
                    "type": "array",
                    "items": obj(
                        {
                            "candidate_id": nullable(TEXT),
                            "attempt": nullable(INTEGER),
                            "reason": TEXT,
                        }
                    ),
                },
            }
        ),
        "Export": obj(
            {
                "task_id": TEXT,
                "available": {"type": "boolean"},
                "package_hash": nullable(TEXT),
                "artifacts": {"type": "array", "items": TEXT},
            }
        ),
    }


def openapi() -> dict[str, Any]:
    paths: dict[str, Any] = {}
    routes = [
        ("/health", "get", "Health", None),
        ("/configuration", "get", "Configuration", None),
        ("/runs", "get", "RunPage", None),
        ("/runs", "post", "Run", "RunRequest"),
        ("/runs/{run_id}", "get", "Run", None),
        ("/runs/{run_id}/cancel", "post", "Run", "EmptyRequest"),
        ("/runs/{run_id}/tasks", "get", "TaskPage", None),
        ("/runs/{run_id}/tasks/{task_id}", "get", "Task", None),
        ("/runs/{run_id}/rejections", "get", "RejectionPage", None),
        ("/runs/{run_id}/evidence", "get", "Evidence", None),
        ("/runs/{run_id}/tasks/{task_id}/export", "get", "Export", None),
    ]
    for path, method, response, request in routes:
        parameters = [
            {"name": name, "in": "path", "required": True, "schema": IDENTIFIER}
            for name in ("run_id", "task_id")
            if "{" + name + "}" in path
        ]
        if response.endswith("Page"):
            parameters += [
                {"name": "offset", "in": "query", "schema": {**INTEGER, "default": 0}},
                {
                    "name": "limit",
                    "in": "query",
                    "schema": {"type": "integer", "minimum": 1, "maximum": 100, "default": 50},
                },
            ]
        operation: dict[str, Any] = {
            "operationId": method + path.replace("/", "_").replace("{", "").replace("}", ""),
            "parameters": parameters,
            "responses": {
                "202" if method == "post" else "200": {
                    "description": "Success",
                    "content": {
                        "application/json": {"schema": {"$ref": "#/components/schemas/" + response}}
                    },
                },
                **{
                    str(code): {
                        "description": label,
                        "content": {
                            "application/json": {"schema": {"$ref": "#/components/schemas/Error"}}
                        },
                    }
                    for code, label in (
                        (400, "Invalid request"),
                        (403, "Forbidden"),
                        (404, "Not found"),
                        (409, "Conflict"),
                        (503, "Unavailable"),
                    )
                },
            },
        }
        if request:
            operation["security"] = [{"LocalToken": []}]
            operation["requestBody"] = {
                "required": True,
                "content": {
                    "application/json": {"schema": {"$ref": "#/components/schemas/" + request}}
                },
            }
        paths.setdefault("/api/v1" + path, {})[method] = operation
    for suffix in ("events", "logs"):
        paths[f"/api/v1/runs/{{run_id}}/{suffix}"] = {
            "get": {
                "parameters": [
                    {"name": "run_id", "in": "path", "required": True, "schema": IDENTIFIER},
                    {"name": "Last-Event-ID", "in": "header", "schema": TEXT},
                    {"name": "after", "in": "query", "schema": INTEGER},
                ],
                "responses": {
                    "200": {
                        "description": "Replayable sanitized events; logs is an alias",
                        "content": {"text/event-stream": {"schema": TEXT}},
                    }
                },
            }
        }
    paths["/api/v1/runs/{run_id}/tasks/{task_id}/artifacts/{artifact}"] = {
        "get": {
            "parameters": [
                {"name": name, "in": "path", "required": True, "schema": IDENTIFIER}
                for name in ("run_id", "task_id")
            ]
            + [
                {
                    "name": "artifact",
                    "in": "path",
                    "required": True,
                    "schema": {"type": "string", "enum": ["instruction", "validation"]},
                }
            ],
            "responses": {
                "200": {
                    "description": "Accepted-task public instruction or sanitized validation; no hidden tests/solutions",
                    "content": {
                        "application/json": {"schema": {"$ref": "#/components/schemas/Task"}},
                        "text/markdown": {"schema": TEXT},
                    },
                }
            },
        }
    }
    for path, method in (
        ("/api/state", "get"),
        ("/api/local-ai", "get"),
        ("/api/local-ai/settings", "post"),
        ("/api/local-ai/test", "post"),
    ):
        paths[path] = {
            method: {
                "description": "Existing compatibility endpoint; see API_CONTRACT.md",
                "responses": {
                    "200": {
                        "description": "Existing state / settings / Ollama availability and installed models",
                        "content": {"application/json": {"schema": {"type": "object"}}},
                    }
                },
            }
        }
    import copy

    for original in list(paths):
        if original.startswith("/api/v1/runs"):
            alias = original.replace("/api/v1/runs", "/api/runs", 1)
            if "/tasks/" in alias or alias.endswith(("/tasks", "/rejections", "/evidence")):
                continue
            paths[alias] = copy.deepcopy(paths[original])
            for method, operation in paths[alias].items():
                operation["description"] = (
                    "Studio compatibility alias; events use default SSE messages"
                )
                if "operationId" in operation:
                    operation["operationId"] = "studio_" + operation["operationId"]
                if alias == "/api/runs" and method == "post":
                    operation["requestBody"]["content"]["application/json"]["schema"] = {
                        "$ref": "#/components/schemas/StudioRunRequest"
                    }
    for path in ("/api/repository", "/api/logs", "/api/tasks/{candidate_id}/artifacts"):
        parameters = (
            [{"name": "candidate_id", "in": "path", "required": True, "schema": IDENTIFIER}]
            if "{candidate_id}" in path
            else []
        )
        if path == "/api/logs":
            parameters.append({"name": "run_id", "in": "query", "schema": IDENTIFIER})
        paths[path] = {
            "get": {
                "parameters": parameters,
                "description": "Studio public projection; see API_CONTRACT.md",
                "responses": {
                    "200": {
                        "description": "Sanitized compatibility response",
                        "content": {"application/json": {"schema": {"type": "object"}}},
                    }
                },
            }
        }
    definitions = schemas()
    definitions["StudioRunRequest"] = obj(
        {
            "repository_url": TEXT,
            "baseline": TEXT,
            "model": TEXT,
            "requested_tasks": {"type": "integer", "minimum": 1, "maximum": 20},
            "candidate_budget": {"type": "integer", "minimum": 1, "maximum": 60},
            "max_repairs": {"type": "integer", "minimum": 0, "maximum": 5},
            "validation_workers": {"type": "integer", "enum": [1]},
            "dry_run": {"type": "boolean"},
        }
    )
    return {
        "openapi": "3.1.0",
        "info": {"title": "TaskForge AI local API", "version": VERSION},
        "servers": [{"url": "http://127.0.0.1:8765"}],
        "paths": paths,
        "components": {
            "schemas": definitions,
            "securitySchemes": {
                "LocalToken": {"type": "apiKey", "in": "header", "name": "X-TaskForge-Token"}
            },
        },
    }
