"""Failure-boundary unit tests. Simulated commands are never live benchmark evidence."""

from __future__ import annotations

import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from taskforge.config import Config
from taskforge.evidence import read_json, write_json
from taskforge.harbor import benchmark, parse_trial
from taskforge.local_context import fit_context, focused_source, stage_schema, validate_stage
from taskforge.models import ContractError, Execution
from taskforge.sandbox import DockerSandbox, parse_junit


class ContextBoundaryTests(unittest.TestCase):
    def test_optional_context_is_trimmed_without_changing_required_artifacts(self):
        required = {"acceptance_criteria": ["AC-1: preserve Unicode"], "instructions": "exact"}
        payload = {
            "specification": required,
            "context": {
                "example_test": "x" * 10000,
                "testing_conventions": "x" * 10000,
                "public_api": [{"name": "target", "docstring": "x" * 10000}],
                "files": {"core.py": "# unrelated\n" * 2000 + "def target():\n    return 1\n"},
            },
        }
        original = copy.deepcopy(payload)
        result, metrics = fit_context("tests", payload, "system", {}, 6000, 512)
        self.assertEqual(payload, original)
        self.assertEqual(result["specification"], required)
        self.assertTrue(metrics["omissions"])
        self.assertLessEqual(metrics["estimated_prompt_tokens"], 6000 - 512 - 1024)
        self.assertIn("not the complete file", result["context"]["files"]["core.py"])

    def test_index_narrowing_keeps_required_instruction_and_one_symbol(self):
        payload = {
            "instruction": "Discover only independently testable behavior",
            "index": {
                "documents": ["x" * 10000],
                "files": ["x" * 10000],
                "tests": ["x" * 10000],
                "symbols": [
                    {"name": "feature" + str(i), "file": "src/api.py", "docstring": "x" * 200}
                    for i in range(100)
                ],
            },
        }
        result, metrics = fit_context("discovery", payload, "system", {}, 2500, 512)
        self.assertEqual(result["instruction"], payload["instruction"])
        self.assertGreaterEqual(len(result["index"]["symbols"]), 1)
        self.assertLess(len(result["index"]["symbols"]), 100)
        self.assertLessEqual(metrics["estimated_prompt_tokens"], 964)
        self.assertEqual(len(payload["index"]["symbols"]), 100)
        self.assertEqual(result["index"]["files"], ["src/api.py"])

    def test_discovery_retains_rejected_candidate_without_accepting_invalid_paths(self):
        from taskforge.generation import discover
        from taskforge.providers import MockProvider

        index = {
            "files": ["src/api.py"],
            "symbols": [{"name": "sample", "file": "missing.py", "signature": "()"}],
        }
        candidates, rejected = discover(MockProvider(), index, 1)
        self.assertEqual(candidates, [])
        self.assertEqual(rejected[0]["candidate"]["evidence"], ["missing.py"])
        self.assertIn("nonexistent", rejected[0]["reason"])

    def test_required_context_that_cannot_fit_is_rejected(self):
        for payload, window in (
            ({"specification": "x" * 5000}, 2500),
            ({"context": {"untrimmed": "x" * 5000}}, 2500),
            ({}, 1000),
        ):
            with self.subTest(payload=payload.keys()), self.assertRaises(ContractError):
                fit_context("tests", payload, "system", {}, window, 512)

    def test_syntax_errors_and_class_methods_yield_labeled_bounded_excerpts(self):
        source = "class Parser:\n    def normalize(self, value):\n        return value.strip()\n"
        source += "# padding\n" * 200
        excerpt = focused_source(source, 500, "Parser normalize", [])
        self.assertIn("def normalize", excerpt)
        self.assertIn("not the complete file", excerpt)
        malformed = focused_source("invalid(\n" + "x" * 2000, 200, "target", [])
        self.assertLess(len(malformed), 300)
        self.assertIn("TaskForge", malformed)

    def test_stage_responses_reject_wrong_collections_and_unknown_fields(self):
        for stage, response in (
            ("discovery", {"candidates": {}, "hidden": True}),
            ("mutants", {"mutants": [{"name": "missing fields"}]}),
            ("review", []),
        ):
            with self.subTest(stage=stage), self.assertRaises(ContractError):
                validate_stage(stage, response)
        with self.assertRaises(ContractError):
            stage_schema("unsupported")
        self.assertFalse(stage_schema("mutants")["additionalProperties"])

    def test_discovery_schema_names_the_same_required_scores_as_validator(self):
        from taskforge.models import CANDIDATE_SCORE_FIELDS

        schema = stage_schema("discovery")["properties"]["candidates"]["items"]
        scores = schema["properties"]["scores"]
        self.assertEqual(set(scores["required"]), set(CANDIDATE_SCORE_FIELDS))
        self.assertFalse(scores["additionalProperties"])
        self.assertTrue(
            all(
                rule["minimum"] == 0 and rule["maximum"] == 1
                for rule in scores["properties"].values()
            )
        )
        candidate = {
            "title": "Synthetic candidate",
            "family": "tests",
            "current_behavior": "before",
            "proposed_behavior": "after",
            "evidence": ["src/click/core.py"],
            "rationale": "Synthetic schema regression test",
            "scores": {key: 0.5 for key in scores["required"]},
        }
        self.assertEqual(
            validate_stage("discovery", {"candidates": [candidate]})["candidates"], [candidate]
        )
        del candidate["scores"]["diversity"]
        with self.assertRaises(ContractError):
            validate_stage("discovery", {"candidates": [candidate]})
        with self.assertRaises(ContractError):
            validate_stage("unsupported", {"mutants": []})


