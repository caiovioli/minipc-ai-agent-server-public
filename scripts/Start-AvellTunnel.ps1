<#
.SYNOPSIS
  Persistent auto-reconnecting SSH tunnel to AVELL Ollama (127.0.0.1:11435 -> <AVELL_LAN_IP>:11434).
  Never exits permanently on Wi-Fi drops or remote reboots.
#>
$ErrorActionPreference = 'Continue'
$sshExe = 'C:\WINDOWS\System32\OpenSSH\ssh.exe'
$keyPath = "$env:USERPROFILE\.ssh\<SSH_KEY_NAME>"
$logPath = 'C:\ai-server\avell-tunnel-error.log'

while ($true) {
  $existing = Get-NetTCPConnection -LocalPort 11435 -State Listen -ErrorAction SilentlyContinue
  if (-not $existing) {
    & $sshExe -n -N -T -i $keyPath -E $logPath `
      -o LogLevel=ERROR -o BatchMode=yes -o IdentitiesOnly=yes `
      -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes `
      -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 `
      -L 127.0.0.1:11435:127.0.0.1:11434 <AVELL_USER>@<AVELL_LAN_IP>
  }
  Start-Sleep -Seconds 10
}

