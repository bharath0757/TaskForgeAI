"""Export a conservative public snapshot; never copy private evidence or logs."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from taskforge.config import load_config
from taskforge.evidence import read_json, write_json
from taskforge.models import Validation, digest, parse
from taskforge.server import public_state


def identifier(value: object) -> str:
    text = str(value)
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", text):
        raise ValueError("Invalid public identifier")
    return text


def export_snapshot(source: Path, output: Path) -> dict:
    config = replace(load_config(source / "configs/click.toml"), output=str(source / "evidence"))
    state = public_state(config, {"ready": False, "checks": {}})
    if state["warnings"]:
        raise ValueError("Unreadable evidence; refusing a partial public export")
    # Text from model outputs, command output, paths and reviewer discussions is private.
    candidates = []
    for item in state["candidates"]:
        if item["mock"]:
            continue
        candidate = {
            key: item[key]
            for key in (
                "id",
                "run_id",
                "attempt",
                "status",
                "mock",
                "baseline",
                "artifact_hash",
                "mutation_total",
                "mutation_killed",
                "mutation_score",
                "oracle_reward",
                "nop_reward",
            )
        }
        for key in ("id", "run_id"):
            candidate[key] = identifier(candidate[key])
        candidate.update(
            title=candidate["id"],
            family="Recorded candidate",
            score=None,
            rationale="Private specifications and review details are not published.",
        )
        candidate["gates"] = [
            {
                "name": identifier(gate["name"]),
                "status": gate["status"],
                "expected": "Mandatory validation",
                "actual": gate["status"],
                "reason": None,
                "duration": gate.get("duration"),
            }
            for gate in item["gates"]
        ]
        if candidate["status"] == "accepted":
            passed = {g["name"] for g in candidate["gates"] if g["status"] == "pass"}
            package = (
                source
                / "evidence/runs"
                / candidate["run_id"]
                / identifier(item["attempt"])
                / "accepted-task"
            )
            if (
                passed != {f"G{i:02}" for i in range(1, 13)}
                or not package.is_dir()
                or item["oracle_reward"] != 1
                or item["nop_reward"] != 0
                or not 3 <= item["mutation_total"] <= 5
                or item["mutation_killed"] != item["mutation_total"]
            ):
                raise ValueError("Accepted candidate lacks mandatory publication evidence")
            if package.is_symlink():
                raise ValueError("Accepted package must not be a symbolic link")
            report = parse(Validation, read_json(package.parent / "validation.json"))
            manifest = {}
            for file in sorted(package.rglob("*")):
                if file.is_symlink():
                    raise ValueError("Accepted package contains a symbolic link")
                relative = file.relative_to(package).as_posix()
                if file.is_file() and relative != "validation.json":
                    manifest[relative] = hashlib.sha256(file.read_bytes()).hexdigest()
            if not report.accepted or digest(manifest) != report.package_hash:
                raise ValueError("Accepted package integrity check failed")
        candidates.append(candidate)
    runs = []
    fingerprints = []
    for item in state["runs"]:
        if item["mock"] or item["dry_run"]:
            continue
        run_id = identifier(item["run_id"])
        raw_path = source / "evidence/runs" / run_id / "run.json"
        raw = read_json(raw_path)
        if item["status"] in ("running", "queued", "cancelling"):
            raise ValueError("A run is active; wait for it to finish before exporting")
        accepted = sum(c["status"] == "accepted" and c["run_id"] == run_id for c in candidates)
        if accepted != item["accepted"]:
            raise ValueError("Accepted count does not match validation records")
        runs.append(
            {**item, "run_id": run_id, "accepted": accepted, "finished_at": raw.get("finished_at")}
        )
        fingerprints.append(
            {
                "record": "run.json",
                "run_id": run_id,
                "sha256": hashlib.sha256(raw_path.read_bytes()).hexdigest(),
            }
        )
    manual = []
    harbor_path = source / "jobs/manual-smoke-live/harbor_results.json"
    if harbor_path.is_file():
        harbor = read_json(harbor_path)
        for agent in ("oracle", "nop"):
            result = harbor["trials"][agent]
            trial = result["trial"]
            if not trial.get("finished_at") or trial.get("exception_info"):
                raise ValueError("Manual Harbor trial did not complete cleanly")
            manual.append(
                {
                    "agent": agent,
                    "reward": result["reward"],
                    "started_at": trial["started_at"],
                    "finished_at": trial["finished_at"],
                    "fixture": "manual-smoke",
                    "counts_as_generated": False,
                }
            )
        fingerprints.append(
            {
                "record": "manual-harbor-results",
                "sha256": hashlib.sha256(harbor_path.read_bytes()).hexdigest(),
            }
        )
    snapshot = {
        "project": {**state["project"], "harbor_version": "0.25.0"},
        "environment": {
            "ready": False,
            "checks": {
                "execution": {
                    "ok": False,
                    "status": "offline",
                    "detail": "Local execution is unavailable on this hosted snapshot.",
                }
            },
        },
        "runs": runs,
        "candidates": candidates,
        "summary": {
            "runs": len(runs),
            "candidates": len(candidates),
            "accepted": sum(c["status"] == "accepted" for c in candidates),
            "rejected": sum(c["status"] in ("rejected", "blocked") for c in candidates),
            "active": 0,
            "mutation_total": sum(c["mutation_total"] for c in candidates),
            "mutation_killed": sum(c["mutation_killed"] for c in candidates),
        },
        "warnings": [
            "Recorded evidence only. Generation requires the local Ollama, Docker and Harbor engine.",
            "The Click baseline is provisional; organizer approval is unconfirmed.",
        ],
        "_source": "recorded",
        "recording": {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "execution_available": False,
            "source_records": fingerprints,
            "manual_harbor_trials": manual,
        },
    }
    write_json(output, snapshot)
    return snapshot


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument(
        "--output", type=Path, default=Path("frontend/public/recorded-evidence.json")
    )
    args = parser.parse_args()
    result = export_snapshot(args.source.resolve(), args.output)
    print(
        json.dumps(
            {
                "accepted": result["summary"]["accepted"],
                "runs": len(result["runs"]),
                "output": str(args.output),
            }
        )
    )
