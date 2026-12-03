"""Run the offline test suite and save an explicitly scoped verification record."""

from __future__ import annotations

import io
import json
import platform
import sys
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


def main() -> int:
    started = time.monotonic()
    stream = io.StringIO()
    suite = unittest.defaultTestLoader.discover(str(ROOT / "tests"))
    result = unittest.TextTestRunner(stream=stream, verbosity=2).run(suite)
    output = ROOT / "docs" / "verification.json"
    report = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "python": platform.python_version(),
        "command": "python scripts/verify.py",
        "scope": "Offline core, local Git and loopback HTTP tests; simulated Docker/Harbor outcomes only",
        "tests_run": result.testsRun,
        "failures": len(result.failures),
        "errors": len(result.errors),
        "skipped": len(result.skipped),
        "duration_seconds": round(time.monotonic() - started, 3),
        "successful": result.wasSuccessful(),
        "api_dependency_versions": {
            name: getattr(sys.modules.get(name), "__version__", getattr(sys.modules.get(name), "VERSION", None))
            for name in ("fastapi", "pydantic", "httpx")
        },
        "api_dependency_environment": "local compatibility modules; pinned API requirements unverified"
        if any("offline-deps" in path for path in sys.path) else "installed environment or unavailable",
        "actual_click_tasks_accepted": 0,
        "actual_harbor_trials_executed": 0,
    }
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(stream.getvalue())
    print(json.dumps(report, indent=2))
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
