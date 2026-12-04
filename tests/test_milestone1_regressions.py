"""Regression tests for Milestone 1 runtime, diff, Harbor, and context fixes."""

from __future__ import annotations

import dataclasses
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from taskforge.config import Config
from taskforge.execution import run
from taskforge.fixture import create_fixture
from taskforge.generation import (
    _unwrap_stateless_test_classes,
    discover,
    generate_bundle,
    normalize_diff,
)
from taskforge.harbor import _harbor_base_image
from taskforge.local_context import fit_context, stage_schema
from taskforge.models import Execution, Review
from taskforge.providers import SYSTEM, MockProvider
from taskforge.repository import Repository, analyze
from taskforge.sandbox import DockerSandbox, TestOutcome, parse_junit
from taskforge.validation import same_skips, validate


def _exec(code: int = 0) -> Execution:
    return Execution(["simulated-pytest"], code, "", "", 0.01)


class SandboxAndValidationSkipTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.temp = tempfile.TemporaryDirectory(prefix="taskforge-m1-reg-")
        cls.root = Path(cls.temp.name)
        cls.repo_path = cls.root / "repo"
        (cls.repo_path / "src/click").mkdir(parents=True)
        (cls.repo_path / "tests").mkdir()
        (cls.repo_path / "src/click/__init__.py").write_text(
            '"""Synthetic repo."""\n\ndef identity(value):\n    return value\n',
            encoding="utf-8",
        )
        (cls.repo_path / "tests/test_original.py").write_text(
            "def test_existing():\n    assert True\n", encoding="utf-8"
        )
        for args in (
            ["init", "-q"],
            ["add", "."],
            [
                "-c",
                "user.name=Test",
                "-c",
                "user.email=test@example.invalid",
                "commit",
                "-qm",
                "baseline",
            ],
        ):
            res = run(["git", "-C", str(cls.repo_path), *args])
            if res.exit_code:
                raise RuntimeError(res.stderr)
        cls.sha = run(["git", "-C", str(cls.repo_path), "rev-parse", "HEAD"]).stdout.strip()
        cls.repository = Repository(cls.repo_path, cls.sha)
        cls.index = analyze(cls.repository, "src/click")
        provider = MockProvider()
        candidates, _ = discover(provider, cls.index, 3)
        bundle = generate_bundle(provider, cls.repository, cls.index, candidates[0], "src/click")
        cls.live_bundle = dataclasses.replace(
            bundle,
            mock=False,
            provider="http",
            model="simulated-unit-test",
            review=Review(True, "Novel", "Clean", "Aligned", []),
        )

    @classmethod
    def tearDownClass(cls) -> None:
        cls.temp.cleanup()

    def setUp(self) -> None:
        self.work = tempfile.TemporaryDirectory(prefix="taskforge-m1-case-")
        self.addCleanup(self.work.cleanup)
        self.path = Path(self.work.name)
        self.config = Config(
            repository_path=str(self.repo_path),
            baseline=self.sha,
            provider="mock",
            model="deterministic-v1",
            output=str(self.path / "evidence"),
            image="sha256:" + "1" * 64,
        )

    def test_parse_junit_records_skipped_names_and_regression_passed(self) -> None:
        xml = (
            "<testsuite>"
            '<testcase classname="tests.test_a" name="test_ok" />'
            '<testcase classname="tests.test_a" name="test_win_only"><skipped /></testcase>'
            "</testsuite>"
        )
        outcome = parse_junit(_exec(0), xml)
        self.assertEqual(outcome.skipped, 1)
        self.assertEqual(outcome.skipped_names, ["tests.test_a::test_win_only"])
        self.assertTrue(outcome.regression_passed)
        # Feature tests must still fail-closed when any test is skipped.
        self.assertFalse(outcome.passed)

    def test_regression_passed_rejects_all_skipped(self) -> None:
        outcome = TestOutcome(_exec(0), 2, 0, 0, 2, 0, [], ["a::t1", "a::t2"], ["a::t1", "a::t2"])
        self.assertFalse(outcome.regression_passed)

    def test_same_skips_checks_count_and_identities(self) -> None:
        base = TestOutcome(_exec(0), 3, 0, 0, 1, 0, [], ["a", "b", "c"], ["c"])
        same = TestOutcome(_exec(0), 3, 0, 0, 1, 0, [], ["a", "b", "c"], ["c"])
        drifted_name = TestOutcome(_exec(0), 3, 0, 0, 1, 0, [], ["a", "b", "c"], ["b"])
        drifted_count = TestOutcome(_exec(0), 3, 0, 0, 2, 0, [], ["a", "b", "c"], ["b", "c"])
        self.assertTrue(same_skips(base, same))
        self.assertFalse(same_skips(base, drifted_name))
        self.assertFalse(same_skips(base, drifted_count))

    def test_validate_allows_identical_regression_skips_and_rejects_drift(self) -> None:
        reg_ok = TestOutcome(_exec(0), 3, 0, 0, 1, 0, [], ["r::a", "r::b", "r::s"], ["r::s"])
        reg_drift = TestOutcome(_exec(0), 3, 0, 0, 1, 0, [], ["r::a", "r::b", "r::s"], ["r::a"])
        feat_fail = TestOutcome(_exec(1), 2, 2, 0, 0, 2, ["test_default", "test_strip"])
        feat_pass = TestOutcome(_exec(0), 2, 0, 0, 0, 0, [])
        rewards = {"trials": {"oracle": {"reward": 1.0}, "nop": {"reward": 0.0}}}

        passing = (
            [reg_ok, feat_fail, feat_pass, reg_ok]
            + [reg_ok, feat_fail] * 3
            + [
                reg_ok,
                feat_fail,
                feat_pass,
                reg_ok,
            ]
        )
        with (
            patch.object(DockerSandbox, "preflight", return_value=self.config.image),
            patch.object(DockerSandbox, "tests", side_effect=passing),
            patch("taskforge.validation.benchmark", return_value=rewards),
        ):
            report = validate(self.live_bundle, self.config, self.repository, self.path / "pass")
        self.assertTrue(report.accepted)

        drifting = [reg_ok, feat_fail, feat_pass, reg_drift]
        with (
            patch.object(DockerSandbox, "preflight", return_value=self.config.image),
            patch.object(DockerSandbox, "tests", side_effect=drifting),
        ):
            bad_report = validate(
                self.live_bundle, self.config, self.repository, self.path / "drift"
            )
        self.assertFalse(bad_report.accepted)
        g07 = next(gate for gate in bad_report.gates if gate.name == "G07")
        self.assertEqual(g07.reason, "Regression skipped-test set changed after applying the patch")


