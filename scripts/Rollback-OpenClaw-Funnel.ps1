<#
.SYNOPSIS
  Rollback Tailscale Funnel, Tailscale hostname, and OpenClaw config on DESKTOP-H99S3IU.
  Must be run as Administrator.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
if ($env:COMPUTERNAME -ne 'DESKTOP-H99S3IU') { throw "Wrong host: $($env:COMPUTERNAME)" }
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) { throw "Administrator privileges required." }

$tsExe   = 'C:\Program Files\Tailscale\tailscale.exe'
$liveCfg = 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json'
$nodeExe = 'C:\ai-server\node24\node.exe'

& $tsExe funnel reset 2>&1 | Out-Null
& $tsExe set --hostname="" 2>&1 | Out-Null

$bak = Get-ChildItem 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json.before-funnel-*' -ErrorAction SilentlyContinue |
       Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($bak) {
    Copy-Item -Path $bak.FullName -Destination $liveCfg -Force
}

Stop-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw' -ErrorAction SilentlyContinue
$l = Get-NetTCPConnection -LocalPort 7753 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)" -ErrorAction SilentlyContinue
    if ($proc -and $proc.ExecutablePath -eq $nodeExe -and $proc.CommandLine -match 'openclaw\.mjs') {
        Stop-Process -Id $l.OwningProcess -Force
    }
}
Start-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw'
Write-Output "ROLLBACK_FUNNEL_COMPLETE=PASS"


