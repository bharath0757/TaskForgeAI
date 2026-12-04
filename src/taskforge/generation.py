"""Stage isolation: tests and reference implementation never see each other."""

from __future__ import annotations

import difflib
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from taskforge.control import stage as execution_stage
from taskforge.models import (
    Bundle,
    Candidate,
    ContractError,
    FeatureTests,
    Mutant,
    Patch,
    Review,
    Specification,
    jsonable,
    parse,
)
from taskforge.providers import Provider, contract_hint
from taskforge.repository import Repository, relevant_context
from taskforge.security import contained, inspect_tests_spec, patch_paths

_HUNK_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$")
_EXCERPT_MARKER = "# [TaskForge: source excerpt"


def normalize_diff(diff: str, baseline_files: dict[str, str] | None = None) -> str:
    """Deterministically normalize git unified-diff formatting and hunk line counts."""
    baseline = baseline_files or {}
    text = diff.replace("\r\n", "\n").replace("\r", "\n").strip("\n")
    lines = text.splitlines()
    if len(lines) >= 2 and lines[0].startswith("```") and lines[-1].strip() == "```":
        lines = lines[1:-1]
    out: list[str] = []
    idx = 0
    current_path: str | None = None
    cumulative_delta = 0

    def clean_header_path(raw_path: str, prefix: str) -> str:
        path = raw_path.split("\t", 1)[0].strip()
        if path.startswith(prefix):
            return path
        if "/" in path and not path.startswith(("a/", "b/")):
            return prefix + path
        return path

    while idx < len(lines):
        line = lines[idx]
        if line.startswith("diff --git "):
            current_path = None
            cumulative_delta = 0
            match = re.fullmatch(r"diff --git a/([\w./-]+) b/([\w./-]+)", line.strip())
            if match:
                current_path = match[1]
            out.append(line.strip())
            idx += 1
            continue
        if line.startswith("--- "):
            cleaned = clean_header_path(line[4:], "a/")
            if current_path is None and cleaned.startswith("a/"):
                current_path = cleaned[2:]
                if not out or not out[-1].startswith("diff --git "):
                    out.append(f"diff --git a/{current_path} b/{current_path}")
            out.append("--- " + cleaned)
            idx += 1
            continue
        if line.startswith("+++ "):
            cleaned = clean_header_path(line[4:], "b/")
            out.append("+++ " + cleaned)
            idx += 1
            continue
        hunk_match = _HUNK_RE.match(line)
        if hunk_match:
            old_start = int(hunk_match[1])
            suffix = hunk_match[5]
            idx += 1
            raw_body: list[str] = []
            while idx < len(lines):
                nxt = lines[idx]
                if nxt.startswith("diff --git ") or nxt.startswith("--- ") or _HUNK_RE.match(nxt):
                    break
                raw_body.append(nxt)
                idx += 1
            while raw_body and raw_body[-1] == "" and idx == len(lines):
                raw_body.pop()
            base_text = baseline.get(current_path, "") if current_path else ""
            base_lines = base_text.splitlines() if current_path in baseline else None
            body: list[str] = []
            for item in raw_body:
                if item == "":
                    body.append(" ")
                    continue
                if (
                    item.startswith((" ", "-", "+"))
                    and _EXCERPT_MARKER in item[1:]
                    and (base_lines is None or item[1:] not in base_text)
                ):
                    continue
                if item.startswith((" ", "-", "+", "\\")):
                    body.append(item)
                    continue
                # Preserve unrecognized lines only if non-empty so git apply fails honestly.
                body.append(item)
            old_lines = [ln[1:] for ln in body if ln.startswith((" ", "-"))]
            new_lines = [ln[1:] for ln in body if ln.startswith((" ", "+"))]
            old_count = len(old_lines)
            new_count = len(new_lines)
            if base_lines is not None and old_lines:
                pos = max(0, old_start - 1)
                if base_lines[pos : pos + old_count] != old_lines:
                    matches = [
                        i
                        for i in range(len(base_lines) - old_count + 1)
                        if base_lines[i : i + old_count] == old_lines
                    ]
                    if len(matches) == 1:
                        old_start = matches[0] + 1
            new_start = 0 if new_count == 0 else max(1, old_start + cumulative_delta)
            cumulative_delta += new_count - old_count
            out.append(f"@@ -{old_start},{old_count} +{new_start},{new_count} @@{suffix}")
            out.extend(body)
            continue
        out.append(line)
        idx += 1
    if not out:
        return ""
    return "\n".join(out) + "\n"


