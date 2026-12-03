"""Bounded generation with durable per-attempt records and artifact-only resumption."""

from __future__ import annotations

import platform
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from taskforge import __version__
from taskforge.config import Config
from taskforge.control import Cancelled, checkpoint, event, generation_lease, stage
from taskforge.evidence import read_json, write_json
from taskforge.generation import discover, generate_bundle
from taskforge.models import Bundle, ContractError, digest, jsonable, parse
from taskforge.providers import PROMPT_VERSION, HTTPProvider, MockProvider, Provider
from taskforge.repository import Repository, analyze
from taskforge.validation import validate


def provider_for(config: Config) -> Provider:
    if config.provider == "mock":
        return MockProvider()
    if config.provider == "ollama":
        from taskforge.inference import InferenceTelemetry
        from taskforge.providers import OllamaProvider

        return OllamaProvider(
            config.model,
            config.policy,
            config.ollama,
            event_sink=InferenceTelemetry(Path(config.output), config.model),
        )
    return HTTPProvider(config.model, config.policy)


def repository_for(config: Config) -> Repository:
    config.require_baseline()
    return Repository(Path(config.repository_path), config.baseline)


def index_repository(config: Config) -> dict[str, Any]:
    repository = repository_for(config)
    repository.verify()
    # The cache binds to commit, source selection, and indexer version, not working-tree state.
    key = digest([config.baseline, config.source_dir, __version__])
    cache = Path(config.output) / "cache" / (key + ".json")
    if cache.is_file():
        index = read_json(cache)
        index["cache_hit"] = True
        return index  # type: ignore[no-any-return]
    index = analyze(repository, config.source_dir)
    index["cache_hit"] = False
    write_json(cache, index)
    return index


def generate(
    config: Config,
    count: int,
    dry_run: bool = False,
    provider: Provider | None = None,
    *,
    run_id: str | None = None,
) -> dict[str, Any]:
    with generation_lease(Path(config.output)):
        return _generate(config, count, dry_run, provider, run_id=run_id)


