"""Public inference telemetry: measured counters, never model text or prompts."""

from __future__ import annotations

import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from taskforge.evidence import write_json


class InferenceTelemetry:
    def __init__(self, output: Path, model: str):
        self.path = output / "inference" / "status.json"
        self.lock = threading.Lock()
        self.active: set[str] = set()
        self.finished: set[str] = set()
        self.last_write = 0.0
        self.state: dict[str, Any] = {
            "session_id": uuid.uuid4().hex,
            "scope": "current_provider_session",
            "backend": "ollama",
            "model": model,
            "state": "idle",
            "requests": 0,
            "failures": 0,
            "active_requests": 0,
            "prompt_tokens": None,
            "completion_tokens": None,
            "tokens_per_second": None,
            "last_duration_seconds": None,
            "current_stage": None,
            "last_error_code": None,
            "generated_characters": 0,
        }

    def __call__(self, event: dict[str, Any]) -> None:
        with self.lock:
            kind = event.get("event")
            request_id = str(event.get("request_id", ""))
            if kind == "started" and request_id not in self.active:
                self.active.add(request_id)
                self.state["requests"] += 1
                self.state["last_error_code"] = None
            if kind in ("completed", "failed", "cancelled") and request_id not in self.finished:
                self.finished.add(request_id)
                self.active.discard(request_id)
                if kind == "failed":
                    self.state["failures"] += 1
                    self.state["last_error_code"] = event.get("error_code")
                elif kind == "cancelled":
                    self.state["last_error_code"] = "cancelled"
                for key in ("prompt_tokens", "completion_tokens"):
                    value = event.get(key)
                    if type(value) is int and value >= 0:
                        self.state[key] = (self.state[key] or 0) + value
                self.state["last_duration_seconds"] = event.get("duration_seconds")
                self.state["tokens_per_second"] = event.get("tokens_per_second")
            self.state["active_requests"] = len(self.active)
            self.state["state"] = (
                "running" if self.active else ("error" if kind == "failed" else "idle")
            )
            self.state["current_stage"] = event.get("stage")
            self.state["generated_characters"] = event.get("generated_characters", 0)
            self.state["updated_at"] = datetime.now(timezone.utc).isoformat()
            now = time.monotonic()
            if kind != "progress" or now - self.last_write >= 0.25:
                write_json(self.path, self.state)
                self.last_write = now