def _verify_diff_against_baseline(
    diff: str, repository: Repository, source_dir: str, baseline_cache: dict[str, str]
) -> str:
    """Normalize and verify a source diff applies cleanly against baseline files only."""
    from taskforge.validation import apply_patch

    def try_apply(candidate_diff: str) -> bool:
        files = patch_paths(candidate_diff, source_dir)
        for filename in files:
            if filename not in baseline_cache:
                try:
                    baseline_cache[filename] = repository.read(filename)
                except ContractError:
                    pass
        with tempfile.TemporaryDirectory(prefix="taskforge-diffcheck-") as temp:
            root = Path(temp)
            for filename in files:
                target = contained(root, filename)
                target.parent.mkdir(parents=True, exist_ok=True)
                content = baseline_cache.get(filename)
                if content is None:
                    content = repository.read(filename)
                target.write_bytes(content.encode("utf-8"))
            apply_patch(root, candidate_diff, source_dir)
        return True

    try:
        try_apply(diff)
        return diff
    except ContractError:
        pass
    normalized = normalize_diff(diff, baseline_cache)
    files = patch_paths(normalized, source_dir)
    for filename in files:
        if filename not in baseline_cache:
            try:
                baseline_cache[filename] = repository.read(filename)
            except ContractError:
                pass
    normalized = normalize_diff(normalized, baseline_cache)
    try_apply(normalized)
    return normalized


def _unwrap_stateless_test_classes(source: str) -> str:
    """Flatten simple stateless `class Test...:` wrappers into module-level `def test_*` functions."""
    import ast
    import textwrap

    try:
        tree = ast.parse(source)
    except SyntaxError:
        return source
    if any(isinstance(n, ast.FunctionDef) and n.name.startswith("test_") for n in tree.body):
        return source
    classes = [
        n
        for n in tree.body
        if isinstance(n, ast.ClassDef)
        and not n.bases
        and not n.keywords
        and not n.decorator_list
        and any(isinstance(m, ast.FunctionDef) and m.name.startswith("test_") for m in n.body)
        and all(
            isinstance(m, ast.FunctionDef) and m.name.startswith("test_") and not m.decorator_list
            for m in n.body
        )
    ]
    if not classes:
        return source
    lines = source.splitlines(keepends=True)
    rebuilt: list[str] = []
    class_spans = {c.lineno: c for c in classes if c.end_lineno is not None}
    idx = 0
    while idx < len(lines):
        lineno = idx + 1
        node = class_spans.get(lineno)
        if node is None or node.end_lineno is None:
            rebuilt.append(lines[idx])
            idx += 1
            continue
        for method in node.body:
            if not isinstance(method, ast.FunctionDef) or method.end_lineno is None:
                return source
            first_arg = method.args.args[0].arg if method.args.args else None
            if first_arg == "self":
                # Abort unwrapping if `self` is actually referenced in the body.
                for inner in ast.walk(method):
                    if isinstance(inner, ast.Name) and inner.id == "self":
                        return source
            block = textwrap.dedent("".join(lines[method.lineno - 1 : method.end_lineno]))
            if first_arg == "self":
                block = re.sub(
                    rf"^(\s*def\s+{re.escape(method.name)}\s*\()\s*self\s*,?\s*",
                    r"\1",
                    block,
                    count=1,
                )
            rebuilt.append(block.rstrip("\n") + "\n\n")
        idx = node.end_lineno
    return "".join(rebuilt)