class GenerationNormalizationTests(unittest.TestCase):
    def test_normalize_diff_repairs_fences_headers_hunk_counts_and_excerpts(self) -> None:
        baseline = {
            "src/click/core.py": "alpha\nbeta\ngamma\ndelta\n",
        }
        raw = (
            "```diff\r\n"
            "--- src/click/core.py\r\n"
            "+++ src/click/core.py\r\n"
            "@@ -1,99 +1,99 @@\r\n"
            " # [TaskForge: source excerpt at original line 1; surrounding context omitted]\r\n"
            " beta\r\n"
            "-gamma\r\n"
            "+gamma_v2\r\n"
            "+gamma_extra\r\n"
            " delta\r\n"
            "```"
        )
        normalized = normalize_diff(raw, baseline)
        self.assertIn("diff --git a/src/click/core.py b/src/click/core.py\n", normalized)
        self.assertIn("@@ -2,3 +2,4 @@\n", normalized)
        self.assertNotIn("TaskForge: source excerpt", normalized)
        self.assertTrue(normalized.endswith("\n"))

    def test_unwrap_stateless_test_classes_flattens_simple_classes(self) -> None:
        source = (
            "import click\n\n"
            "class TestFeature:\n"
            "    def test_one(self):\n"
            "        assert click is not None\n\n"
            "    def test_two():\n"
            "        assert hasattr(click, 'Command')\n"
        )
        unwrapped = _unwrap_stateless_test_classes(source)
        self.assertNotIn("class TestFeature", unwrapped)
        self.assertIn("def test_one():", unwrapped)
        self.assertIn("def test_two():", unwrapped)

    def test_unwrap_stateless_test_classes_preserves_stateful_or_mixed_tests(self) -> None:
        stateful = (
            "class TestStateful:\n    def test_uses_self(self):\n        assert self is not None\n"
        )
        self.assertEqual(_unwrap_stateless_test_classes(stateful), stateful)

        already_flat = "def test_top():\n    assert True\n\nclass TestExtra:\n    def test_b(self):\n        assert True\n"
        self.assertEqual(_unwrap_stateless_test_classes(already_flat), already_flat)


