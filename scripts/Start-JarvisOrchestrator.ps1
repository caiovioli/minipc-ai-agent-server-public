$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 7756 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "Jarvis Orchestrator already listening on 127.0.0.1:7756 (PID=$($existing.OwningProcess))."
    exit 0
}
$cmd = '"C:\ai-server\node24\node.exe" "C:\ai-server\scripts\jarvis-orchestrator.mjs"'
$res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
Start-Sleep -Seconds 2
$check = Get-NetTCPConnection -LocalPort 7756 -State Listen -ErrorAction SilentlyContinue
if (-not $check) {
    throw "Failed to start Jarvis Orchestrator on 127.0.0.1:7756 (Win32_Process ReturnValue=$($res.ReturnValue))"
}
Write-Output "Jarvis Orchestrator started persistently on 127.0.0.1:7756 (PID=$($check.OwningProcess))."
