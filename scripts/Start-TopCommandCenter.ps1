$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 7755 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "TOP Command Center already listening on 127.0.0.1:7755 (PID=$($existing.OwningProcess))."
    exit 0
}
Start-Process -FilePath 'C:\ai-server\node24\node.exe' -ArgumentList 'C:\ai-server\scripts\top-command-center-server.mjs' -WindowStyle Hidden
Start-Sleep -Seconds 2
$check = Get-NetTCPConnection -LocalPort 7755 -State Listen -ErrorAction SilentlyContinue
if (-not $check) {
    throw "Failed to start TOP Command Center on 127.0.0.1:7755"
}
Write-Output "TOP Command Center started on 127.0.0.1:7755 (PID=$($check.OwningProcess))."
