"""Loopback UI with read-only evidence and narrowly scoped local inference settings."""

from __future__ import annotations

import json
import math
import os
import secrets
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, cast
from urllib.parse import urlsplit

from taskforge.config import Config, load_local_ai_config
from taskforge.evidence import public_gate, read_json, write_json
from taskforge.http_api import BackendAPI
from taskforge.models import Candidate, ContractError, Status, Validation, jsonable, parse
from taskforge.run_service import APIError, RunService
from taskforge.security import redact


def sanitize(value: Any) -> Any:
    if isinstance(value, str):
        return redact(value, (os.environ.get("TASKFORGE_API_KEY", ""),))
    if isinstance(value, list):
        return [sanitize(item) for item in value]
    if isinstance(value, dict):
        return {key: sanitize(item) for key, item in value.items()}
    return value


def public_state(config: Config, environment: dict[str, Any]) -> dict[str, Any]:
    """Project a private evidence tree into an explicit public-data allowlist."""
    root = Path(config.output)
    runs: list[dict[str, Any]] = []
    candidates: list[dict[str, Any]] = []
    warnings: list[str] = []
    for directory in sorted((root / "runs").glob("*"), reverse=True)[:200]:
        if not directory.is_dir() or directory.is_symlink():
            continue
        raw: dict[str, Any] = {}
        if (directory / "run.json").is_file():
            try:
                raw = read_json(directory / "run.json")
                if not isinstance(raw, dict):
                    raise ValueError("Run must be an object")
            except (OSError, ValueError) as exc:
                warnings.append(f"Could not read run {directory.name}: {type(exc).__name__}")
                continue
        run_id = str(raw.get("run_id", directory.name))
        managed = directory / "api_run.json"
        if managed.is_file():
            try:
                api_state = read_json(managed)
                raw.update(
                    {
                        key: api_state.get(key)
                        for key in (
                            "requested",
                            "accepted",
                            "dry_run",
                            "mock",
                            "duration_seconds",
                            "started_at",
                        )
                    }
                )
                raw["status"] = {
                    "passed": "complete",
                    "rejected": "shortfall",
                    "skipped": "dry_run",
                    "failed": "error",
                }.get(api_state.get("status"), api_state.get("status"))
            except (OSError, ValueError, TypeError):
                warnings.append(f"Managed run state is unavailable for {directory.name}")
        runs.append(
            {
                key: raw.get(key)
                for key in (
                    "status",
                    "requested",
                    "accepted",
                    "mock",
                    "dry_run",
                    "duration_seconds",
                    "candidate_count",
                    "started_at",
                )
            }
            | {"run_id": run_id}
        )
        metadata: dict[str, Candidate] = {}
        candidate_file = directory / "candidates.json"
        if candidate_file.is_file():
            try:
                for item in read_json(candidate_file):
                    parsed_candidate = parse(Candidate, item)
                    metadata[parsed_candidate.id] = parsed_candidate
            except (OSError, ValueError, TypeError):
                warnings.append(f"Candidate metadata is unavailable for {run_id}")
        reports: dict[str, tuple[Validation, str]] = {}
        for file in sorted(directory.glob("*/validation.json")):
            if file.is_symlink() or file.parent.is_symlink():
                warnings.append("Skipped symbolic link in evidence")
                continue
            try:
                parsed_report = parse(Validation, read_json(file))
                reports[parsed_report.candidate_id] = parsed_report, file.parent.name
            except (OSError, ValueError, TypeError):
                warnings.append(f"A validation report is unreadable in {run_id}")
        for identifier in dict.fromkeys([*metadata, *reports]):
            candidate = metadata.get(identifier)
            report, attempt = reports.get(identifier, (None, ""))
            status = "pending"
            if report:
                if report.accepted:
                    status = "accepted"
                elif any(gate.status is Status.ERROR for gate in report.gates):
                    status = "blocked"
                elif any(gate.status is Status.FAIL for gate in report.gates):
                    status = "rejected"
            candidates.append(
                {
                    "id": identifier,
                    "run_id": run_id,
                    "attempt": attempt,
                    "title": candidate.title if candidate else identifier,
                    "family": candidate.family if candidate else "Unavailable",
                    "score": candidate.score if candidate else None,
                    "rationale": candidate.rationale if candidate else "Artifact revalidation",
                    "status": status,
                    "mock": report.mock if report else bool(raw.get("mock")),
                    "baseline": report.baseline if report else raw.get("baseline"),
                    "artifact_hash": report.artifact_hash if report else None,
                    "mutation_total": report.mutation_total if report else 0,
                    "mutation_killed": report.mutation_killed if report else 0,
                    "mutation_score": report.mutation_score if report else None,
                    "oracle_reward": report.oracle_reward if report else None,
                    "nop_reward": report.nop_reward if report else None,
                    "gates": [public_gate(g) for g in report.gates] if report else [],
                }
            )
    return cast(
        dict[str, Any],
        sanitize(
            {
                "project": {
                    "name": "TaskForge AI",
                    "team": config.team,
                    "leader": config.leader,
                    "repository_url": config.repository_url,
                    "baseline": config.baseline,
                    "baseline_status": config.baseline_status,
                    "provider": config.provider,
                    "model": config.model,
                },
                "environment": environment,
                "runs": runs,
                "candidates": candidates,
                "summary": {
                    "runs": len(runs),
                    "candidates": len(candidates),
                    "accepted": sum(c["status"] == "accepted" for c in candidates),
                    "rejected": sum(c["status"] in ("rejected", "blocked") for c in candidates),
                    "active": sum(r.get("status") == "running" for r in runs),
                    "mutation_total": sum(c["mutation_total"] for c in candidates),
                    "mutation_killed": sum(c["mutation_killed"] for c in candidates),
                },
                "warnings": warnings,
            }
        ),
    )


