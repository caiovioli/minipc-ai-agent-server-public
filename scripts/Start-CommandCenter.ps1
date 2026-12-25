$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 7754 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "Command Center already listening on 127.0.0.1:7754 (PID=$($existing.OwningProcess))."
    exit 0
}
& 'C:\ai-server\node24\node.exe' 'C:\ai-server\scripts\command-center-server.mjs'
