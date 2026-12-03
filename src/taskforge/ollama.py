"""Local Ollama transport and independently scoped structured generation.

Only loopback endpoints are allowed. HTTPConnection ignores environment proxies,
redirects are rejected, and this adapter neither downloads nor remotely hosts models.
"""

from __future__ import annotations

import ctypes
import http.client
import json
import re
import shutil
import socket
import ssl
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator
from urllib.parse import urlsplit

from taskforge.config import OllamaSettings, Policy
from taskforge.execution import run
from taskforge.local_context import fit_context, stage_schema, validate_stage
from taskforge.models import ContractError, digest

EventSink = Callable[[dict[str, Any]], None]
MAX_RESPONSE_BYTES = 2_000_000


def _chunks(
    response: http.client.HTTPResponse, transport_socket: socket.socket | None, deadline: float
) -> Iterator[bytes]:
    """Check the absolute deadline between individual buffered socket reads."""
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError()
        # HTTPResponse may close its socket after consuming Content-Length while
        # buffered bytes/EOF are still readable. Do not operate on a closed socket.
        if response.isclosed():
            return
        if transport_socket is not None and transport_socket.fileno() >= 0:
            transport_socket.settimeout(remaining)
        chunk = response.read1(65536)
        if not chunk:
            return
        yield chunk


def strict_json(value: str | bytes) -> Any:
    def pairs(items: list[tuple[str, Any]]) -> dict[str, Any]:
        result = {}
        for key, item in items:
            if key in result:
                raise ValueError("Duplicate JSON key")
            result[key] = item
        return result

    def reject_constant(_: str) -> Any:
        raise ValueError("Non-finite JSON number")

    return json.loads(value, object_pairs_hook=pairs, parse_constant=reject_constant)


class OllamaError(ContractError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _model_name(name: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}", name) or "://" in name:
        raise OllamaError("invalid_model", "Invalid local model identifier")
    if "cloud" in name.lower().split(":")[-1] or name.lower().endswith("-cloud"):
        raise OllamaError(
            "cloud_model_forbidden", "The Ollama adapter requires locally installed model weights"
        )
    return name


def _canonical(name: str) -> str:
    return name if ":" in name.rsplit("/", 1)[-1] else name + ":latest"


def _number(value: Any) -> int | None:
    return value if type(value) is int and value >= 0 else None


def hardware_status() -> dict[str, Any]:
    total: int | None = None
    available: int | None = None
    if sys.platform == "win32":

        class MemoryStatus(ctypes.Structure):
            _fields_ = [
                ("length", ctypes.c_ulong),
                ("load", ctypes.c_ulong),
                ("total_physical", ctypes.c_ulonglong),
                ("available_physical", ctypes.c_ulonglong),
                ("total_page", ctypes.c_ulonglong),
                ("available_page", ctypes.c_ulonglong),
                ("total_virtual", ctypes.c_ulonglong),
                ("available_virtual", ctypes.c_ulonglong),
                ("available_extended", ctypes.c_ulonglong),
            ]

        try:
            value = MemoryStatus()
            value.length = ctypes.sizeof(value)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(value)):
                total, available = value.total_physical, value.available_physical
        except (AttributeError, OSError):
            pass  # These explicitly nullable measurements are unavailable on this host.
    elif Path("/proc/meminfo").is_file():
        try:
            fields = {}
            for line in Path("/proc/meminfo").read_text().splitlines():
                key, _, rest = line.partition(":")
                if key in ("MemTotal", "MemAvailable"):
                    fields[key] = int(rest.split()[0]) * 1024
            total, available = fields.get("MemTotal"), fields.get("MemAvailable")
        except (OSError, ValueError, IndexError):
            pass
    gpus = []
    executable = shutil.which("nvidia-smi")
    if executable:
        result = run(
            [
                executable,
                "--query-gpu=name,memory.total,memory.free",
                "--format=csv,noheader,nounits",
            ],
            timeout=3,
        )
        if result.exit_code == 0 and not result.error and not result.timed_out:
            for line in result.stdout.splitlines():
                values = line.rsplit(",", 2)
                if len(values) == 3:
                    try:
                        gpus.append(
                            {
                                "name": values[0].strip(),
                                "memory_total_bytes": int(values[1]) * 1048576,
                                "memory_free_bytes": int(values[2]) * 1048576,
                            }
                        )
                    except ValueError:
                        continue
    recommendation = (
        "Start with a quantized 7B coding model and concurrency 1; memory use grows with context. "
        "Model file size is not a complete RAM/VRAM requirement. Measure load and generation on this machine."
    )
    if available is not None and available < 6 * 1024**3:
        recommendation = "Available RAM is below 6 GiB. Start with a smaller quantized local model and concurrency 1, or close other applications; successful loading is not guaranteed."
    return {
        "detected": total is not None or bool(gpus),
        "ram_total_bytes": total,
        "ram_available_bytes": available,
        "gpus": gpus,
        "recommendation": recommendation,
    }