def _ollama_probe(config: Config) -> dict[str, Any]:
    from taskforge.ollama import OllamaClient

    return OllamaClient(config.ollama).status(config.model)


def _unique_json_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ContractError("Duplicate JSON fields are forbidden")
        result[key] = value
    return result


def _reject_json_constant(value: str) -> None:
    raise ContractError("Non-finite JSON numbers are forbidden")


def _public_number(value: Any) -> int | float | None:
    if type(value) is int:
        return value if 0 <= value <= (2**63 - 1) else None
    if type(value) is float and math.isfinite(value) and value >= 0:
        return value
    return None


class LocalAIService:
    """Probe Ollama asynchronously; persist operator settings without starting generation."""

    POLICY_FIELDS = {"request_timeout", "request_retries", "max_output_tokens"}

    def __init__(self, config: Config, probe: Callable[[Config], dict[str, Any]] | None = None):
        self.config = load_local_ai_config(config)
        self.probe = probe or _ollama_probe
        self.csrf_token = secrets.token_urlsafe(32)
        self.lock = threading.Lock()
        self.last_probe = 0.0
        self.probe_running = False
        self.revision = 0
        self.status = self.initial_status(self.config)

    @staticmethod
    def initial_status(config: Config) -> dict[str, Any]:
        return {
            "backend": "ollama",
            "endpoint": config.ollama.endpoint,
            "reachable": None,
            "ready": False,
            "version": None,
            "selected_model": {
                "name": config.model,
                "installed": False,
                "loaded": False,
                "size_bytes": None,
                "digest": None,
                "details": {},
            },
            "installed_models": [],
            "active_models": [],
            "hardware": {
                "detected": False,
                "ram_total_bytes": None,
                "ram_available_bytes": None,
                "gpus": [],
                "recommendation": "Hardware has not been checked yet.",
            },
            "errors": [],
            "checked_at": None,
        }

    def config_snapshot(self) -> Config:
        with self.lock:
            return self.config

    def settings(self, config: Config) -> dict[str, Any]:
        return {
            "provider": config.provider,
            "model": config.model,
            "ollama": jsonable(config.ollama),
            "policy": {name: getattr(config.policy, name) for name in sorted(self.POLICY_FIELDS)},
        }

    def refresh(self, config: Config, revision: int) -> None:
        try:
            status = self.probe(config)
            if not isinstance(status, dict):
                raise ContractError("Invalid local inference health response")
        except (OSError, ValueError, TypeError):
            status = self.initial_status(config)
            status["reachable"] = False
            status["errors"] = [
                {
                    "code": "probe_failed",
                    "message": "Local inference health checks could not complete.",
                }
            ]
        with self.lock:
            if revision == self.revision:
                self.status = self.project_status(config, status)
                self.last_probe = time.monotonic()
            self.probe_running = False

    def project_status(self, config: Config, raw: dict[str, Any]) -> dict[str, Any]:
        """Only model/runtime metadata can reach the browser; arbitrary API fields cannot."""
        result = self.initial_status(config)

        def text(value: Any, limit: int = 200) -> str | None:
            return value[:limit] if isinstance(value, str) else None

        def number(value: Any) -> int | float | None:
            return _public_number(value)

        def model(value: Any) -> dict[str, Any]:
            if not isinstance(value, dict):
                return {}
            item: dict[str, Any] = {
                name: text(value.get(name)) for name in ("name", "digest", "expires_at")
            }
            item.update(
                {name: number(value.get(name)) for name in ("size_bytes", "size_vram_bytes")}
            )
            details = value.get("details", {})
            item["details"] = (
                {
                    name: text(details.get(name))
                    for name in ("format", "family", "parameter_size", "quantization_level")
                }
                if isinstance(details, dict)
                else {}
            )
            for name in ("installed", "loaded"):
                item[name] = value.get(name) is True
            return item

        result["reachable"] = raw.get("reachable") if type(raw.get("reachable")) is bool else None
        result["ready"] = raw.get("ready") is True
        result["version"] = text(raw.get("version"), 80)
        result["checked_at"] = text(raw.get("checked_at"), 80)
        selected = model(raw.get("selected_model"))
        if selected:
            result["selected_model"] = selected
        for name in ("installed_models", "active_models"):
            if isinstance(raw.get(name), list):
                result[name] = [model(item) for item in raw[name][:100] if isinstance(item, dict)]
        hardware = raw.get("hardware")
        if isinstance(hardware, dict):
            result["hardware"] = {
                "detected": hardware.get("detected") is True,
                "ram_total_bytes": number(hardware.get("ram_total_bytes")),
                "ram_available_bytes": number(hardware.get("ram_available_bytes")),
                "recommendation": text(hardware.get("recommendation"), 2000),
                "gpus": [
                    {
                        "name": text(gpu.get("name")),
                        "memory_total_bytes": number(gpu.get("memory_total_bytes")),
                        "memory_free_bytes": number(gpu.get("memory_free_bytes")),
                    }
                    for gpu in hardware.get("gpus", [])[:16]
                    if isinstance(gpu, dict)
                ]
                if isinstance(hardware.get("gpus"), list)
                else [],
            }
        if isinstance(raw.get("errors"), list):
            result["errors"] = [
                {"code": text(item.get("code"), 100), "message": text(item.get("message"), 500)}
                for item in raw["errors"][:20]
                if isinstance(item, dict)
            ]
        return result

    def stats(self, config: Config) -> dict[str, Any]:
        output: dict[str, Any] = {
            "available": False,
            "requests": 0,
            "failures": 0,
            "prompt_tokens": None,
            "completion_tokens": None,
            "tokens_per_second": None,
            "last_duration_seconds": None,
            "current_stage": None,
            "state": "idle",
            "model": None,
            "backend": None,
            "last_error_code": None,
            "updated_at": None,
            "generated_characters": 0,
            "active_requests": 0,
            "scope": "current_provider_session",
            "session_id": None,
        }
        directory = Path(config.output) / "inference"
        file = directory / "status.json"
        if file.is_symlink() or directory.is_symlink() or not file.is_file():
            return output
        try:
            raw = read_json(file)
            if not isinstance(raw, dict):
                return output
            numbers = {
                "requests",
                "failures",
                "prompt_tokens",
                "completion_tokens",
                "tokens_per_second",
                "last_duration_seconds",
                "generated_characters",
                "active_requests",
            }
            strings = {
                "current_stage",
                "state",
                "model",
                "backend",
                "last_error_code",
                "updated_at",
                "scope",
                "session_id",
            }
            for name in numbers:
                value = _public_number(raw.get(name))
                if value is not None:
                    output[name] = value
            for name in strings:
                value = raw.get(name)
                if isinstance(value, str) and len(value) <= 200:
                    output[name] = value
            output["available"] = True
        except (OSError, ValueError, TypeError):
            return output
        return output

    def get(self, force: bool = False) -> dict[str, Any]:
        with self.lock:
            if not self.probe_running and (
                force or self.last_probe == 0 or time.monotonic() - self.last_probe > 60
            ):
                self.probe_running = True
                threading.Thread(
                    target=self.refresh, args=(self.config, self.revision), daemon=True
                ).start()
            config = self.config
            result = {
                "settings": self.settings(config),
                "status": self.status.copy(),
                "checking": self.probe_running,
                "csrf_token": self.csrf_token,
            }
        result["stats"] = self.stats(config)
        public = sanitize({name: value for name, value in result.items() if name != "csrf_token"})
        public["csrf_token"] = self.csrf_token
        return public  # type: ignore[no-any-return]

    def save(self, value: dict[str, Any]) -> dict[str, Any]:
        if set(value) != {"provider", "model", "ollama", "policy"}:
            raise ContractError("Settings must contain provider, model, ollama and policy only")
        if value["provider"] != "ollama":
            raise ContractError("The Local AI interface supports only the local Ollama provider")
        if not isinstance(value["policy"], dict) or set(value["policy"]) != self.POLICY_FIELDS:
            raise ContractError(
                "Policy must contain only request_timeout, request_retries and max_output_tokens"
            )
        with self.lock:
            raw = jsonable(self.config)
            raw.update({name: value[name] for name in ("provider", "model", "ollama")})
            raw["policy"].update(value["policy"])
            config = parse(Config, raw)
            override = Path(config.output) / "local-ai-settings.json"
            if override.is_symlink():
                raise ContractError("Settings overrides cannot be symbolic links")
            write_json(override, self.settings(config))
            self.config = config
            self.revision += 1
            self.status = self.initial_status(config)
            self.last_probe = 0.0
        return self.get(force=True)


