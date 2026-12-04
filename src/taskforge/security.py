"""Conservative rejection rules. Static scanning is not a security sandbox."""

from __future__ import annotations

import ast
import re
from pathlib import Path, PurePosixPath

from taskforge.models import Bundle, ContractError, FeatureTests, Specification


def safe_relative(value: str) -> str:
    path = PurePosixPath(value)
    if (
        not value
        or "\\" in value
        or ":" in value
        or path.is_absolute()
        or any(part in ("", ".", "..") for part in value.split("/"))
        or any(ord(c) < 32 for c in value)
        or not re.fullmatch(r"[\w./-]+", value)
    ):
        raise ContractError(f"Unsafe relative path: {value!r}")
    return value


def contained(root: Path, relative: str) -> Path:
    safe_relative(relative)
    result = root / relative
    for component in [result, *result.parents]:
        if component == root.parent:
            break
        if component.is_symlink() or component.is_junction():
            raise ContractError("Symlink paths are forbidden")
    if not result.resolve().is_relative_to(root.resolve()):
        raise ContractError("Path escapes its root")
    return result


def patch_paths(diff: str, source_dir: str) -> list[str]:
    """Allow only ordinary, same-path text diffs inside the configured source tree."""
    safe_relative(source_dir)
    if len(diff.encode()) > 1_000_000 or not diff.endswith("\n"):
        raise ContractError("Patch must end in a newline and be smaller than 1 MB")
    forbidden = (
        "GIT binary patch",
        "Binary files",
        "new file mode 120000",
        "old mode",
        "new mode",
        "rename from",
        "rename to",
        "copy from",
        "copy to",
        "deleted file mode",
        "Subproject commit",
    )
    if any(marker in diff for marker in forbidden):
        raise ContractError("Binary, symlink, mode, delete and rename patches are forbidden")
    paths: list[str] = []
    headers = 0
    old_path: str | None = None
    current: str | None = None
    for line in diff.splitlines():
        if line.startswith("diff --git "):
            match = re.fullmatch(r"diff --git a/([\w./-]+) b/([\w./-]+)", line)
            if not match or match[1] != match[2]:
                raise ContractError("Patch must use ordinary same-path git headers")
            current = safe_relative(match[1])
            if not current.startswith(source_dir.rstrip("/") + "/") or not current.endswith(".py"):
                raise ContractError("Patch changes a file outside the allowed Python source tree")
            if any(p.startswith(".") for p in PurePosixPath(current).parts):
                raise ContractError("Hidden file changes are forbidden")
            paths.append(current)
        elif line.startswith("--- "):
            old_path = line[4:]
            if old_path != "a/" + str(current):
                raise ContractError("Patch old header differs from its git header")
        elif line.startswith("+++ "):
            if old_path is None or line[4:] != "b/" + str(current):
                raise ContractError("Patch new header differs from its git header")
            headers += 1
            old_path = None
    if not paths or len(paths) != headers or len(set(paths)) != len(paths):
        raise ContractError("Incomplete or duplicate patch file headers")
    return paths


def redact(text: str, secrets: tuple[str, ...] = ()) -> str:
    for secret in secrets:
        if secret:
            text = text.replace(secret, "[REDACTED]")
    text = re.sub(r"(?i)(bearer\s+)[^\s\"']+", r"\1[REDACTED]", text)
    text = re.sub(r"\b(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]{12,}", "[REDACTED]", text)
    return text


def inspect_tests_spec(specification: Specification, tests: FeatureTests) -> None:
    try:
        tree = ast.parse(tests.source)
    except SyntaxError as exc:
        raise ContractError(f"Malformed feature tests: {exc.msg}") from exc
    definitions = [
        n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name.startswith("test_")
    ]
    functions = {n.name: n for n in definitions}
    if len(functions) != len(definitions):
        raise ContractError("Duplicate test function names overwrite earlier behavior checks")
    if not functions:
        raise ContractError("Feature tests need top-level test_ functions")
    criteria = {c.id for c in specification.criteria}
    if set(tests.traceability) != criteria:
        raise ContractError("Traceability must cover exactly every acceptance criterion")
    mapped = {name for names in tests.traceability.values() for name in names}
    if mapped != set(functions) or any(not v for v in tests.traceability.values()):
        raise ContractError("Every criterion and test must have a traceability entry")
    for function in functions.values():
        if not any(isinstance(node, ast.Assert) for node in ast.walk(function)):
            raise ContractError(f"{function.name} must contain an observable assertion")
        for node in ast.walk(function):
            if isinstance(node, ast.Assert) and isinstance(node.test, ast.Constant):
                raise ContractError("Constant assertions do not verify behavior")
    allowed_imports = {"click", "pytest", "pathlib", "io", "re", "json", "textwrap", "typing"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imports = [alias.name.split(".")[0] for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            imports = [(node.module or "").split(".")[0]]
        else:
            imports = []
        if any(name not in allowed_imports for name in imports):
            raise ContractError("Feature tests import an unapproved module")
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in {"eval", "exec", "compile", "__import__", "open", "breakpoint"}:
                raise ContractError("Feature tests use a forbidden dynamic operation")
        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise ContractError("Feature tests use forbidden introspection")
    for marker in (
        "/solution",
        "reference.patch",
        "/logs/verifier",
        "/result",
        "reward.txt",
        "reward.json",
        "pytest.skip",
        "pytest.xfail",
        "mark.skip",
        "mark.xfail",
    ):
        if marker in tests.source:
            raise ContractError(f"Feature tests contain forbidden content: {marker}")


def inspect_tests(bundle: Bundle) -> None:
    inspect_tests_spec(bundle.specification, bundle.tests)


def inspect_bundle(bundle: Bundle, source_dir: str, min_mutants: int, max_mutants: int) -> None:
    patch_paths(bundle.patch.diff, source_dir)
    inspect_tests(bundle)
    if not min_mutants <= len(bundle.mutants) <= max_mutants:
        raise ContractError(f"Need {min_mutants}..{max_mutants} mutants")
    if len({m.name for m in bundle.mutants}) != len(bundle.mutants):
        raise ContractError("Mutant names must be unique")
    if len({m.diff for m in bundle.mutants}) != len(bundle.mutants):
        raise ContractError("Duplicate mutant patches")
    for mutant in bundle.mutants:
        patch_paths(mutant.diff, source_dir)
        if mutant.diff == bundle.patch.diff or not mutant.defect.strip():
            raise ContractError("Mutant must describe a distinct behavioral defect")
        if mutant.criterion not in bundle.tests.traceability:
            raise ContractError("Mutant must identify a covered criterion")
    instruction = str(bundle.specification)
    if any(
        marker in instruction
        for marker in (
            "diff --git",
            "reference.patch",
            "/solution",
            "test_feature.py",
            "reward.txt",
        )
    ):
        raise ContractError("Specification contains private solution/verifier details")