class HarborImageAndContextTests(unittest.TestCase):
    def test_harbor_base_image_prefers_repo_digest_then_tag_then_id(self) -> None:
        digest_id = "sha256:" + "a" * 64
        self.assertEqual(_harbor_base_image("python:3.12-slim"), "python:3.12-slim")

        stdout_digest = json.dumps(["ghcr.io/taskforge/val@" + digest_id]) + "\n" + json.dumps([])
        with patch(
            "taskforge.harbor.run", return_value=Execution(["docker"], 0, stdout_digest, "", 0.01)
        ):
            self.assertEqual(_harbor_base_image(digest_id), "ghcr.io/taskforge/val@" + digest_id)

        stdout_tag = (
            json.dumps([]) + "\n" + json.dumps(["<none>:<none>", "taskforge-validation:dev"])
        )
        with patch(
            "taskforge.harbor.run", return_value=Execution(["docker"], 0, stdout_tag, "", 0.01)
        ):
            self.assertEqual(_harbor_base_image(digest_id), "taskforge-validation:dev")

        with patch("taskforge.harbor.run", return_value=Execution(["docker"], 1, "", "err", 0.01)):
            self.assertEqual(_harbor_base_image(digest_id), digest_id)

    def test_fit_context_discovery_balances_module_sampling(self) -> None:
        symbols = [
            {
                "name": f"big_sym_{i}",
                "file": "src/click/core.py",
                "line": i + 1,
                "docstring": "long docstring " * 20,
            }
            for i in range(40)
        ] + [
            {"name": "echo", "file": "src/click/termui.py", "line": 10, "docstring": "Echo text."},
            {
                "name": "format_filename",
                "file": "src/click/utils.py",
                "line": 20,
                "docstring": "Fmt.",
            },
        ]
        payload = {
            "index": {
                "baseline": "a" * 40,
                "files": ["src/click/core.py", "src/click/termui.py", "src/click/utils.py"],
                "symbols": symbols,
                "documents": ["README.md"],
                "tests": ["tests/test_core.py"],
            },
            "budget": 3,
        }
        fitted, meta = fit_context(
            "discovery",
            payload,
            SYSTEM,
            stage_schema("discovery"),
            context_window=4096,
            output_tokens=512,
        )
        retained_files = set(fitted["index"]["files"])
        self.assertIn("src/click/termui.py", retained_files)
        self.assertIn("src/click/utils.py", retained_files)
        self.assertLess(len(fitted["index"]["symbols"]), len(symbols))
        self.assertIn("index narrowed to fitting public API symbols", meta["omissions"])

    def test_manual_fixture_still_creates_valid_dir(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp) / "fixture"
            create_fixture(target)
            self.assertTrue((target / "task.toml").is_file())


if __name__ == "__main__":
    unittest.main()
