"""Strict, JSON-serializable contracts with no runtime dependencies."""

from __future__ import annotations

import dataclasses
import hashlib
import json
import math
import re
import types
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, TypeVar, Union, get_args, get_origin, get_type_hints


class ContractError(ValueError):
    """An artifact violates a contract or policy."""


class Status(str, Enum):
    # Public validation status, not a credential.
    PASS = "pass"  # nosec B105
    FAIL = "fail"
    ERROR = "infrastructure_error"
    SKIPPED = "skipped"
    PENDING = "not_run"


T = TypeVar("T")
CANDIDATE_SCORE_FIELDS = ("testability", "usefulness", "feasibility", "compatibility", "diversity")


def parse(cls: type[T], value: Any) -> T:
    """Decode dataclasses recursively; reject unknown fields and type coercion."""
    return _decode(cls, value, cls.__name__)  # type: ignore[no-any-return]


def _decode(kind: Any, value: Any, path: str) -> Any:
    origin, args = get_origin(kind), get_args(kind)
    if origin in (Union, types.UnionType):
        for option in args:
            try:
                return _decode(option, value, path)
            except ContractError:
                continue
        raise ContractError(f"{path}: wrong union type")
    if origin is list:
        if type(value) is not list:
            raise ContractError(f"{path}: expected list")
        return [_decode(args[0], item, f"{path}[{i}]") for i, item in enumerate(value)]
    if origin is dict:
        if type(value) is not dict:
            raise ContractError(f"{path}: expected object")
        return {_decode(args[0], k, path): _decode(args[1], v, path) for k, v in value.items()}
    if isinstance(kind, type) and dataclasses.is_dataclass(kind):
        if not isinstance(value, dict):
            raise ContractError(f"{path}: expected object")
        fields = {f.name for f in dataclasses.fields(kind)}
        if set(value) - fields:
            raise ContractError(f"{path}: unknown fields {sorted(set(value) - fields)}")
        hints = get_type_hints(kind)
        try:
            return kind(**{k: _decode(hints[k], v, f"{path}.{k}") for k, v in value.items()})
        except TypeError as exc:
            raise ContractError(f"{path}: missing or invalid fields: {exc}") from exc
    if isinstance(kind, type) and issubclass(kind, Enum):
        try:
            return kind(value)
        except ValueError as exc:
            raise ContractError(f"{path}: invalid enum value") from exc
    if kind is float:
        try:
            if type(value) in (float, int) and math.isfinite(value):
                return float(value)
        except OverflowError:
            pass
        raise ContractError(f"{path}: expected a finite number")
    if type(value) is not kind:
        raise ContractError(f"{path}: expected {kind}, received {type(value).__name__}")
    return value


