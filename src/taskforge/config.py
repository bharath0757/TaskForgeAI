"""Configuration is trusted operator input; model outputs never alter it."""

from __future__ import annotations

import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from taskforge.models import ContractError, parse


@dataclass(frozen=True)
class Policy:
    candidate_multiplier: int = 3
    max_repairs: int = 2
    min_mutants: int = 3
    max_mutants: int = 5
    repeats: int = 2
    timeout_seconds: int = 180
    cpus: int = 2
    memory_mb: int = 2048
    pids: int = 128
    max_requests: int = 100
    max_output_tokens: int = 12000
    request_timeout: int = 90
    request_retries: int = 2

    def __post_init__(self) -> None:
        if not 0 <= self.max_repairs <= 5 or not 0 <= self.request_retries <= 5:
            raise ContractError("Retry limits must be 0..5")
        if not 3 <= self.min_mutants <= self.max_mutants <= 5:
            raise ContractError("Require 3..5 mutants")
        if not 2 <= self.repeats <= 5:
            raise ContractError("Repeatability requires 2..5 clean runs")
        for name in ("candidate_multiplier", "timeout_seconds", "cpus", "memory_mb", "pids",
                     "max_requests", "max_output_tokens", "request_timeout"):
            if getattr(self, name) <= 0:
                raise ContractError(f"{name} must be positive")


@dataclass(frozen=True)
class Config:
    repository_url: str = "https://github.com/pallets/click.git"
    repository_path: str = "../click"
    baseline: str = ""
    baseline_status: str = "provisional"
    source_dir: str = "src/click"
    regression_dir: str = "tests"
    provider: str = "mock"
    model: str = "deterministic-v1"
    image: str = ""
    output: str = "evidence"
    team: str = "GB Solutions"
    leader: str = "G Bharath"
    policy: Policy = field(default_factory=Policy)

    def __post_init__(self) -> None:
        if self.baseline and not re.fullmatch(r"[0-9a-f]{40}", self.baseline):
            raise ContractError("baseline must be an exact, lowercase 40-character Git SHA")
        if self.baseline_status not in ("provisional", "organizer-approved"):
            raise ContractError("baseline_status must be provisional or organizer-approved")
        if self.provider not in ("mock", "http"):
            raise ContractError("provider must be mock or http")
        if self.image and not re.fullmatch(r"(?:[\w./:-]+@)?sha256:[0-9a-f]{64}", self.image):
            raise ContractError("image must be an immutable sha256 image ID or repository digest")
        from taskforge.security import safe_relative
        safe_relative(self.source_dir)
        safe_relative(self.regression_dir)

    def require_baseline(self) -> None:
        if not self.baseline:
            raise ContractError("Set a verified full baseline SHA in configs/click.toml")


def load_config(path: Path) -> Config:
    config = parse(Config, tomllib.loads(path.read_text(encoding="utf-8")))
    import dataclasses
    return dataclasses.replace(
        config,
        repository_path=str((path.parent / config.repository_path).resolve()),
        output=str((path.parent / config.output).resolve()),
    )
