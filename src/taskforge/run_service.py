"""Durable local run orchestration and allowlisted public evidence access."""

from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator

from taskforge.config import Config
from taskforge.control import Cancelled, Control, activated
from taskforge.evidence import read_json, write_json
from taskforge.models import ContractError, Status, Validation, parse
from taskforge.security import contained

TERMINAL = {"passed", "failed", "rejected", "blocked", "skipped", "cancelled"}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def identifier(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,99}", value):
        raise APIError(400, "invalid_request", "Invalid identifier")
    return value


def task_identifier(run_id: str, candidate_id: str) -> str:
    return "task-" + hashlib.sha256((run_id + ":" + candidate_id).encode()).hexdigest()[:20]


class APIError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


@dataclass(frozen=True)
class RunRequest:
    count: int = 5
    dry_run: bool = False

    def __post_init__(self) -> None:
        if (
            type(self.count) is not int
            or not 1 <= self.count <= 20
            or type(self.dry_run) is not bool
        ):
            raise ContractError("count must be 1..20 and dry_run must be a boolean")


def page(items: list[Any], offset: int, limit: int) -> dict[str, Any]:
    if type(offset) is not int or type(limit) is not int or offset < 0 or not 1 <= limit <= 100:
        raise APIError(400, "invalid_request", "offset must be nonnegative and limit 1..100")
    end = offset + limit
    return {"items": items[offset:end], "next_offset": end if end < len(items) else None}


