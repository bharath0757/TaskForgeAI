param(
    [ValidateRange(1, 20)][int]$Count = 1,
    [ValidateRange(1, 60)][int]$CandidateBudget = 3,
    [ValidateRange(30, 3600)][int]$InferenceTimeoutSeconds = 1200,
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$')][string]$Model = 'gemma4:12b',
    [ValidatePattern('^[0-9a-f]{40}$')][string]$Baseline = 'b2e30a175449cfda909ee4fbf4a29a6a071cad53',
    [string]$PythonExecutable = ''
)
$ErrorActionPreference = 'Stop'
$taskforgeRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $taskforgeRoot
if ($CandidateBudget -lt $Count) { throw 'Candidate budget must be at least Count.' }
if (-not $PythonExecutable) {
    $PythonExecutable = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe'
}
if (-not (Test-Path -LiteralPath $PythonExecutable)) { throw 'Pass -PythonExecutable with a Python 3.12+ executable.' }
& $PythonExecutable -c 'import sys; assert sys.version_info >= (3, 12), "Python 3.12+ is required"'
if ($LASTEXITCODE -ne 0) { throw 'Unsupported Python.' }
$taskforgeDockerVersion = docker info --format '{{.ServerVersion}}'
if ($LASTEXITCODE -ne 0 -or "$taskforgeDockerVersion" -notmatch '^\d+\.\d+\.\d+[^\r\n]*$') {
    throw 'Docker Linux engine is unavailable. Restart Docker Desktop and require docker info to succeed before retrying. No generation was started.'
}
Write-Host "Docker engine: $taskforgeDockerVersion"
. (Join-Path $PSScriptRoot 'ollama-runtime.ps1')
$taskforgeModels = Get-TaskForgeOllamaModels -ProjectRoot $taskforgeRoot
if (-not ($taskforgeModels.models | Where-Object name -eq $Model)) {
    throw "Run ollama pull $Model first. API keys are not required."
}
$taskforgePython = Join-Path $taskforgeRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $taskforgePython)) {
    uv venv --python $PythonExecutable .venv
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare Python environment.' }
}
uv pip install --python $taskforgePython -e . -r requirements-api.txt -r requirements-harbor.txt -r requirements-dev.txt
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
$taskforgeClick = Join-Path (Split-Path -Parent $taskforgeRoot) 'click'
if (-not (Test-Path -LiteralPath $taskforgeClick)) {
    git clone https://github.com/pallets/click.git $taskforgeClick
    if ($LASTEXITCODE -ne 0) { throw 'Click clone failed.' }
}
$taskforgeBaseline = $Baseline
git -C $taskforgeClick cat-file -e "$taskforgeBaseline`^{commit}"
if ($LASTEXITCODE -ne 0) {
    git -C $taskforgeClick fetch origin $taskforgeBaseline
    if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve the provisional upstream baseline.' }
}
docker build -f scripts/validation-image.Dockerfile -t taskforge-validation:dev .
if ($LASTEXITCODE -ne 0) { throw 'Trusted validation image build failed.' }
$taskforgeImage = (docker image inspect taskforge-validation:dev --format '{{.Id}}').Trim()
if ($LASTEXITCODE -ne 0 -or $taskforgeImage -notmatch '^sha256:[0-9a-f]{64}$') { throw 'Immutable image identity is unavailable.' }
$taskforgeConfig = Join-Path $taskforgeRoot 'configs\live.local.toml'
$taskforgeSource = Get-Content -LiteralPath 'configs\click.toml' -Raw
$taskforgeSource = $taskforgeSource -replace "`r`n", "`n"
$taskforgeSource = $taskforgeSource -replace '(?m)^model = .*$', ('model = "' + $Model + '"')
$taskforgeSource = $taskforgeSource -replace '(?m)^baseline = .*$', ('baseline = "' + $Baseline + '"')
$taskforgeSource = $taskforgeSource -replace '(?m)^request_timeout = .*$', ('request_timeout = ' + $InferenceTimeoutSeconds)
$taskforgeSource = $taskforgeSource -replace '(?m)^image = .*$', ('image = "' + $taskforgeImage + '"')
$taskforgeSource = $taskforgeSource -replace '(?m)^repository_path = .*$', ('repository_path = "' + ($taskforgeClick -replace '\\', '/') + '"')
$taskforgeSource = $taskforgeSource -replace '(?m)^candidate_multiplier = 3$', ("candidate_multiplier = 3`ncandidate_budget = $CandidateBudget")
[IO.File]::WriteAllText($taskforgeConfig, $taskforgeSource, [Text.UTF8Encoding]::new($false))
uv run --no-sync --python $taskforgePython taskforge doctor --config $taskforgeConfig --json
if ($LASTEXITCODE -ne 0) { throw 'Prerequisite checks did not pass; no generation was accepted.' }
Write-Host 'Running the manual Harbor Oracle and NOP checks. This fixture is not a generated task.'
uv run --no-sync --python $taskforgePython taskforge benchmark tasks/manual-smoke --output jobs/manual-smoke-live --json
if ($LASTEXITCODE -ne 0) { throw 'Manual Harbor smoke failed; it is not a generated task.' }
Write-Host "Starting automated generation with $Model. Actual inference progress: evidence/inference/status.json"
uv run --no-sync --python $taskforgePython taskforge generate --config $taskforgeConfig --count $Count --json
$taskforgeExit = $LASTEXITCODE
uv run --no-sync --python $taskforgePython taskforge report --config $taskforgeConfig --output evidence/dashboard.html --json
Write-Host 'Inspect evidence/runs for actual gates, rejections and accepted-task directories.'
Write-Host 'Start Studio with: .venv\Scripts\python.exe -m taskforge serve --config configs/live.local.toml --port 8765'
exit $taskforgeExit
