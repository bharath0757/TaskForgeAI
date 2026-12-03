"""Manually authored smoke fixture; never included in generated-task counts."""

from pathlib import Path

from taskforge.models import ContractError


def create_fixture(target: Path) -> None:
    if target.exists():
        raise ContractError("Fixture destination already exists")
    files = {
        "instruction.md": "# Manual integration fixture\nWrite exactly `Hello, Harbor!` followed by a newline to /app/greeting.txt.\n",
        "task.toml": """schema_version = "1.4"
[task]
name = "gb-solutions/manual-smoke"
authors = [{ name = "G Bharath" }]
[metadata]
team = "GB Solutions"
manual_fixture = true
[agent]
timeout_sec = 60.0
[verifier]
timeout_sec = 60.0
[environment]
cpus = 1
memory_mb = 512
network_mode = "no-network"
""",
        "environment/Dockerfile": "FROM python:3.12-slim\nRUN mkdir /app && chown 65534:65534 /app\nWORKDIR /app\nUSER 65534:65534\n",
        "solution/solve.sh": "#!/bin/sh\nset -eu\nprintf 'Hello, Harbor!\\n' > /app/greeting.txt\n",
        "tests/test.sh": "#!/bin/sh\nset -eu\npython /tests/verify.py\n",
        "tests/verify.py": """from pathlib import Path
path = Path("/app/greeting.txt")
passed = path.is_file() and path.read_bytes() == b"Hello, Harbor!\\n"
out = Path("/logs/verifier")
out.mkdir(parents=True, exist_ok=True)
(out / "reward.txt").write_text("1.0\\n" if passed else "0.0\\n")
""",
    }
    for filename, content in files.items():
        destination = target / filename
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(content, encoding="utf-8", newline="\n")
