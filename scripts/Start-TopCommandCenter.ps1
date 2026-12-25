$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 7755 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "TOP Command Center already listening on 127.0.0.1:7755 (PID=$($existing.OwningProcess))."
    exit 0
}
$cmd = '"C:\ai-server\node24\node.exe" "C:\ai-server\scripts\top-command-center-server.mjs"'
$res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
Start-Sleep -Seconds 2
$check = Get-NetTCPConnection -LocalPort 7755 -State Listen -ErrorAction SilentlyContinue
if (-not $check) {
    throw "Failed to start TOP Command Center on 127.0.0.1:7755 (Win32_Process ReturnValue=$($res.ReturnValue))"
}
Write-Output "TOP Command Center started persistently on 127.0.0.1:7755 (PID=$($check.OwningProcess))."