def jsonable(value: Any) -> Any:
    if dataclasses.is_dataclass(value):
        return {f.name: jsonable(getattr(value, f.name)) for f in dataclasses.fields(value)}
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, dict):
        return {k: jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [jsonable(v) for v in value]
    return value


def digest(value: Any) -> str:
    payload = json.dumps(jsonable(value), sort_keys=True, ensure_ascii=True, allow_nan=False)
    return hashlib.sha256(payload.encode()).hexdigest()


def nonempty(value: str, name: str) -> None:
    if not value.strip():
        raise ContractError(f"{name} must not be empty")


@dataclass(frozen=True)
class Criterion:
    id: str
    behavior: str

    def __post_init__(self) -> None:
        if not re.fullmatch(r"AC-[1-9][0-9]*", self.id):
            raise ContractError("Criterion ID must match AC-1, AC-2, ...")
        nonempty(self.behavior, "criterion behavior")


@dataclass(frozen=True)
class Candidate:
    title: str
    family: str
    current_behavior: str
    proposed_behavior: str
    evidence: list[str]
    scores: dict[str, float]
    rationale: str

    def __post_init__(self) -> None:
        for name in ("title", "family", "current_behavior", "proposed_behavior", "rationale"):
            nonempty(getattr(self, name), name)
        if not self.evidence:
            raise ContractError("Candidate needs repository evidence")
        expected = set(CANDIDATE_SCORE_FIELDS)
        if set(self.scores) != expected or any(not 0 <= v <= 1 for v in self.scores.values()):
            raise ContractError("Candidate scores must contain all five factors in [0, 1]")

    @property
    def id(self) -> str:
        return "tf-" + digest([self.family, self.proposed_behavior, sorted(self.evidence)])[:12]

    @property
    def score(self) -> float:
        weights = dict(
            testability=0.30, usefulness=0.25, feasibility=0.20, compatibility=0.15, diversity=0.10
        )
        return sum(self.scores[k] * weight for k, weight in weights.items())


@dataclass(frozen=True)
class Specification:
    title: str
    problem: str
    current_behavior: str
    required_behavior: str
    public_api: str
    scope: list[str]
    non_goals: list[str]
    criteria: list[Criterion]
    edge_cases: list[str]
    error_behavior: str
    compatibility: str
    complexity: str

    def __post_init__(self) -> None:
        for name in (
            "title",
            "problem",
            "current_behavior",
            "required_behavior",
            "public_api",
            "error_behavior",
            "compatibility",
            "complexity",
        ):
            nonempty(getattr(self, name), name)
        if not self.criteria or len({c.id for c in self.criteria}) != len(self.criteria):
            raise ContractError("Acceptance criteria must be nonempty and uniquely identified")
        if not self.scope or not self.non_goals or not self.edge_cases:
            raise ContractError("Scope, non-goals and edge cases are required")


@dataclass(frozen=True)
class FeatureTests:
    source: str
    traceability: dict[str, list[str]]


@dataclass(frozen=True)
class Patch:
    diff: str
    rationale: str


@dataclass(frozen=True)
class Mutant:
    name: str
    diff: str
    defect: str
    criterion: str


@dataclass(frozen=True)
class Review:
    approved: bool
    novelty_reason: str
    leakage_reason: str
    alignment_reason: str
    concerns: list[str]

    def __post_init__(self) -> None:
        for name in ("novelty_reason", "leakage_reason", "alignment_reason"):
            nonempty(getattr(self, name), name)
        if self.approved and self.concerns:
            raise ContractError("A review with unresolved concerns cannot approve a task")


@dataclass(frozen=True)
class Bundle:
    candidate: Candidate
    specification: Specification
    tests: FeatureTests
    patch: Patch
    mutants: list[Mutant]
    review: Review
    baseline: str
    provider: str
    model: str
    mock: bool

    def __post_init__(self) -> None:
        if not re.fullmatch(r"[0-9a-f]{40}", self.baseline):
            raise ContractError("Bundle baseline must be a full lowercase Git SHA")
        if self.provider not in ("mock", "http", "ollama"):
            raise ContractError("Bundle provider is not supported")
        if self.provider == "mock" and not self.mock:
            raise ContractError("Mock provider artifacts must be labeled mock")
        nonempty(self.model, "model")


@dataclass
class Execution:
    command: list[str]
    exit_code: int | None
    stdout: str
    stderr: str
    duration: float
    timed_out: bool = False
    error: str | None = None


@dataclass
class Gate:
    name: str
    status: Status = Status.PENDING
    expected: str = ""
    actual: str = ""
    duration: float = 0.0
    reason: str | None = None
    exit_code: int | None = None
    logs: list[str] = field(default_factory=list)


MANDATORY_GATES = tuple(f"G{i:02}" for i in range(1, 13))


@dataclass
class Validation:
    candidate_id: str
    artifact_hash: str
    baseline: str
    mock: bool
    gates: list[Gate] = field(default_factory=lambda: [Gate(g) for g in MANDATORY_GATES])
    mutation_total: int = 0
    mutation_killed: int = 0
    oracle_reward: float | None = None
    nop_reward: float | None = None
    image_id: str | None = None
    package_hash: str | None = None

    @property
    def accepted(self) -> bool:
        return (
            not self.mock
            and len(self.gates) == len(MANDATORY_GATES)
            and {g.name for g in self.gates} == set(MANDATORY_GATES)
            and all(g.status is Status.PASS for g in self.gates)
            and 3 <= self.mutation_total <= 5
            and self.mutation_killed == self.mutation_total
            and type(self.oracle_reward) in (int, float)
            and self.oracle_reward == 1.0
            and type(self.nop_reward) in (int, float)
            and self.nop_reward == 0.0
            and bool(re.fullmatch(r"sha256:[0-9a-f]{64}", self.image_id or ""))
            and bool(re.fullmatch(r"[0-9a-f]{64}", self.artifact_hash))
            and bool(re.fullmatch(r"[0-9a-f]{64}", self.package_hash or ""))
        )

    @property
    def mutation_score(self) -> float | None:
        return self.mutation_killed / self.mutation_total if self.mutation_total else None

    def set_gate(
        self,
        name: str,
        status: Status,
        expected: str,
        actual: str,
        reason: str | None = None,
        duration: float = 0.0,
        exit_code: int | None = None,
        logs: list[str] | None = None,
    ) -> None:
        index = MANDATORY_GATES.index(name)
        self.gates[index] = Gate(
            name, status, expected, actual, duration, reason, exit_code, logs or []
        )
