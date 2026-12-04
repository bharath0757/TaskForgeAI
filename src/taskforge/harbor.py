"""Harbor v0.25.0 task format and trial-result integration.

Verified against tag commit fdba28fc411e47e8765420a1a063b4918fce3def.
Runtime verification still requires the exact installed Harbor version and Docker.
"""

from __future__ import annotations

import hashlib
import json
import math
import shutil
import uuid
from pathlib import Path
from typing import Any

from taskforge.config import Config
from taskforge.control import checkpoint
from taskforge.evidence import read_json, write_json
from taskforge.execution import run
from taskforge.models import Bundle, ContractError, Validation, digest
from taskforge.repository import Repository

VERIFIER = '''"""Trusted wrapper: no reward on infrastructure errors or non-assertion failures."""
import os
import signal
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

out = Path("/logs/verifier")
out.mkdir(parents=True, exist_ok=True)
out.chmod(0o700)
os.chown(out, 0, 0)
# Only the trusted parent can update verifier files or rewards. Untrusted imports
# execute as nobody in a separate process, including regression conftest files.
for root in (Path("/repo"), Path("/tests")):
    for path in [root, *root.rglob("*")]:
        if path.is_symlink():
            raise RuntimeError("Symlinks are forbidden in evaluated files")
        os.chown(path, 0, 0)
        path.chmod(0o755 if path.is_dir() else 0o644)
if Path("/solution").exists():
    Path("/solution").chmod(0o700)
reward = out / "reward.txt"
reward.unlink(missing_ok=True)
(out / "reward.json").unlink(missing_ok=True)
os.environ.update(PYTHONPATH="/repo/src", PYTHONDONTWRITEBYTECODE="1",
                  PYTEST_DISABLE_PLUGIN_AUTOLOAD="1", PYTHONHASHSEED="0", HOME="/tmp")

def check(target, name):
    directory = Path(tempfile.mkdtemp(prefix="taskforge-verifier-"))
    directory.chmod(0o777)
    report = directory / (name + ".xml")
    extra = ["-c", "/repo/pyproject.toml"] if name == "regression" and Path("/repo/pyproject.toml").is_file() else []
    process = subprocess.Popen([sys.executable, "-m", "pytest", target, *extra, "-q",
        "-p", "no:cacheprovider", "--junitxml=" + str(report),
        "--basetemp=" + str(directory / "pytest")], cwd="/repo",
        user=65534, group=65534, extra_groups=[], start_new_session=True,
        env={key: os.environ[key] for key in ("PATH", "PYTHONPATH", "PYTHONDONTWRITEBYTECODE",
             "PYTEST_DISABLE_PLUGIN_AUTOLOAD", "PYTHONHASHSEED", "HOME") if key in os.environ})
    try:
        process.wait(timeout=180)
    finally:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()
    if process.returncode not in (0, 1) or not report.exists():
        raise RuntimeError("pytest did not complete normally")
    if report.is_symlink() or report.stat().st_size > 5_000_000:
        raise RuntimeError("Unsafe JUnit report")
    xml = report.read_text()
    if "<!DOCTYPE" in xml or "<!ENTITY" in xml:
        raise RuntimeError("Unsafe XML")
    cases = list(ET.fromstring(xml).iter("testcase"))
    (out / (name + ".xml")).write_text(xml)
    if not cases or any(c.find("error") is not None for c in cases):
        raise RuntimeError("Empty or errored test suite")
    skipped_cases = [c for c in cases if c.find("skipped") is not None]
    failures = [c.find("failure") for c in cases if c.find("failure") is not None]
    if name == "feature":
        if skipped_cases:
            raise RuntimeError("Feature tests cannot be skipped")
        required = set(__REQUIRED_TESTS__)
        executed = {c.get("name", "").split("[", 1)[0] for c in cases}
        if executed != required:
            raise RuntimeError("Required feature tests were not all executed")
    elif name == "regression":
        if len(skipped_cases) >= len(cases):
            raise RuntimeError("All regression tests were skipped")
        expected_skips = __EXPECTED_REGRESSION_SKIPS__
        if expected_skips is not None:
            actual_skips = sorted(
                c.get("classname", "").removeprefix("regression.") + "::" + c.get("name", "")
                for c in skipped_cases
            )
            if actual_skips != expected_skips:
                raise RuntimeError("Regression skipped tests changed from baseline")
    if process.returncode == 0 and failures:
        raise RuntimeError("Inconsistent pytest results")
    if process.returncode == 1 and (not failures or any(not f.get("message", "").startswith(
            ("assert ", "AssertionError")) for f in failures)):
        raise RuntimeError("Non-behavioral failure")
    return process.returncode == 0

regression = check("/tests/regression", "regression")
if not regression:
    raise RuntimeError("Baseline regressions must pass for either agent")
feature = check("/tests/test_feature.py", "feature")
reward.write_text("1.0\\n" if regression and feature else "0.0\\n")
'''


