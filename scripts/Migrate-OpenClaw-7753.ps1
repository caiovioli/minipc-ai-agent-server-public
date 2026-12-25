<#
.SYNOPSIS
  Atomic elevated cutover of OpenClaw on DESKTOP-H99S3IU from port 18789 (HTTP/token)
  to port 7753 (HTTPS/password) with automatic rollback on failure.
  Must be run as Administrator.
#>
[CmdletBinding()]
param(
    [switch]$UseExistingEnvSecret
)

$ErrorActionPreference = 'Stop'
$logFile = 'C:\ai-server\tmp\migrate-7753.log'
if (-not (Test-Path 'C:\ai-server\tmp')) { New-Item -ItemType Directory -Path 'C:\ai-server\tmp' -Force | Out-Null }
[System.IO.File]::WriteAllText($logFile, "=== Migrate-OpenClaw-7753 $(Get-Date -Format 'o') ===`r`n", [System.Text.UTF8Encoding]::new($false))

function Write-Log {
    param([string]$Message)
    Write-Output $Message
    [System.IO.File]::AppendAllText($logFile, "$Message`r`n", [System.Text.UTF8Encoding]::new($false))
}

# 1. Host & Elevation Guard
if ($env:COMPUTERNAME -ne 'DESKTOP-H99S3IU') {
    throw "Wrong host: $($env:COMPUTERNAME). Expected DESKTOP-H99S3IU."
}
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    throw "Administrator privileges required. Run this script from an elevated PowerShell."
}
Write-Log "HOST_IDENTITY=PASS"

$envFile       = 'C:\ai-server\secrets\.env'
$caCer         = 'C:\ai-server\secrets\tls\minipc-local-ca.cer'
$caPem         = 'C:\ai-server\secrets\tls\minipc-local-ca.crt.pem'
$leafPem       = 'C:\ai-server\secrets\tls\openclaw-<MINIPC_LAN_IP>.crt.pem'
$candidateCfg  = 'C:\ai-server\tmp\openclaw.candidate.json'
$liveCfg       = 'C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json'
$startScript   = 'C:\ai-server\scripts\Start-OpenClaw.ps1'
$backupDir     = 'C:\ai-server\backups'
$nodeExe       = 'C:\ai-server\node24\node.exe'
$cliMjs        = 'C:\ai-server\openclaw\node_modules\openclaw\openclaw.mjs'

foreach ($req in @($envFile, $caCer, $caPem, $leafPem, $candidateCfg, $liveCfg, $startScript, $nodeExe, $cliMjs)) {
    if (-not (Test-Path $req)) { throw "Missing required file: $req" }
}
if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }

# 2. Password handling
if ($UseExistingEnvSecret) {
    $hasPw = [bool]((Get-Content $envFile -Encoding UTF8) | Where-Object { $_ -match '^OPENCLAW_GATEWAY_PASSWORD=.+' })
    if (-not $hasPw) { throw "OPENCLAW_GATEWAY_PASSWORD not found or empty in $envFile" }
} else {
    Write-Output ""
    Write-Output "=== OpenClaw HTTPS (Port 7753) Cutover ==="
    $sec1 = Read-Host "Enter fixed OpenClaw password (min 8 chars)" -AsSecureString
    $sec2 = Read-Host "Confirm fixed OpenClaw password" -AsSecureString

    $bstr1 = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec1)
    $bstr2 = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec2)
    try {
        $p1 = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr1)
        $p2 = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr2)
        if ($p1 -ne $p2) { throw "Passwords do not match." }
        if ($p1.Length -lt 8) { throw "Password must be at least 8 characters." }

        $lines = Get-Content $envFile -Encoding UTF8
        $updated = $false
        $newLines = foreach ($line in $lines) {
            if ($line -match '^OPENCLAW_GATEWAY_PASSWORD=') {
                $updated = $true
                "OPENCLAW_GATEWAY_PASSWORD=$p1"
            } else {
                $line
            }
        }
        if (-not $updated) {
            $newLines = @($lines) + "OPENCLAW_GATEWAY_PASSWORD=$p1"
        }
        [System.IO.File]::WriteAllLines($envFile, $newLines, [System.Text.UTF8Encoding]::new($false))
    } finally {
        if ($bstr1 -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr1) }
        if ($bstr2 -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr2) }
        $p1 = $null; $p2 = $null
        [GC]::Collect()
    }
}

