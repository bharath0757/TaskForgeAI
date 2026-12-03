"""Offline tests. Docker/Harbor outcomes here are simulated, not benchmark evidence."""

from __future__ import annotations

import dataclasses
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from taskforge.cli import main
from taskforge.config import Config, Policy, load_config
from taskforge.evidence import dashboard, read_json, write_json
from taskforge.execution import run
from taskforge.fixture import create_fixture
from taskforge.generation import discover, generate_bundle
from taskforge.harbor import parse_trial, publish_accepted, stage_package
from taskforge.models import (
    Bundle,
    Candidate,
    ContractError,
    Criterion,
    Execution,
    Gate,
    Review,
    Status,
    Validation,
    digest,
    jsonable,
    parse,
)
from taskforge.pipeline import generate, index_repository, resume
from taskforge.providers import HTTPProvider, MockProvider, NoRedirect
from taskforge.repository import Repository, analyze
from taskforge.sandbox import DockerSandbox, TestOutcome, parse_junit
from taskforge.security import inspect_bundle, patch_paths, redact, safe_relative
from taskforge.validation import apply_patch, validate


def execution(code: int = 0) -> Execution:
    return Execution(["simulated-pytest"], code, "", "", 0.01)


def good_outcome() -> TestOutcome:
    return TestOutcome(execution(), 2, 0, 0, 0, 0, [])


def absent_outcome(names: list[str] | None = None) -> TestOutcome:
    return TestOutcome(execution(1), 2, 2, 0, 0, 2, names or ["test_default", "test_strip"])


class RepositoryCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.temp = tempfile.TemporaryDirectory(prefix="taskforge-tests-")
        cls.root = Path(cls.temp.name)
        cls.repo_path = cls.root / "repo"
        (cls.repo_path / "src/click").mkdir(parents=True)
        (cls.repo_path / "tests").mkdir()
        (cls.repo_path / "src/click/__init__.py").write_text(
            '"""Synthetic test repository; not Pallets Click."""\n\ndef identity(value):\n    return value\n',
            encoding="utf-8",
        )
        (cls.repo_path / "tests/test_original.py").write_text(
            "def test_existing():\n    assert True\n", encoding="utf-8"
        )
        (cls.repo_path / "tests/data.bin").write_bytes(bytes(range(256)))
        for args in (
            ["init", "-q"],
            ["add", "."],
            [
                "-c",
                "user.name=Test Fixture",
                "-c",
                "user.email=fixture@example.invalid",
                "commit",
                "-qm",
                "fixture baseline",
            ],
        ):
            result = run(["git", "-C", str(cls.repo_path), *args])
            if result.exit_code:
                raise RuntimeError(result.stderr)
        cls.sha = run(["git", "-C", str(cls.repo_path), "rev-parse", "HEAD"]).stdout.strip()
        cls.repository = Repository(cls.repo_path, cls.sha)
        cls.index = analyze(cls.repository, "src/click")
        cls.provider = MockProvider()
        cls.candidates, _ = discover(cls.provider, cls.index, 3)
        cls.bundle = generate_bundle(
            cls.provider, cls.repository, cls.index, cls.candidates[0], "src/click"
        )

    @classmethod
    def tearDownClass(cls) -> None:
        cls.temp.cleanup()

    def setUp(self) -> None:
        self.work = tempfile.TemporaryDirectory(prefix="taskforge-case-")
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

    def live_bundle(self) -> Bundle:
        return dataclasses.replace(
            self.bundle,
            mock=False,
            provider="http",
            model="simulated-unit-test",
            review=Review(True, "Simulated review", "Simulated review", "Simulated review", []),
        )

    def test_repository_snapshot_preserves_binary_fixtures(self) -> None:
        self.repository.snapshot(self.path / "snapshot")
        self.assertEqual((self.path / "snapshot/tests/data.bin").read_bytes(), bytes(range(256)))

    def test_index_public_symbols_and_pinned_working_tree(self) -> None:
        self.assertIn("identity", [s["name"] for s in self.index["symbols"]])
        self.assertEqual(self.index["baseline"], self.sha)

    def test_config_baseline_rejects_ref_names(self) -> None:
        for invalid in ("main", "a" * 39, "A" * 40, "--help"):
            with self.subTest(invalid=invalid), self.assertRaises(ContractError):
                Config(baseline=invalid)

    def test_repository_requires_full_sha(self) -> None:
        with self.assertRaises(ContractError):
            Repository(self.path, "main")

    def test_schema_round_trip_bundle(self) -> None:
        self.assertEqual(parse(Bundle, jsonable(self.bundle)), self.bundle)

    def test_schema_rejects_unknown_fields(self) -> None:
        raw = jsonable(self.bundle)
        raw["execute_me"] = "bad"
        with self.assertRaises(ContractError):
            parse(Bundle, raw)

    def test_schema_rejects_bool_as_number(self) -> None:
        raw = jsonable(self.bundle.candidate)
        raw["scores"]["usefulness"] = True
        with self.assertRaises(ContractError):
            parse(Candidate, raw)

    def test_schema_rejects_missing_fields(self) -> None:
        with self.assertRaises(ContractError):
            parse(Criterion, {"id": "AC-1"})

    def test_rejects_nonfinite_scores(self) -> None:
        raw = jsonable(self.bundle.candidate)
        raw["scores"]["usefulness"] = float("nan")
        with self.assertRaises(ContractError):
            parse(Candidate, raw)

    def test_policy_cannot_disable_required_mutants_or_repeats(self) -> None:
        for args in ({"min_mutants": 0}, {"repeats": 1}, {"max_repairs": 99}, {"cpus": 0}):
            with self.subTest(args=args), self.assertRaises(ContractError):
                Policy(**args)

    def test_config_resolves_paths_relative_to_config(self) -> None:
        file = self.path / "click.toml"
        file.write_text('repository_path="repo"\noutput="out"\nteam="GB Solutions"\n')
        config = load_config(file)
        self.assertEqual(Path(config.output), (self.path / "out").resolve())
        self.assertEqual(Path(config.repository_path), (self.path / "repo").resolve())

    def test_candidate_ranking_is_weighted(self) -> None:
        self.assertAlmostEqual(self.bundle.candidate.score, 0.5)

    def test_stable_candidate_id(self) -> None:
        self.assertEqual(
            self.bundle.candidate.id, parse(Candidate, jsonable(self.bundle.candidate)).id
        )

    def test_mock_discovery_uses_repository_symbols(self) -> None:
        self.assertIn("identity", self.candidates[0].proposed_behavior)

    def test_discovery_rejects_fabricated_paths(self) -> None:
        raw = jsonable(self.bundle.candidate)
        raw["evidence"] = ["missing.py"]
        provider = MockProvider()
        with patch.object(provider, "complete", return_value={"candidates": [raw]}):
            candidates, rejected = discover(provider, self.index, 1)
        self.assertEqual(candidates, [])
        self.assertEqual(len(rejected), 1)

    def test_discovery_deduplicates(self) -> None:
        raw = jsonable(self.bundle.candidate)
        provider = MockProvider()
        with patch.object(provider, "complete", return_value={"candidates": [raw, raw]}):
            candidates, rejected = discover(provider, self.index, 2)
        self.assertEqual((len(candidates), len(rejected)), (1, 1))

    def test_generation_context_separation(self) -> None:
        provider = MockProvider()
        requests = {}
        original = provider.complete

        def capture(stage, payload):
            requests[stage] = payload
            return original(stage, payload)

        with patch.object(provider, "complete", side_effect=capture):
            generate_bundle(provider, self.repository, self.index, self.candidates[0], "src/click")
        self.assertNotIn("tests", requests["patch"])
        self.assertNotIn("patch", requests["tests"])
        self.assertNotIn("reference_patch", requests["tests"])

    def test_real_git_patch_application(self) -> None:
        destination = self.path / "patched"
        self.repository.snapshot(destination)
        apply_patch(destination, self.bundle.patch.diff, "src/click")
        self.assertIn(
            "taskforge_demo_identity", (destination / "src/click/__init__.py").read_text()
        )
        self.assertNotIn("taskforge_demo_identity", self.repository.read("src/click/__init__.py"))

    def test_parallel_generation_preserves_independent_contexts(self) -> None:
        import threading
        from types import SimpleNamespace

        provider = MockProvider()
        provider.settings = SimpleNamespace(concurrency=2)
        rendezvous = threading.Barrier(2)
        original = provider.complete
        requests = {}

        def capture(stage, payload):
            requests[stage] = payload
            if stage in ("tests", "patch"):
                rendezvous.wait(timeout=5)
            return original(stage, payload)

        with patch.object(provider, "complete", side_effect=capture):
            bundle = generate_bundle(
                provider, self.repository, self.index, self.candidates[0], "src/click"
            )
        self.assertTrue(bundle.mock)
        self.assertNotIn("tests", requests["patch"])
        self.assertNotIn("patch", requests["tests"])
        self.assertNotIn("reference_patch", requests["tests"])

    def test_generated_source_is_not_executed_on_host(self) -> None:
        diff = self.bundle.patch.diff.replace(
            "return value.strip() if strip else value",
            "raise RuntimeError('must never execute on host')",
        )
        self.repository.snapshot(self.path / "copy")
        apply_patch(self.path / "copy", diff, "src/click")

    def test_inspect_valid_mock_artifacts(self) -> None:
        inspect_bundle(self.bundle, "src/click", 3, 5)

    def test_traversal_and_windows_paths_are_rejected(self) -> None:
        for name in ("../x", "/tmp/x", "C:/x", "src/../tests/x", "a\\b", "a//b", "a/./b", "a\nx"):
            with self.subTest(name=name), self.assertRaises(ContractError):
                safe_relative(name)

    def test_verifier_patch_is_rejected(self) -> None:
        diff = self.bundle.patch.diff.replace("src/click/__init__.py", "tests/test_feature.py")
        with self.assertRaises(ContractError):
            patch_paths(diff, "src/click")

    def test_patch_header_mismatch_is_rejected(self) -> None:
        diff = self.bundle.patch.diff.replace("+++ b/src/click/__init__.py", "+++ b/tests/evil.py")
        with self.assertRaises(ContractError):
            patch_paths(diff, "src/click")

    def test_symlink_patch_is_rejected(self) -> None:
        with self.assertRaises(ContractError):
            patch_paths(self.bundle.patch.diff + "new file mode 120000\n", "src/click")

    def test_constant_assertions_are_rejected(self) -> None:
        tests = dataclasses.replace(
            self.bundle.tests,
            source=self.bundle.tests.source.replace(
                "assert hasattr(click, 'taskforge_demo_identity')", "assert True"
            ),
        )
        with self.assertRaises(ContractError):
            inspect_bundle(dataclasses.replace(self.bundle, tests=tests), "src/click", 3, 5)

    def test_test_network_import_is_rejected(self) -> None:
        tests = dataclasses.replace(
            self.bundle.tests, source="import socket\n" + self.bundle.tests.source
        )
        with self.assertRaises(ContractError):
            inspect_bundle(dataclasses.replace(self.bundle, tests=tests), "src/click", 3, 5)

    def test_traceability_cannot_reference_missing_test(self) -> None:
        tests = dataclasses.replace(
            self.bundle.tests, traceability={"AC-1": ["test_absent"], "AC-2": ["test_strip"]}
        )
        with self.assertRaises(ContractError):
            inspect_bundle(dataclasses.replace(self.bundle, tests=tests), "src/click", 3, 5)

    def test_mock_validation_stops_before_execution(self) -> None:
        with patch.object(
            DockerSandbox, "preflight", side_effect=AssertionError("must not execute")
        ):
            report = validate(self.bundle, self.config, self.repository, self.path / "validation")
        self.assertFalse(report.accepted)
        self.assertEqual(report.gates[1].status, Status.FAIL)

    def test_docker_missing_is_infrastructure_error(self) -> None:
        with patch.object(
            DockerSandbox, "preflight", side_effect=ContractError("Docker unavailable")
        ):
            report = validate(
                self.live_bundle(), self.config, self.repository, self.path / "validation"
            )
        self.assertEqual(report.gates[2].status, Status.ERROR)
        self.assertFalse(report.accepted)

    def test_simulated_full_gate_flow(self) -> None:
        outcomes = [good_outcome(), absent_outcome(), good_outcome(), good_outcome()]
        outcomes += [good_outcome(), absent_outcome()] * 3
        outcomes += [good_outcome(), absent_outcome(), good_outcome(), good_outcome()]
        rewards = {"trials": {"oracle": {"reward": 1.0}, "nop": {"reward": 0.0}}}
        with (
            patch.object(DockerSandbox, "preflight", return_value=self.config.image),
            patch.object(DockerSandbox, "tests", side_effect=outcomes),
            patch("taskforge.validation.benchmark", return_value=rewards),
        ):
            report = validate(
                self.live_bundle(), self.config, self.repository, self.path / "validation"
            )
        self.assertTrue(report.accepted)
        self.assertEqual(report.mutation_score, 1.0)
        self.assertTrue((self.path / "validation/accepted-task/task.toml").is_file())

    def test_missing_gate_blocks_export(self) -> None:
        report = Validation(self.bundle.candidate.id, digest(self.bundle), self.sha, False)
        report.gates = [Gate("G01", Status.PASS)]
        with self.assertRaises(ContractError):
            publish_accepted(self.bundle, report, self.path, self.path / "export")

    def test_duplicate_gates_cannot_pass(self) -> None:
        report = Validation("tf-a", "hash", self.sha, False, [Gate("G01", Status.PASS)] * 12)
        self.assertFalse(report.accepted)

    def test_artifact_hash_mismatch_blocks_export(self) -> None:
        report = Validation(self.bundle.candidate.id, "wrong", self.sha, False)
        for gate in report.gates:
            gate.status = Status.PASS
        with self.assertRaises(ContractError):
            publish_accepted(self.bundle, report, self.path, self.path / "export")

    def test_harbor_package_excludes_private_artifacts_from_build_context(self) -> None:
        target = self.path / "task"
        stage_package(self.bundle, self.config, self.repository, target)
        import tomllib

        config = tomllib.loads((target / "task.toml").read_text())
        self.assertEqual(config["schema_version"], "1.4")
        self.assertEqual(config["environment"]["network_mode"], "no-network")
        self.assertFalse((target / "environment/reference.patch").exists())
        self.assertIn("git apply", (target / "solution/solve.sh").read_text())

    def test_dashboard_escapes_generated_content(self) -> None:
        report = Validation("<script>alert(1)</script>", "hash", self.sha, False)
        write_json(self.path / "runs/run/task/validation.json", report)
        dashboard(self.path, self.path / "dashboard.html")
        content = (self.path / "dashboard.html").read_text(encoding="utf-8")
        self.assertNotIn("<script>alert", content)
        self.assertIn("&lt;script&gt;", content)
        self.assertNotIn("reference.patch", content)

    def test_empty_dashboard_has_no_invented_successes(self) -> None:
        counts = dashboard(self.path, self.path / "dashboard.html")
        self.assertEqual(counts["accepted"], 0)
        self.assertIn("No validation reports yet", (self.path / "dashboard.html").read_text())

    def test_evidence_atomic_round_trip(self) -> None:
        write_json(self.path / "evidence.json", self.bundle)
        self.assertEqual(parse(Bundle, read_json(self.path / "evidence.json")), self.bundle)
        self.assertEqual(list(self.path.glob(".write-*")), [])

    def test_mock_pipeline_records_real_rejection(self) -> None:
        result = generate(self.config, 1)
        self.assertEqual(result["status"], "shortfall")
        self.assertEqual(result["accepted"], 0)
        self.assertEqual(len(result["attempts"]), 1)

    def test_cli_interrupt_persists_cancelled_run_and_releases_lease(self) -> None:
        with (
            patch("taskforge.pipeline.discover", side_effect=KeyboardInterrupt),
            self.assertRaises(KeyboardInterrupt),
        ):
            generate(self.config, 1)
        files = list((Path(self.config.output) / "runs").glob("*/run.json"))
        self.assertEqual(len(files), 1)
        self.assertEqual(read_json(files[0])["status"], "cancelled")
        self.assertEqual(read_json(files[0])["accepted"], 0)
        # A subsequent run proves that interruption released the OS lease.
        self.assertEqual(generate(self.config, 1, dry_run=True)["status"], "dry_run")

    def test_dry_run_never_validates(self) -> None:
        with patch("taskforge.pipeline.validate", side_effect=AssertionError("no execution")):
            result = generate(self.config, 1, dry_run=True)
        self.assertEqual(result["status"], "dry_run")
        self.assertEqual(result["attempts"], [])

    def test_analysis_cache(self) -> None:
        self.assertFalse(index_repository(self.config)["cache_hit"])
        self.assertTrue(index_repository(self.config)["cache_hit"])

    def test_resume_uses_artifacts_without_provider(self) -> None:
        result = generate(self.config, 1)
        run_file = Path(self.config.output) / "runs" / result["run_id"] / "run.json"
        with patch("taskforge.pipeline.provider_for", side_effect=AssertionError("no generation")):
            resumed = resume(self.config, run_file)
        self.assertEqual(resumed["provider_calls"], 0)
        self.assertEqual(resumed["accepted"], 0)

    def test_resume_rejects_changed_configuration(self) -> None:
        run_file = self.path / "run.json"
        write_json(run_file, {"baseline": self.sha, "config_hash": "different"})
        with self.assertRaises(ContractError):
            resume(self.config, run_file)

    def test_manual_fixture_is_explicitly_manual(self) -> None:
        create_fixture(self.path / "fixture")
        self.assertIn("manual_fixture = true", (self.path / "fixture/task.toml").read_text())

    def test_fixture_does_not_overwrite(self) -> None:
        create_fixture(self.path / "fixture")
        with self.assertRaises(ContractError):
            create_fixture(self.path / "fixture")

    def test_cli_analysis_json(self) -> None:
        out = io.StringIO()
        with redirect_stdout(out):
            code = main(
                [
                    "analyze",
                    "--repo",
                    str(self.repo_path),
                    "--baseline",
                    self.sha,
                    "--output",
                    str(self.path / "evidence"),
                    "--json",
                ]
            )
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out.getvalue())["baseline"], self.sha)

    def test_cli_missing_baseline_is_clear_error(self) -> None:
        config_path = self.path / "missing-baseline.toml"
        config_path.write_text('baseline=""\n', encoding="utf-8")
        out = io.StringIO()
        with redirect_stderr(out):
            code = main(["analyze", "--config", str(config_path), "--json"])
        self.assertEqual(code, 2)
        self.assertIn("baseline", json.loads(out.getvalue())["error"])

    def test_cli_discovery_generation_revalidation_and_resume_keep_mock_unaccepted(self) -> None:
        def invoke(arguments):
            output = io.StringIO()
            with (
                patch("taskforge.cli.load_config", return_value=self.config),
                redirect_stdout(output),
            ):
                code = main([*arguments, "--json"])
            return code, json.loads(output.getvalue())

        code, discovered = invoke(["discover", "--count", "1"])
        self.assertEqual(code, 0)
        self.assertTrue(discovered["mock"])
        self.assertTrue(discovered["candidates"])
        self.assertTrue((Path(self.config.output) / "discovery_usage.json").is_file())

        code, generated = invoke(
            ["generate", "--count", "1", "--max-retries", str(self.config.policy.max_repairs)]
        )
        self.assertEqual(code, 2)
        self.assertEqual(generated["accepted"], 0)
        run_dir = Path(self.config.output) / "runs" / generated["run_id"]
        bundle_path = next(run_dir.glob("*/bundle.json"))
        code, validated = invoke(["validate", str(bundle_path)])
        self.assertEqual(code, 2)
        self.assertTrue(validated["mock"])
        gates = {gate["name"]: gate["status"] for gate in validated["gates"]}
        self.assertEqual(gates["G02"], "fail")
        self.assertEqual(gates["G12"], "not_run")

        code, resumed = invoke(["resume", str(run_dir / "run.json")])
        self.assertEqual(code, 2)
        self.assertEqual(resumed["accepted"], 0)
        self.assertEqual(resumed["provider_calls"], 0)
        code, report = invoke(["report", "--output", str(self.path / "report.html")])
        self.assertEqual(code, 0)
        self.assertEqual(report["accepted"], 0)
        self.assertTrue(Path(report["path"]).is_file())

    def test_cli_discovery_failure_still_records_usage(self) -> None:
        errors = io.StringIO()
        provider = MockProvider()
        with (
            patch("taskforge.cli.load_config", return_value=self.config),
            patch("taskforge.cli.provider_for", return_value=provider),
            patch("taskforge.cli.discover", side_effect=ContractError("synthetic failure")),
            redirect_stderr(errors),
        ):
            self.assertEqual(main(["discover", "--count", "1", "--json"]), 2)
        self.assertTrue((Path(self.config.output) / "discovery_usage.json").is_file())
        self.assertIn("synthetic failure", json.loads(errors.getvalue())["error"])

    def test_doctor_rejects_empty_docker_success_and_wrong_harbor_version(self) -> None:
        from taskforge.cli import doctor

        for docker_version, harbor_version, ready in (
            ("29.6.1", "0.25.0", True),
            ("", "0.25.0", False),
            ("ERROR: server unavailable", "0.25.0", False),
            ("29.6.1", "0.24.0", False),
        ):

            def command(argv, **kwargs):
                output = {"docker": docker_version, "harbor": harbor_version}.get(
                    argv[0], "available"
                )
                return Execution(argv, 0, output, "", 0)

            with (
                self.subTest(docker=docker_version, harbor=harbor_version),
                patch("taskforge.cli.run", side_effect=command),
                patch("taskforge.sandbox.DockerSandbox.preflight", return_value=self.config.image),
            ):
                self.assertEqual(doctor(self.config)["ready"], ready)

    def test_doctor_missing_image_and_offline_model_are_not_ready(self) -> None:
        from taskforge.cli import doctor

        config = dataclasses.replace(self.config, provider="ollama")
        with (
            patch("taskforge.ollama.OllamaClient.status", return_value={"ready": False}),
            patch("taskforge.cli.run", return_value=Execution([], 1, "", "unavailable", 0)),
            patch("taskforge.sandbox.DockerSandbox.preflight", side_effect=OSError("unavailable")),
        ):
            result = doctor(config)
        self.assertFalse(result["ready"])
        self.assertFalse(result["checks"]["provider"]["ok"])
        self.assertFalse(result["checks"]["image"]["ok"])

    def test_cli_fixture_output_does_not_claim_evaluation(self) -> None:
        output = io.StringIO()
        with patch("taskforge.cli.load_config", return_value=self.config), redirect_stdout(output):
            code = main(["fixture", "--output", str(self.path / "manual-fixture"), "--json"])
        self.assertEqual(code, 0)
        self.assertTrue(json.loads(output.getvalue())["manual"])
        self.assertFalse(json.loads(output.getvalue())["evaluated"])


