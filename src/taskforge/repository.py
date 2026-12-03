"""Read pinned Git objects without checking out or executing repository content."""

from __future__ import annotations

import ast
import hashlib
import re
import tempfile
import zipfile
from pathlib import Path
from typing import Any

from taskforge.execution import run
from taskforge.models import ContractError, digest
from taskforge.security import contained, safe_relative


class Repository:
    def __init__(self, path: Path, baseline: str):
        if not re.fullmatch(r"[0-9a-f]{40}", baseline):
            raise ContractError("Repository requires an exact 40-character baseline SHA")
        self.path = path.resolve()
        self.baseline = baseline

    def git(self, *args: str) -> str:
        result = run(
            [
                "git",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "core.fsmonitor=false",
                "-C",
                str(self.path),
                *args,
            ]
        )
        if result.exit_code != 0 or result.timed_out or result.error:
            raise ContractError("Git operation failed: " + (result.error or result.stderr))
        return result.stdout

    def verify(self) -> None:
        actual = self.git("rev-parse", "--verify", self.baseline + "^{commit}").strip()
        if actual != self.baseline:
            raise ContractError("Baseline does not resolve to the configured commit")

    def files(self) -> list[str]:
        self.verify()
        files = []
        for record in self.git("ls-tree", "-r", "--full-tree", self.baseline).splitlines():
            metadata, filename = record.split("\t", 1)
            mode, kind, _ = metadata.split()
            safe_relative(filename)
            if kind != "blob" or mode not in ("100644", "100755"):
                raise ContractError(f"Symlinks and submodules are not allowed: {filename}")
            files.append(filename)
        return files

    def read(self, filename: str) -> str:
        safe_relative(filename)
        size = int(self.git("cat-file", "-s", f"{self.baseline}:{filename}").strip())
        if size > 1_000_000:
            raise ContractError(f"Repository file exceeds 1 MB text limit: {filename}")
        return self.git("show", f"{self.baseline}:{filename}")

    def snapshot(self, destination: Path) -> None:
        """Preserve every baseline byte, including binary regression fixtures."""
        files = set(self.files())
        blob_ids = {}
        for record in self.git("ls-tree", "-r", "--full-tree", self.baseline).splitlines():
            metadata, filename = record.split("\t", 1)
            blob_ids[filename] = metadata.split()[2]
        with tempfile.TemporaryDirectory(prefix="taskforge-archive-") as temp:
            archive = Path(temp) / "baseline.zip"
            self.git("archive", "--format=zip", "--output=" + str(archive), self.baseline)
            with zipfile.ZipFile(archive) as zipped:
                if sum(info.file_size for info in zipped.infolist()) > 100_000_000:
                    raise ContractError("Repository snapshot exceeds 100 MB")
                entries = [info.filename for info in zipped.infolist() if not info.is_dir()]
                if set(entries) != files or len(set(entries)) != len(entries):
                    raise ContractError(
                        "Git archive omitted or duplicated baseline files; export-ignore attributes are unsupported"
                    )
                for info in zipped.infolist():
                    if info.is_dir():
                        continue
                    if info.filename not in files:
                        raise ContractError("Unexpected archive path")
                    path = contained(destination, info.filename)
                    path.parent.mkdir(parents=True, exist_ok=True)
                    content = zipped.read(info)
                    git_object = b"blob " + str(len(content)).encode("ascii") + b"\0" + content
                    if (
                        hashlib.sha1(git_object, usedforsecurity=False).hexdigest()
                        != blob_ids[info.filename]
                    ):
                        raise ContractError(
                            "Git archive changed baseline bytes; export-subst attributes are unsupported"
                        )
                    path.write_bytes(content)


def analyze(repository: Repository, source_dir: str) -> dict[str, Any]:
    files = repository.files()
    symbols: list[dict[str, Any]] = []
    context: dict[str, str] = {}
    for filename in files:
        if filename.startswith(source_dir + "/") and filename.endswith(".py"):
            source = repository.read(filename)
            context[filename] = source
            try:
                tree = ast.parse(source)
            except SyntaxError as exc:
                raise ContractError(f"Unable to index {filename}: {exc}") from exc
            for node in tree.body:
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    if node.name.startswith("_"):
                        continue
                    symbols.append(
                        {
                            "name": node.name,
                            "file": filename,
                            "line": node.lineno,
                            "kind": type(node).__name__,
                            "signature": ast.unparse(node.args)
                            if hasattr(node, "args")
                            else "class",
                            "docstring": ast.get_docstring(node) or "",
                        }
                    )
                    if isinstance(node, ast.ClassDef):
                        for member in node.body:
                            if isinstance(member, ast.FunctionDef) and (
                                not member.name.startswith("_") or member.name == "__init__"
                            ):
                                symbols.append(
                                    {
                                        "name": f"{node.name}.{member.name}",
                                        "file": filename,
                                        "line": member.lineno,
                                        "kind": "method",
                                        "signature": ast.unparse(member.args),
                                        "docstring": ast.get_docstring(member) or "",
                                    }
                                )
    if not symbols:
        raise ContractError("No public Python APIs found in the configured source directory")
    documents = [f for f in files if f.startswith("docs/") and f.endswith((".md", ".rst"))]
    tests = [f for f in files if f.startswith("tests/") and f.endswith(".py")]
    return {
        "baseline": repository.baseline,
        "files": files,
        "symbols": symbols,
        "documents": documents,
        "tests": tests,
        "source_hash": digest(context),
    }


def relevant_context(
    repository: Repository, evidence: list[str], index: dict[str, Any]
) -> dict[str, Any]:
    selected: dict[str, str] = {}
    total = 0
    for filename in dict.fromkeys(evidence):
        if filename not in index["files"]:
            raise ContractError(f"Candidate cites a nonexistent file: {filename}")
        source = repository.read(filename)
        total += len(source)
        if total > 180_000:
            raise ContractError("Candidate context exceeds 180,000 characters; narrow its scope")
        selected[filename] = source
    return {
        "baseline": repository.baseline,
        "files": selected,
        "public_api": [s for s in index["symbols"] if s["file"] in selected],
        "testing_conventions": "pytest; click.testing.CliRunner; observable public behavior",
    }