# Ensure .env ACL is restricted to SYSTEM and <WINDOWS_USER>
$acl = New-Object System.Security.AccessControl.FileSecurity
$acl.SetAccessRuleProtection($true, $false)
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule('NT AUTHORITY\SYSTEM', 'FullControl', 'Allow')))
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule("$env:COMPUTERNAME\<WINDOWS_USER>", 'FullControl', 'Allow')))
Set-Acl -Path $envFile -AclObject $acl
Write-Log "SECRET_STORED=PASS"

# 3. Trust Local CA in LocalMachine\Root & verify Windows X509Chain
$caObj = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($caCer)
$existingCa = Get-ChildItem Cert:\LocalMachine\Root | Where-Object { $_.Thumbprint -eq $caObj.Thumbprint }
if (-not $existingCa) {
    Import-Certificate -FilePath $caCer -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
}
$leafObj = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($leafPem)
$chain = [System.Security.Cryptography.X509Certificates.X509Chain]::new()
$chain.ChainPolicy.RevocationMode = [System.Security.Cryptography.X509Certificates.X509RevocationMode]::NoCheck
if (-not $chain.Build($leafObj)) {
    throw "Windows X509Chain trust verification failed for $leafPem"
}
Write-Log "CERTIFICATE_TRUST=PASS"

# 4. Timestamped backups (never overwrite openclaw.json.before-7753 or .last-good)
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$startBak = Join-Path $backupDir "Start-OpenClaw.ps1.bak-$ts"
Copy-Item -Path $startScript -Destination $startBak -Force
$taskXml = Join-Path $backupDir "MiniPC-AI-OpenClaw-$ts.xml"
Export-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw' | Set-Content -Path $taskXml -Encoding UTF8
Write-Log "BACKUPS_CREATED=PASS ($ts)"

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

function Test-OpenClawTls13 {
    $js = @"
const fs = require('fs'), https = require('https');
const ca = fs.readFileSync('C:\\\\ai-server\\\\secrets\\\\tls\\\\minipc-local-ca.crt.pem');
const req = https.get({ host: '<MINIPC_LAN_IP>', port: 7753, path: '/', ca, rejectUnauthorized: true, timeout: 8000 }, (res) => {
  const proto = res.socket.getProtocol();
  const cert = res.socket.getPeerCertificate();
  const san = cert && cert.subjectaltname ? cert.subjectaltname : '';
  console.log('HTTP=' + res.statusCode + '|PROTO=' + proto + '|SAN=' + san);
  if (res.statusCode < 200 || res.statusCode >= 400) process.exit(2);
  if (proto !== 'TLSv1.3') process.exit(3);
  if (!san.includes('IP Address:<MINIPC_LAN_IP>')) process.exit(4);
  res.resume();
});
req.on('error', (e) => { console.error('TLS_ERR=' + e.message); process.exit(1); });
"@
    $out = & $nodeExe -e $js 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "TLS 1.3 verification failed (exit=$LASTEXITCODE): $out"
    }
    return ($out | Out-String).Trim()
}

