"""Windows helper failure scenarios using command doubles, never live-model evidence."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import tomllib
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
POWERSHELL = shutil.which("pwsh") or shutil.which("powershell")


@unittest.skipUnless(POWERSHELL and sys.platform == "win32", "Windows PowerShell helper tests")
class WindowsRuntimeTests(unittest.TestCase):
    def run_ps(self, body: str, cwd: Path) -> subprocess.CompletedProcess[str]:
        result = subprocess.run(
            [str(POWERSHELL), "-NoProfile", "-NonInteractive", "-Command", body],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=20,
        )
        if "AuthorizationManager check failed" in result.stderr:
            self.skipTest(
                "This session disallows PowerShell script execution; run helper tests on the normal host"
            )
        return result

    def source(self) -> str:
        return ". '" + (ROOT / "scripts/ollama-runtime.ps1").as_posix().replace("'", "''") + "';\n"

    def test_existing_daemon_is_reused(self):
        with tempfile.TemporaryDirectory() as temp:
            result = self.run_ps(
                self.source()
                + """
function Invoke-RestMethod { [pscustomobject]@{models=@([pscustomobject]@{name='gemma4:12b'})} }
function Start-Process { throw 'Must not start another daemon' }
$models=Get-TaskForgeOllamaModels -ProjectRoot $PWD
if ($models.models[0].name -ne 'gemma4:12b') { throw 'Model inventory changed' }
""",
                Path(temp),
            )
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_absent_daemon_starts_hidden_on_loopback_and_restores_environment(self):
        with tempfile.TemporaryDirectory() as temp:
            result = self.run_ps(
                self.source()
                + """
$script:probes=0
function Invoke-RestMethod {
    $script:probes++
    if ($script:probes -eq 1) { throw 'offline fixture' }
    [pscustomobject]@{models=@()}
}
function Get-Command { [pscustomobject]@{Source='C:/mock/ollama.exe'} }
function Start-Process {
    param($FilePath,$ArgumentList,$WindowStyle,$RedirectStandardOutput,$RedirectStandardError,[switch]$PassThru,$ErrorAction)
    if ($ArgumentList -ne 'serve' -or $WindowStyle -ne 'Hidden') { throw 'Unsafe launch' }
    if ($env:OLLAMA_HOST -ne '127.0.0.1:11434' -or $env:OLLAMA_NO_CLOUD -ne 'true') { throw 'Unsafe endpoint' }
    if ($env:OLLAMA_NUM_PARALLEL -ne '1') { throw 'Unbounded inference' }
    [pscustomobject]@{HasExited=$false}
}
$env:OLLAMA_HOST='previous-host'
$env:OLLAMA_NO_CLOUD='previous-cloud'
$env:OLLAMA_NUM_PARALLEL='previous-parallel'
$models=Get-TaskForgeOllamaModels -ProjectRoot $PWD
if ($script:probes -ne 2) { throw 'Service was not probed after startup' }
if ($env:OLLAMA_HOST -ne 'previous-host' -or $env:OLLAMA_NO_CLOUD -ne 'previous-cloud' -or $env:OLLAMA_NUM_PARALLEL -ne 'previous-parallel') { throw 'Environment leaked' }
""",
                Path(temp),
            )
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_missing_binary_has_actionable_error(self):
        with tempfile.TemporaryDirectory() as temp:
            result = self.run_ps(
                self.source()
                + """
function Invoke-RestMethod { throw 'offline fixture' }
function Get-Command { return $null }
try { Get-TaskForgeOllamaModels -ProjectRoot $PWD; exit 9 }
catch { if ($_.Exception.Message -notlike '*not installed or is not on PATH*') { throw }; exit 0 }
""",
                Path(temp),
            )
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_failed_start_points_to_logs(self):
        with tempfile.TemporaryDirectory() as temp:
            result = self.run_ps(
                self.source()
                + """
function Invoke-RestMethod { throw 'offline fixture' }
function Get-Command { [pscustomobject]@{Source='C:/mock/ollama.exe'} }
function Start-Process { [pscustomobject]@{HasExited=$true} }
try { Get-TaskForgeOllamaModels -ProjectRoot $PWD -StartupTimeoutSeconds 1; exit 9 }
catch { if ($_.Exception.Message -notlike '*ollama.stderr.log*') { throw }; exit 0 }
""",
                Path(temp),
            )
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_live_helper_handles_crlf_config_and_uses_venv_command_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "scripts").mkdir()
            (root / "configs").mkdir()
            for name in ("run-live.ps1", "ollama-runtime.ps1"):
                shutil.copyfile(ROOT / "scripts" / name, root / "scripts" / name)
            source = (ROOT / "configs/click.toml").read_text().replace("\n", "\r\n")
            (root / "configs/click.toml").write_bytes(source.encode())
            python = sys.executable.replace("'", "''")
            result = self.run_ps(
                """
$ErrorActionPreference='Stop'
function docker {
    $global:LASTEXITCODE=0
    if ($args[0] -eq 'info') { '29.6.1' }
    if ($args[0] -eq 'image') { 'sha256:' + ('a'*64) }
}
function Invoke-RestMethod { [pscustomobject]@{models=@([pscustomobject]@{name='gemma4:12b'})} }
function git { $global:LASTEXITCODE=0 }
function uv { $global:LASTEXITCODE=0; ($args | ConvertTo-Json -Compress) | Add-Content uv-calls.jsonl }
& './scripts/run-live.ps1' -Count 1 -CandidateBudget 3 -PythonExecutable '"""
                + python
                + "'",
                root,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            config = tomllib.loads((root / "configs/live.local.toml").read_text())
            self.assertEqual(config["image"], "sha256:" + "a" * 64)
            self.assertEqual(config["model"], "gemma4:12b")
            self.assertFalse(config["ollama"]["think"])
            self.assertEqual(config["policy"]["candidate_budget"], 3)
            self.assertEqual(config["policy"]["request_timeout"], 1200)
            self.assertEqual(config["policy"]["timeout_seconds"], 180)
            calls = [
                json.loads(line) for line in (root / "uv-calls.jsonl").read_text().splitlines()
            ]
            execution = [args for args in calls if args[0] == "run"]
            self.assertEqual(len(execution), 4)
            self.assertTrue(all(args[1:3] == ["--no-sync", "--python"] for args in execution))

    def test_unhealthy_docker_stops_before_install_or_inference(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "scripts").mkdir()
            shutil.copyfile(ROOT / "scripts/run-live.ps1", root / "scripts/run-live.ps1")
            python = sys.executable.replace("'", "''")
            for output, code in (("", 1), ("ERROR: engine failed", 0)):
                with self.subTest(output=output, code=code):
                    body = (
                        "function docker { $global:LASTEXITCODE="
                        + str(code)
                        + "; '"
                        + output
                        + "' }\n"
                        + "function uv { throw 'Dependency installation must not run' }\n"
                        + "try { & './scripts/run-live.ps1' -PythonExecutable '"
                        + python
                        + "'; exit 9 } catch { if ($_.Exception.Message -notlike "
                        + "'*Docker Linux engine is unavailable*') { throw }; exit 0 }"
                    )
                    result = self.run_ps(body, root)
                    self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