def _generate(
    config: Config,
    count: int,
    dry_run: bool = False,
    provider: Provider | None = None,
    *,
    run_id: str | None = None,
) -> dict[str, Any]:
    if type(count) is not int or not 1 <= count <= 20:
        raise ContractError("Requested task count must be 1..20")
    provider = provider or provider_for(config)
    run_id = (
        run_id or datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S") + "-" + uuid.uuid4().hex[:8]
    )
    import re

    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,99}", run_id):
        raise ContractError("Invalid run identifier")
    directory = Path(config.output) / "runs" / run_id
    if (directory / "run.json").exists():
        raise ContractError("Refusing to overwrite an existing generation run")
    directory.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    state: dict[str, Any] = {
        "run_id": run_id,
        "team": config.team,
        "leader": config.leader,
        "requested": count,
        "accepted": 0,
        "mock": provider.mock,
        "dry_run": dry_run,
        "status": "running",
        "attempts": [],
        "baseline": config.baseline,
        "baseline_status": config.baseline_status,
        "repository_url": config.repository_url,
        "config": jsonable(config),
        "config_hash": digest(config),
        "generator_version": __version__,
        "python_version": platform.python_version(),
        "prompt_version": PROMPT_VERSION,
        "started_at": datetime.now(timezone.utc).isoformat(),
    }
    write_json(directory / "run.json", state)
    try:
        checkpoint()
        repository = repository_for(config)
        with stage("discovery"):
            index = index_repository(config)
            write_json(Path(config.output) / "analysis.json", index)
            budget = config.policy.candidate_budget or count * config.policy.candidate_multiplier
            if budget < count:
                raise ContractError("Candidate budget is smaller than the accepted-task target")
            candidates, rejections = discover(provider, index, budget)
        state["candidate_count"] = len(candidates)
        write_json(directory / "candidates.json", candidates)
        write_json(directory / "discovery_rejections.json", rejections)
        if dry_run:
            state["status"] = "dry_run"
            return state
        selected_families: set[str] = set()
        while candidates and state["accepted"] < count:
            checkpoint()
            # Prefer a new feature family while preserving ranking within a family.
            candidate = next(
                (c for c in candidates if c.family not in selected_families), candidates[0]
            )
            candidates.remove(candidate)
            for attempt in range(config.policy.max_repairs + 1):
                checkpoint()
                attempt_dir = directory / f"{candidate.id}-attempt-{attempt}"
                attempt_dir.mkdir()
                record: dict[str, Any] = {
                    "candidate_id": candidate.id,
                    "attempt": attempt,
                    "status": "generating",
                }
                state["attempts"].append(record)
                write_json(directory / "run.json", state)
                try:
                    # Regenerate from the original candidate/context; never leak tests or patch diagnostics.
                    bundle = generate_bundle(
                        provider,
                        repository,
                        index,
                        candidate,
                        config.source_dir,
                        mutant_count=config.policy.min_mutants,
                    )
                    write_json(attempt_dir / "bundle.json", bundle)
                    result = validate(bundle, config, repository, attempt_dir)
                    from taskforge.run_service import task_identifier

                    event(
                        "task.validated",
                        status="passed" if result.accepted else "rejected",
                        task_id=task_identifier(run_id, candidate.id),
                    )
                    record["status"] = "accepted" if result.accepted else "rejected"
                    record["artifact_hash"] = digest(bundle)
                    record["failed_gates"] = [
                        g.name for g in result.gates if g.status.value != "pass"
                    ]
                    if result.accepted:
                        state["accepted"] += 1
                        selected_families.add(candidate.family)
                        break
                    if bundle.mock or any(
                        g.status.value == "infrastructure_error" for g in result.gates
                    ):
                        # Regeneration cannot repair unavailable infrastructure or turn mocks into live work.
                        if not bundle.mock:
                            state["status"] = "blocked"
                            state["shortfall"] = count - state["accepted"]
                            return state
                        break
                except (ContractError, OSError) as exc:
                    record["status"] = "generation_error"
                    record["reason"] = str(exc)
                    write_json(attempt_dir / "rejection.json", record)
                finally:
                    write_json(directory / "run.json", state)
        state["status"] = "complete" if state["accepted"] == count else "shortfall"
        state["shortfall"] = count - state["accepted"]
        return state
    except (Cancelled, KeyboardInterrupt):
        state["status"] = "cancelled"
        raise
    except (ContractError, OSError) as exc:
        state["status"] = "error"
        state["reason"] = str(exc)
        raise
    finally:
        state["duration_seconds"] = time.monotonic() - started
        state["finished_at"] = datetime.now(timezone.utc).isoformat()
        state["provider_calls"] = len(provider.history)
        write_json(directory / "provider_usage.json", provider.history)
        write_json(directory / "run.json", state)


def resume(config: Config, run_file: Path) -> dict[str, Any]:
    with generation_lease(Path(config.output)):
        return _resume(config, run_file)


def _resume(config: Config, run_file: Path) -> dict[str, Any]:
    """Revalidate saved bundles in a new run; no LLM calls and no stale gate reuse."""
    previous = read_json(run_file)
    if previous.get("baseline") != config.baseline or previous.get("config_hash") != digest(config):
        raise ContractError("Resume requires the original baseline and configuration")
    repository = repository_for(config)
    bundles: dict[str, Bundle] = {}
    for filename in sorted(run_file.parent.glob("*/bundle.json")):
        bundle = parse(Bundle, read_json(filename))
        bundles[bundle.candidate.id] = bundle
    if not bundles:
        raise ContractError("No saved bundles to resume; rerun generation")
    run_id = (
        datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S") + "-resume-" + uuid.uuid4().hex[:8]
    )
    directory = Path(config.output) / "runs" / run_id
    accepted = 0
    for identifier, bundle in bundles.items():
        destination = directory / identifier
        write_json(destination / "bundle.json", bundle)
        result = validate(bundle, config, repository, destination)
        accepted += int(result.accepted)
    state = {
        "run_id": run_id,
        "resumed_from": str(run_file),
        "baseline": config.baseline,
        "config_hash": digest(config),
        "accepted": accepted,
        "requested": previous["requested"],
        "provider_calls": 0,
        "status": "complete" if accepted >= previous["requested"] else "shortfall",
    }
    write_json(directory / "run.json", state)
    return state