class HarborBoundaryTests(unittest.TestCase):
    def trial(self, agent, reward):
        return {
            "trial_name": "synthetic-unit-test",
            "finished_at": "2026-12-03T00:00:00Z",
            "agent_info": {"name": agent},
            "exception_info": None,
            "verifier_result": {"rewards": {"reward": reward}},
            "step_results": [],
        }

    def test_harbor_records_both_fresh_trials_and_command_results(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            calls = []

            def command(argv, **kwargs):
                calls.append(argv)
                if argv == ["harbor", "--version"]:
                    return Execution(argv, 0, "0.25.0\n", "", 0.01)
                agent = argv[argv.index("--agent") + 1]
                job = argv[argv.index("--job-name") + 1]
                write_json(
                    root / "jobs" / job / "trial" / "result.json",
                    self.trial(agent, 1.0 if agent == "oracle" else 0.0),
                )
                return Execution(argv, 0, "", "", 0.01)

            with patch("taskforge.harbor.run", side_effect=command):
                result = benchmark(root / "synthetic-task", root / "jobs")
            self.assertEqual(set(result["trials"]), {"oracle", "nop"})
            self.assertNotEqual(result["trials"]["oracle"]["job"], result["trials"]["nop"]["job"])
            self.assertEqual(read_json(root / "jobs/harbor_results.json"), result)
            self.assertEqual(len(list((root / "jobs").glob("*.execution.json"))), 2)
            self.assertEqual(len(calls), 3)

    def test_missing_duplicate_and_failed_trials_never_qualify(self):
        for mode in ("missing", "duplicate", "timeout", "nonzero", "exception"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)

                def command(argv, **kwargs):
                    if "--version" in argv:
                        return Execution(argv, 0, "0.25.0", "", 0)
                    job = argv[argv.index("--job-name") + 1]
                    if mode in ("duplicate", "exception"):
                        trial = self.trial("oracle", 1)
                        if mode == "exception":
                            trial["exception_info"] = {"type": "InfrastructureFailure"}
                        write_json(root / job / "one/result.json", trial)
                        if mode == "duplicate":
                            write_json(root / job / "two/result.json", trial)
                    return Execution(
                        argv, 1 if mode == "nonzero" else 0, "", "", 0, timed_out=mode == "timeout"
                    )

                with patch("taskforge.harbor.run", side_effect=command):
                    with self.assertRaises(ContractError):
                        benchmark(root / "task", root)
                self.assertFalse((root / "harbor_results.json").exists())

    def test_harbor_version_and_invalid_rewards_fail_closed(self):
        with patch("taskforge.harbor.run", return_value=Execution([], 0, "0.24.0", "", 0)):
            with self.assertRaises(ContractError):
                benchmark(Path("unused"), Path("unused"))
        for reward in (True, False, None, "1", float("nan"), float("inf"), 0.5):
            with self.subTest(reward=reward), self.assertRaises(ContractError):
                parse_trial(self.trial("oracle", reward), "oracle", 1)
        trial = self.trial("nop", 0)
        trial["step_results"] = [{"exception_info": {"type": "RuntimeError"}}]
        with self.assertRaises(ContractError):
            parse_trial(trial, "nop", 0)


class SandboxBoundaryTests(unittest.TestCase):
    def test_missing_or_failed_cleanup_invalidates_validation(self):
        config = Config(image="sha256:" + "1" * 64)
        for cleanup_failure in (False, True):
            with (
                self.subTest(cleanup_failure=cleanup_failure),
                tempfile.TemporaryDirectory() as temp,
            ):
                calls = []

                def command(argv, **kwargs):
                    calls.append(argv)
                    if argv[:3] == ["docker", "rm", "--force"] and cleanup_failure:
                        return Execution(argv, 1, "", "engine unavailable", 0)
                    return Execution(argv, 0, "", "", 0)

                with patch("taskforge.sandbox.run", side_effect=command):
                    if cleanup_failure:
                        with self.assertRaisesRegex(ContractError, "cleanup failed"):
                            DockerSandbox(config).tests(Path(temp), Path(temp))
                    else:
                        outcome = DockerSandbox(config).tests(Path(temp), Path(temp), feature=False)
                        self.assertFalse(outcome.passed)
                        self.assertFalse(outcome.absent)
                        self.assertEqual(outcome.errors, 1)
                self.assertEqual(calls[-1][:3], ["docker", "rm", "--force"])
                self.assertIn("--network=none", calls[0])

    def test_junit_entities_duplicates_and_unexpected_roots_are_errors(self):
        for xml in (
            '<!DOCTYPE x [<!ENTITY a "expanded">]><testsuite/>',
            '<testsuite><testcase name="same"/><testcase name="same"/></testsuite>',
            "<testsuite><testcase/></testsuite>",
            '<untrusted><testcase name="passes"/></untrusted>',
        ):
            with self.subTest(xml=xml):
                outcome = parse_junit(Execution([], 0, "", "", 0), xml)
                self.assertFalse(outcome.passed)
                self.assertFalse(outcome.absent)
                self.assertEqual(outcome.errors, 1)


class PublicArtifactBoundaryTests(unittest.TestCase):
    """Synthetic accepted records test access control, never benchmark quality."""

    def setUp(self):
        from taskforge.harbor import package_digest
        from taskforge.models import Status, Validation
        from taskforge.run_service import RunService

        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.config = Config(output=str(self.root), provider="mock")
        self.run_id = "synthetic-access-test"
        self.directory = self.root / "runs" / self.run_id
        write_json(
            self.directory / "run.json",
            {
                "status": "complete",
                "requested": 1,
                "accepted": 1,
                "mock": False,
                "started_at": "2026-12-03T00:00:00Z",
            },
        )
        self.package = self.directory / "attempt/accepted-task"
        self.package.mkdir(parents=True)
        (self.package / "instruction.md").write_text(
            "Synthetic public instruction", encoding="utf-8"
        )
        (self.package / "reference.patch").write_text("PRIVATE-SOLUTION", encoding="utf-8")
        self.report = Validation("tf-synthetic", "a" * 64, "b" * 40, False)
        self.report.mutation_total = self.report.mutation_killed = 3
        self.report.oracle_reward, self.report.nop_reward = 1.0, 0.0
        self.report.image_id = "sha256:" + "c" * 64
        self.report.package_hash = package_digest(self.package)
        for gate in self.report.gates:
            self.report.set_gate(gate.name, Status.PASS, "synthetic", "synthetic")
        write_json(self.directory / "attempt/validation.json", self.report)
        write_json(self.package / "validation.json", self.report)
        self.service = RunService(lambda: self.config)
        self.addCleanup(self.service.close)
        self.task_id = self.service.tasks(self.run_id)[0]["task_id"]

    def test_public_artifact_allowlist_and_integrity_recheck(self):
        from taskforge.run_service import APIError

        exported = self.service.export(self.run_id, self.task_id)
        self.assertTrue(exported["available"])
        self.assertEqual(exported["artifacts"], ["instruction", "validation"])
        data, mime = self.service.artifact(self.run_id, self.task_id, "instruction")
        self.assertEqual(data, b"Synthetic public instruction")
        self.assertIn("text/markdown", mime)
        data, _ = self.service.artifact(self.run_id, self.task_id, "validation")
        self.assertNotIn(b"PRIVATE-SOLUTION", data)
        for private in ("reference.patch", "../reference.patch", "bundle.json", "test_hidden.py"):
            with self.subTest(private=private), self.assertRaises(APIError):
                self.service.artifact(self.run_id, self.task_id, private)
        (self.package / "instruction.md").write_text("tampered", encoding="utf-8")
        self.assertFalse(self.service.export(self.run_id, self.task_id)["available"])
        with self.assertRaises(APIError):
            self.service.artifact(self.run_id, self.task_id, "instruction")

    def test_public_rejections_do_not_leak_private_diagnostics(self):
        from taskforge.models import Status

        self.report.set_gate("G10", Status.FAIL, "safe", "PRIVATE-SOLUTION", "PRIVATE-SOLUTION")
        write_json(self.directory / "attempt/validation.json", self.report)
        write_json(self.directory / "discovery_rejections.json", [{"reason": "PRIVATE-SOLUTION"}])
        write_json(
            self.directory / "rejected/rejection.json",
            {
                "candidate_id": "rejected",
                "attempt": 0,
                "reason": "PRIVATE-SOLUTION",
            },
        )
        records = self.service.rejections(self.run_id)
        self.assertEqual(len(records), 3)
        self.assertNotIn("PRIVATE-SOLUTION", str(records))
        self.assertFalse(self.service.export(self.run_id, self.task_id)["available"])

    def test_v1_routes_enforce_event_identity_and_public_projection(self):
        from types import SimpleNamespace

        from taskforge.http_api import BackendAPI
        from taskforge.run_service import APIError

        state = SimpleNamespace(
            local_ai=SimpleNamespace(
                csrf_token="synthetic-token",
                config_snapshot=lambda: self.config,
            )
        )
        api = BackendAPI(state, self.service)
        prefix = "/api/v1/runs/" + self.run_id
        for suffix in (
            "",
            "/tasks",
            "/evidence",
            "/rejections",
            "/tasks/" + self.task_id,
            "/tasks/" + self.task_id + "/export",
        ):
            code, data, mime = api.dispatch("GET", prefix + suffix)
            self.assertEqual(code, 200)
            self.assertEqual(mime, "application/json")
            self.assertNotIn("PRIVATE-SOLUTION", str(data))
        self.assertEqual(api.dispatch("GET", "/api/v1/configuration")[1]["run_concurrency"], 1)
        for invalid in ("other-run:1", self.run_id + ":x", self.run_id + ":-1"):
            with self.subTest(invalid=invalid), self.assertRaises(APIError):
                api.dispatch("GET", prefix + "/events", last_event_id=invalid)
        code, stream, mime = api.dispatch(
            "GET", prefix + "/events", last_event_id=self.run_id + ":0"
        )
        self.assertEqual(code, 200)
        self.assertEqual(mime, "text/event-stream")
        self.assertEqual(b"".join(stream), b"")
        for query in ("?limit=1&limit=2", "?unknown=1", "?offset=-1", "?limit=abc"):
            with self.subTest(query=query), self.assertRaises(APIError):
                api.dispatch("GET", "/api/v1/runs" + query)


if __name__ == "__main__":
    unittest.main()