class StateService:
    def __init__(
        self,
        config: Config,
        probe: Callable[[Config], dict[str, Any]],
        local_probe: Callable[[Config], dict[str, Any]] | None = None,
    ):
        self.local_ai = LocalAIService(config, local_probe)
        config = self.local_ai.config_snapshot()
        self.config = config
        self.probe = probe
        self.environment: dict[str, Any] = {"ready": False, "checking": True, "checks": {}}
        self.last_probe = 0.0
        self.probe_running = False
        self.lock = threading.Lock()

    def refresh_environment(self, config: Config) -> None:
        try:
            environment = self.probe(config) | {"checking": False}
        except (OSError, ValueError):
            environment = {
                "ready": False,
                "checking": False,
                "checks": {},
                "error": "Environment checks could not complete",
            }
        with self.lock:
            if config == self.config:
                self.environment = environment
                self.last_probe = time.monotonic()
            self.probe_running = False

    def get(self) -> dict[str, Any]:
        config = self.local_ai.config_snapshot()
        with self.lock:
            if config != self.config:
                self.config = config
                self.last_probe = 0.0
                self.environment = {"ready": False, "checking": True, "checks": {}}
            if not self.probe_running and (
                self.last_probe == 0 or time.monotonic() - self.last_probe > 60
            ):
                self.probe_running = True
                threading.Thread(
                    target=self.refresh_environment, args=(config,), daemon=True
                ).start()
            environment = self.environment.copy()
        return public_state(self.config, environment)