def discover(
    provider: Provider, index: dict[str, Any], budget: int
) -> tuple[list[Candidate], list[dict[str, Any]]]:
    response = provider.complete(
        "discovery",
        {
            "index": index,
            "budget": budget,
            "response": {"candidates": [contract_hint(Candidate)]},
            "strategy": (
                "Propose up to budget diverse NEW backward-compatible feature enhancements or edge-case additions "
                "across compact public modules (such as formatting, termui, utils, types, exceptions, decorators, parser) "
                "when appropriate. current_behavior must describe what the baseline currently does or lacks; "
                "proposed_behavior must describe the NEW behavior to implement (never copy current_behavior, never just echo a signature, "
                "and never propose writing tests for existing behavior). Evidence must contain only exact file paths from "
                "index.files or symbol.file, with no line numbers, symbols, prose or Markdown."
            ),
        },
    )
    if set(response) != {"candidates"} or not isinstance(response["candidates"], list):
        raise ContractError("Discovery response must contain a candidates list")
    selected: list[Candidate] = []
    rejected: list[dict[str, Any]] = []
    for raw in response["candidates"][:budget]:
        try:
            candidate = parse(Candidate, raw)
            if any(f not in index["files"] for f in candidate.evidence):
                raise ContractError("Candidate evidence references nonexistent files")
            if (
                candidate.current_behavior.strip().lower()
                == candidate.proposed_behavior.strip().lower()
            ):
                raise ContractError("Proposed behavior matches current behavior")
            text = candidate.proposed_behavior.lower()
            if any(
                difflib.SequenceMatcher(None, text, c.proposed_behavior.lower()).ratio() > 0.88
                for c in selected
            ):
                raise ContractError("Near-duplicate candidate")
            selected.append(candidate)
        except ContractError as exc:
            # Private run artifact; public APIs expose only the generic rejection reason.
            rejected.append({"reason": str(exc), "candidate": raw})
    return sorted(selected, key=lambda c: (-c.score, c.id)), rejected


