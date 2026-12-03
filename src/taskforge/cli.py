"""Dependency-free CLI with consistent JSON, exit codes, and no implicit execution."""

from __future__ import annotations

import argparse
import dataclasses
import json
import re
import sys
from pathlib import Path
from typing import Any

from taskforge.config import Config, load_config
from taskforge.evidence import dashboard, read_json, write_json
from taskforge.execution import run
from taskforge.fixture import create_fixture
from taskforge.generation import discover
from taskforge.harbor import benchmark
from taskforge.models import Bundle, ContractError, jsonable, parse
from taskforge.pipeline import generate, index_repository, provider_for, repository_for, resume
from taskforge.validation import validate


def doctor(config: Config) -> dict[str, Any]:
    provider_check: dict[str, Any] = {"ok": config.provider == "mock", "mode": config.provider}
    if config.provider == "ollama":
        from taskforge.providers import OllamaClient

        status = OllamaClient(config.ollama).status(config.model)
        provider_check.update(ok=status["ready"], local_ai=status)
    elif config.provider == "http":
        try:
            provider_for(config)
            provider_check["ok"] = True
        except ContractError as exc:
            provider_check["detail"] = str(exc)
    checks: dict[str, Any] = {
        "python": {"ok": sys.version_info >= (3, 12), "version": sys.version.split()[0]},
        "baseline": {"ok": bool(config.baseline), "status": config.baseline_status},
        "provider": provider_check,
        "image": {"ok": bool(config.image)},
    }
    try:
        repository_for(config).verify()
        checks["baseline"]["resolved_locally"] = True
    except (ContractError, OSError):
        checks["baseline"].update(
            ok=False,
            resolved_locally=False,
            detail="Pinned commit is unavailable in the configured Click checkout",
        )
    if config.image:
        from taskforge.sandbox import DockerSandbox

        try:
            checks["image"]["image_id"] = DockerSandbox(config).preflight()
        except (ContractError, OSError):
            checks["image"].update(ok=False, detail="Configured immutable image is unavailable")
    for name, command in (
        ("git", ["git", "--version"]),
        ("docker", ["docker", "info", "--format", "{{.ServerVersion}}"]),
        ("harbor", ["harbor", "--version"]),
        ("uv", ["uv", "--version"]),
    ):
        result = run(command, timeout=15)
        ok = result.exit_code == 0 and not result.timed_out and not result.error
        if name == "harbor":
            ok = ok and result.stdout.strip() == "0.25.0"
        elif name == "docker":
            ok = ok and re.fullmatch(r"\d+\.\d+\.\d+[^\r\n]*", result.stdout.strip()) is not None
        checks[name] = {
            "ok": ok,
            "detail": result.stdout.strip()
            if ok
            else (result.error or result.stderr.strip() or "timed out / wrong version"),
        }
    return {
        "team": config.team,
        "ready": all(check["ok"] for check in checks.values()),
        "checks": checks,
    }


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="taskforge", description="TaskForge AI · GB Solutions")
    commands = root.add_subparsers(dest="command", required=True)
    for command in (
        "doctor",
        "local-ai",
        "analyze",
        "discover",
        "generate",
        "validate",
        "benchmark",
        "report",
        "resume",
        "fixture",
        "serve",
    ):
        sub = commands.add_parser(command)
        sub.add_argument("--config", type=Path, default=Path("configs/click.toml"))
        sub.add_argument("--json", action="store_true", help="Machine-readable output")
        sub.add_argument("--no-color", action="store_true", help="Plain text (already the default)")
        if command in ("analyze", "discover", "generate", "validate", "resume"):
            sub.add_argument("--repo", type=Path)
            sub.add_argument("--baseline")
            sub.add_argument("--output", type=Path)
        if command in ("discover", "generate"):
            sub.add_argument("--count", type=int, default=3)
            sub.add_argument("--provider", choices=("ollama", "mock", "http"))
            sub.add_argument("--model")
        if command == "generate":
            sub.add_argument("--dry-run", action="store_true")
            sub.add_argument("--max-retries", type=int)
        if command == "validate":
            sub.add_argument("bundle", type=Path)
        if command == "resume":
            sub.add_argument("run_file", type=Path)
        if command == "benchmark":
            sub.add_argument("task", type=Path)
            sub.add_argument("--output", type=Path, default=Path("jobs"))
        if command == "report":
            sub.add_argument("--output", type=Path, default=Path("evidence/dashboard.html"))
        if command == "fixture":
            sub.add_argument("--output", type=Path, default=Path("tasks/manual-smoke"))
        if command == "serve":
            sub.add_argument("--port", type=int, default=8765)
            sub.add_argument("--transport", choices=("stdlib", "fastapi"), default="stdlib")
    return root


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    try:
        config = load_config(args.config)
        overrides = {
            key: str(getattr(args, option))
            for key, option in (
                ("repository_path", "repo"),
                ("baseline", "baseline"),
                ("provider", "provider"),
                ("model", "model"),
            )
            if getattr(args, option, None) is not None
        }
        if (
            args.command in ("analyze", "discover", "generate", "validate", "resume")
            and args.output
        ):
            overrides["output"] = str(args.output.resolve())
        config = dataclasses.replace(
            config,
            repository_path=overrides.get("repository_path", config.repository_path),
            baseline=overrides.get("baseline", config.baseline),
            provider=overrides.get("provider", config.provider),
            model=overrides.get("model", config.model),
            output=overrides.get("output", config.output),
        )
        if getattr(args, "max_retries", None) is not None:
            config = dataclasses.replace(
                config, policy=dataclasses.replace(config.policy, max_repairs=args.max_retries)
            )
        result: Any
        code = 0
        if args.command == "serve":
            if args.transport == "fastapi":
                try:
                    import uvicorn

                    from taskforge.asgi import create_app
                except ImportError as exc:
                    raise ContractError(
                        "FastAPI transport requires requirements-api.txt in Python 3.12+"
                    ) from exc
                uvicorn.run(
                    create_app(config, args.port),
                    host="127.0.0.1",
                    port=args.port,
                    access_log=False,
                    proxy_headers=False,
                )
            else:
                from taskforge.server import serve

                serve(config, args.port)
            return 0
        elif args.command == "doctor":
            result = doctor(config)
            code = 0 if result["ready"] else 2
        elif args.command == "local-ai":
            from taskforge.providers import OllamaClient

            result = OllamaClient(config.ollama).status(config.model)
            code = 0 if result["ready"] else 2
        elif args.command == "analyze":
            result = index_repository(config)
            write_json(Path(config.output) / "analysis.json", result)
        elif args.command == "discover":
            if not 1 <= args.count <= 20:
                raise ContractError("count must be 1..20")
            provider = provider_for(config)
            try:
                candidates, rejected = discover(provider, index_repository(config), args.count)
            finally:
                write_json(Path(config.output) / "discovery_usage.json", provider.history)
            result = {
                "candidates": jsonable(candidates),
                "rejected": rejected,
                "mock": config.provider == "mock",
            }
            write_json(Path(config.output) / "discovery.json", result)
        elif args.command == "generate":
            result = generate(config, args.count, args.dry_run)
            code = 0 if result["status"] in ("complete", "dry_run") else 2
        elif args.command == "validate":
            bundle = parse(Bundle, read_json(args.bundle))
            import uuid

            destination = (
                Path(config.output)
                / "runs"
                / ("revalidate-" + uuid.uuid4().hex)
                / bundle.candidate.id
            )
            write_json(destination / "bundle.json", bundle)
            result = validate(bundle, config, repository_for(config), destination)
            code = 0 if result.accepted else 2
        elif args.command == "benchmark":
            result = benchmark(args.task, args.output)
        elif args.command == "report":
            result = dashboard(Path(config.output), args.output)
            result["path"] = str(args.output.resolve())
        elif args.command == "resume":
            result = resume(config, args.run_file)
            code = 0 if result["status"] == "complete" else 2
        else:
            create_fixture(args.output)
            result = {"fixture": str(args.output.resolve()), "manual": True, "evaluated": False}
        if args.json:
            print(json.dumps(jsonable(result), indent=2, allow_nan=False))
        else:
            print("TaskForge AI | GB Solutions")
            print(json.dumps(jsonable(result), indent=2, allow_nan=False))
        return code
    except KeyboardInterrupt:
        print("TaskForge: cancelled by operator", file=sys.stderr)
        return 130
    except (ContractError, OSError, ValueError) as exc:
        error = {"error": str(exc), "status": "blocked_or_invalid"}
        print(json.dumps(error) if args.json else "TaskForge: " + str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