def instruction(bundle: Bundle) -> str:
    s = bundle.specification
    criteria = "\n".join(f"- {c.id}: {c.behavior}" for c in s.criteria)
    return (
        f"# {s.title}\n\n{s.problem}\n\n## Current behavior\n{s.current_behavior}\n\n"
        f"## Required behavior\n{s.required_behavior}\n\n## Public API\n{s.public_api}\n\n"
        f"## Acceptance criteria\n{criteria}\n\n## Scope\n"
        + "\n".join(s.scope)
        + "\n\n## Non-goals\n"
        + "\n".join(s.non_goals)
        + "\n\n## Edge cases\n"
        + "\n".join(s.edge_cases)
        + f"\n\n## Error behavior\n{s.error_behavior}\n\n"
        f"## Compatibility\n{s.compatibility}\n\nThe repository is at /repo.\n"
    )


def _harbor_base_image(image: str) -> str:
    """Resolve a bare sha256 image ID to a BuildKit-compatible repo@sha256 or tag reference."""
    if not image.startswith("sha256:"):
        return image
    inspected = run(
        [
            "docker",
            "image",
            "inspect",
            image,
            "--format",
            "{{json .RepoDigests}}\n{{json .RepoTags}}",
        ],
        timeout=15,
    )
    if inspected.exit_code != 0 or inspected.error or inspected.timed_out:
        return image
    lines = inspected.stdout.splitlines()
    try:
        digests = json.loads(lines[0]) if lines else []
        if isinstance(digests, list):
            for entry in digests:
                if isinstance(entry, str) and entry.endswith("@" + image):
                    return entry
        tags = json.loads(lines[1]) if len(lines) > 1 else []
        if isinstance(tags, list):
            for entry in tags:
                if isinstance(entry, str) and entry and "<none>" not in entry:
                    return entry
    except (ValueError, IndexError):
        pass
    return image


def stage_package(
    bundle: Bundle,
    config: Config,
    repository: Repository,
    target: Path,
    *,
    expected_regression_skips: list[str] | None = None,
) -> None:
    """Stage privately for G12. This function does not mark anything accepted."""
    if target.exists():
        raise ContractError("Refusing to overwrite an existing Harbor task directory")
    target.mkdir(parents=True)
    for dirname in ("environment", "solution", "tests"):
        (target / dirname).mkdir()
    repository.snapshot(target / "environment" / "repo")
    regression = target / "environment" / "repo" / config.regression_dir
    if not regression.is_dir():
        raise ContractError("Baseline regression directory is missing")
    shutil.copytree(regression, target / "tests" / "regression")
    (target / "instruction.md").write_text(instruction(bundle), encoding="utf-8", newline="\n")
    (target / "task.toml").write_text(
        f'''schema_version = "1.4"
[task]
name = "gb-solutions/{bundle.candidate.id}"
authors = [{{ name = "G Bharath" }}]
[metadata]
team = "GB Solutions"
category = "programming"
baseline = "{bundle.baseline}"
baseline_status = "{config.baseline_status}"
generation_provider = "{bundle.provider}"
[agent]
timeout_sec = 600.0
user = "65534"
[verifier]
timeout_sec = 420.0
user = "root"
[environment]
cpus = {config.policy.cpus}
memory_mb = {config.policy.memory_mb}
storage_mb = 4096
network_mode = "no-network"
''',
        encoding="utf-8",
        newline="\n",
    )
    base_image = _harbor_base_image(config.image)
    (target / "environment" / "Dockerfile").write_text(
        f"FROM {base_image}\nUSER root\nCOPY repo /repo\n"
        "RUN chown -R 65534:65534 /repo\nWORKDIR /repo\n"
        "ENV PYTHONPATH=/repo/src PYTHONDONTWRITEBYTECODE=1 PYTEST_DISABLE_PLUGIN_AUTOLOAD=1\n"
        "USER 65534:65534\n",
        encoding="utf-8",
        newline="\n",
    )
    (target / "environment" / "docker-compose.yaml").write_text(
        "services:\n  main:\n    cap_drop: [ALL]\n"
        "    cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, SETUID, SETGID, KILL]\n"
        "    security_opt: [no-new-privileges:true]\n"
        f"    pids_limit: {config.policy.pids}\n"
        "    tmpfs:\n      - /tmp:rw,nosuid,nodev,size=256m\n",
        encoding="utf-8",
        newline="\n",
    )
    (target / "solution" / "reference.patch").write_text(
        bundle.patch.diff, encoding="utf-8", newline="\n"
    )
    (target / "solution" / "solve.sh").write_text(
        "#!/bin/sh\nset -eu\ncd /repo\ngit init --template= -q\ngit apply --check /solution/reference.patch\n"
        "git apply /solution/reference.patch\n",
        encoding="utf-8",
        newline="\n",
    )
    (target / "tests" / "test_feature.py").write_text(
        bundle.tests.source, encoding="utf-8", newline="\n"
    )
    required_tests = sorted(
        {name for names in bundle.tests.traceability.values() for name in names}
    )
    reg_prefix = config.regression_dir.strip("/").replace("/", ".") + "."
    normalized_skips = (
        sorted(item.removeprefix(reg_prefix) for item in expected_regression_skips)
        if expected_regression_skips is not None
        else None
    )
    verifier_source = VERIFIER.replace("__REQUIRED_TESTS__", repr(required_tests)).replace(
        "__EXPECTED_REGRESSION_SKIPS__",
        repr(normalized_skips),
    )
    (target / "tests" / "verifier.py").write_text(verifier_source, encoding="utf-8", newline="\n")
    (target / "tests" / "test.sh").write_text(
        "#!/bin/sh\nset -eu\nexec python /tests/verifier.py\n", encoding="utf-8", newline="\n"
    )


