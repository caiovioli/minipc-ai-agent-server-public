<#
.SYNOPSIS
  Applies dangerouslyDisableDeviceAuth=true config and restarts OpenClaw on port 7753.
  Must be run as Administrator.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$logFile = 'C:\ai-server\tmp\nopair-apply.log'
[System.IO.File]::WriteAllText($logFile, "=== Apply-OpenClaw-NoDevicePairing $(Get-Date -Format 'o') ===`r`n", [System.Text.UTF8Encoding]::new($false))

function Write-Log {
    param([string]$Message)
    Write-Output $Message
    [System.IO.File]::AppendAllText($logFile, "$Message`r`n", [System.Text.UTF8Encoding]::new($false))
}

if ($env:COMPUTERNAME -ne 'DESKTOP-H99S3IU') { throw "Wrong host: $($env:COMPUTERNAME)" }
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) { throw "Administrator privileges required." }

$candidateCfg = 'C:\ai-server\tmp\openclaw.nopair.candidate.json'
$liveCfg      = 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json'
$nodeExe      = 'C:\ai-server\node24\node.exe'
$cliMjs       = 'C:\ai-server\openclaw\node_modules\openclaw\openclaw.mjs'

$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$bak = "$liveCfg.before-nopair-$ts"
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
Write-Log "PORT_7753=PASS (PID=$newPid)"

$pubOut = & $nodeExe -e "require('https').get('https://<TAILSCALE_HOST>.ts.net/',r=>{console.log('PUBLIC_HTTP='+r.statusCode+'|PROTO='+r.socket.getProtocol());r.resume();}).on('error',e=>{console.error(e.message);process.exit(1);});" 2>&1
if ($LASTEXITCODE -ne 0) { throw "Public HTTPS check failed: $pubOut" }
Write-Log "PUBLIC_HTTPS=PASS ($pubOut)"
Write-Log "APPLY_PASS=1"

