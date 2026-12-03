"""Stage isolation: tests and reference implementation never see each other."""

from __future__ import annotations

import difflib
from concurrent.futures import ThreadPoolExecutor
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


def discover(
    provider: Provider, index: dict[str, Any], budget: int
) -> tuple[list[Candidate], list[dict[str, Any]]]:
    response = provider.complete(
        "discovery",
        {
            "index": index,
            "budget": budget,
            "response": {"candidates": [contract_hint(Candidate)]},
            "strategy": "Find testable behavioral gaps in documented public APIs. Return up to budget diverse candidates. Evidence must contain only exact file paths from index.files or symbol.file, with no line numbers, symbols, prose or Markdown. Do not return implemented features.",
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
    if index["tests"]:
        context["example_test"] = repository.read(index["tests"][0])[:20000]
    spec = parse(
        Specification,
        complete(
            "specification",
            {
                "candidate": jsonable(candidate),
                "context": context,
                "response": contract_hint(Specification),
                "criterion_schema": {"id": "AC-1", "behavior": "observable requirement"},
            },
        ),
    )
    common = {"specification": jsonable(spec), "context": context}

    # Fresh payloads, no shared chat transcript. Never append test output to patch requests.
    def request_tests() -> FeatureTests:
        return parse(
            FeatureTests,
            complete(
                "tests",
                {
                    **common,
                    "response": contract_hint(FeatureTests),
                    "traceability_format": {"AC-1": ["test_behavior"]},
                },
            ),
        )

    def request_patch() -> Patch:
        return parse(
            Patch,
            complete(
                "patch",
                {
                    **common,
                    "allowed_source_directory": source_dir,
                    "response": contract_hint(Patch),
                },
            ),
        )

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
    mutant_response = complete(
        "mutants",
        {
            **common,
            "reference_patch": jsonable(patch),
            "allowed_source_directory": source_dir,
            "response": {"mutants": [contract_hint(Mutant)]},
            "count": mutant_count,
            "instruction": "Generate distinct plausible defects, each as a complete patch against baseline. Do not introduce syntax or import errors.",
        },
    )
    if set(mutant_response) != {"mutants"} or not isinstance(mutant_response["mutants"], list):
        raise ContractError("Mutant response must contain a mutants list")
    mutants = [parse(Mutant, raw) for raw in mutant_response["mutants"]]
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
