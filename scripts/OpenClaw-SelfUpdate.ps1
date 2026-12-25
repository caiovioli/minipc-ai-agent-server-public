<#
.SYNOPSIS
  Safe self-update and config-extension helper for OpenClaw.
  Always creates a backup before changes, validates openclaw.json, and rolls back on failure.
#>
[CmdletBinding()]
param(
  [ValidateSet('update-openclaw', 'validate', 'restart-gateway')]
  [string]$Action = 'validate',
  [string]$Version = 'latest'
)

$ErrorActionPreference = 'Stop'
$env:Path = "C:\ai-server\node24;C:\ai-server\bin;" + $env:Path
$cfgPath = "$env:USERPROFILE\.openclaw\openclaw.json"
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$bakPath = "$cfgPath.before-selfupdate-$ts"

if (Test-Path $cfgPath) {
  Copy-Item $cfgPath $bakPath -Force
}

foreach ($line in (Get-Content 'C:\ai-server\secrets\.env' -ErrorAction SilentlyContinue)) {
  if ($line -match '^(FREELM_SERVER_KEY|OPENCLAW_GATEWAY_PASSWORD)=(.+)$') {
    [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim().Trim('"').Trim("'"), 'Process')
  }
}

if ($Action -eq 'update-openclaw') {
  $l = Get-NetTCPConnection -LocalPort 7753 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($l) {
    Stop-Process -Id $l.OwningProcess -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  }
  & C:\ai-server\node24\npm.cmd install --prefix C:\ai-server\openclaw "openclaw@$Version"
  if ($LASTEXITCODE -ne 0) { throw "npm install openclaw@$Version failed" }
}

& C:\ai-server\bin\openclaw.cmd config validate
if ($LASTEXITCODE -ne 0) {
  if (Test-Path $bakPath) { Copy-Item $bakPath $cfgPath -Force }
  throw "openclaw config validate failed; rolled back to $bakPath"
}

if ($Action -in @('update-openclaw', 'restart-gateway')) {
  $l = Get-NetTCPConnection -LocalPort 7753 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($l -and $Action -eq 'restart-gateway') {
    Stop-Process -Id $l.OwningProcess -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  }
  $cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\ai-server\scripts\Start-OpenClaw.ps1'
  Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd } | Out-Null
  Write-Output "OK: OpenClaw ($Action) validated and Gateway start triggered."
} else {
  Write-Output "OK: openclaw.json validated (backup: $bakPath)"
}