class PureTests(unittest.TestCase):
    def test_junit_assertion_failure_counts_as_absent(self) -> None:
        result = parse_junit(
            execution(1),
            '<testsuite><testcase name="test_a"><failure message="assert False" /></testcase></testsuite>',
        )
        self.assertTrue(result.absent)

    def test_junit_import_error_is_not_absent(self) -> None:
        result = parse_junit(
            execution(1),
            '<testsuite><testcase name="test_a"><failure message="ImportError: missing" /></testcase></testsuite>',
        )
        self.assertFalse(result.absent)

    def test_junit_empty_report_never_passes(self) -> None:
        self.assertFalse(parse_junit(execution(), "<testsuite />").passed)

    def test_junit_missing_report_is_infrastructure_error(self) -> None:
        result = parse_junit(execution(1), "")
        self.assertFalse(result.absent)
        self.assertIsNotNone(result.execution.error)

    def test_junit_skips_never_pass(self) -> None:
        result = parse_junit(execution(), "<testsuite><testcase><skipped /></testcase></testsuite>")
        self.assertFalse(result.passed)

    def test_junit_timeout_never_proves_absence(self) -> None:
        result = absent_outcome()
        result.execution.timed_out = True
        self.assertFalse(result.absent)

    def test_docker_command_restrictions(self) -> None:
        config = Config(image="sha256:" + "1" * 64)
        command = DockerSandbox(config).command(
            Path("repo"), Path("verify"), Path("output"), "tf-test", "/verifier/test_feature.py"
        )
        for flag in (
            "--network=none",
            "--cap-drop=ALL",
            "--read-only",
            "--user=65534:65534",
            "--security-opt=no-new-privileges",
            "--pids-limit=128",
        ):
            self.assertIn(flag, command)
        self.assertNotIn("TASKFORGE_API_KEY", " ".join(command))
        self.assertNotIn("docker.sock", " ".join(command))

    def test_secret_redaction(self) -> None:
        text = redact("Bearer secret-token sk-abcdefghijklmnop my-password", ("my-password",))
        self.assertNotIn("secret-token", text)
        self.assertNotIn("abcdefghijklmnop", text)
        self.assertNotIn("my-password", text)

    def test_subprocess_timeout(self) -> None:
        result = run([sys.executable, "-c", "import time; time.sleep(10)"], timeout=1)
        self.assertTrue(result.timed_out)

    def test_subprocess_missing_executable(self) -> None:
        self.assertIsNotNone(run(["taskforge-nonexistent-command"]).error)

    def test_secret_not_passed_to_commands(self) -> None:
        with patch.dict(os.environ, {"TASKFORGE_API_KEY": "not-for-child"}):
            result = run([sys.executable, "-c", "import os; print(os.getenv('TASKFORGE_API_KEY'))"])
        self.assertEqual(result.stdout.strip(), "None")

    def test_harbor_accepts_clean_expected_reward(self) -> None:
        trial = {
            "finished_at": "2026-12-02T00:00:00Z",
            "agent_info": {"name": "nop"},
            "verifier_result": {"rewards": {"reward": 0.0}},
        }
        self.assertEqual(parse_trial(trial, "nop", 0.0), 0.0)

    def test_harbor_rejects_infrastructure_error_even_with_zero_reward(self) -> None:
        trial = {
            "finished_at": "2026-12-02",
            "agent_info": {"name": "nop"},
            "exception_info": {"exception_type": "TimeoutError"},
            "verifier_result": {"rewards": {"reward": 0.0}},
        }
        with self.assertRaises(ContractError):
            parse_trial(trial, "nop", 0.0)

    def test_harbor_rejects_wrong_agent_or_boolean_reward(self) -> None:
        for agent, reward in (("oracle", 0.0), ("nop", False), ("nop", float("nan"))):
            trial = {
                "finished_at": "date",
                "agent_info": {"name": agent},
                "verifier_result": {"rewards": {"reward": reward}},
            }
            with self.subTest(agent=agent, reward=reward), self.assertRaises(ContractError):
                parse_trial(trial, "nop", 0.0)

    def test_http_provider_requires_tls(self) -> None:
        with patch.dict(
            os.environ, {"TASKFORGE_API_KEY": "secret", "TASKFORGE_API_URL": "http://example.com"}
        ):
            with self.assertRaises(ContractError):
                HTTPProvider("some-model", Policy())

    def test_http_redirects_are_rejected(self) -> None:
        with self.assertRaises(ContractError):
            NoRedirect().redirect_request(None, None, 302, "Found", {}, "https://elsewhere.test")

    def test_http_provider_request_budget(self) -> None:
        with patch.dict(
            os.environ,
            {
                "TASKFORGE_API_KEY": "secret",
                "TASKFORGE_API_URL": "https://example.com/v1/chat/completions",
            },
        ):
            provider = HTTPProvider("some-model", Policy(max_requests=1))
        provider.calls = 1
        with self.assertRaises(ContractError):
            provider.complete("tests", {})


if __name__ == "__main__":
    unittest.main()
