"""Configuration is trusted operator input; model outputs never alter it."""

from __future__ import annotations

import ipaddress
import json
import re
import tomllib
import urllib.parse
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
    max_output_tokens: int = 4096
    request_timeout: int = 300
    request_retries: int = 2
    candidate_budget: int | None = None

    def __post_init__(self) -> None:
        if self.candidate_budget is not None and (
            type(self.candidate_budget) is not int or not 1 <= self.candidate_budget <= 60
        ):
            raise ContractError("candidate_budget must be null or 1..60")
        if not 0 <= self.max_repairs <= 5 or not 0 <= self.request_retries <= 5:
            raise ContractError("Retry limits must be 0..5")
        if not 3 <= self.min_mutants <= self.max_mutants <= 5:
            raise ContractError("Require 3..5 mutants")
        if not 2 <= self.repeats <= 5:
            raise ContractError("Repeatability requires 2..5 clean runs")
        for name in (
            "candidate_multiplier",
            "timeout_seconds",
            "cpus",
            "memory_mb",
            "pids",
            "max_requests",
            "max_output_tokens",
            "request_timeout",
        ):
            if getattr(self, name) <= 0:
                raise ContractError(f"{name} must be positive")


@dataclass(frozen=True)
class OllamaSettings:
    endpoint: str = "http://127.0.0.1:11434"
    context_window: int = 16384
    concurrency: int = 1
    keep_alive: str = "5m"
    stream: bool = True
    temperature: float = 0.1
    top_p: float = 0.9
    seed: int = 0
    think: bool | None = None

    def __post_init__(self) -> None:
        try:
            parts = urllib.parse.urlsplit(self.endpoint)
            host = parts.hostname or ""
            if (
                parts.scheme not in ("http", "https")
                or parts.username
                or parts.password
                or parts.query
                or parts.fragment
                or parts.path not in ("", "/")
                or not host
                or "%" in host
                or (parts.port is not None and not 1 <= parts.port <= 65535)
            ):
                raise ValueError("invalid endpoint")
            if host.lower() != "localhost" and not ipaddress.ip_address(host).is_loopback:
                raise ValueError("not loopback")
        except ValueError as exc:
            raise ContractError(
                "Ollama endpoint must use localhost or a numeric loopback address, with no credentials, path, query or fragment"
            ) from exc
        for name, low, high in (
            ("context_window", 4096, 262144),
            ("concurrency", 1, 4),
            ("seed", 0, 2147483647),
        ):
            value = getattr(self, name)
            if type(value) is not int or not low <= value <= high:
                raise ContractError(f"Ollama {name} must be an integer in {low}..{high}")
        if type(self.stream) is not bool:
            raise ContractError("Ollama stream must be a boolean")
        if self.think is not None and type(self.think) is not bool:
            raise ContractError("Ollama think must be a boolean or null")
        if not re.fullmatch(r"(?:0|[1-9][0-9]{0,3}[smh])", self.keep_alive):
            raise ContractError("Ollama keep_alive must be 0 or a positive duration such as 5m")
        for name, lower, upper in (("temperature", 0, 2), ("top_p", 0.01, 1)):
            value = getattr(self, name)
            if type(value) not in (int, float) or not lower <= value <= upper:
                raise ContractError(f"Ollama {name} must be in {lower}..{upper}")

    @property
    def base_url(self) -> str:
        parts = urllib.parse.urlsplit(self.endpoint)
        host = parts.hostname or "127.0.0.1"
        host = "127.0.0.1" if host.lower() == "localhost" else host
        host = f"[{host}]" if ":" in host else host
        return f"{parts.scheme}://{host}" + (f":{parts.port}" if parts.port else "")


@dataclass(frozen=True)
class Config:
    repository_url: str = "https://github.com/pallets/click.git"
    repository_path: str = "../click"
    baseline: str = ""
    baseline_status: str = "provisional"
    source_dir: str = "src/click"
    regression_dir: str = "tests"
    provider: str = "ollama"
    model: str = "gemma4:12b"
    image: str = ""
    output: str = "evidence"
    team: str = "GB Solutions"
    leader: str = "G Bharath"
    policy: Policy = field(default_factory=Policy)
    ollama: OllamaSettings = field(default_factory=OllamaSettings)

    def __post_init__(self) -> None:
        if self.baseline and not re.fullmatch(r"[0-9a-f]{40}", self.baseline):
            raise ContractError("baseline must be an exact, lowercase 40-character Git SHA")
        if self.baseline_status not in ("provisional", "organizer-approved"):
            raise ContractError("baseline_status must be provisional or organizer-approved")
        if self.provider not in ("mock", "http", "ollama"):
            raise ContractError("provider must be ollama, mock or http")
        if not self.model or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}", self.model):
            raise ContractError("model must be a nonempty model identifier")
        if (
            self.provider == "ollama"
            and self.policy.max_output_tokens + 1024 >= self.ollama.context_window
        ):
            raise ContractError(
                "Ollama context_window must reserve max_output_tokens plus at least 1024 prompt tokens"
            )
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

    return load_local_ai_config(
        dataclasses.replace(
            config,
            repository_path=str((path.parent / config.repository_path).resolve()),
            output=str((path.parent / config.output).resolve()),
        )
    )


def load_local_ai_config(config: Config) -> Config:
    """Apply validated UI settings to subsequent CLI/server work, never gate policy changes."""
    import dataclasses

    path = Path(config.output) / "local-ai-settings.json"
    if not path.exists():
        return config
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 16384:
        raise ContractError("Local AI settings must be an ordinary JSON file under 16 KB")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError) as exc:
        raise ContractError("Local AI settings are unreadable or invalid JSON") from exc
    if not isinstance(data, dict) or set(data) - {"provider", "model", "ollama", "policy"}:
        raise ContractError("Local AI settings contain unsupported fields")
    updates = {}
    for name in ("provider", "model"):
        if name in data:
            if type(data[name]) is not str:
                raise ContractError(f"Local AI {name} must be a string")
            updates[name] = data[name]
    if "ollama" in data:
        if not isinstance(data["ollama"], dict):
            raise ContractError("Local AI ollama settings must be an object")
        updates["ollama"] = parse(
            OllamaSettings, {**dataclasses.asdict(config.ollama), **data["ollama"]}
        )
    if "policy" in data:
        if not isinstance(data["policy"], dict) or set(data["policy"]) - {
            "request_timeout",
            "request_retries",
            "max_output_tokens",
        }:
            raise ContractError("Local AI settings cannot change validation gates or budgets")
        updates["policy"] = parse(Policy, {**dataclasses.asdict(config.policy), **data["policy"]})
    return dataclasses.replace(config, **updates)
