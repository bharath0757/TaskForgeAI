"""Cooperative execution control and a cross-process generation lease."""

from __future__ import annotations

import contextvars
import sys
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable, Iterator

from taskforge.models import ContractError


class Cancelled(Exception):
    """Requested cancellation, never a passing or rejected validation result."""


class Control:
    def __init__(self, emit: Callable[..., Any] | None = None):
        self.cancelled = threading.Event()
        self.emit = emit or (lambda *args, **kwargs: None)

    def check(self) -> None:
        if self.cancelled.is_set():
            raise Cancelled("Cancellation requested")


_current: contextvars.ContextVar[Control | None] = contextvars.ContextVar(
    "taskforge_control", default=None
)


def checkpoint() -> None:
    control = _current.get()
    if control is not None:
        control.check()


@contextmanager
def activated(control: Control) -> Iterator[None]:
    token = _current.set(control)
    try:
        yield
    finally:
        _current.reset(token)


def event(
    kind: str,
    stage: str | None = None,
    status: str | None = None,
    message: str | None = None,
    task_id: str | None = None,
) -> None:
    control = _current.get()
    if control is not None:
        control.emit(kind, stage_id=stage, status=status, message=message, task_id=task_id)


@contextmanager
def stage(name: str) -> Iterator[None]:
    checkpoint()
    event("stage.started", name, "running")
    try:
        yield
        checkpoint()
    except Cancelled:
        event("stage.finished", name, "cancelled")
        raise
    except Exception:
        event("stage.finished", name, "failed", "Stage failed; inspect private evidence")
        raise
    else:
        event("stage.finished", name, "passed")


@contextmanager
def generation_lease(output: Path) -> Iterator[None]:
    """OS-held advisory lock; automatically released even after process termination."""
    output.mkdir(parents=True, exist_ok=True)
    path = output / "generation.lock"
    if path.is_symlink():
        raise ContractError("Generation lock cannot be a symbolic link")
    with path.open("a+b") as stream:
        import os

        if os.fstat(stream.fileno()).st_size == 0:
            stream.write(b"0")
            stream.flush()
        stream.seek(0)
        try:
            if sys.platform == "win32":
                import msvcrt

                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise ContractError("Another generation run holds this evidence directory") from exc
        try:
            yield
        finally:
            stream.seek(0)
            if sys.platform == "win32":
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)
