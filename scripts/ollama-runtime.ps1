function Get-TaskForgeOllamaModels {
    param(
        [Parameter(Mandatory = $true)][string]$ProjectRoot,
        [ValidateRange(1, 180)][int]$StartupTimeoutSeconds = 45
    )
    $endpoint = 'http://127.0.0.1:11434/api/tags'
    try {
        return Invoke-RestMethod $endpoint -TimeoutSec 5 -ErrorAction Stop
    } catch {
        # The service is absent or unresponsive. Starting the installed daemon
        # does not download a model or change the operator's model directory.
    }
    $command = Get-Command ollama -ErrorAction SilentlyContinue
    if (-not $command) {
        throw 'Ollama is not installed or is not on PATH. Install Ollama, then rerun this helper.'
    }
    $logs = Join-Path $ProjectRoot '.taskforge\live'
    New-Item -ItemType Directory -Path $logs -Force | Out-Null
    $previousHost = $env:OLLAMA_HOST
    $previousCloud = $env:OLLAMA_NO_CLOUD
    $previousParallel = $env:OLLAMA_NUM_PARALLEL
    try {
        $env:OLLAMA_HOST = '127.0.0.1:11434'
        $env:OLLAMA_NO_CLOUD = 'true'
        $env:OLLAMA_NUM_PARALLEL = '1'
        $process = Start-Process -FilePath $command.Source -ArgumentList 'serve' -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logs 'ollama.stdout.log') `
            -RedirectStandardError (Join-Path $logs 'ollama.stderr.log') -PassThru -ErrorAction Stop
    } finally {
        $env:OLLAMA_HOST = $previousHost
        $env:OLLAMA_NO_CLOUD = $previousCloud
        $env:OLLAMA_NUM_PARALLEL = $previousParallel
    }
    Write-Host 'Starting local Ollama service on 127.0.0.1:11434...'
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt $StartupTimeoutSeconds) {
        try {
            return Invoke-RestMethod $endpoint -TimeoutSec 3 -ErrorAction Stop
        } catch {
            if ($process.HasExited) {
                throw "Ollama exited before its API became reachable. Inspect $logs\ollama.stderr.log or run ollama serve in another terminal."
            }
            Start-Sleep -Milliseconds 500
        }
    }
    throw "Ollama did not become reachable within $StartupTimeoutSeconds seconds. Inspect $logs\ollama.stderr.log or run ollama serve in another terminal."
}
