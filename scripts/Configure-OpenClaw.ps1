$ErrorActionPreference = "Stop"
$env:Path = "C:\ai-server\node24;C:\ai-server\bin;" + $env:Path

# 1. Disable unused bundled plugins + configure FreeLM provider + tools.deny + concurrency=2 (async)
$pj = & C:\ai-server\bin\openclaw.cmd plugins list --json 2>$null | ConvertFrom-Json
$keep = @("ollama", "memory-core", "web-readability")
$toDisable = $pj.plugins | Where-Object { $_.enabled -eq $true -and ($keep -notcontains $_.id) } | Select-Object -ExpandProperty id

$cfgPath = "$env:USERPROFILE\.openclaw\openclaw.json"
Copy-Item $cfgPath "$cfgPath.pre-freelm.bak" -Force
$cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json

if (-not $cfg.plugins) { $cfg | Add-Member -NotePropertyName "plugins" -NotePropertyValue ([pscustomobject]@{}) -Force }
if (-not $cfg.plugins.entries) { $cfg.plugins | Add-Member -NotePropertyName "entries" -NotePropertyValue ([pscustomobject]@{}) -Force }
foreach ($id in $toDisable) {
  if ($cfg.plugins.entries.PSObject.Properties.Name -contains $id) {
    $cfg.plugins.entries.$id | Add-Member -NotePropertyName "enabled" -NotePropertyValue $false -Force
  } else {
    $cfg.plugins.entries | Add-Member -NotePropertyName $id -NotePropertyValue ([pscustomobject]@{ enabled = $false }) -Force
  }
}

$denyTools = @(
  "browser", "canvas", "cua_computer", "deep_research",
  "dir_fetch", "dir_list", "file_fetch", "file_write",
  "theme", "tts", "talk_voice", "skill_workshop",
  "suggest_task", "progress_card", "update_goal", "terminal",
  "image_generate", "video_generate", "cron", "node_inference",
  "github_read", "github_search", "code_execution", "x_search", "local_image"
)
$cfg.tools = [pscustomobject]@{
  profile = "coding"
  deny = $denyTools
  exec = [pscustomobject]@{
    host = "gateway"
    security = "allowlist"
    ask = "on-miss"
  }
}

$freelmModels = @(
  @{ id = "tools"; name = "FreeLM Tools (Curated)"; reasoning = $false; input = @("text"); cost = @{ input=0; output=0; cacheRead=0; cacheWrite=0 }; contextWindow = 32768; maxTokens = 4096 },
  @{ id = "auto"; name = "FreeLM Auto"; reasoning = $false; input = @("text"); cost = @{ input=0; output=0; cacheRead=0; cacheWrite=0 }; contextWindow = 32768; maxTokens = 4096 },
  @{ id = "fast"; name = "FreeLM Fast"; reasoning = $false; input = @("text"); cost = @{ input=0; output=0; cacheRead=0; cacheWrite=0 }; contextWindow = 32768; maxTokens = 4096 },
  @{ id = "reasoning"; name = "FreeLM Reasoning"; reasoning = $true; input = @("text"); cost = @{ input=0; output=0; cacheRead=0; cacheWrite=0 }; contextWindow = 32768; maxTokens = 4096 }
)
$cfg | Add-Member -NotePropertyName "models" -NotePropertyValue ([pscustomobject]@{
  mode = "merge"
  providers = [pscustomobject]@{
    freelm = [pscustomobject]@{
      baseUrl = "http://127.0.0.1:4000/v1"
      apiKey = '${FREELM_SERVER_KEY}'
      api = "openai-completions"
      models = $freelmModels
    }
  }
}) -Force

$cfg.agents.defaults = [pscustomobject]@{
  workspace = "C:\ai-server\workspaces\ia-first"
  model = [pscustomobject]@{
    primary = "freelm/tools"
    fallbacks = @("freelm/auto", "freelm/fast")
  }
  maxConcurrent = 2
  subagents = [pscustomobject]@{
    maxConcurrent = 2
    model = "freelm/tools"
  }
}

$cfg | ConvertTo-Json -Depth 15 | Set-Content -Path $cfgPath -Encoding UTF8
& C:\ai-server\bin\openclaw.cmd config validate 2>&1
Write-Output ("validate exit: " + $LASTEXITCODE)

# 2. Allowlist C:\ai-server\scripts\* and pwsh.exe
$pwshPath = (Get-Command pwsh).Source
& C:\ai-server\bin\openclaw.cmd approvals allowlist add --agent main "C:\ai-server\scripts\*" 2>&1 | Out-Null
& C:\ai-server\bin\openclaw.cmd approvals allowlist add --agent main $pwshPath 2>&1 | Out-Null
Write-Output "Allowlist configured."

# 3. Inspect OpenCode /doc (OpenAPI) paths for async prompt endpoint
$envLines = Get-Content "C:\ai-server\secrets\.env"
$ocPass = (($envLines | Where-Object { $_ -match "^OPENCODE_PASSWORD=" }) -replace "^OPENCODE_PASSWORD=", "").Trim().Trim('"').Trim("'")
$pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("opencode:$ocPass"))
try {
  $doc = Invoke-RestMethod -Uri "http://127.0.0.1:4096/doc" -Headers @{ Authorization = "Basic $pair" } -TimeoutSec 10
  $doc.paths.PSObject.Properties.Name | Where-Object { $_ -match "session" } | Select-Object -First 20
} catch {
  Write-Output ("OpenCode /doc check: " + $_.Exception.Message)
}
