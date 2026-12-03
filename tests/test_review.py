"""Security/correctness regressions; injected execution outcomes are simulated."""

from __future__ import annotations

import dataclasses
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import test_core
from test_core import absent_outcome, execution, good_outcome

from taskforge.config import Config
from taskforge.execution import run
from taskforge.harbor import package_digest, parse_trial, publish_accepted, stage_package
from taskforge.models import ContractError, Gate, Review, Status, Validation, digest, parse
from taskforge.repository import Repository
from taskforge.sandbox import parse_junit
from taskforge.security import inspect_bundle
from taskforge.validation import apply_patch, complete_feature_collection, same_collection, validate


class AcceptanceReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # The existing fixture creates a fresh local synthetic Git repository, never Click.
        test_core.RepositoryCase.setUpClass()
        cls.repository = test_core.RepositoryCase.repository
        cls.bundle = dataclasses.replace(
            test_core.RepositoryCase.bundle,
            mock=False,
            provider="http",
            model="simulated-review-test",
            review=Review(True, "Simulated review", "Simulated review", "Simulated review", []),
        )

    @classmethod
    def tearDownClass(cls) -> None:
        test_core.RepositoryCase.tearDownClass()

    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="taskforge-review-")
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name)
        self.config = Config(
            repository_path=str(self.repository.path),
            baseline=self.repository.baseline,
            image="sha256:" + "a" * 64,
            output=str(self.path / "evidence"),
        )

    def simulated_report(self, staged: Path) -> Validation:
        report = Validation(
            self.bundle.candidate.id, digest(self.bundle), self.bundle.baseline, False
        )
        for gate in report.gates:
            gate.status = Status.PASS
        report.mutation_total = report.mutation_killed = 3
        report.oracle_reward, report.nop_reward = 1.0, 0.0
        report.image_id = self.config.image
        report.package_hash = package_digest(staged)
        return report

    def test_pass_labels_without_execution_evidence_cannot_be_accepted(self) -> None:
        report = Validation(
            self.bundle.candidate.id, digest(self.bundle), self.bundle.baseline, False
        )
        for gate in report.gates:
            gate.status = Status.PASS
        self.assertFalse(report.accepted)

    def test_acceptance_rejects_boolean_reward_and_missing_mutants(self) -> None:
        stage_package(self.bundle, self.config, self.repository, self.path / "stage")
        report = self.simulated_report(self.path / "stage")
        report.oracle_reward = True
        self.assertFalse(report.accepted)
        report.oracle_reward = 1.0
        report.mutation_total = report.mutation_killed = 0
        self.assertFalse(report.accepted)

    def test_promotion_rejects_package_changed_after_evaluation(self) -> None:
        staged = self.path / "stage"
        stage_package(self.bundle, self.config, self.repository, staged)
        report = self.simulated_report(staged)
        (staged / "instruction.md").write_text("Different task", encoding="utf-8")
        with self.assertRaisesRegex(ContractError, "package bytes"):
            publish_accepted(self.bundle, report, staged, self.path / "accepted")
        self.assertFalse((self.path / "accepted").exists())

    def test_mock_provider_cannot_be_relabeled_as_live(self) -> None:
        with self.assertRaises(ContractError):
            dataclasses.replace(self.bundle, provider="mock", mock=False)

    def test_bundle_provider_cannot_inject_toml(self) -> None:
        with self.assertRaises(ContractError):
            dataclasses.replace(self.bundle, provider='http"\n[agent]\nuser="root')

    def test_public_patch_error_does_not_leak_hidden_code(self) -> None:
        destination = self.path / "copy"
        self.repository.snapshot(destination)
        failed = dataclasses.replace(
            execution(1), stderr="hidden reference code: return SECRET_IMPLEMENTATION"
        )
        with patch("taskforge.validation.run", side_effect=[execution(), failed]):
            with self.assertRaises(ContractError) as caught:
                apply_patch(destination, self.bundle.patch.diff, "src/click")
        self.assertNotIn("SECRET_IMPLEMENTATION", str(caught.exception))
        self.assertIn("exit 1", str(caught.exception))

    def test_duplicate_feature_function_definition_is_rejected(self) -> None:
        tests = dataclasses.replace(
            self.bundle.tests,
            source=self.bundle.tests.source + "\ndef test_default():\n    assert 1 == 1\n",
        )
        with self.assertRaisesRegex(ContractError, "Duplicate test"):
            inspect_bundle(dataclasses.replace(self.bundle, tests=tests), "src/click", 3, 5)

    def test_feature_collection_requires_every_named_test(self) -> None:
        outcome = parse_junit(
            execution(), '<testsuite><testcase name="test_default" /></testsuite>'
        )
        self.assertTrue(outcome.passed)
        self.assertFalse(complete_feature_collection(outcome, self.bundle))

    def test_parameterized_cases_cover_required_function_names(self) -> None:
        outcome = parse_junit(
            execution(),
            '<testsuite><testcase name="test_default[a]" />'
            '<testcase name="test_default[b]" /><testcase name="test_strip" /></testsuite>',
        )
        self.assertTrue(complete_feature_collection(outcome, self.bundle))

    def test_pass_after_missing_tests_is_rejected(self) -> None:
        before = dataclasses.replace(
            absent_outcome(), test_names=["::test_default", "::test_strip"]
        )
        incomplete = parse_junit(
            execution(), '<testsuite><testcase name="test_default" /></testsuite>'
        )
        from taskforge.sandbox import DockerSandbox

        with (
            patch.object(DockerSandbox, "preflight", return_value=self.config.image),
            patch.object(DockerSandbox, "tests", side_effect=[good_outcome(), before, incomplete]),
        ):
            report = validate(self.bundle, self.config, self.repository, self.path / "run")
        self.assertFalse(report.accepted)
        self.assertEqual(report.gates[5].status, Status.ERROR)
        self.assertIn("traceability", report.gates[5].reason)

    def test_repeatability_rejects_changed_baseline_failure_pattern(self) -> None:
        outcomes = [good_outcome(), absent_outcome(), good_outcome(), good_outcome()]
        outcomes += [good_outcome(), absent_outcome()] * 3
        outcomes += [
            good_outcome(),
            absent_outcome(["test_default"]),
            good_outcome(),
            good_outcome(),
        ]
        from taskforge.sandbox import DockerSandbox

        with (
            patch.object(DockerSandbox, "preflight", return_value=self.config.image),
            patch.object(DockerSandbox, "tests", side_effect=outcomes),
        ):
            report = validate(self.bundle, self.config, self.repository, self.path / "run")
        self.assertFalse(report.accepted)
        self.assertEqual(report.gates[10].status, Status.FAIL)

    def test_harbor_verifier_contains_required_names_and_regression_guard(self) -> None:
        stage_package(self.bundle, self.config, self.repository, self.path / "task")
        source = (self.path / "task/tests/verifier.py").read_text(encoding="utf-8")
        compile(source, "verifier.py", "exec")
        self.assertNotIn("__REQUIRED_TESTS__", source)
        self.assertIn("test_default", source)
        self.assertIn("Baseline regressions must pass", source)


