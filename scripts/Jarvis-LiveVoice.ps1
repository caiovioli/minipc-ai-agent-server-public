<#
.SYNOPSIS
  JARVIS-LIVE (R$ 0): Conversa por voz com o modelo jarvis/live usando síntese/reconhecimento nativo do Windows.
  Fala apenas resumos humanos curtos sem ler código ou markdown.
#>
[CmdletBinding()]
param(
  [string]$Prompt = '',
  [switch]$SpeakOnly
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.Rate = 1

function Speak-Human {
  param([string]$Text)
  $clean = ($Text -replace '```[\s\S]*?```', ' ' -replace '[*`#_~]', '' -replace 'https?://\S+', '' -replace '\s+', ' ').Trim()
  if ($clean) { $synth.Speak($clean) }
}

if ($Prompt) {
  $body = @{ model = 'live'; stream = $false; messages = @(@{ role = 'user'; content = $Prompt }) } | ConvertTo-Json -Depth 4
  $res = Invoke-RestMethod -Uri 'http://127.0.0.1:7756/v1/chat/completions' -Method POST -ContentType 'application/json' -Body $body -TimeoutSec 60
  $reply = $res.choices[0].message.content
  Write-Output "JARVIS-LIVE: $reply"
  Speak-Human $reply
  exit 0
}

if (-not $SpeakOnly) {
  Write-Host "Modo JARVIS-LIVE ativo (R$ 0). Digite ou fale; Ctrl+C para sair." -ForegroundColor Cyan
  while ($true) {
    $line = Read-Host "Você"
    if (-not $line) { continue }
    $body = @{ model = 'live'; stream = $false; messages = @(@{ role = 'user'; content = $line }) } | ConvertTo-Json -Depth 4
    $res = Invoke-RestMethod -Uri 'http://127.0.0.1:7756/v1/chat/completions' -Method POST -ContentType 'application/json' -Body $body -TimeoutSec 60
    $reply = $res.choices[0].message.content
    Write-Host "JARVIS-LIVE: $reply" -ForegroundColor Green
    Speak-Human $reply
  }
}
