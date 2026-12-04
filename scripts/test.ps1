$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$env:PYTHONPATH = Join-Path $projectRoot 'src'
$venvPython = Join-Path $projectRoot '.venv\Scripts\python.exe'
$testsDir = Join-Path $projectRoot 'tests'
if (Test-Path $venvPython) {
    & $venvPython -m unittest discover -s $testsDir -v
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    & py -3.13 -m unittest discover -s $testsDir -v
} else {
    python -m unittest discover -s $testsDir -v
}
exit $LASTEXITCODE
