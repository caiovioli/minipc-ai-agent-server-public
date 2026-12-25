<#
.SYNOPSIS
  Non-blocking async task manager for OpenCode v2.5.1 API (http://127.0.0.1:4096).
  Supports per-task effort levels and never blocks the main OpenClaw conversation.
#>
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("start", "status", "result", "list")]
  [string]$Action,
  [string]$SessionId = "",
  [string]$Title = "IA-FIRST Async Task",
  [string]$Prompt = "",
  [string]$WorkDir = "C:\ai-server\workspaces",
  [ValidateSet("instant", "medium", "high", "max", "auto")]
  [string]$Effort = "auto"
)

$ErrorActionPreference = "Stop"
$taskDir = "C:\ai-server\logs\async-tasks"
New-Item -ItemType Directory -Force -Path $taskDir | Out-Null

function Get-OpenCodeAuthHeader {
  $envLines = Get-Content "C:\ai-server\secrets\.env"
  $ocPass = (($envLines | Where-Object { $_ -match "^OPENCODE_PASSWORD=" }) -replace "^OPENCODE_PASSWORD=", "").Trim().Trim('"').Trim("'")
  $pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("opencode:$ocPass"))
  return @{ Authorization = "Basic $pair" }
}

$headers = Get-OpenCodeAuthHeader
$baseUrl = "http://127.0.0.1:4096"

switch ($Action) {
  "start" {
    if ([string]::IsNullOrWhiteSpace($Prompt)) { throw "Parameter -Prompt is required for -Action start." }
    if (-not (Test-Path $WorkDir)) { New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null }

    $sessBody = @{ title = $Title } | ConvertTo-Json -Compress
    $sess = Invoke-RestMethod -Uri "$baseUrl/session" -Method Post -Headers $headers -ContentType "application/json" -Body $sessBody -TimeoutSec 15
    $sid = $sess.id

    $effortHint = switch ($Effort) {
      "instant" { "Modo de esforco: INSTANTANEO. Seja direto e objetivo, sem etapas extras." }
      "medium"  { "Modo de esforco: MEDIO. Execute com verificacao padrao." }
      "high"    { "Modo de esforco: ALTO. Investigue em profundidade e valide os arquivos criados." }
      "max"     { "Modo de esforco: MAXIMO. Realize analise exaustiva, validacao rigorosa e revise inconsistencias." }
      default   { "Modo de esforco: AUTOMATICO. Ajuste a profundidade conforme a complexidade da tarefa." }
    }
    $fullPrompt = "Diretorio alvo: $WorkDir`n$effortHint`n`nTarefa: $Prompt"

    $metaFile = Join-Path $taskDir "$sid.json"
    [pscustomobject]@{
      sessionId = $sid
      title = $Title
      workDir = $WorkDir
      effort = $Effort
      status = "running"
      startedAt = (Get-Date).ToString("o")
      finishedAt = $null
      error = $null
    } | ConvertTo-Json -Depth 4 | Set-Content -Path $metaFile -Encoding UTF8

    # Spawn detached worker script so start returns immediately
    $workerScript = Join-Path $taskDir "$sid.worker.ps1"
    $workerCode = @"
`$ErrorActionPreference = "Stop"
`$metaFile = '$metaFile'
try {
  `$envLines = Get-Content "C:\ai-server\secrets\.env"
  `$ocPass = ((`$envLines | Where-Object { `$_ -match "^OPENCODE_PASSWORD=" }) -replace "^OPENCODE_PASSWORD=", "").Trim().Trim('"').Trim("'")
  `$pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("opencode:`$ocPass"))
  `$hdr = @{ Authorization = "Basic `$pair" }
  `$body = @{
    parts = @(@{ type = "text"; text = @'
$fullPrompt
'@ })
  } | ConvertTo-Json -Depth 6
  `$resp = Invoke-RestMethod -Uri "$baseUrl/session/$sid/message" -Method Post -Headers `$hdr -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes(`$body)) -TimeoutSec 240
  `$m = Get-Content `$metaFile -Raw | ConvertFrom-Json
  `$m.status = "completed"
  `$m.finishedAt = (Get-Date).ToString("o")
  `$m | ConvertTo-Json -Depth 4 | Set-Content -Path `$metaFile -Encoding UTF8
} catch {
  `$m = Get-Content `$metaFile -Raw | ConvertFrom-Json
  `$m.status = "error"
  `$m.error = `$_.Exception.Message
  `$m.finishedAt = (Get-Date).ToString("o")
  `$m | ConvertTo-Json -Depth 4 | Set-Content -Path `$metaFile -Encoding UTF8
}
"@
    Set-Content -Path $workerScript -Value $workerCode -Encoding UTF8
    Start-Process -FilePath "pwsh.exe" -ArgumentList "-NoProfile","-File",$workerScript -WindowStyle Hidden

    [pscustomobject]@{
      sessionId = $sid
      title = $Title
      effort = $Effort
      status = "running"
    } | ConvertTo-Json -Depth 3
  }
  "status" {
    if ([string]::IsNullOrWhiteSpace($SessionId)) { throw "Parameter -SessionId is required for -Action status." }
    $metaFile = Join-Path $taskDir "$SessionId.json"
    if (Test-Path $metaFile) {
      Get-Content $metaFile -Raw
    } else {
      $s = Invoke-RestMethod -Uri "$baseUrl/session/$SessionId" -Headers $headers -TimeoutSec 10
      $s | ConvertTo-Json -Depth 4
    }
  }
  "result" {
    if ([string]::IsNullOrWhiteSpace($SessionId)) { throw "Parameter -SessionId is required for -Action result." }
    $msgs = Invoke-RestMethod -Uri "$baseUrl/session/$SessionId/message" -Headers $headers -TimeoutSec 15
    $lastAssistant = @($msgs) | Where-Object { $_.info.role -eq "assistant" } | Select-Object -Last 1
    $textParts = @()
    if ($lastAssistant -and $lastAssistant.parts) {
      foreach ($p in $lastAssistant.parts) {
        if ($p.type -eq "text" -and $p.text) { $textParts += $p.text }
      }
    }
    $metaFile = Join-Path $taskDir "$SessionId.json"
    $meta = if (Test-Path $metaFile) { Get-Content $metaFile -Raw | ConvertFrom-Json } else { $null }
    [pscustomobject]@{
      sessionId = $SessionId
      status = $(if ($meta) { $meta.status } else { "unknown" })
      effort = $(if ($meta) { $meta.effort } else { "unknown" })
      text = ($textParts -join "`n")
    } | ConvertTo-Json -Depth 5
  }
  "list" {
    $items = Get-ChildItem -Path $taskDir -Filter "*.json" -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 15 |
      ForEach-Object { Get-Content $_.FullName -Raw | ConvertFrom-Json }
    @($items) | ConvertTo-Json -Depth 4
  }
}