class ParsingReviewTests(unittest.TestCase):
    def test_nonfinite_gate_numbers_are_rejected_by_decoder(self) -> None:
        for value in (float("inf"), float("nan"), 10**1000):
            with self.subTest(value=str(value)[:20]), self.assertRaises(ContractError):
                parse(Gate, {"name": "G01", "duration": value})

    def test_duplicate_junit_cases_are_not_a_passing_suite(self) -> None:
        outcome = parse_junit(
            execution(),
            '<testsuite><testcase name="test_a" /><testcase name="test_a" /></testsuite>',
        )
        self.assertFalse(outcome.passed)
        self.assertIn("Duplicate", outcome.execution.error)

    def test_same_named_tests_in_different_modules_are_distinct(self) -> None:
        outcome = parse_junit(
            execution(),
            '<testsuite><testcase name="test_a" classname="one" />'
            '<testcase name="test_a" classname="two" /></testsuite>',
        )
        self.assertTrue(outcome.passed)

    def test_junit_wrong_root_is_invalid(self) -> None:
        self.assertFalse(
            parse_junit(execution(), '<invented><testcase name="test_a" /></invented>').passed
        )

    def test_test_collection_identity_changes_are_detected(self) -> None:
        first = parse_junit(execution(), '<testsuite><testcase name="test_a" /></testsuite>')
        second = parse_junit(execution(), '<testsuite><testcase name="test_b" /></testsuite>')
        self.assertFalse(same_collection(first, second))

    def test_malformed_harbor_results_are_contract_errors(self) -> None:
        base = {
            "finished_at": "2026-12-02",
            "agent_info": {"name": "nop"},
            "verifier_result": {"rewards": {"reward": 0.0}},
        }
        for changes in (
            {"agent_info": None},
            {"agent_info": []},
            {"step_results": [None]},
            {"verifier_result": {"rewards": []}},
        ):
            with self.subTest(changes=changes), self.assertRaises(ContractError):
                parse_trial({**base, **changes}, "nop", 0.0)

    def test_snapshot_rejects_export_ignore_hiding_baseline_files(self) -> None:
        with tempfile.TemporaryDirectory(prefix="taskforge-archive-review-") as temp:
            root = Path(temp)
            source = root / "repo"
            source.mkdir()
            (source / ".gitattributes").write_text("hidden.py export-ignore\n", encoding="utf-8")
            (source / "hidden.py").write_text("assert False\n", encoding="utf-8")
            for args in (
                ["init", "--template=", "-q"],
                ["add", "."],
                [
                    "-c",
                    "user.name=Test",
                    "-c",
                    "user.email=test@example.invalid",
                    "commit",
                    "-qm",
                    "fixture",
                ],
            ):
                result = run(["git", "-C", str(source), *args])
                self.assertEqual(result.exit_code, 0, result.stderr)
            sha = run(["git", "-C", str(source), "rev-parse", "HEAD"]).stdout.strip()
            with self.assertRaisesRegex(ContractError, "omitted"):
                Repository(source, sha).snapshot(root / "snapshot")


if __name__ == "__main__":
    unittest.main()
