"""Loopback-only evidence UI. Never serves bundles, solutions, credentials or arbitrary paths."""

from __future__ import annotations

import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlsplit

from taskforge.config import Config
from taskforge.evidence import public_gate, read_json
from taskforge.models import Candidate, ContractError, Status, Validation, parse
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
        runs.append({key: raw.get(key) for key in (
            "status", "requested", "accepted", "mock", "dry_run", "duration_seconds",
            "candidate_count", "started_at")} | {"run_id": run_id})
        metadata: dict[str, Candidate] = {}
        candidate_file = directory / "candidates.json"
        if candidate_file.is_file():
            try:
                for item in read_json(candidate_file):
                    candidate = parse(Candidate, item)
                    metadata[candidate.id] = candidate
            except (OSError, ValueError, TypeError):
                warnings.append(f"Candidate metadata is unavailable for {run_id}")
        reports: dict[str, tuple[Validation, str]] = {}
        for file in sorted(directory.glob("*/validation.json")):
            if file.is_symlink() or file.parent.is_symlink():
                warnings.append("Skipped symbolic link in evidence")
                continue
            try:
                report = parse(Validation, read_json(file))
                reports[report.candidate_id] = report, file.parent.name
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
            candidates.append({
                "id": identifier, "run_id": run_id, "attempt": attempt,
                "title": candidate.title if candidate else identifier,
                "family": candidate.family if candidate else "Unavailable",
                "score": candidate.score if candidate else None,
                "rationale": candidate.rationale if candidate else "Artifact revalidation",
                "status": status, "mock": report.mock if report else bool(raw.get("mock")),
                "baseline": report.baseline if report else raw.get("baseline"),
                "artifact_hash": report.artifact_hash if report else None,
                "mutation_total": report.mutation_total if report else 0,
                "mutation_killed": report.mutation_killed if report else 0,
                "mutation_score": report.mutation_score if report else None,
                "oracle_reward": report.oracle_reward if report else None,
                "nop_reward": report.nop_reward if report else None,
                "gates": [public_gate(g) for g in report.gates] if report else [],
            })
    return sanitize({
        "project": {"name": "TaskForge AI", "team": config.team, "leader": config.leader,
                    "repository_url": config.repository_url, "baseline": config.baseline,
                    "baseline_status": config.baseline_status, "provider": config.provider,
                    "model": config.model},
        "environment": environment, "runs": runs, "candidates": candidates,
        "summary": {"runs": len(runs), "candidates": len(candidates),
                    "accepted": sum(c["status"] == "accepted" for c in candidates),
                    "rejected": sum(c["status"] in ("rejected", "blocked") for c in candidates),
                    "active": sum(r.get("status") == "running" for r in runs),
                    "mutation_total": sum(c["mutation_total"] for c in candidates),
                    "mutation_killed": sum(c["mutation_killed"] for c in candidates)},
        "warnings": warnings,
    })  # type: ignore[no-any-return]


class StateService:
    def __init__(self, config: Config, probe: Callable[[Config], dict[str, Any]]):
        self.config = config
        self.probe = probe
        self.environment: dict[str, Any] = {"ready": False, "checking": True, "checks": {}}
        self.last_probe = 0.0
        self.probe_running = False
        self.lock = threading.Lock()

    def refresh_environment(self) -> None:
        try:
            environment = self.probe(self.config) | {"checking": False}
        except (OSError, ValueError):
            environment = {"ready": False, "checking": False, "checks": {},
                           "error": "Environment checks could not complete"}
        with self.lock:
            self.environment = environment
            self.last_probe = time.monotonic()
            self.probe_running = False

    def get(self) -> dict[str, Any]:
        with self.lock:
            if not self.probe_running and time.monotonic() - self.last_probe > 60:
                self.probe_running = True
                threading.Thread(target=self.refresh_environment, daemon=True).start()
            environment = self.environment.copy()
        return public_state(self.config, environment)


def make_server(config: Config, port: int,
                probe: Callable[[Config], dict[str, Any]]) -> ThreadingHTTPServer:
    if not 0 <= port <= 65535:
        raise ContractError("Port must be 0..65535")
    service = StateService(config, probe)
    web = Path(__file__).parent / "web"
    assets = {"/": ("index.html", "text/html; charset=utf-8"),
              "/index.html": ("index.html", "text/html; charset=utf-8"),
              "/app.css": ("app.css", "text/css; charset=utf-8"),
              "/app.js": ("app.js", "text/javascript; charset=utf-8")}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            # Avoid retaining query strings or request data in logs.
            return

        def reply(self, status: int, body: bytes, mime: str) -> None:
            self.send_response(status)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; script-src 'self'; style-src 'self'; "
                             "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
                             "base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            host = self.headers.get("Host", "")
            expected = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
            if host not in expected:
                self.reply(403, b"Forbidden host", "text/plain")
                return
            origin = self.headers.get("Origin")
            if origin and origin not in {"http://" + name for name in expected}:
                self.reply(403, b"Cross-origin requests are forbidden", "text/plain")
                return
            route = urlsplit(self.path).path
            if route == "/api/state":
                try:
                    body = json.dumps(service.get(), ensure_ascii=True, allow_nan=False).encode()
                    self.reply(200, body, "application/json; charset=utf-8")
                except (OSError, ValueError):
                    self.reply(500, b'{"error":"Evidence could not be loaded"}', "application/json")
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
            self.reply(405, b"The evidence dashboard is read-only", "text/plain")

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    return server


def serve(config: Config, port: int = 8765) -> None:
    from taskforge.cli import doctor
    with make_server(config, port, doctor) as server:
        print(f"TaskForge AI | GB Solutions | http://127.0.0.1:{server.server_port}", flush=True)
        print("Read-only local evidence dashboard. Press Ctrl+C to stop.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            return
