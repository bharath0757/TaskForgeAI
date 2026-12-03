"""Exercise the real local adapter; this fixture is never benchmark task evidence."""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from taskforge.config import OllamaSettings, Policy
from taskforge.evidence import write_json
from taskforge.models import ContractError, Review, jsonable, parse
from taskforge.providers import OllamaClient, OllamaProvider, contract_hint

MODEL = "gemma4:12b"
OUTPUT = Path(".taskforge/ollama-smoke/results.json")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--expected-version", help="Require a specific Ollama version for pinned CI"
    )
    args = parser.parse_args()
    settings = OllamaSettings(context_window=4096, concurrency=1, stream=True, think=False)
    policy = Policy(max_output_tokens=512, request_timeout=300, request_retries=0)
    events: list[dict[str, Any]] = []
    provider = OllamaProvider(
        MODEL, policy, settings, event_sink=lambda event: events.append(dict(event))
    )
    report: dict[str, Any] = {
        "scope": "local-model adapter smoke only; not generated Click task evidence",
        "fixture_only": True,
        "mock_inference": False,
        "actual_click_tasks_accepted": 0,
        "started_at": datetime.now(timezone.utc).isoformat(),
        "model": MODEL,
        "successful": False,
    }
    started = time.monotonic()
    try:
        status = OllamaClient(settings).status(MODEL)
        report["status"] = status
        if not status.get("ready"):
            raise ContractError("Ollama smoke requires the selected local model to be available")
        if args.expected_version and status.get("version") != args.expected_version:
            raise ContractError(f"Ollama smoke requires exactly version {args.expected_version}")
        selected = status.get("selected_model", {})
        if not selected.get("digest"):
            raise ContractError("Ollama smoke requires a recorded model digest")
        value = provider.complete(
            "review",
            {
                "instruction": (
                    "This is only a local inference plumbing fixture. No repository, feature "
                    "implementation, tests or novelty evidence was supplied. Return approved=false, "
                    "brief nonempty reasons explaining insufficient evidence, and one concern. "
                    "Do not claim that any benchmark task passed. Return the required JSON object."
                ),
                "response": contract_hint(Review),
            },
        )
        review = parse(Review, value)
        if review.approved or not review.concerns:
            raise ContractError("Plumbing fixture without repository evidence must not be approved")
        completed = [event for event in events if event.get("event") == "completed"]
        if len(completed) != 1:
            raise ContractError("Expected exactly one real completed inference event")
        usage = completed[0]
        for field in ("prompt_tokens", "completion_tokens"):
            if type(usage.get(field)) is not int or usage[field] <= 0:
                raise ContractError(f"Missing measured inference usage: {field}")
        if (
            not isinstance(usage.get("duration_seconds"), (int, float))
            or usage["duration_seconds"] <= 0
        ):
            raise ContractError("Missing measured inference duration")
        report["review"] = jsonable(review)
        report["completion"] = usage
        report["successful"] = True
    except (ContractError, OSError) as exc:
        report["error"] = {"type": type(exc).__name__, "message": str(exc)}
        raise
    finally:
        report["duration_seconds"] = time.monotonic() - started
        report["finished_at"] = datetime.now(timezone.utc).isoformat()
        report["provider_history"] = provider.history
        report["event_count"] = len(events)
        write_json(OUTPUT, report)
    print(
        json.dumps(
            {
                "successful": True,
                "scope": report["scope"],
                "model": MODEL,
                "result": str(OUTPUT),
                "duration_seconds": report["duration_seconds"],
            }
        )
    )


if __name__ == "__main__":
    main()
