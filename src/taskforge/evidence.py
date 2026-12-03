"""Atomic evidence writes and an HTML-escaped, script-free public dashboard."""

from __future__ import annotations

import html
import json
import os
import tempfile
import time
from pathlib import Path
from typing import Any

from taskforge.models import Gate, Validation, jsonable, parse
from taskforge.security import redact


def public_gate(gate: Gate) -> dict[str, Any]:
    """Expose outcomes without publishing the reviewer's private artifact discussion."""
    actual = gate.actual
    reason = gate.reason
    if gate.name in ("G02", "G10"):
        actual = "Review " + gate.status.value.replace("_", " ")
        reason = "See the private review record for details." if gate.reason else None
    data = {
        "name": gate.name,
        "status": gate.status.value,
        "expected": gate.expected,
        "actual": actual,
        "reason": reason,
        "duration": gate.duration,
    }
    return {
        key: redact(value, (os.environ.get("TASKFORGE_API_KEY", ""),))
        if isinstance(value, str)
        else value
        for key, value in data.items()
    }


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(jsonable(value), indent=2, ensure_ascii=True, allow_nan=False) + "\n"
    fd, temp = tempfile.mkstemp(prefix=".write-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        # Windows readers can briefly deny delete-sharing. Retry the atomic
        # replacement, never fall back to truncating a published evidence file.
        for attempt in range(6):
            try:
                os.replace(temp, path)
                break
            except PermissionError:
                if attempt == 5:
                    raise
                time.sleep(0.01 * (attempt + 1))
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def read_json(path: Path) -> Any:
    if (
        path.is_symlink()
        or path.is_junction()
        or any(parent.is_symlink() or parent.is_junction() for parent in path.parents)
    ):
        raise ValueError("Evidence paths cannot be symbolic links")
    if path.stat().st_size > 10_000_000:
        raise ValueError("Evidence file exceeds 10 MB")
    from taskforge.ollama import strict_json

    return strict_json(path.read_text(encoding="utf-8"))


def dashboard(root: Path, destination: Path) -> dict[str, int]:
    reports = [
        parse(Validation, read_json(path)) for path in sorted(root.glob("runs/*/*/validation.json"))
    ]
    # Multiple attempts are distinct audit records; count latest attempt per candidate.
    latest: dict[str, Validation] = {}
    for report in reports:
        latest[report.candidate_id] = report
    accepted = sum(report.accepted for report in latest.values())
    counts = {
        "candidates": len(latest),
        "accepted": accepted,
        "not_accepted": len(latest) - accepted,
    }

    def escape(value: Any) -> str:
        return html.escape(str(value), quote=True)

    rows = []
    sections = []
    for report in latest.values():
        state = "Accepted" if report.accepted else "Not accepted"
        score = "Unavailable" if report.mutation_score is None else f"{report.mutation_score:.0%}"
        rows.append(
            f"<tr><th scope='row'>{escape(report.candidate_id)}</th><td>{state}</td>"
            f"<td>{'Mock' if report.mock else 'Live'}</td><td>{score}</td>"
            f"<td>{escape(report.oracle_reward)}</td><td>{escape(report.nop_reward)}</td></tr>"
        )
        gates = "".join(
            f"<tr><th scope='row'>{escape(g['name'])}</th><td>{escape(g['status'])}</td>"
            f"<td>{escape(g['expected'])}</td><td>{escape(g['actual'])}</td>"
            f"<td>{escape(g['reason'] or '')}</td></tr>"
            for g in (public_gate(gate) for gate in report.gates)
        )
        sections.append(
            f"<section><h2>{escape(report.candidate_id)}</h2>"
            f"<p>Baseline: <code>{escape(report.baseline)}</code></p>"
            f"<p>Artifact SHA-256: <code>{escape(report.artifact_hash)}</code></p>"
            f"<div class='scroll' tabindex='0' role='region' aria-label='Quality gates'>"
            f"<table><caption>Quality gate evidence</caption><thead><tr><th>Gate</th>"
            f"<th>Status</th><th>Expected</th><th>Actual</th><th>Reason</th></tr></thead>"
            f"<tbody>{gates}</tbody></table></div></section>"
        )
    empty = (
        "<p>No validation reports yet. No tasks have been accepted or benchmarked.</p>"
        if not reports
        else ""
    )
    document = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>TaskForge AI — GB Solutions</title><style>
:root{{font:16px/1.6 system-ui,sans-serif;color:#e5edf7;background:#0c1424}}
body{{margin:0}}main,header,footer{{max-width:1100px;margin:auto;padding:2rem}}
h1{{font-size:clamp(2rem,5vw,3.3rem);line-height:1.1}}h2{{color:#9dc8ff}}a{{color:#9dc8ff}}
.brand{{font-weight:700;letter-spacing:.12em;color:#9dc8ff}}section,.metric{{border:1px solid #42536e;border-radius:12px;padding:1.3rem;margin:1rem 0;background:#121f35}}
.metrics{{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:1rem}}
.metric strong{{font-size:2rem;display:block}}.scroll{{overflow:auto}}table{{border-collapse:collapse;width:100%;text-align:left}}
td,th{{border-bottom:1px solid #42536e;padding:.8rem;vertical-align:top}}caption{{text-align:left;padding:.5rem 0;font-weight:700}}
code{{overflow-wrap:anywhere}}:focus-visible{{outline:3px solid #ffc567;outline-offset:4px}}
.skip{{position:absolute;left:-9999px}}.skip:focus{{left:1rem;top:1rem;background:#0c1424;padding:1rem}}
footer{{color:#b8c5d9}}@media(max-width:600px){{main,header,footer{{padding:1rem}}}}
</style></head><body><a class="skip" href="#main">Skip to results</a>
<header><p class="brand">GB SOLUTIONS / TASKFORGE AI</p><h1>Validation you can inspect.</h1>
<p>Generate with intelligence. Validate with evidence. Benchmark with confidence.</p>
<p>Track 1 · Pallets Click · Harbor 0.25.0 · Team lead G Bharath</p></header>
<main id="main"><h2>Run overview</h2><div class="metrics">
<div class="metric"><strong>{counts["candidates"]}</strong>Evaluated candidates</div>
<div class="metric"><strong>{counts["accepted"]}</strong>Accepted tasks</div>
<div class="metric"><strong>{counts["not_accepted"]}</strong>Not accepted</div></div>
{empty}<p>Only complete passing live validations count as accepted. None means no recorded reward.
Mock runs and missing mandatory gates cannot qualify. The baseline remains provisional unless explicitly approved by the organizer.</p>
<div class="scroll" tabindex="0" role="region" aria-label="Candidate results"><table><caption>Candidate outcomes</caption>
<thead><tr><th>Candidate</th><th>Status</th><th>Generation</th><th>Mutation score</th><th>Oracle</th><th>NOP</th></tr></thead>
<tbody>{"".join(rows)}</tbody></table></div>{"".join(sections)}</main>
<footer>Generate. Verify. Package. Repeat. Private tests, patches and provider prompts are excluded from this report.</footer></body></html>"""
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(document, encoding="utf-8", newline="\n")
    return counts
