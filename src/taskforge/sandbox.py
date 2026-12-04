"""Disposable restricted Docker execution, immutable baseline and verifier mounts."""

from __future__ import annotations

import tempfile
import uuid

# Size/DTD/entity guards precede the sole parse; hostile XML is regression-tested.
import xml.etree.ElementTree as ET  # nosec B405
from dataclasses import dataclass
from pathlib import Path

from taskforge.config import Config
from taskforge.control import checkpoint
from taskforge.execution import run
from taskforge.models import ContractError, Execution


@dataclass(frozen=True)
class TestOutcome:
    execution: Execution
    tests: int
    failures: int
    errors: int
    skipped: int
    behavioral_failures: int
    failed_names: list[str]
    # None exists only for trusted injected test doubles. Real pytest parsing always records names.
    test_names: list[str] | None = None
    skipped_names: list[str] | None = None

    @property
    def passed(self) -> bool:
        return (
            self.execution.exit_code == 0
            and not self.execution.error
            and not self.execution.timed_out
            and self.tests > 0
            and self.failures == self.errors == self.skipped == 0
        )

    @property
    def regression_passed(self) -> bool:
        return (
            self.execution.exit_code == 0
            and not self.execution.error
            and not self.execution.timed_out
            and self.tests > 0
            and self.tests > self.skipped
            and self.failures == self.errors == 0
        )

    @property
    def absent(self) -> bool:
        return (
            self.execution.exit_code == 1
            and not self.execution.error
            and not self.execution.timed_out
            and self.tests > 0
            and self.failures > 0
            and self.failures == self.behavioral_failures
            and self.errors == self.skipped == 0
        )


def parse_junit(execution: Execution, xml: str) -> TestOutcome:
    try:
        if len(xml) > 5_000_000 or "<!DOCTYPE" in xml or "<!ENTITY" in xml:
            raise ValueError("Unsafe or oversized JUnit XML")
        # XML declarations are case-sensitive. Rejecting DTD/ENTITY prevents
        # expansion and external entities; the size cap bounds plain XML input.
        root = ET.fromstring(xml)  # nosec B314
        if root.tag not in ("testsuite", "testsuites"):
            raise ValueError("Unexpected JUnit root element")
        cases = list(root.iter("testcase"))
        failures = [case for case in cases if case.find("failure") is not None]
        errors = sum(1 for case in cases if case.find("error") is not None)
        skipped = sum(1 for case in cases if case.find("skipped") is not None)
        behavioral = 0
        for case in failures:
            failure = case.find("failure")
            if failure is None:
                raise ValueError("JUnit failure element disappeared")
            message = failure.get("message", "")
            # Only ordinary assertion failures count. Missing imports/APIs must be asserted explicitly.
            if message.startswith(("assert ", "AssertionError")):
                behavioral += 1
        names = [case.get("name", "") for case in cases]
        if any(not name for name in names):
            raise ValueError("JUnit test cases must have names")
        identities = [case.get("classname", "") + "::" + name for case, name in zip(cases, names)]
        if len(set(identities)) != len(identities):
            raise ValueError("Duplicate JUnit test case identities")
        skipped_identities = [
            identity
            for case, identity in zip(cases, identities)
            if case.find("skipped") is not None
        ]
        return TestOutcome(
            execution,
            len(cases),
            len(failures),
            errors,
            skipped,
            behavioral,
            [case.get("name", "") for case in failures],
            identities,
            skipped_identities,
        )
    except (ET.ParseError, ValueError) as exc:
        execution.error = f"Missing or invalid pytest evidence: {exc}"
        return TestOutcome(execution, 0, 0, 1, 0, 0, [])


class DockerSandbox:
    def __init__(self, config: Config):
        self.config = config

    def preflight(self) -> str:
        checkpoint()
        if not self.config.image:
            raise ContractError("Set a trusted immutable validation image ID in the configuration")
        result = run(
            ["docker", "image", "inspect", self.config.image, "--format", "{{.Id}}"], timeout=20
        )
        if result.exit_code != 0 or result.error or result.timed_out:
            raise ContractError(
                "Docker engine or configured image is unavailable: "
                + (result.error or result.stderr)
            )
        image_id = result.stdout.strip()
        if not image_id.startswith("sha256:"):
            raise ContractError("Docker did not return an immutable image identity")
        return image_id

    def command(
        self, repo: Path, verifier: Path, output: Path, name: str, target: str
    ) -> list[str]:
        for path in (repo, verifier, output):
            if "," in str(path):
                raise ContractError("Docker mount paths cannot contain commas")
        p = self.config.policy
        return [
            "docker",
            "run",
            "--rm",
            "--name",
            name,
            "--network=none",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--read-only",
            "--user=65534:65534",
            "--cpus=" + str(p.cpus),
            "--memory=" + str(p.memory_mb) + "m",
            "--pids-limit=" + str(p.pids),
            "--tmpfs=/tmp:rw,nosuid,nodev,size=256m",
            "--workdir=/repo",
            "--mount",
            f"type=bind,source={repo.resolve()},target=/repo,readonly",
            "--mount",
            f"type=bind,source={verifier.resolve()},target=/verifier,readonly",
            "--mount",
            f"type=bind,source={output.resolve()},target=/result",
            "--env=PYTHONPATH=/repo/src",
            "--env=PYTHONDONTWRITEBYTECODE=1",
            "--env=PYTEST_DISABLE_PLUGIN_AUTOLOAD=1",
            "--env=HOME=/tmp",
            "--env=PYTHONHASHSEED=0",
            "--env=LC_ALL=C.UTF-8",
            "--env=TZ=UTC",
            "--entrypoint=python",
            self.config.image,
            "-m",
            "pytest",
            target,
            "-q",
            "-p",
            "no:cacheprovider",
            "--junitxml=/result/results.xml",
            "--basetemp=/tmp/pytest",
        ]

    def tests(self, repo: Path, verifier: Path, feature: bool = True) -> TestOutcome:
        checkpoint()
        with tempfile.TemporaryDirectory(prefix="taskforge-result-") as temp:
            output = Path(temp)
            output.chmod(0o777)
            name = "taskforge-" + uuid.uuid4().hex
            target = (
                "/verifier/test_feature.py" if feature else "/repo/" + self.config.regression_dir
            )
            command = self.command(repo, verifier, output, name, target)
            try:
                result = run(command, timeout=self.config.policy.timeout_seconds)
                xml_path = output / "results.xml"
                if xml_path.is_symlink():
                    raise ContractError("JUnit output must not be a symlink")
                if xml_path.is_file() and xml_path.stat().st_size > 5_000_000:
                    raise ContractError("JUnit output exceeds 5 MB")
                xml = xml_path.read_text(encoding="utf-8") if xml_path.is_file() else ""
                return parse_junit(result, xml)
            finally:
                # Killing the client alone does not stop the container.
                cleanup = run(["docker", "rm", "--force", name], timeout=20)
                if cleanup.exit_code != 0 and "No such container" not in cleanup.stderr:
                    # Propagate cleanup failure; never silently leak generated workloads.
                    raise ContractError(
                        "Container cleanup failed: " + (cleanup.error or cleanup.stderr)
                    )
