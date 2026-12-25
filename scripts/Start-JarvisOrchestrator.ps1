$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 7756 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "Jarvis Orchestrator already listening on 127.0.0.1:7756 (PID=$($existing.OwningProcess))."
    exit 0
}
Start-Process -FilePath 'C:\ai-server\node24\node.exe' -ArgumentList 'C:\ai-server\scripts\jarvis-orchestrator.mjs' -WindowStyle Hidden
Start-Sleep -Seconds 2
$check = Get-NetTCPConnection -LocalPort 7756 -State Listen -ErrorAction SilentlyContinue
if (-not $check) {
    throw "Failed to start Jarvis Orchestrator on 127.0.0.1:7756"
}
Write-Output "Jarvis Orchestrator started on 127.0.0.1:7756 (PID=$($check.OwningProcess))."