class OllamaClient:
    def __init__(self, settings: OllamaSettings):
        self.settings = settings

    def _connect(self, timeout: float) -> http.client.HTTPConnection:
        parts = urlsplit(self.settings.base_url)
        if parts.hostname is None:
            raise OllamaError("invalid_endpoint", "Ollama endpoint requires a hostname")
        if parts.scheme == "https":
            return http.client.HTTPSConnection(
                parts.hostname, parts.port, timeout=timeout, context=ssl.create_default_context()
            )
        return http.client.HTTPConnection(parts.hostname, parts.port, timeout=timeout)

    def request(
        self, path: str, payload: dict[str, Any] | None = None, timeout: float = 5
    ) -> dict[str, Any]:
        value, _ = self._exchange(path, payload, timeout, streaming=False)
        return value

    def chat(
        self, payload: dict[str, Any], timeout: float, progress: Callable[[int], None] | None = None
    ) -> tuple[str, dict[str, Any]]:
        value, content = self._exchange(
            "/api/chat",
            payload,
            timeout,
            streaming=payload.get("stream") is True,
            progress=progress,
        )
        if value.get("done") is not True:
            raise OllamaError(
                "incomplete_response", "Ollama response ended without completion evidence"
            )
        if value.get("done_reason") == "length":
            raise OllamaError(
                "truncated_output",
                "Ollama reached the output token limit; increase the output budget or narrow the stage",
            )
        if not payload.get("stream"):
            message = value.get("message")
            if not isinstance(message, dict) or not isinstance(message.get("content"), str):
                raise OllamaError("invalid_response", "Ollama returned an invalid chat envelope")
            content = message["content"]
        return content, value

    def _exchange(
        self,
        path: str,
        payload: dict[str, Any] | None,
        timeout: float,
        streaming: bool,
        progress: Callable[[int], None] | None = None,
    ) -> tuple[dict[str, Any], str]:
        if path not in ("/api/version", "/api/tags", "/api/show", "/api/ps", "/api/chat"):
            raise OllamaError("invalid_endpoint", "Unsupported Ollama endpoint")
        started = time.monotonic()
        connection = self._connect(timeout)
        try:
            body = (
                json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
                if payload is not None
                else None
            )
            connection.request(
                "POST" if body is not None else "GET",
                path,
                body,
                {"Content-Type": "application/json", "Accept": "application/json"},
            )
            transport_socket = connection.sock
            response = connection.getresponse()
            if 300 <= response.status < 400:
                raise OllamaError("redirect_rejected", "Ollama redirects are not allowed")
            if response.status != 200:
                raise OllamaError(
                    f"http_{response.status}", f"Ollama returned HTTP {response.status}"
                )
            fragments: list[str] = []
            read_bytes = 0
            final: dict[str, Any] | None = None
            if streaming:
                characters = 0
                pending = b""
                for chunk in _chunks(response, transport_socket, started + timeout):
                    read_bytes += len(chunk)
                    if read_bytes > MAX_RESPONSE_BYTES:
                        raise OllamaError("response_too_large", "Ollama response exceeds 2 MB")
                    pending += chunk
                    while b"\n" in pending:
                        line, pending = pending.split(b"\n", 1)
                        if not line.strip():
                            continue
                        value = strict_json(line)
                        if not isinstance(value, dict) or "error" in value:
                            raise OllamaError(
                                "inference_error", "Ollama reported an inference error"
                            )
                        message = value.get("message", {})
                        if not isinstance(message, dict) or not isinstance(
                            message.get("content", ""), str
                        ):
                            raise OllamaError(
                                "invalid_response", "Ollama returned an invalid stream fragment"
                            )
                        fragments.append(message.get("content", ""))
                        characters += len(fragments[-1])
                        if progress:
                            progress(characters)
                        if value.get("done") is True:
                            final = value
                            break
                    if final is not None:
                        break
                if final is None:
                    raise OllamaError(
                        "incomplete_response", "Ollama stream ended before completion"
                    )
                return final, "".join(fragments)
            parts = []
            for chunk in _chunks(response, transport_socket, started + timeout):
                read_bytes += len(chunk)
                if read_bytes > MAX_RESPONSE_BYTES:
                    raise OllamaError("response_too_large", "Ollama response exceeds 2 MB")
                parts.append(chunk)
            data = b"".join(parts)
            value = strict_json(data)
            if not isinstance(value, dict) or "error" in value:
                raise OllamaError("invalid_response", "Ollama returned an invalid JSON object")
            return value, ""
        except (TimeoutError, socket.timeout) as exc:
            raise OllamaError(
                "timeout",
                "Ollama request timed out; local model loading or inference may require a longer timeout",
            ) from exc
        except (OSError, http.client.HTTPException) as exc:
            raise OllamaError("unreachable", "Cannot reach the local Ollama service") from exc
        except (ValueError, UnicodeError) as exc:
            if isinstance(exc, OllamaError):
                raise
            raise OllamaError("invalid_response", "Ollama returned malformed JSON") from exc
        finally:
            connection.close()

    def status(self, model: str) -> dict[str, Any]:
        selected: dict[str, Any] = {
            "name": model,
            "installed": False,
            "loaded": False,
            "size_bytes": None,
            "digest": None,
            "details": {},
        }
        result: dict[str, Any] = {
            "backend": "ollama",
            "endpoint": self.settings.base_url,
            "reachable": False,
            "ready": False,
            "version": None,
            "selected_model": selected,
            "installed_models": [],
            "active_models": [],
            "hardware": hardware_status(),
            "errors": [],
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            _model_name(model)
            version = self.request("/api/version", timeout=3)
            result["reachable"] = True
            result["version"] = (
                version.get("version") if isinstance(version.get("version"), str) else None
            )
            tags = self.request("/api/tags", timeout=3).get("models")
            if not isinstance(tags, list):
                raise OllamaError("invalid_response", "Ollama model list is malformed")
            for tag in tags:
                if not isinstance(tag, dict) or not isinstance(tag.get("name"), str):
                    continue
                item = {
                    "name": tag["name"],
                    "size_bytes": _number(tag.get("size")),
                    "digest": tag.get("digest") if isinstance(tag.get("digest"), str) else None,
                    "details": tag.get("details") if isinstance(tag.get("details"), dict) else {},
                }
                result["installed_models"].append(item)
                if _canonical(item["name"]) == _canonical(model):
                    selected.update(item, installed=True)
            try:
                active = self.request("/api/ps", timeout=3).get("models", [])
                if not isinstance(active, list):
                    raise OllamaError("invalid_response", "Ollama active model list is malformed")
                for item in active:
                    if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                        continue
                    result["active_models"].append(
                        {
                            "name": item["name"],
                            "size_bytes": _number(item.get("size")),
                            "size_vram_bytes": _number(item.get("size_vram")),
                            "expires_at": item.get("expires_at"),
                            "digest": item.get("digest"),
                        }
                    )
                    if _canonical(item["name"]) == _canonical(model):
                        selected["loaded"] = True
            except OllamaError as exc:
                result["errors"].append({"code": exc.code, "message": str(exc)})
            if not selected["installed"]:
                raise OllamaError(
                    "model_missing", f"Selected model is not installed locally: {model}"
                )
            show = self.request("/api/show", {"model": model, "verbose": False}, timeout=3)
            if show.get("remote_model") or show.get("remote_host"):
                raise OllamaError(
                    "cloud_model_forbidden",
                    "Selected model delegates to a remote service; install local weights",
                )
            details = show.get("details", {})
            if not isinstance(details, dict):
                raise OllamaError("invalid_response", "Ollama model details are malformed")
            selected["details"] = {**selected["details"], **details}
            selected["capabilities"] = show.get("capabilities", [])
            selected["model_info"] = show.get("model_info", {})
            if not selected["digest"] or not selected["size_bytes"] or not result["version"]:
                raise OllamaError(
                    "missing_provenance",
                    "Local model digest, size or Ollama version is unavailable",
                )
            result["ready"] = True
        except OllamaError as exc:
            result["errors"].append({"code": exc.code, "message": str(exc)})
        return result


class OllamaProvider:
    name = "ollama"
    mock = False

    def __init__(
        self,
        model: str,
        policy: Policy,
        settings: OllamaSettings,
        event_sink: EventSink | None = None,
    ):
        self.model = _model_name(model)
        self.policy, self.settings = policy, settings
        self.client = OllamaClient(settings)
        self.event_sink = event_sink
        self.history: list[dict[str, Any]] = []
        self.calls = 0
        self._semaphore = threading.BoundedSemaphore(settings.concurrency)
        self._lock = threading.Lock()
        if policy.max_output_tokens + 1024 >= settings.context_window:
            raise ContractError("Local model context must reserve output tokens and prompt space")

    def _event(self, event: str, record: dict[str, Any], **extra: Any) -> None:
        if self.event_sink:
            payload = {
                "event": event,
                "request_id": record["request_id"],
                "stage": record["stage"],
                "model": self.model,
                "attempt": record["attempt"],
                "duration_seconds": record.get("duration_seconds", 0),
                "prompt_tokens": None,
                "completion_tokens": None,
                "tokens_per_second": None,
                "generated_characters": 0,
                "error_code": None,
                **extra,
            }
            self.event_sink(payload)

    def complete(self, stage: str, payload: dict[str, Any]) -> dict[str, Any]:
        from taskforge.control import Cancelled, checkpoint

        checkpoint()
        from taskforge.providers import PROMPT_VERSION, SYSTEM

        schema = stage_schema(stage)
        fitted, context = fit_context(
            stage,
            payload,
            SYSTEM,
            schema,
            self.settings.context_window,
            self.policy.max_output_tokens,
        )
        # Each call is a fresh two-message conversation. No previous-stage messages are retained.
        status = self.client.status(self.model)
        if not status["ready"]:
            errors = status["errors"]
            error = (
                errors[-1] if errors else {"code": "not_ready", "message": "Ollama is not ready"}
            )
            raise OllamaError(error["code"], error["message"])
        model_digest = status["selected_model"]["digest"]
        info = status["selected_model"].get("model_info", {})
        if isinstance(info, dict):
            caps = [
                value
                for key, value in info.items()
                if key.endswith(".context_length") and type(value) is int and value > 0
            ]
            if caps and self.settings.context_window > min(caps):
                raise OllamaError(
                    "context_unsupported",
                    "Configured context window exceeds the model's reported context capacity",
                )
        with self._semaphore:
            repair = ""
            for attempt in range(self.policy.request_retries + 1):
                checkpoint()
                with self._lock:
                    if self.calls >= self.policy.max_requests:
                        raise ContractError("Provider request budget exhausted")
                    self.calls += 1
                request_id = uuid.uuid4().hex
                messages = [
                    {"role": "system", "content": SYSTEM},
                    {
                        "role": "user",
                        "content": json.dumps(
                            {"stage": stage, "input": fitted, "repair_instruction": repair}
                        ),
                    },
                ]
                body = {
                    "model": self.model,
                    "messages": messages,
                    "format": schema,
                    "stream": self.settings.stream,
                    "keep_alive": self.settings.keep_alive,
                    "truncate": False,
                    "options": {
                        "num_ctx": self.settings.context_window,
                        "num_predict": self.policy.max_output_tokens,
                        "temperature": self.settings.temperature,
                        "top_p": self.settings.top_p,
                        "seed": self.settings.seed,
                    },
                }
                if self.settings.think is not None:
                    body["think"] = self.settings.think
                record: dict[str, Any] = {
                    "request_id": request_id,
                    "provider": self.name,
                    "stage": stage,
                    "attempt": attempt,
                    "model": self.model,
                    "model_digest": model_digest,
                    "ollama_version": status["version"],
                    "prompt_version": PROMPT_VERSION,
                    "input_hash": digest(body),
                    "context": context,
                    "status": "running",
                }
                with self._lock:
                    self.history.append(record)
                started = time.monotonic()
                self._event("started", record)
                last_progress = 0.0

                def progress(characters: int) -> None:
                    nonlocal last_progress
                    now = time.monotonic()
                    if now - last_progress >= 0.25:
                        self._event(
                            "progress",
                            record,
                            duration_seconds=now - started,
                            generated_characters=characters,
                        )
                        last_progress = now

                try:
                    text, final = self.client.chat(body, self.policy.request_timeout, progress)
                    if not isinstance(final.get("model"), str) or _canonical(
                        final["model"]
                    ) != _canonical(self.model):
                        raise OllamaError(
                            "model_mismatch", "Ollama returned a response from an unexpected model"
                        )
                    usage: dict[str, int | float | None] = {
                        key: _number(final.get(key))
                        for key in (
                            "prompt_eval_count",
                            "eval_count",
                            "total_duration",
                            "load_duration",
                            "prompt_eval_duration",
                            "eval_duration",
                        )
                    }
                    count, duration = usage["eval_count"], usage["eval_duration"]
                    usage["tokens_per_second"] = (
                        count * 1e9 / duration if count is not None and duration else None
                    )
                    record["usage"] = usage
                    if (
                        usage["prompt_eval_count"] is not None
                        and usage["prompt_eval_count"] + self.policy.max_output_tokens
                        > self.settings.context_window
                    ):
                        raise OllamaError(
                            "context_budget",
                            "Measured prompt tokens leave insufficient reserved output context",
                        )
                    try:
                        result = validate_stage(stage, strict_json(text))
                    except (ValueError, TypeError, KeyError) as exc:
                        # Private provider history only. Never echo invalid output or
                        # validator diagnostics into sibling-stage prompts or public events.
                        record["schema_error"] = (type(exc).__name__ + ": " + str(exc))[:1000]
                        record["invalid_output_hash"] = digest(text)
                        raise OllamaError(
                            "schema_invalid", "Local model response failed the stage contract"
                        ) from exc
                    record.update(
                        status="completed",
                        output_hash=digest(result),
                        duration_seconds=time.monotonic() - started,
                    )
                    self._event(
                        "completed",
                        record,
                        prompt_tokens=usage["prompt_eval_count"],
                        completion_tokens=count,
                        tokens_per_second=usage["tokens_per_second"],
                        generated_characters=len(text),
                        usage=usage,
                        model_digest=model_digest,
                        ollama_version=status["version"],
                    )
                    return result
                except (Cancelled, KeyboardInterrupt):
                    record.update(
                        status="cancelled",
                        error_code="cancelled",
                        duration_seconds=time.monotonic() - started,
                    )
                    self._event("cancelled", record, error_code="cancelled")
                    raise
                except OllamaError as exc:
                    record.update(
                        status="failed",
                        error_code=exc.code,
                        duration_seconds=time.monotonic() - started,
                    )
                    usage = record.get("usage", {})
                    self._event(
                        "failed",
                        record,
                        error_code=exc.code,
                        usage=usage,
                        prompt_tokens=usage.get("prompt_eval_count"),
                        completion_tokens=usage.get("eval_count"),
                        tokens_per_second=usage.get("tokens_per_second"),
                    )
                    if attempt == self.policy.request_retries or exc.code not in (
                        "schema_invalid",
                        "timeout",
                        "unreachable",
                        "http_429",
                        "http_500",
                        "http_502",
                        "http_503",
                        "http_504",
                        "incomplete_response",
                    ):
                        raise
                    # Regenerate the same stage without echoing its invalid text or any sibling artifacts.
                    repair = "Previous response failed validation. Return only a complete JSON object matching the supplied schema. Include every required field, no extra fields, and use the exact requested types."
                finally:
                    record["duration_seconds"] = time.monotonic() - started
        raise ContractError("Ollama retry budget exhausted")