def generate_bundle(
    provider: Provider,
    repository: Repository,
    index: dict[str, Any],
    candidate: Candidate,
    source_dir: str,
    mutant_count: int = 3,
) -> Bundle:
    if not 3 <= mutant_count <= 5:
        raise ContractError("Mutant count must be 3..5")

    def complete(name: str, payload: dict[str, Any]) -> dict[str, Any]:
        with execution_stage(name):
            return provider.complete(name, payload)

    context = relevant_context(repository, candidate.evidence, index)
    # Include package public exports and one existing test convention, never a generated artifact.
    init = source_dir + "/__init__.py"
    if init in index["files"] and init not in context["files"]:
        context["files"][init] = repository.read(init)
    test_examples = [
        name for name in index["tests"] if Path(name).name.startswith("test_")
    ] or index["tests"]
    if test_examples:
        context["example_test"] = repository.read(test_examples[0])[:8000]
    baseline_cache: dict[str, str] = {
        name: str(src) for name, src in context.get("files", {}).items()
    }
    for name in list(baseline_cache):
        try:
            baseline_cache[name] = repository.read(name)
        except ContractError:
            pass
    spec = parse(
        Specification,
        complete(
            "specification",
            {
                "candidate": jsonable(candidate),
                "context": context,
                "response": contract_hint(Specification),
                "criterion_schema": {"id": "AC-1", "behavior": "observable requirement"},
                "guideline": "Specify backward-compatible observable behavior using public Click APIs so tests fail with AssertionError on baseline without breaking existing signatures.",
            },
        ),
    )
    common = {"specification": jsonable(spec), "context": context}

    # Fresh payloads, no shared chat transcript. Never append test output to patch requests.
    def request_tests() -> FeatureTests:
        hint = ""
        for local_try in range(2):
            tests_payload: dict[str, Any] = {
                **common,
                "response": {
                    "source": (
                        "complete Python pytest file source code string containing imports and "
                        "module-level def test_* functions (NOT a file path)"
                    ),
                    "traceability": {"<AC-id>": ["<test_function_name>"]},
                },
                "traceability_format": {"AC-1": ["test_behavior"]},
                "rules": (
                    "Import ONLY from: click, pytest, pathlib, io, re, json, textwrap, typing. "
                    "Do NOT use dunder attributes (.__*), open(), eval(), exec(), os, sys, or pytest.skip/xfail. "
                    "Write ONLY module-level def test_<name>(...): functions (NEVER wrap tests in a class Test*:). "
                    "Every def test_* function MUST contain at least one explicit Python `assert` statement (never `pytest.raises` or `pytest.fail` alone without `assert`). "
                    "Every key in traceability must be an exact criterion id from specification.criteria, "
                    "and EVERY def test_* function in source must appear in traceability."
                ),
            }
            if hint:
                tests_payload["repair_hint"] = hint
            parsed_tests = parse(FeatureTests, complete("tests", tests_payload))
            if not provider.mock:
                parsed_tests = FeatureTests(
                    _unwrap_stateless_test_classes(parsed_tests.source),
                    parsed_tests.traceability,
                )
            try:
                inspect_tests_spec(spec, parsed_tests)
                return parsed_tests
            except ContractError as exc:
                if provider.mock or local_try == 1:
                    raise
                hint = str(exc)
        raise ContractError("Feature tests failed validation")

    def request_patch() -> Patch:
        hint = ""
        for local_try in range(2):
            patch_payload: dict[str, Any] = {
                **common,
                "allowed_source_directory": source_dir,
                "response": {
                    "diff": "complete git unified diff string against exact baseline files in context.files",
                    "rationale": "concise summary of the implementation change",
                },
                "rules": (
                    "Return a standard git unified diff against the exact baseline files in context.files "
                    "(diff --git a/<path> b/<path>, --- a/<path>, +++ b/<path>, @@ -L,N +L,M @@). "
                    "Only modify .py files under allowed_source_directory. Never include '# [TaskForge: ...]' excerpt comments."
                ),
            }
            if hint:
                patch_payload["repair_hint"] = hint
            parsed_patch = parse(Patch, complete("patch", patch_payload))
            try:
                checked_diff = _verify_diff_against_baseline(
                    parsed_patch.diff, repository, source_dir, dict(baseline_cache)
                )
                return Patch(checked_diff, parsed_patch.rationale)
            except ContractError as exc:
                if provider.mock or local_try == 1:
                    raise
                hint = str(exc)
        raise ContractError("Patch failed baseline applicability")

    settings = getattr(provider, "settings", None)
    if getattr(settings, "concurrency", 1) > 1:
        # Only these independent stages overlap. Neither receives the other's output.
        with ThreadPoolExecutor(max_workers=2) as workers:
            from contextvars import copy_context

            tests_job = workers.submit(copy_context().run, request_tests)
            patch_job = workers.submit(copy_context().run, request_patch)
            tests, patch = tests_job.result(), patch_job.result()
    else:
        tests, patch = request_tests(), request_patch()
    mutant_hint = ""
    mutants: list[Mutant] = []
    for local_try in range(2):
        mutant_payload: dict[str, Any] = {
            **common,
            "reference_patch": jsonable(patch),
            "allowed_source_directory": source_dir,
            "response": {
                "mutants": [
                    {
                        "name": "short_defect_identifier",
                        "diff": "complete git unified diff string against exact original baseline files",
                        "defect": "concise description of the injected defect",
                        "criterion": "<AC-id>",
                    }
                ]
            },
            "count": mutant_count,
            "instruction": "Generate distinct plausible defects, each as a complete git unified diff AGAINST THE ORIGINAL BASELINE. Do not introduce syntax or import errors, and never duplicate reference_patch.",
        }
        if mutant_hint:
            mutant_payload["repair_hint"] = mutant_hint
        mutant_response = complete("mutants", mutant_payload)
        if set(mutant_response) != {"mutants"} or not isinstance(mutant_response["mutants"], list):
            raise ContractError("Mutant response must contain a mutants list")
        raw_mutants = [parse(Mutant, raw) for raw in mutant_response["mutants"]]
        try:
            checked_mutants: list[Mutant] = []
            for m in raw_mutants:
                checked_diff = _verify_diff_against_baseline(
                    m.diff, repository, source_dir, dict(baseline_cache)
                )
                if checked_diff == patch.diff:
                    raise ContractError("Mutant diff must differ from reference_patch")
                checked_mutants.append(Mutant(m.name, checked_diff, m.defect, m.criterion))
            mutants = checked_mutants
            break
        except ContractError as exc:
            if provider.mock or local_try == 1:
                raise
            mutant_hint = str(exc)
    review = parse(
        Review,
        complete(
            "review",
            {
                **common,
                "tests": jsonable(tests),
                "patch": jsonable(patch),
                "response": contract_hint(Review),
                "instruction": "Review novelty against baseline, behavior-test alignment, and solution leakage. Reject uncertain or unsupported claims.",
            },
        ),
    )
    return Bundle(
        candidate,
        spec,
        tests,
        patch,
        mutants,
        review,
        repository.baseline,
        provider.name,
        provider.model,
        provider.mock,
    )
