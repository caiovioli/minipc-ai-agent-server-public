<#
.SYNOPSIS
  Watchdog that ensures all core AI server services and remote tunnels stay connected.
  NEVER starts or queries local Mini-PC Ollama (127.0.0.1:11434).
#>
[CmdletBinding()]
param(
  [switch]$Loop,
  [int]$IntervalSeconds = 60
)

$ErrorActionPreference = 'Continue'

function Ensure-Port {
  param([int]$Port, [string]$Name, [string]$StartScript)
  $listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  if ($listening) {
    return "$Name ($Port): OK"
  }
  $cmd = "pwsh.exe -NoProfile -NonInteractive -WindowStyle Hidden -File `"$StartScript`""
  if (-not (Get-Command pwsh.exe -ErrorAction SilentlyContinue)) {
    $cmd = "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$StartScript`""
  }
  Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd } | Out-Null
  return "$Name ($Port): RECONNECTED"
}

do {
  $results = @(
    (Ensure-Port -Port 4000  -Name 'FreeLM'       -StartScript 'C:\ai-server\scripts\Start-FreeLM.ps1'),
    (Ensure-Port -Port 4096  -Name 'OpenCode'     -StartScript 'C:\ai-server\scripts\Start-OpenCode.ps1'),
    (Ensure-Port -Port 7753  -Name 'OpenClaw'     -StartScript 'C:\ai-server\scripts\Start-OpenClaw.ps1'),
    (Ensure-Port -Port 7756  -Name 'Jarvis'       -StartScript 'C:\ai-server\scripts\Start-JarvisOrchestrator.ps1'),
    (Ensure-Port -Port 11435 -Name 'AVELL-Tunnel' -StartScript 'C:\ai-server\scripts\Start-AvellTunnel.ps1')
  )
  Write-Output ("[" + (Get-Date -Format 's') + "] " + ($results -join ' | '))
  if ($Loop) { Start-Sleep -Seconds $IntervalSeconds }
} while ($Loop)

