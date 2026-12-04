"""Fail-closed validation: every result is recorded, never inferred from missing evidence."""

from __future__ import annotations

import ast
import shutil
import tempfile
import time
from pathlib import Path

from taskforge.config import Config
from taskforge.control import checkpoint, event
from taskforge.evidence import write_json
from taskforge.execution import run
from taskforge.harbor import benchmark, package_digest, publish_accepted, stage_package
from taskforge.models import Bundle, ContractError, Status, Validation, digest
from taskforge.repository import Repository
from taskforge.sandbox import DockerSandbox, TestOutcome
from taskforge.security import contained, inspect_bundle, patch_paths


def same_collection(first: TestOutcome, second: TestOutcome) -> bool:
    """Require the same executed tests, including parametrized cases, across clean runs."""
    return first.tests == second.tests and (
        first.test_names is None
        or second.test_names is None
        or sorted(first.test_names) == sorted(second.test_names)
    )


def same_skips(baseline: TestOutcome, current: TestOutcome) -> bool:
    """Require any baseline platform/xfail skips in upstream regressions to stay identical."""
    if current.skipped != baseline.skipped:
        return False
    if baseline.skipped_names is None or current.skipped_names is None:
        return True
    return sorted(baseline.skipped_names) == sorted(current.skipped_names)


def complete_feature_collection(outcome: TestOutcome, bundle: Bundle) -> bool:
    if outcome.test_names is None:  # Trusted sandbox injection used only by offline unit tests.
        return True
    required = {name for names in bundle.tests.traceability.values() for name in names}
    executed = {name.rsplit("::", 1)[-1].split("[", 1)[0] for name in outcome.test_names}
    return executed == required


def apply_patch(root: Path, diff: str, source_dir: str) -> None:
    files = patch_paths(diff, source_dir)
    before = {}
    for filename in files:
        before[filename] = contained(root, filename).read_bytes()
    # Prevent an ancestor Git repository from silently excluding snapshot paths.
    initialized = run(["git", "init", "--template=", "-q", str(root)])
    if initialized.exit_code != 0 or initialized.error or initialized.timed_out:
        raise ContractError("Cannot initialize isolated patch workspace")
    with tempfile.TemporaryDirectory(prefix="taskforge-patch-") as temp:
        patch = Path(temp) / "change.patch"
        patch.write_text(diff, encoding="utf-8", newline="\n")
        for args in (["--check"], []):
            result = run(
                [
                    "git",
                    "-c",
                    "core.hooksPath=/dev/null",
                    "apply",
                    "--no-index",
                    *args,
                    "--whitespace=error",
                    str(patch),
                ],
                cwd=root,
            )
            if result.exit_code != 0 or result.error or result.timed_out:
                # Git stderr can quote hidden patch/source hunks; public gate reasons must not leak them.
                detail = (
                    "command unavailable"
                    if result.error
                    else "timed out"
                    if result.timed_out
                    else f"exit {result.exit_code}"
                )
                raise ContractError("Patch does not apply cleanly (" + detail + ")")
    for filename in files:
        if contained(root, filename).read_bytes() == before[filename]:
            raise ContractError(f"Patch did not change declared file: {filename}")
        try:
            ast.parse(contained(root, filename).read_text(encoding="utf-8"))
        except SyntaxError as exc:
            raise ContractError(
                f"Patched source has invalid syntax: {filename}: {exc.msg}"
            ) from exc


