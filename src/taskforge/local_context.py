"""Stage schemas and bounded local-model prompts; immutable required artifacts are never trimmed."""

from __future__ import annotations

import ast
import copy
import dataclasses
import json
import re
from typing import Any, cast, get_args, get_origin, get_type_hints

from taskforge.models import (
    CANDIDATE_SCORE_FIELDS,
    Candidate,
    ContractError,
    Criterion,
    FeatureTests,
    Mutant,
    Patch,
    Review,
    Specification,
    jsonable,
    parse,
)

STAGES = {"specification": Specification, "tests": FeatureTests, "patch": Patch, "review": Review}


def schema_for(kind: Any) -> dict[str, Any]:
    if dataclasses.is_dataclass(kind):
        properties = {key: schema_for(value) for key, value in get_type_hints(kind).items()}
        if kind in (Candidate, Specification, Criterion, Review):
            for value in properties.values():
                if value.get("type") == "string":
                    value["minLength"] = 1
        if kind is Candidate:
            properties["evidence"]["minItems"] = 1
            properties["scores"] = {
                "type": "object",
                "properties": {
                    name: {"type": "number", "minimum": 0, "maximum": 1}
                    for name in CANDIDATE_SCORE_FIELDS
                },
                "required": list(CANDIDATE_SCORE_FIELDS),
                "additionalProperties": False,
            }
        elif kind is Specification:
            for name in ("scope", "non_goals", "criteria", "edge_cases"):
                properties[name]["minItems"] = 1
        elif kind is Criterion:
            properties["id"]["pattern"] = "^AC-[1-9][0-9]*$"
        return {
            "type": "object",
            "properties": properties,
            "required": list(properties),
            "additionalProperties": False,
        }
    origin, args = get_origin(kind), get_args(kind)
    if origin is list:
        return {"type": "array", "items": schema_for(args[0])}
    if origin is dict:
        return {"type": "object", "additionalProperties": schema_for(args[1])}
    return {"type": {str: "string", bool: "boolean", int: "integer", float: "number"}[kind]}


def stage_schema(stage: str) -> dict[str, Any]:
    if stage in STAGES:
        return schema_for(STAGES[stage])
    if stage in ("discovery", "mutants"):
        key, cls = ("candidates", Candidate) if stage == "discovery" else ("mutants", Mutant)
        return {
            "type": "object",
            "properties": {key: {"type": "array", "items": schema_for(cls)}},
            "required": [key],
            "additionalProperties": False,
        }
    raise ContractError("Unsupported Ollama generation stage")


def validate_stage(stage: str, response: Any) -> dict[str, Any]:
    if stage not in STAGES and stage not in ("discovery", "mutants"):
        raise ContractError("Unsupported Ollama generation stage")
    if not isinstance(response, dict):
        raise ContractError("Stage response must be a JSON object")
    if stage in STAGES:
        return cast(dict[str, Any], jsonable(parse(STAGES[stage], response)))
    key, cls = ("candidates", Candidate) if stage == "discovery" else ("mutants", Mutant)
    if set(response) != {key} or not isinstance(response[key], list):
        raise ContractError("Stage response has an invalid collection schema")
    return {key: [jsonable(parse(cls, value)) for value in response[key]]}


def estimated_tokens(value: Any) -> int:
    """UTF-8-byte upper bound for byte-based local tokenizers, plus a separate template reserve."""
    return len(json.dumps(value, ensure_ascii=False).encode("utf-8"))


def focused_source(source: str, limit: int, query: str, symbols: list[dict[str, Any]]) -> str:
    """Keep imports and relevant API spans, with line markers for omitted repository context."""
    if len(source) <= limit:
        return source
    lines = source.splitlines(keepends=True)
    words = {word.lower() for word in re.findall(r"[A-Za-z_][A-Za-z_0-9]{2,}", query)}
    choices: list[tuple[int, int, int]] = []
    try:
        tree = ast.parse(source)
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                score = 12 if node.name.lower() in words else 0
                # Class names establish relevant methods, but avoid retaining an entire huge class.
                if isinstance(node, ast.ClassDef):
                    for child in node.body:
                        if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                            choices.append(
                                (
                                    score + (10 if child.name.lower() in words else 0),
                                    child.lineno - 1,
                                    child.end_lineno or child.lineno,
                                )
                            )
                else:
                    snippet = "".join(
                        lines[node.lineno - 1 : min(node.lineno + 8, len(lines))]
                    ).lower()
                    score += sum(word in snippet for word in words)
                    choices.append((score, node.lineno - 1, node.end_lineno or node.lineno))
    except SyntaxError:
        pass
    for symbol in symbols:
        name = str(symbol.get("name", ""))
        line = symbol.get("line")
        if type(line) is int and line > 0:
            score = sum(10 for part in name.lower().split(".") if part in words)
            if score:
                choices.append((score + 20, max(0, line - 3), min(len(lines), line + 45)))
    kept: set[int] = set()
    # Module imports and exports usually live near the top; keep a small bounded prefix.
    for index in range(min(20, len(lines))):
        if sum(len(lines[i]) for i in kept) + len(lines[index]) > limit // 5:
            break
        kept.add(index)
    size = sum(len(lines[i]) for i in kept)
    for score, start, end in sorted(choices, key=lambda item: (-item[0], item[1])):
        if score <= 0 and kept:
            continue
        for index in range(start, min(end, len(lines))):
            if index in kept:
                continue
            if size + len(lines[index]) + 160 > limit:
                break
            kept.add(index)
            size += len(lines[index])
    if not kept:
        return source[: max(0, limit - 100)] + "\n# [TaskForge: source excerpt truncated]\n"
    output = []
    previous = -2
    for index in sorted(kept):
        if index != previous + 1:
            output.append(
                f"\n# [TaskForge: source excerpt at original line {index + 1}; surrounding context omitted]\n"
            )
        output.append(lines[index])
        previous = index
    return "".join(output)[:limit] + "\n# [TaskForge: source excerpt; not the complete file]\n"


