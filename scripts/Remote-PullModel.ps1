<#
.SYNOPSIS
  Remotely installs (pulls) an Ollama model on AVELL (11435) or LIAN-LI (11436).
  NEVER installs models on the local Mini-PC (127.0.0.1:11434).
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('avell', 'lianli')]
  [string]$Node,

  [Parameter(Mandatory = $true)]
  [string]$Model
)

$ErrorActionPreference = 'Stop'
if ($Node -notin @('avell', 'lianli')) {
  throw "Proibido instalar modelos no Mini-PC local. Use -Node avell ou lianli."
}

$provider = if ($Node -eq 'avell') { 'ollama-avell' } else { 'ollama-2060' }
$endpoint = if ($Node -eq 'avell') { 'http://127.0.0.1:11435' } else { 'http://127.0.0.1:11436' }

# Try via Jarvis /provision first, fallback to direct tunnel /api/pull
try {
  $body = @{ provider = $provider; model = $Model } | ConvertTo-Json
  $res = Invoke-RestMethod -Uri 'http://127.0.0.1:7756/provision' -Method POST -ContentType 'application/json' -Body $body -TimeoutSec 240
  Write-Output ("OK via Jarvis /provision: " + ($res | ConvertTo-Json -Compress))
} catch {
  $body = @{ name = $Model; stream = $false } | ConvertTo-Json
  $res = Invoke-RestMethod -Uri "$endpoint/api/pull" -Method POST -ContentType 'application/json' -Body $body -TimeoutSec 240
  Write-Output ("OK via direct tunnel ($provider): " + ($res | ConvertTo-Json -Compress))
}

