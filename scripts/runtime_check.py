"""Record actual local prerequisites and a real (possibly blocked) generation attempt."""
from __future__ import annotations

import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from taskforge.cli import doctor
from taskforge.config import load_config
from taskforge.evidence import write_json
from taskforge.execution import run


def main() -> None:
    config = load_config(ROOT / "configs/click.toml")
    checks = doctor(config)
    commands = [
        ["wsl", "--list", "--verbose"],
        ["node", "--version"],
        ["npm.cmd" if sys.platform == "win32" else "npm", "--version"],
        ["git", "ls-remote", "https://github.com/pallets/click.git", "HEAD"],
    ]
    executions = [run(command, timeout=20) for command in commands]
    # run() intentionally strips PYTHONPATH. Invoke the source entry point from
    # its source directory, without installing anything or weakening validation.
    generation = run([sys.executable, "-m", "taskforge", "generate", "--config",
                      str(ROOT / "configs/click.toml"), "--count", "1", "--json"],
                     cwd=ROOT / "src", timeout=60)
    report = {"checked_at": datetime.now(timezone.utc).isoformat(),
              "scope": "Actual local commands and prerequisite checks; no simulated live success",
              "prerequisites": checks, "executions": executions,
              "generation_attempt": generation,
              "accepted_generated_tasks": 0,
              "harbor_trials_in_this_verification": 0}
    destination = ROOT / "docs/runtime-verification.json"
    write_json(destination, report)
    print(json.dumps({"ready": checks["ready"], "generation_exit_code": generation.exit_code,
                      "report": str(destination)}, indent=2))


if __name__ == "__main__":
    main()