class ManagedHTTPServer(ThreadingHTTPServer):
    runs: RunService

    def server_close(self) -> None:
        if hasattr(self, "runs"):
            self.runs.close()
        super().server_close()


def make_server(
    config: Config,
    port: int,
    probe: Callable[[Config], dict[str, Any]],
    local_probe: Callable[[Config], dict[str, Any]] | None = None,
) -> ThreadingHTTPServer:
    if not 0 <= port <= 65535:
        raise ContractError("Port must be 0..65535")
    service = StateService(config, probe, local_probe)
    runs = RunService(service.local_ai.config_snapshot)
    api = BackendAPI(service, runs)
    from taskforge.studio_api import StudioAPI

    studio = StudioAPI(api)
    web = Path(__file__).parent / "web"
    assets = {
        "/": ("index.html", "text/html; charset=utf-8"),
        "/index.html": ("index.html", "text/html; charset=utf-8"),
        "/app.css": ("app.css", "text/css; charset=utf-8"),
        "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    }

    class Handler(BaseHTTPRequestHandler):
        server: ThreadingHTTPServer

        def log_message(self, format: str, *args: Any) -> None:
            # Avoid retaining query strings or request data in logs.
            return

        def reply(self, status: int, body: bytes, mime: str) -> None:
            if status >= 400 and urlsplit(self.path).path.startswith("/api/v1/"):
                try:
                    data = json.loads(body)
                except (ValueError, UnicodeError):
                    data = {"error": body.decode("utf-8", errors="replace")}
                if not isinstance(data, dict) or not isinstance(data.get("error"), dict):
                    message = (
                        data.get("error", "Request rejected")
                        if isinstance(data, dict)
                        else "Request rejected"
                    )
                    data = {
                        "error": {
                            "code": "forbidden" if status == 403 else "invalid_request",
                            "message": str(message),
                        }
                    }
                body, mime = json.dumps(data).encode(), "application/json"
            # A small unread request body can make Windows reset the socket before the
            # rejection response arrives. Drain only bounded bodies; never parse them.
            if (
                status >= 400
                and self.command == "POST"
                and not getattr(self, "_body_consumed", False)
            ):
                lengths = self.headers.get_all("Content-Length", [])
                if (
                    len(lengths) == 1
                    and lengths[0].isdigit()
                    and not self.headers.get("Transfer-Encoding")
                ):
                    length = int(lengths[0])
                    if 0 < length <= 16_384:
                        self.connection.settimeout(0.25)
                        try:
                            self.rfile.read(length)
                        except OSError:
                            pass  # Rejection still applies; partial input is never interpreted.
                        self._body_consumed = True
            self.send_response(status)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self'; "
                "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
                "base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
            )
            self.end_headers()
            self.wfile.write(body)

        def trusted_request(self, require_origin: bool = False) -> bool:
            host = self.headers.get("Host", "")
            expected = {
                f"127.0.0.1:{self.server.server_port}",
                f"localhost:{self.server.server_port}",
            }
            if host not in expected or len(self.headers.get_all("Host", [])) != 1:
                self.reply(403, b"Forbidden host", "text/plain")
                return False
            origin = self.headers.get("Origin")
            if (require_origin and origin is None) or (
                origin is not None and origin != "http://" + host
            ):
                self.reply(403, b"Cross-origin requests are forbidden", "text/plain")
                return False
            if len(self.headers.get_all("Origin", [])) > 1:
                self.reply(403, b"Ambiguous origin", "text/plain")
                return False
            if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
                self.reply(403, b"Cross-site requests are forbidden", "text/plain")
                return False
            return True

        def json_reply(self, status: int, value: Any) -> None:
            body = json.dumps(value, ensure_ascii=True, allow_nan=False).encode()
            self.reply(status, body, "application/json; charset=utf-8")

        def api_reply(self, value: dict[str, Any] | None = None) -> None:
            try:
                target = studio if studio.matches(urlsplit(self.path).path) else api
                status, body, mime = target.dispatch(
                    self.command, self.path, value, self.headers.get("Last-Event-ID")
                )
                if mime == "text/event-stream":
                    self.send_response(status)
                    self.send_header("Content-Type", mime)
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.connection.settimeout(10)
                    try:
                        for chunk in body:
                            self.wfile.write(chunk)
                            self.wfile.flush()
                    except (OSError, APIError, ValueError):
                        return
                elif isinstance(body, bytes):
                    self.reply(status, body, mime)
                else:
                    self.json_reply(status, body)
            except APIError as exc:
                self.json_reply(exc.status, {"error": {"code": exc.code, "message": exc.message}})
            except ContractError:
                self.json_reply(
                    400,
                    {
                        "error": {
                            "code": "invalid_request",
                            "message": "Request violates the API contract",
                        }
                    },
                )
            except (OSError, ValueError, TypeError):
                self.json_reply(
                    503, {"error": {"code": "unavailable", "message": "Evidence is unavailable"}}
                )

        def do_GET(self) -> None:
            if not self.trusted_request():
                return
            route = urlsplit(self.path).path
            if route.startswith("/api/v1/") or studio.matches(route):
                self.api_reply()
            elif route == "/api/state":
                try:
                    body = json.dumps(service.get(), ensure_ascii=True, allow_nan=False).encode()
                    self.reply(200, body, "application/json; charset=utf-8")
                except (OSError, ValueError):
                    self.reply(500, b'{"error":"Evidence could not be loaded"}', "application/json")
            elif route == "/api/local-ai":
                try:
                    self.json_reply(200, service.local_ai.get())
                except (OSError, ValueError):
                    self.json_reply(500, {"error": "Local AI settings could not be loaded"})
            elif route in assets:
                filename, mime = assets[route]
                try:
                    body = (web / filename).read_bytes()
                    self.reply(200, body, mime)
                except OSError:
                    self.reply(503, b"Dashboard assets are unavailable", "text/plain")
            else:
                self.reply(404, b"Not found", "text/plain")

        def do_POST(self) -> None:
            route = urlsplit(self.path).path
            if not (route.startswith("/api/v1/") or studio.matches(route)) and route not in (
                "/api/local-ai/settings",
                "/api/local-ai/test",
            ):
                self.reply(
                    405, b"This action is not supported by the local dashboard", "text/plain"
                )
                return
            if not self.trusted_request(require_origin=True):
                return
            token = self.headers.get("X-TaskForge-Token", "")
            if len(
                self.headers.get_all("X-TaskForge-Token", [])
            ) != 1 or not secrets.compare_digest(token, service.local_ai.csrf_token):
                self.json_reply(403, {"error": "Missing or invalid local dashboard token"})
                return
            if (
                self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
                != "application/json"
            ):
                self.json_reply(415, {"error": "Content-Type must be application/json"})
                return
            if (
                self.headers.get("Transfer-Encoding")
                or len(self.headers.get_all("Content-Length", [])) != 1
            ):
                self.json_reply(411, {"error": "A single Content-Length is required"})
                return
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                self.json_reply(400, {"error": "Invalid Content-Length"})
                return
            if not 0 < length <= 16_384:
                self.json_reply(413, {"error": "Local settings request must be 1..16384 bytes"})
                return
            try:
                self.connection.settimeout(5)
                self._body_consumed = True
                body = self.rfile.read(length)
                if len(body) != length:
                    raise ContractError("Incomplete request body")
                value = json.loads(
                    body.decode("utf-8"),
                    object_pairs_hook=_unique_json_object,
                    parse_constant=_reject_json_constant,
                )
                if not isinstance(value, dict):
                    raise ContractError("Request body must be a JSON object")
                if route.startswith("/api/v1/") or studio.matches(route):
                    self.api_reply(value)
                    return
                if route == "/api/local-ai/test":
                    if value:
                        raise ContractError("Connection testing accepts an empty object only")
                    result = service.local_ai.get(force=True)
                else:
                    result = service.local_ai.save(value)
                self.json_reply(200, result)
            except (ValueError, TypeError, UnicodeError) as exc:
                message = (
                    str(exc) if isinstance(exc, ContractError) else "Invalid local settings JSON"
                )
                self.json_reply(400, {"error": sanitize(message)})
            except (socket.timeout, TimeoutError):
                self.json_reply(408, {"error": "Local settings request timed out"})
            except OSError:
                self.json_reply(500, {"error": "Local settings could not be saved"})

    server = ManagedHTTPServer(("127.0.0.1", port), Handler)
    server.runs = runs
    server.daemon_threads = True
    return server


def serve(config: Config, port: int = 8765) -> None:
    from taskforge.cli import doctor

    with make_server(config, port, doctor) as server:
        print(f"TaskForge AI | GB Solutions | http://127.0.0.1:{server.server_port}", flush=True)
        print("Local evidence dashboard and Ollama settings. Press Ctrl+C to stop.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            return