# 5. Cutover with automatic rollback on any failure
try {
    # 5a. Stop old scheduled task and verified OpenClaw PID on 18789 FIRST
    Stop-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw' -ErrorAction SilentlyContinue
    $pids18789 = Get-NetTCPConnection -LocalPort 18789 -State Listen -ErrorAction SilentlyContinue |
                 Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($p in $pids18789) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$p" -ErrorAction SilentlyContinue
        if ($proc -and $proc.ExecutablePath -eq $nodeExe -and $proc.CommandLine -match 'openclaw\.mjs') {
            Stop-Process -Id $p -Force -ErrorAction Stop
        } else {
            throw "Port 18789 owned by unexpected process PID=$p ($($proc.ExecutablePath))"
        }
    }
    for ($i = 0; $i -lt 15; $i++) {
        if (-not (Get-NetTCPConnection -LocalPort 18789 -State Listen -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Seconds 1
    }
    if (Get-NetTCPConnection -LocalPort 18789 -State Listen -ErrorAction SilentlyContinue) {
        throw "Port 18789 did not close."
    }
    Write-Log "OLD_PORT_18789_CLOSED=PASS"

    # 5b. Update Start-OpenClaw.ps1
    $newStart = @'
$ErrorActionPreference = "Stop"
$env:Path = "C:\ai-server\node24;C:\ai-server\bin;" + $env:Path

# Load FREELM_SERVER_KEY and OPENCLAW_GATEWAY_PASSWORD from C:\ai-server\secrets\.env into process env
$envFile = "C:\ai-server\secrets\.env"
if (Test-Path $envFile) {
  foreach ($line in (Get-Content $envFile)) {
    if ($line -match "^(FREELM_SERVER_KEY|OPENCLAW_GATEWAY_PASSWORD)=(.+)$") {
      $name = $Matches[1]
      $val = $Matches[2].Trim().Trim('"').Trim("'")
      [Environment]::SetEnvironmentVariable($name, $val, "Process")
    }
  }
}

& C:\ai-server\bin\openclaw.cmd gateway run
'@
    [System.IO.File]::WriteAllText($startScript, $newStart, [System.Text.UTF8Encoding]::new($false))

    # 5c. Deploy candidate openclaw.json and validate
    Copy-Item -Path $candidateCfg -Destination $liveCfg -Force
    & $nodeExe $cliMjs config validate
    if ($LASTEXITCODE -ne 0) { throw "openclaw config validate failed with exit $LASTEXITCODE" }
    Write-Log "CONFIG_SCHEMA_VALIDATION=PASS"

    # 5d. Firewall: allow 7753 only from 192.168.31.0/24, disable 18789 rule
    $fw7753 = Get-NetFirewallRule -DisplayName 'MiniPC-AI-OpenClaw-7753-LAN' -ErrorAction SilentlyContinue
    if (-not $fw7753) {
        New-NetFirewallRule -DisplayName 'MiniPC-AI-OpenClaw-7753-LAN' `
            -Direction Inbound -Action Allow -Protocol TCP -LocalPort 7753 `
            -RemoteAddress '192.168.31.0/24' -Profile Any -Enabled True | Out-Null
    } else {
        Set-NetFirewallRule -DisplayName 'MiniPC-AI-OpenClaw-7753-LAN' `
            -Enabled True -RemoteAddress '192.168.31.0/24' -Profile Any | Out-Null
    }
    Disable-NetFirewallRule -DisplayName 'MiniPC-AI-OpenClaw-LAN' -ErrorAction SilentlyContinue
    Write-Log "LAN_RESTRICTION=PASS"

    # 5e. Start scheduled task and wait for verified OpenClaw PID on 7753
    Start-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw'
    $gwPid = $null
    for ($i = 0; $i -lt 25; $i++) {
        Start-Sleep -Seconds 1
        $gwPid = Get-VerifiedOpenClawPid -Port 7753
        if ($gwPid) { break }
    }
    if (-not $gwPid) {
        throw "OpenClaw did not start listening on port 7753 within 25s."
    }
    Write-Log "PORT_7753=PASS"
    Write-Log "GATEWAY_PROCESS_IDENTITY=PASS (PID=$gwPid)"

    # 5f. Verify trusted TLS 1.3 handshake & peer IP SAN
    $tlsInfo = Test-OpenClawTls13
    Write-Log "HTTPS_HANDSHAKE=PASS ($tlsInfo)"
    Write-Log "CERTIFICATE_IP_SAN=PASS"

    # 5g. Gateway restart test
    Stop-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw' -ErrorAction SilentlyContinue
    Stop-Process -Id $gwPid -Force -ErrorAction Stop
    for ($i = 0; $i -lt 15; $i++) {
        if (-not (Get-NetTCPConnection -LocalPort 7753 -State Listen -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Seconds 1
    }
    Start-ScheduledTask -TaskName 'MiniPC-AI-OpenClaw'
    $newPid = $null
    for ($i = 0; $i -lt 25; $i++) {
        Start-Sleep -Seconds 1
        $cand = Get-VerifiedOpenClawPid -Port 7753
        if ($cand -and $cand -ne $gwPid) { $newPid = $cand; break }
    }
    if (-not $newPid) {
        throw "Gateway restart test failed: new PID did not listen on 7753 within 25s."
    }
    $tlsInfo2 = Test-OpenClawTls13
    Write-Log "GATEWAY_RESTART_TEST=PASS (oldPID=$gwPid, newPID=$newPid, $tlsInfo2)"
    Write-Log "CUTOVER_PASS=1"
} catch {
    Write-Log "ORIGINAL_ERROR: $($_.Exception.Message)"
    Write-Warning "Initiating automatic rollback..."
    & 'C:\ai-server\scripts\Rollback-OpenClaw-7753.ps1'
    throw
}