class RunService:
    def __init__(
        self, config: Callable[[], Config], runner: Callable[..., dict[str, Any]] | None = None
    ):
        from taskforge.pipeline import generate

        self.config = config
        self.root = Path(config().output).resolve()
        self.runner = runner or generate
        self.lock = threading.RLock()
        self.active: tuple[str, Control, threading.Thread] | None = None
        self.closed = False
        # Recovery is deliberately fail-closed; no abandoned job is called successful.
        for file in (self.root / "runs").glob("*/api_run.json"):
            if file.is_symlink() or file.parent.is_symlink():
                continue
            state = read_json(file)
            if state.get("status") not in TERMINAL:
                state.update(
                    status="blocked",
                    finished_at=now(),
                    reason="Backend restarted before run completion",
                )
                write_json(file, state)
                self.emit(
                    file.parent.name, "run.finished", status="blocked", message=state["reason"]
                )

    def directory(self, run_id: str) -> Path:
        return contained(self.root, "runs/" + identifier(run_id))

    def get(self, run_id: str) -> dict[str, Any]:
        with self.lock:
            return self._get(run_id)

    def _get(self, run_id: str) -> dict[str, Any]:
        directory = self.directory(run_id)
        file = contained(directory, "api_run.json")
        if file.is_file():
            return read_json(file)  # type: ignore[no-any-return]
        file = contained(directory, "run.json")
        if not file.is_file():
            raise APIError(404, "not_found", "Run not found")
        raw = read_json(file)
        mapping = {
            "complete": "passed",
            "shortfall": "rejected",
            "dry_run": "skipped",
            "error": "blocked",
        }
        status = mapping.get(raw.get("status"), raw.get("status"))
        if status not in TERMINAL | {"running", "queued"}:
            status = "blocked"
        # Legacy records sometimes lack a timestamp. The file's real mtime is an
        # explicit fallback observation, never an invented execution duration.
        created = (
            raw.get("started_at")
            or datetime.fromtimestamp(file.stat().st_mtime, timezone.utc).isoformat()
        )
        return {
            "run_id": run_id,
            "status": status,
            "requested": raw.get("requested", 0),
            "accepted": raw.get("accepted", 0),
            "dry_run": raw.get("dry_run", False),
            "mock": raw.get("mock", False),
            "created_at": created,
            "started_at": raw.get("started_at"),
            "finished_at": raw.get("finished_at"),
            "duration_seconds": raw.get("duration_seconds"),
            "cancel_requested": False,
            "reason": "See private run evidence" if raw.get("reason") else None,
        }

    def list_runs(self, offset: int = 0, limit: int = 50) -> dict[str, Any]:
        runs = []
        for directory in (self.root / "runs").glob("*"):
            if not directory.is_dir() or directory.is_symlink():
                continue
            try:
                runs.append(self.get(directory.name))
            except (APIError, OSError, ValueError):
                continue
        return page(
            sorted(runs, key=lambda item: (item["created_at"], item["run_id"]), reverse=True),
            offset,
            limit,
        )

    def create(self, value: dict[str, Any], *, config: Config | None = None) -> dict[str, Any]:
        request = parse(RunRequest, value)
        config = config or self.config()
        with self.lock:
            if self.closed:
                raise APIError(503, "unavailable", "Backend is shutting down")
            if self.active is not None:
                raise APIError(409, "busy", "One generation run is already active")
            run_id = "run-" + uuid.uuid4().hex
            directory = self.directory(run_id)
            directory.mkdir(parents=True, exist_ok=False)
            state = {
                "run_id": run_id,
                "status": "queued",
                "requested": request.count,
                "accepted": 0,
                "dry_run": request.dry_run,
                "mock": config.provider == "mock",
                "created_at": now(),
                "started_at": None,
                "finished_at": None,
                "duration_seconds": None,
                "cancel_requested": False,
                "reason": None,
            }
            write_json(directory / "api_run.json", state)
            self.emit(run_id, "run.queued", status="queued")
            control = Control(lambda kind, **kwargs: self.emit(run_id, kind, **kwargs))
            worker = threading.Thread(
                target=self._work, args=(run_id, request, config, control), daemon=False
            )
            self.active = (run_id, control, worker)
            worker.start()
            return state

    def _work(self, run_id: str, request: RunRequest, config: Config, control: Control) -> None:
        started = time.monotonic()
        state = self.get(run_id)
        result: dict[str, Any] = {}
        try:
            with self.lock:
                state.update(status="running", started_at=now())
                write_json(self.directory(run_id) / "api_run.json", state)
                self.emit(run_id, "run.started", status="running")
            with activated(control):
                control.check()
                result = self.runner(config, request.count, request.dry_run, run_id=run_id)
                control.check()
            state["status"] = {
                "complete": "passed",
                "dry_run": "skipped",
                "shortfall": "rejected",
                "blocked": "blocked",
                "cancelled": "cancelled",
            }.get(result.get("status", ""), "failed")
            state["accepted"] = result.get("accepted", 0)
        except Cancelled:
            state.update(status="cancelled", reason="Operator cancelled the run")
        except (ContractError, OSError):
            import sys

            from taskforge.security import redact

            exc = sys.exception()
            write_json(
                self.directory(run_id) / "backend_error.json",
                {
                    "run_id": run_id,
                    "timestamp": now(),
                    "type": type(exc).__name__,
                    "message": redact(str(exc), (os.environ.get("TASKFORGE_API_KEY", ""),)),
                },
            )
            state.update(
                status="blocked",
                reason="Execution prerequisites or generated artifacts are unavailable; inspect private evidence",
            )
        except Exception:
            state.update(
                status="failed", reason="Unexpected backend error; inspect private evidence"
            )
        finally:
            with self.lock:
                state.update(
                    finished_at=now(),
                    duration_seconds=time.monotonic() - started,
                    cancel_requested=control.cancelled.is_set(),
                )
                try:
                    write_json(self.directory(run_id) / "api_run.json", state)
                    self.emit(
                        run_id, "run.finished", status=state["status"], message=state["reason"]
                    )
                finally:
                    self.active = None

    def cancel(self, run_id: str) -> dict[str, Any]:
        with self.lock:
            state = self.get(run_id)
            if state["status"] in TERMINAL or self.active is None or self.active[0] != run_id:
                raise APIError(409, "conflict", "Run is no longer cancellable")
            self.active[1].cancelled.set()
            state["cancel_requested"] = True
            write_json(self.directory(run_id) / "api_run.json", state)
            self.emit(run_id, "run.cancel_requested", message="Cancellation requested")
            return state

    def close(self) -> None:
        worker = None
        with self.lock:
            self.closed = True
            if self.active:
                self.active[1].cancelled.set()
                worker = self.active[2]
        if worker and worker is not threading.current_thread():
            worker.join(timeout=5)

    def events(self, run_id: str, after: int = 0) -> list[dict[str, Any]]:
        with self.lock:
            return self._events(run_id, after)

    def _events(self, run_id: str, after: int = 0) -> list[dict[str, Any]]:
        self.get(run_id)
        path = contained(self.directory(run_id), "events.json")
        records = read_json(path) if path.is_file() else []
        if not isinstance(records, list) or any(
            not isinstance(item, dict)
            or item.get("sequence") != i + 1
            or item.get("run_id") != run_id
            for i, item in enumerate(records)
        ):
            raise APIError(503, "unavailable", "Event journal is invalid")
        if after < 0 or after > len(records):
            raise APIError(400, "invalid_request", "Event cursor is outside this run")
        return records[after:]

    def emit(
        self,
        run_id: str,
        kind: str,
        stage_id: str | None = None,
        status: str | None = None,
        message: str | None = None,
        task_id: str | None = None,
    ) -> None:
        from taskforge.api_contract import EVENT_TYPES, STATUSES

        if kind not in EVENT_TYPES or (status is not None and status not in STATUSES):
            raise ContractError("Invalid execution event")
        with self.lock:
            records = self.events(run_id)
            sequence = len(records) + 1
            records.append(
                {
                    "event_id": f"{run_id}:{sequence}",
                    "run_id": run_id,
                    "sequence": sequence,
                    "event_type": kind,
                    "timestamp": now(),
                    "stage_id": stage_id,
                    "task_id": task_id,
                    "payload": {"status": status, "message": message},
                }
            )
            write_json(self.directory(run_id) / "events.json", records)

    def stream(self, run_id: str, after: int = 0) -> Iterator[bytes]:
        self.events(run_id, after)
        while True:
            records = self.events(run_id, after)
            for record in records:
                after = record["sequence"]
                yield (
                    f"id: {record['event_id']}\nevent: {record['event_type']}\ndata: "
                    + json.dumps(record)
                    + "\n\n"
                ).encode()
            if self.get(run_id)["status"] in TERMINAL:
                # Terminal state is persisted before its event. Synchronize with writer.
                with self.lock:
                    if not self.events(run_id, after):
                        return
                continue
            yield b": heartbeat\n\n"
            time.sleep(1)

    def tasks(self, run_id: str) -> list[dict[str, Any]]:
        self.get(run_id)
        from taskforge.server import public_state

        config = self.config()
        state = public_state(config, {})
        result = []
        for item in state["candidates"]:
            if item["run_id"] != run_id:
                continue
            status = {"accepted": "passed", "pending": "queued"}.get(item["status"], item["status"])
            mutation_ran = any(
                g["name"] == "G08" and g["status"] != "not_run" for g in item["gates"]
            )
            result.append(
                {
                    "task_id": task_identifier(run_id, item["id"]),
                    "candidate_id": item["id"],
                    "run_id": run_id,
                    **{
                        key: item[key]
                        for key in (
                            "title",
                            "family",
                            "mock",
                            "baseline",
                            "artifact_hash",
                            "mutation_score",
                            "oracle_reward",
                            "nop_reward",
                            "gates",
                        )
                    },
                    "status": status,
                    "mutation_total": item["mutation_total"] if mutation_ran else None,
                    "mutation_killed": item["mutation_killed"] if mutation_ran else None,
                }
            )
        return sorted(result, key=lambda item: item["task_id"])

    def task(self, run_id: str, task_id: str) -> dict[str, Any]:
        identifier(task_id)
        for task in self.tasks(run_id):
            if task["task_id"] == task_id:
                return task
        raise APIError(404, "not_found", "Task not found")

    def rejections(self, run_id: str) -> list[dict[str, Any]]:
        self.get(run_id)
        directory = self.directory(run_id)
        records: list[dict[str, Any]] = []
        discovery = contained(directory, "discovery_rejections.json")
        if discovery.is_file():
            records.extend(
                {
                    "candidate_id": None,
                    "attempt": None,
                    "reason": "Candidate failed repository evidence or diversity checks",
                }
                for _ in read_json(discovery)
            )
        for file in directory.glob("*/rejection.json"):
            file = contained(directory, file.relative_to(directory).as_posix())
            raw = read_json(file)
            records.append(
                {
                    "candidate_id": raw.get("candidate_id"),
                    "attempt": raw.get("attempt"),
                    "reason": "Generation failed structured artifact validation; inspect private evidence",
                }
            )
        for task in self.tasks(run_id):
            for gate in task["gates"]:
                if gate["status"] in (Status.FAIL.value, Status.ERROR.value):
                    records.append(
                        {
                            "candidate_id": task["candidate_id"],
                            "attempt": None,
                            "reason": gate["name"] + ": " + gate["status"],
                        }
                    )
        return records

    def accepted_package(self, run_id: str, task_id: str) -> tuple[Path, Validation]:
        task = self.task(run_id, task_id)
        if task["status"] != "passed":
            raise APIError(409, "conflict", "Task has not passed all mandatory gates")
        directory = self.directory(run_id)
        for path in sorted(directory.glob("*/validation.json"), reverse=True):
            path = contained(directory, path.relative_to(directory).as_posix())
            report = parse(Validation, read_json(path))
            if (
                report.candidate_id != task["candidate_id"]
                or report.artifact_hash != task["artifact_hash"]
            ):
                continue
            package = contained(directory, path.parent.name + "/accepted-task")
            if not report.accepted or not package.is_dir():
                break
            # accepted-task adds validation.json to the evaluated staged package.
            manifest = {}
            for file in sorted(package.rglob("*")):
                if file.is_symlink():
                    raise APIError(409, "conflict", "Package integrity check failed")
                if file.is_file() and file.relative_to(package).as_posix() != "validation.json":
                    manifest[file.relative_to(package).as_posix()] = hashlib.sha256(
                        file.read_bytes()
                    ).hexdigest()
            from taskforge.models import digest

            if digest(manifest) != report.package_hash:
                raise APIError(409, "conflict", "Package integrity check failed")
            return package, report
        raise APIError(409, "conflict", "Verified accepted package is unavailable")

    def export(self, run_id: str, task_id: str) -> dict[str, Any]:
        self.task(run_id, task_id)
        try:
            _, report = self.accepted_package(run_id, task_id)
        except APIError as exc:
            if exc.status != 409:
                raise
            return {"task_id": task_id, "available": False, "package_hash": None, "artifacts": []}
        return {
            "task_id": task_id,
            "available": True,
            "package_hash": report.package_hash,
            "artifacts": ["instruction", "validation"],
        }

    def artifact(self, run_id: str, task_id: str, artifact: str) -> tuple[bytes, str]:
        if artifact not in ("instruction", "validation"):
            raise APIError(404, "not_found", "Artifact is not public")
        package, _ = self.accepted_package(run_id, task_id)
        if artifact == "validation":
            return json.dumps(self.task(run_id, task_id)).encode(), "application/json"
        return contained(package, "instruction.md").read_bytes(), "text/markdown; charset=utf-8"
