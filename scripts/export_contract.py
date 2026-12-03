"""Export the canonical contract without importing optional server dependencies."""

import json
from pathlib import Path

from taskforge.api_contract import event_schema, openapi

root = Path(__file__).resolve().parents[1] / "contracts"
root.mkdir(exist_ok=True)
for name, value in (
    ("openapi.json", openapi()),
    (
        "events.schema.json",
        {"$schema": "https://json-schema.org/draft/2020-12/schema", **event_schema()},
    ),
):
    (root / name).write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8", newline="\n")
