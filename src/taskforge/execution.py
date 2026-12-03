"""Bounded host commands; generated code is executed only by Docker."""

from __future__ import annotations

import os
import signal

# Bounded trusted host commands only; generated code runs in Docker.
import subprocess  # nosec B404
import sys
import tempfile
import time
from pathlib import Path

from taskforge.models import Execution
from taskforge.security import redact


def run(command: list[str], cwd: Path | None = None, timeout: int = 60) -> Execution:
    started = time.monotonic()
    allowed = {
        "PATH",
        "SYSTEMROOT",
        "WINDIR",
        "TEMP",
        "TMP",
        "HOME",
        "USERPROFILE",
        "LOCALAPPDATA",
        "APPDATA",
        "PROGRAMFILES",
        "DOCKER_HOST",
        "DOCKER_CONTEXT",
        "DOCKER_CONFIG",
        "SSL_CERT_FILE",
    }
    env = {k: v for k, v in os.environ.items() if k.upper() in allowed}
    env.update(
        GIT_TERMINAL_PROMPT="0",
        GIT_CONFIG_NOSYSTEM="1",
        PYTHONNOUSERSITE="1",
        GIT_CONFIG_GLOBAL=os.devnull,
    )
    secret = os.environ.get("TASKFORGE_API_KEY", "")
    with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
        try:
            # Trusted argv, shell=False and an explicitly restricted environment.
            process = subprocess.Popen(  # nosec B603
                command,
                cwd=cwd,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=stdout,
                stderr=stderr,
                shell=False,
                start_new_session=os.name != "nt",
            )
        except OSError as exc:
            return Execution(command, None, "", "", time.monotonic() - started, error=str(exc))
        timed_out = False
        try:
            process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
            if sys.platform != "win32":
                os.killpg(process.pid, signal.SIGKILL)
            else:
                process.kill()
            process.wait()
        except BaseException:
            if sys.platform != "win32":
                os.killpg(process.pid, signal.SIGKILL)
            else:
                process.kill()
            process.wait()
            raise
        stdout.seek(0)
        stderr.seek(0)
        out = stdout.read(2_000_000).decode("utf-8", errors="replace")
        err = stderr.read(2_000_000).decode("utf-8", errors="replace")
    return Execution(
        command,
        process.returncode,
        redact(out, (secret,)),
        redact(err, (secret,)),
        time.monotonic() - started,
        timed_out,
    )
