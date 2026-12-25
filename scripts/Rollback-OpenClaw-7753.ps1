<#
.SYNOPSIS
  Standalone rollback for OpenClaw 7753 -> 18789 on DESKTOP-H99S3IU.
  Must be run as Administrator.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

if ($env:COMPUTERNAME -ne 'DESKTOP-H99S3IU') {
    throw "Wrong host: $($env:COMPUTERNAME). Expected DESKTOP-H99S3IU."
}
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    throw "Administrator privileges required. Run this script from an elevated PowerShell."
}

$cfgPath       = 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json'
$cfgBackup     = 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json.before-7753'
$startScript   = 'C:\ai-server\scripts\Start-OpenClaw.ps1'
$startBak      = Get-ChildItem 'C:\ai-server\backups\Start-OpenClaw.ps1.bak-*' -ErrorAction SilentlyContinue |
                 Sort-Object LastWriteTime -Descending | Select-Object -First 1

Write-Output "ROLLBACK_START=1"

# 1. Stop any verified OpenClaw process listening on 7753 or 18789
Stop-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw' -ErrorAction SilentlyContinue
$pids = Get-NetTCPConnection -LocalPort 7753,18789 -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique
foreach ($p in $pids) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$p" -ErrorAction SilentlyContinue
    if ($proc -and $proc.ExecutablePath -eq 'C:\ai-server\node24\node.exe' -and $proc.CommandLine -match 'openclaw\.mjs') {
        Write-Output "Stopping verified OpenClaw PID=$p"
        Stop-Process -Id $p -Force -ErrorAction Stop
    }
}

# 2. Restore openclaw.json
if (Test-Path $cfgBackup) {
    Copy-Item -Path $cfgBackup -Destination $cfgPath -Force
    Write-Output "Restored $cfgPath from $cfgBackup"
} else {
    Write-Warning "Backup not found: $cfgBackup"
}

# 3. Restore Start-OpenClaw.ps1
if ($startBak) {
    Copy-Item -Path $startBak.FullName -Destination $startScript -Force
    Write-Output "Restored $startScript from $($startBak.FullName)"
} else {
    Write-Warning "No Start-OpenClaw.ps1 backup found in C:\ai-server\backups"
}

# 4. Restore firewall rules
Enable-NetFirewallRule -DisplayName 'MiniPC-AI-OpenClaw-LAN' -ErrorAction SilentlyContinue
Remove-NetFirewallRule -DisplayName 'MiniPC-AI-OpenClaw-7753-LAN' -ErrorAction SilentlyContinue

# 5. Start scheduled task and verify port 18789
Start-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw'
$ok = $false
for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Seconds 1
    $l = Get-NetTCPConnection -LocalPort 18789 -State Listen -ErrorAction SilentlyContinue
    if ($l) { $ok = $true; break }
}
if ($ok) {
    Write-Output "ROLLBACK_COMPLETE=PASS (port 18789 listening)"
} else {
    throw "ROLLBACK_FAILED: port 18789 did not come up within 25s"
}