def validate(
    bundle: Bundle,
    config: Config,
    repository: Repository,
    output: Path,
    sandbox: DockerSandbox | None = None,
) -> Validation:
    output.mkdir(parents=True, exist_ok=True)
    report = Validation(bundle.candidate.id, digest(bundle), bundle.baseline, bundle.mock)
    sandbox = sandbox or DockerSandbox(config)
    times: dict[str, float] = {}

    def begin(name: str) -> str:
        checkpoint()
        times[name] = time.monotonic()
        event("stage.started", "validation." + name, "running")
        return name

    def save() -> None:
        write_json(output / "validation.json", report)

    def gate(
        name: str,
        good: bool,
        expected: str,
        actual: str,
        reason: str | None = None,
        status: Status | None = None,
    ) -> bool:
        report.set_gate(
            name,
            status or (Status.PASS if good else Status.FAIL),
            expected,
            actual,
            reason,
            duration=time.monotonic() - times.get(name, time.monotonic()),
        )
        save()
        event(
            "stage.finished",
            "validation." + name,
            "passed" if good else "blocked" if status is Status.ERROR else "rejected",
        )
        return good

    def test_gate(
        name: str,
        outcome: TestOutcome,
        absent: bool = False,
        *,
        is_regression: bool = False,
        regression_baseline: TestOutcome | None = None,
    ) -> bool:
        if absent:
            good = outcome.absent
        elif is_regression:
            good = outcome.regression_passed and (
                regression_baseline is None
                or (
                    same_collection(regression_baseline, outcome)
                    and same_skips(regression_baseline, outcome)
                )
            )
        else:
            good = outcome.passed
        if name in ("G04", "G06") and not complete_feature_collection(outcome, bundle):
            good = False
            outcome.execution.error = (
                "Collected feature tests do not match requirements traceability"
            )
        log = name + ".json"
        write_json(output / log, outcome)
        infra = (
            outcome.execution.error
            or outcome.execution.timed_out
            or outcome.execution.exit_code not in (0, 1)
        )
        status = Status.PASS if good else Status.ERROR if infra else Status.FAIL
        report.set_gate(
            name,
            status,
            "behavioral failure" if absent else "all tests pass",
            f"tests={outcome.tests}, failures={outcome.failures}, errors={outcome.errors}, skipped={outcome.skipped}",
            None if good else (outcome.execution.error or "Unexpected test outcome"),
            outcome.execution.duration,
            outcome.execution.exit_code,
            [log],
        )
        save()
        event(
            "stage.finished",
            "validation." + name,
            "passed" if good else "blocked" if status is Status.ERROR else "rejected",
        )
        return good

    active = "G01"
    save()
    try:
        active = begin("G01")
        if bundle.baseline != config.baseline or bundle.baseline != repository.baseline:
            raise ContractError("Bundle, configuration and repository baselines differ")
        inspect_bundle(
            bundle, config.source_dir, config.policy.min_mutants, config.policy.max_mutants
        )
        gate("G01", True, "valid typed artifacts", "schema and patch policies satisfied")
        active = begin("G02")
        if not gate(
            "G02",
            bundle.review.approved and not bundle.mock,
            "reviewed novel live task",
            bundle.review.novelty_reason,
            "; ".join(bundle.review.concerns) or None,
        ):
            return report
        active = begin("G09")
        gate("G09", True, "all requirements mapped to asserting tests", "traceability checked")
        active = begin("G10")
        gate("G10", True, "security and leakage review", bundle.review.leakage_reason)
        active = begin("G03")
        report.image_id = sandbox.preflight()
        with tempfile.TemporaryDirectory(prefix="taskforge-validate-") as temp:
            workspace = Path(temp)
            baseline = workspace / "baseline"
            repository.snapshot(baseline)
            verifier = workspace / "verifier"
            verifier.mkdir()
            (verifier / "test_feature.py").write_text(
                bundle.tests.source, encoding="utf-8", newline="\n"
            )
            baseline_regression = sandbox.tests(baseline, verifier, feature=False)
            if not test_gate("G03", baseline_regression, is_regression=True):
                return report
            active = begin("G04")
            before = sandbox.tests(baseline, verifier)
            if not test_gate("G04", before, absent=True):
                return report
            # Every criterion must have at least one failing test before implementation.
            for criterion, tests in bundle.tests.traceability.items():
                if not any(
                    any(n == t or n.startswith(t + "[") for n in before.failed_names) for t in tests
                ):
                    gate(
                        "G04",
                        False,
                        "each new criterion fails before",
                        criterion,
                        "No behavioral failure for this acceptance criterion",
                    )
                    return report
            active = begin("G05")
            patched = workspace / "patched"
            shutil.copytree(baseline, patched)
            apply_patch(patched, bundle.patch.diff, config.source_dir)
            gate(
                "G05",
                True,
                "patch applies without changing trusted tests",
                "applicable valid Python patch",
            )
            active = begin("G06")
            after = sandbox.tests(patched, verifier)
            if not same_collection(before, after):
                after.execution.error = "Feature test collection changed after applying the patch"
            if not test_gate("G06", after):
                return report
            active = begin("G07")
            after_regression = sandbox.tests(patched, verifier, feature=False)
            if not same_collection(baseline_regression, after_regression):
                after_regression.execution.error = (
                    "Regression test collection changed after applying the patch"
                )
            elif not same_skips(baseline_regression, after_regression):
                after_regression.execution.error = (
                    "Regression skipped-test set changed after applying the patch"
                )
            if not test_gate(
                "G07",
                after_regression,
                is_regression=True,
                regression_baseline=baseline_regression,
            ):
                return report
            active = begin("G08")
            mutation_results = []
            for index, mutant in enumerate(bundle.mutants):
                mutant_root = workspace / f"mutant-{index}"
                shutil.copytree(baseline, mutant_root)
                apply_patch(mutant_root, mutant.diff, config.source_dir)
                regression = sandbox.tests(mutant_root, verifier, feature=False)
                outcome = sandbox.tests(mutant_root, verifier)
                if not same_collection(baseline_regression, regression):
                    regression.execution.error = "Mutant altered regression test collection"
                elif not same_skips(baseline_regression, regression):
                    regression.execution.error = "Mutant altered regression skipped-test set"
                if not same_collection(before, outcome) or not complete_feature_collection(
                    outcome, bundle
                ):
                    outcome.execution.error = "Mutant altered feature test collection"
                mutation_results.append(
                    {
                        "name": mutant.name,
                        "defect": mutant.defect,
                        "regression": regression,
                        "feature": outcome,
                    }
                )
                write_json(output / "mutations.json", mutation_results)
                # A mutant counts only with intact baseline regressions and a behavioral failure.
                regression_ok = (
                    regression.regression_passed
                    and same_collection(baseline_regression, regression)
                    and same_skips(baseline_regression, regression)
                )
                if regression_ok and (outcome.passed or outcome.absent):
                    report.mutation_total += 1
                if not regression_ok or not outcome.absent:
                    gate(
                        "G08",
                        False,
                        "all valid behavioral mutants detected",
                        mutant.name,
                        "Mutant survived or was not a valid executable behavioral defect",
                    )
                    return report
                names = bundle.tests.traceability[mutant.criterion]
                if not any(
                    any(n == t or n.startswith(t + "[") for n in outcome.failed_names)
                    for t in names
                ):
                    gate(
                        "G08",
                        False,
                        "declared mutant defect detected",
                        mutant.name,
                        "Failure does not cover the mutant's declared criterion",
                    )
                    return report
                report.mutation_killed += 1
            gate(
                "G08",
                True,
                "all selected valid mutants detected",
                f"{report.mutation_killed}/{report.mutation_total}",
            )
            active = begin("G11")
            for repeat in range(1, config.policy.repeats):
                fresh = workspace / f"repeat-{repeat}"
                repository.snapshot(fresh)
                repeated = [
                    sandbox.tests(fresh, verifier, feature=False),
                    sandbox.tests(fresh, verifier),
                ]
                apply_patch(fresh, bundle.patch.diff, config.source_dir)
                repeated += [
                    sandbox.tests(fresh, verifier),
                    sandbox.tests(fresh, verifier, feature=False),
                ]
                write_json(output / f"repeat-{repeat}.json", repeated)
                if not (
                    repeated[0].regression_passed
                    and repeated[1].absent
                    and repeated[2].passed
                    and repeated[3].regression_passed
                    and same_collection(baseline_regression, repeated[0])
                    and same_skips(baseline_regression, repeated[0])
                    and same_collection(before, repeated[1])
                    and same_collection(after, repeated[2])
                    and same_collection(baseline_regression, repeated[3])
                    and same_skips(baseline_regression, repeated[3])
                    and sorted(before.failed_names) == sorted(repeated[1].failed_names)
                ):
                    gate("G11", False, "repeatable clean executions", f"repeat {repeat} failed")
                    return report
            gate(
                "G11",
                True,
                "repeatable clean executions",
                f"{config.policy.repeats} clean repetitions",
            )
            active = begin("G12")
            staged = output / "staged-task"
            stage_package(
                bundle,
                config,
                repository,
                staged,
                expected_regression_skips=baseline_regression.skipped_names,
            )
            report.package_hash = package_digest(staged)
            results = benchmark(staged, output / "harbor")
            if package_digest(staged) != report.package_hash:
                raise ContractError("Task package changed during Harbor evaluation")
            report.oracle_reward = results["trials"]["oracle"]["reward"]
            report.nop_reward = results["trials"]["nop"]["reward"]
            gate(
                "G12",
                True,
                "Oracle=1.0 and NOP=0.0 without infrastructure errors",
                f"Oracle={report.oracle_reward}, NOP={report.nop_reward}",
            )
            publish_accepted(bundle, report, staged, output / "accepted-task")
    except (ContractError, OSError) as exc:
        gate(
            active,
            False,
            "gate completes successfully",
            "validation stopped",
            str(exc),
            status=Status.ERROR
            if isinstance(exc, OSError) or active in ("G03", "G12")
            else Status.FAIL,
        )
    finally:
        save()
    return report
