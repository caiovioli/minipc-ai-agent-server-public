<#
.SYNOPSIS
  Configures OpenClaw hardening, Tailscale hostname (mini-pc), and Tailscale Funnel
  for https://<TAILSCALE_HOST>.ts.net -> https+insecure://127.0.0.1:7753.
  Must be run as Administrator.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$logFile = 'C:\ai-server\tmp\funnel-setup.log'
if (-not (Test-Path 'C:\ai-server\tmp')) { New-Item -ItemType Directory -Path 'C:\ai-server\tmp' -Force | Out-Null }
[System.IO.File]::WriteAllText($logFile, "=== Configure-OpenClaw-Funnel $(Get-Date -Format 'o') ===`r`n", [System.Text.UTF8Encoding]::new($false))

function Write-Log {
    param([string]$Message)
    Write-Output $Message
    [System.IO.File]::AppendAllText($logFile, "$Message`r`n", [System.Text.UTF8Encoding]::new($false))
}

if ($env:COMPUTERNAME -ne 'DESKTOP-H99S3IU') {
    throw "Wrong host: $($env:COMPUTERNAME). Expected DESKTOP-H99S3IU."
}
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    throw "Administrator privileges required."
}
Write-Log "HOST_IDENTITY=PASS"

$tsExe        = 'C:\Program Files\Tailscale\tailscale.exe'
$candidateCfg = 'C:\ai-server\tmp\openclaw.funnel.candidate.json'
$liveCfg      = 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json'
$nodeExe      = 'C:\ai-server\node24\node.exe'
$cliMjs       = 'C:\ai-server\openclaw\node_modules\openclaw\openclaw.mjs'

foreach ($req in @($tsExe, $candidateCfg, $liveCfg, $nodeExe, $cliMjs)) {
    if (-not (Test-Path $req)) { throw "Missing required file: $req" }
}

$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$bak = "$liveCfg.before-funnel-$ts"
Copy-Item -Path $liveCfg -Destination $bak -Force
Write-Log "BACKUP_CREATED=$bak"

function Get-VerifiedOpenClawPid {
    param([int]$Port)
    $l = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $l) { return $null }
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)" -ErrorAction SilentlyContinue
    if ($proc -and $proc.ExecutablePath -eq $nodeExe -and $proc.CommandLine -match 'openclaw\.mjs') {
        return $l.OwningProcess
    }
    return $null
}

# 1. Stop OpenClaw on 7753 cleanly, deploy hardened config, validate, restart
Stop-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw' -ErrorAction SilentlyContinue
$oldPid = Get-VerifiedOpenClawPid -Port 7753
if ($oldPid) {
    Stop-Process -Id $oldPid -Force -ErrorAction Stop
    for ($i = 0; $i -lt 15; $i++) {
        if (-not (Get-NetTCPConnection -LocalPort 7753 -State Listen -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Seconds 1
    }
}

Copy-Item -Path $candidateCfg -Destination $liveCfg -Force
& $nodeExe $cliMjs config validate
if ($LASTEXITCODE -ne 0) { throw "openclaw config validate failed with exit $LASTEXITCODE" }
Write-Log "CONFIG_SCHEMA_VALIDATION=PASS"

Start-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw'
$newPid = $null
for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Seconds 1
    $newPid = Get-VerifiedOpenClawPid -Port 7753
    if ($newPid) { break }
}
if (-not $newPid) { throw "OpenClaw did not start on port 7753 within 25s." }
Write-Log "LOCAL_ACCESS_PRESERVED=PASS (PID=$newPid)"

# 2. Change Tailscale hostname ONLY (not Windows computer name)
& $tsExe set --hostname=mini-pc 2>&1 | ForEach-Object { Write-Log $_ }
$dnsName = $null
for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 1
    $st = (& $tsExe status --json | Out-String) | ConvertFrom-Json
    if ($st.Self.DNSName -like '<TAILSCALE_HOST>.ts.net*') {
        $dnsName = $st.Self.DNSName.TrimEnd('.')
        break
    }
}
if (-not $dnsName) {
    $st = (& $tsExe status --json | Out-String) | ConvertFrom-Json
    throw "Tailscale DNSName did not become <TAILSCALE_HOST>.ts.net (got: $($st.Self.DNSName))"
}
Write-Log "TAILSCALE_HOSTNAME=PASS ($dnsName)"

# 3. Enable persistent background Tailscale Funnel for OpenClaw only
$funnelOut = (& $tsExe funnel --bg --yes https+insecure://127.0.0.1:7753 2>&1 | Out-String).Trim()
$funnelExit = $LASTEXITCODE
Write-Log "FUNNEL_CMD_EXIT=$funnelExit"
if ($funnelOut) { Write-Log "FUNNEL_CMD_OUT=$funnelOut" }

if ($funnelExit -ne 0 -or $funnelOut -match 'https://login\.tailscale\.com/' -or $funnelOut -match 'not enabled|enable HTTPS|Funnel') {
    if ($funnelExit -ne 0 -or $funnelOut -match 'https://login\.tailscale\.com/') {
        Write-Log "FUNNEL_NEEDS_ADMIN_ENABLE=1"
        exit 0
    }
}

$fStatus = (& $tsExe funnel status 2>&1 | Out-String).Trim()
Write-Log "FUNNEL_STATUS=$fStatus"
Write-Log "FUNNEL_CONFIGURATION=PASS"


