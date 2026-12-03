"""Conservative source credential scan. This is not a replacement for a full scanner."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
patterns = [r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
            r"\b(?:ghp_|github_pat_|sk-proj-)[A-Za-z0-9_-]{20,}",
            r"\bAKIA[0-9A-Z]{16}\b"]
paths = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT).decode().split("\0")
findings = []
for name in paths:
    if not name:
        continue
    path = ROOT / name
    if not path.is_file() or path.stat().st_size > 2_000_000:
        continue
    content = path.read_text(encoding="utf-8", errors="replace")
    if any(re.search(pattern, content) for pattern in patterns):
        findings.append(name)
if findings:
    raise SystemExit("Credential-shaped data found in: " + ", ".join(findings))
print("No credential-shaped data matched the source scan patterns.")