def parse_trial(value: dict[str, Any], agent: str, expected: float) -> float:
    agent_info = value.get("agent_info")
    if (
        not isinstance(agent_info, dict)
        or not value.get("finished_at")
        or value.get("exception_info") is not None
        or agent_info.get("name") != agent
    ):
        raise ContractError(f"{agent} trial did not complete cleanly")
    steps = value.get("step_results") or []
    if not isinstance(steps, list) or any(
        not isinstance(step, dict) or step.get("exception_info") is not None for step in steps
    ):
        raise ContractError(f"{agent} trial has a step exception")
    verifier = value.get("verifier_result")
    rewards = verifier.get("rewards", {}) if isinstance(verifier, dict) else {}
    reward = rewards.get("reward") if isinstance(rewards, dict) else None
    if (
        isinstance(reward, bool)
        or not isinstance(reward, (float, int))
        or not math.isfinite(reward)
        or reward != expected
    ):
        raise ContractError(f"{agent} expected reward {expected}; received {reward!r}")
    return float(reward)


def benchmark(task: Path, output: Path) -> dict[str, Any]:
    checkpoint()
    version = run(["harbor", "--version"], timeout=20)
    if version.exit_code != 0 or version.stdout.strip() != "0.25.0":
        raise ContractError("Harbor exactly 0.25.0 must be installed and on PATH")
    result: dict[str, Any] = {"version": "0.25.0", "task": str(task.resolve()), "trials": {}}
    output.mkdir(parents=True, exist_ok=True)
    for agent, expected in (("oracle", 1.0), ("nop", 0.0)):
        checkpoint()
        job = "tf-" + agent + "-" + uuid.uuid4().hex
        execution = run(
            [
                "harbor",
                "run",
                "--path",
                str(task.resolve()),
                "--agent",
                agent,
                "--n-concurrent",
                "1",
                "--jobs-dir",
                str(output.resolve()),
                "--job-name",
                job,
            ],
            timeout=1200,
        )
        write_json(output / (job + ".execution.json"), execution)
        if execution.exit_code != 0 or execution.error or execution.timed_out:
            raise ContractError(f"Harbor {agent} job failed; inspect {job}.execution.json")
        trials = []
        for filename in (output / job).rglob("result.json"):
            data = read_json(filename)
            if isinstance(data, dict) and "trial_name" in data:
                trials.append(data)
        if len(trials) != 1:
            raise ContractError(f"Expected one fresh {agent} trial, found {len(trials)}")
        reward = parse_trial(trials[0], agent, expected)
        result["trials"][agent] = {"reward": reward, "job": job, "trial": trials[0]}
        write_json(output / "harbor_results.json", result)
    return result


def package_digest(root: Path) -> str:
    """Bind promotion to the exact package bytes evaluated by Harbor."""
    manifest = {}
    if not root.is_dir() or root.is_symlink():
        raise ContractError("Task package must be a real directory")
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ContractError("Task packages cannot contain symlinks")
        if path.is_dir():
            continue
        if not path.is_file():
            raise ContractError("Task packages can contain only ordinary files")
        with path.open("rb") as stream:
            manifest[path.relative_to(root).as_posix()] = hashlib.file_digest(
                stream, "sha256"
            ).hexdigest()
    if not manifest:
        raise ContractError("Task package is empty")
    return digest(manifest)


def publish_accepted(bundle: Bundle, validation: Validation, staged: Path, target: Path) -> None:
    checkpoint()
    if bundle.mock or not validation.accepted or validation.artifact_hash != digest(bundle):
        raise ContractError(
            "Export denied: all mandatory gates must pass for these exact artifacts"
        )
    if validation.baseline != bundle.baseline or validation.candidate_id != bundle.candidate.id:
        raise ContractError("Export denied: validation identity mismatch")
    if package_digest(staged) != validation.package_hash:
        raise ContractError("Export denied: evaluated package bytes have changed")
    if target.exists():
        raise ContractError("Accepted task already exists; use a new run directory")
    temporary = target.with_name(target.name + ".pending-" + uuid.uuid4().hex)
    shutil.copytree(staged, temporary)
    write_json(temporary / "validation.json", validation)
    temporary.rename(target)
