<#
.SYNOPSIS
  Scoped PowerShell runner for routine IA-FIRST development inside C:\ai-server\workspaces on MINI-PC.
  Blocks VPS TopWanted, FiveM, MariaDB, secrets, destructive ops, and interpreter bypasses.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Script,
  [string]$WorkDir = "C:\ai-server\workspaces\ia-first"
)

$ErrorActionPreference = "Stop"

$forbiddenPattern = '(?i)(179\.0\.177\.146|<prod_vps_key>|id_ed25519|C:[\\/]FiveM|<PROTECTED_SERVICE>-|<PROTECTED_LAB>-|MariaDB|3307|actions-runner|<PROTECTED_SERVICE>-Backups|C:[\\/]node_env|secrets|\.env\b|OPENCLAW_GATEWAY_PASSWORD|\.key\.pem|minipc-local-ca\.key|Remove-Item|\brm\b|\bdel\b|\brmdir\b|Format-Volume|Clear-Disk|Restart-Computer|Stop-Computer|\bshutdown\b|Stop-Service|Remove-ScheduledTask|Unregister-ScheduledTask|openclaw\.json|credentials\.sqlite|auth\s+token|approvals\s+set|exec-policy\s+set|config\s+set|\.openclaw\\|Invoke-Expression|\biex\b|-EncodedCommand|FromBase64String|ScriptBlock::Create|rmSync|unlinkSync|child_process|os\.remove|os\.unlink|shutil\.rmtree|subprocess\.)'

if ($Script -match $forbiddenPattern -or $WorkDir -match $forbiddenPattern) {
  Write-Error "BLOCKED (exit 126): Forbidden pattern detected in dev-ps.ps1."
  exit 126
}

if (Test-Path $WorkDir) {
  Set-Location $WorkDir
}

$sb = [scriptblock]::Create($Script)
& $sb