def fit_context(
    stage: str,
    payload: dict[str, Any],
    system: str,
    schema: dict[str, Any],
    context_window: int,
    output_tokens: int,
) -> tuple[dict[str, Any], dict[str, Any]]:
    data = copy.deepcopy(jsonable(payload))
    budget = context_window - output_tokens - 1024
    if budget <= 0:
        raise ContractError("Context budget cannot reserve output tokens")
    fixed = {key: value for key, value in data.items() if key not in ("context", "index")}
    if estimated_tokens([system, schema, fixed]) > budget:
        raise ContractError(
            "Required specification or stage artifacts exceed the context budget; increase context or narrow the task"
        )
    before = estimated_tokens([system, schema, data])
    removals: list[str] = []
    if before > budget and isinstance(data.get("context"), dict):
        context = data["context"]
        for optional in ("example_test", "testing_conventions"):
            if optional in context:
                del context[optional]
                removals.append("context." + optional)
        if isinstance(context.get("public_api"), list):
            for symbol in context["public_api"]:
                if isinstance(symbol, dict):
                    symbol.pop("docstring", None)
            removals.append("context.public_api.docstrings")
        files = context.get("files")
        if isinstance(files, dict):
            originals = dict(files)
            query = json.dumps(
                {
                    key: value
                    for key, value in fixed.items()
                    if key in ("specification", "candidate", "instruction")
                }
            )
            api = context.get("public_api", [])
            for limit in (12000, 6000, 3000, 1200):
                if estimated_tokens([system, schema, data]) <= budget:
                    break
                for name, source in originals.items():
                    if isinstance(source, str) and len(source) > limit:
                        files[name] = focused_source(
                            source,
                            limit,
                            query,
                            [s for s in api if isinstance(s, dict) and s.get("file") == name],
                        )
                removals.append(f"context.files focused to {limit} character excerpts")
    if isinstance(data.get("index"), dict) and estimated_tokens([system, schema, data]) > budget:
        index = data["index"]
        for optional in ("documents", "tests", "files"):
            index.pop(optional, None)
        symbols = index.get("symbols", [])
        if isinstance(symbols, list):
            # Keep exact citation paths alongside every retained API. The complete
            # inventory may be too large, but invented or annotated paths are invalid.
            def citation_paths() -> list[str]:
                return sorted(
                    {
                        s["file"]
                        for s in symbols
                        if isinstance(s, dict) and isinstance(s.get("file"), str)
                    }
                )

            index["files"] = citation_paths()
            for symbol in symbols:
                if isinstance(symbol, dict):
                    symbol.pop("docstring", None)
            if estimated_tokens([system, schema, data]) > budget and len(symbols) > 1:
                from collections import Counter

                counts: Counter[str] = Counter(
                    str(s.get("file", "")) for s in symbols if isinstance(s, dict)
                )
                while len(symbols) > 1 and estimated_tokens([system, schema, data]) > budget:
                    # Drop from the over-represented module first so compact modules remain visible.
                    drop_index = max(
                        range(len(symbols)),
                        key=lambda i: (
                            counts[
                                str(symbols[i].get("file", ""))
                                if isinstance(symbols[i], dict)
                                else ""
                            ],
                            i,
                        ),
                    )
                    removed = symbols.pop(drop_index)
                    if isinstance(removed, dict):
                        counts[str(removed.get("file", ""))] -= 1
                    index["files"] = citation_paths()
        removals.append("index narrowed to fitting public API symbols")
    after = estimated_tokens([system, schema, data])
    if after > budget:
        raise ContractError(
            "Repository context cannot fit without dropping required artifacts; narrow the task"
        )
    return data, {
        "estimated_prompt_tokens": after,
        "original_estimated_prompt_tokens": before,
        "context_window": context_window,
        "reserved_output_tokens": output_tokens,
        "omissions": removals,
        "estimate_method": "utf8_byte_upper_bound_plus_1024_template_reserve",
    }
