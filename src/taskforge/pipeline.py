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
from taskforge.evidence import read_json, write_json
from taskforge.generation import discover, generate_bundle
from taskforge.models import Bundle, ContractError, digest, jsonable, parse
from taskforge.providers import HTTPProvider, MockProvider, PROMPT_VERSION, Provider
from taskforge.repository import Repository, analyze
from taskforge.validation import validate


def provider_for(config: Config) -> Provider:
    if config.provider == "mock":
        return MockProvider()
    if config.provider == "ollama":
        from taskforge.providers import OllamaProvider
        from taskforge.inference import InferenceTelemetry
        return OllamaProvider(config.model, config.policy, config.ollama,
                              event_sink=InferenceTelemetry(Path(config.output), config.model))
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


def generate(config: Config, count: int, dry_run: bool = False,
             provider: Provider | None = None) -> dict[str, Any]:
    if not 1 <= count <= 20:
        raise ContractError("Requested task count must be 1..20")
    repository = repository_for(config)
    index = index_repository(config)
    provider = provider or provider_for(config)
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S") + "-" + uuid.uuid4().hex[:8]
    directory = Path(config.output) / "runs" / run_id
    directory.mkdir(parents=True)
    started = time.monotonic()
    state: dict[str, Any] = {"run_id": run_id, "team": config.team, "leader": config.leader,
                             "requested": count, "accepted": 0, "mock": provider.mock,
                             "dry_run": dry_run, "status": "running", "attempts": [],
                             "baseline": config.baseline, "baseline_status": config.baseline_status,
                             "repository_url": config.repository_url, "config": jsonable(config),
                             "config_hash": digest(config), "generator_version": __version__,
                             "python_version": platform.python_version(), "prompt_version": PROMPT_VERSION,
                             "started_at": datetime.now(timezone.utc).isoformat()}
    write_json(directory / "run.json", state)
    try:
        candidates, rejections = discover(provider, index, count * config.policy.candidate_multiplier)
        state["candidate_count"] = len(candidates)
        write_json(directory / "candidates.json", candidates)
        write_json(directory / "discovery_rejections.json", rejections)
        if dry_run:
            state["status"] = "dry_run"
            return state
        selected_families: set[str] = set()
        while candidates and state["accepted"] < count:
            # Prefer a new feature family while preserving ranking within a family.
            candidate = next((c for c in candidates if c.family not in selected_families), candidates[0])
            candidates.remove(candidate)
            for attempt in range(config.policy.max_repairs + 1):
                attempt_dir = directory / f"{candidate.id}-attempt-{attempt}"
                attempt_dir.mkdir()
                record: dict[str, Any] = {"candidate_id": candidate.id, "attempt": attempt,
                                          "status": "generating"}
                state["attempts"].append(record)
                write_json(directory / "run.json", state)
                try:
                    # Regenerate from the original candidate/context; never leak tests or patch diagnostics.
                    bundle = generate_bundle(provider, repository, index, candidate, config.source_dir,
                                             mutant_count=config.policy.min_mutants)
                    write_json(attempt_dir / "bundle.json", bundle)
                    result = validate(bundle, config, repository, attempt_dir)
                    record["status"] = "accepted" if result.accepted else "rejected"
                    record["artifact_hash"] = digest(bundle)
                    record["failed_gates"] = [g.name for g in result.gates if g.status.value != "pass"]
                    if result.accepted:
                        state["accepted"] += 1
                        selected_families.add(candidate.family)
                        break
                    if bundle.mock or any(g.status.value == "infrastructure_error" for g in result.gates):
                        # Regeneration cannot repair unavailable infrastructure or turn mocks into live work.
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
    except (ContractError, OSError) as exc:
        state["status"] = "error"
        state["reason"] = str(exc)
        raise
    finally:
        state["duration_seconds"] = time.monotonic() - started
        state["provider_calls"] = len(provider.history)
        write_json(directory / "provider_usage.json", provider.history)
        write_json(directory / "run.json", state)


def resume(config: Config, run_file: Path) -> dict[str, Any]:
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
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S") + "-resume-" + uuid.uuid4().hex[:8]
    directory = Path(config.output) / "runs" / run_id
    accepted = 0
    for identifier, bundle in bundles.items():
        destination = directory / identifier
        write_json(destination / "bundle.json", bundle)
        result = validate(bundle, config, repository, destination)
        accepted += int(result.accepted)
    state = {"run_id": run_id, "resumed_from": str(run_file), "baseline": config.baseline,
             "config_hash": digest(config), "accepted": accepted, "requested": previous["requested"],
             "provider_calls": 0, "status": "complete" if accepted >= previous["requested"] else "shortfall"}
    write_json(directory / "run.json", state)
    return state
