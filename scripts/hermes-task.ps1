<#
.SYNOPSIS
  Scoped on-demand runner for Hermes Agent on DESKTOP-H99S3IU.
  Exits immediately after completing the single-shot task (0 MB idle RAM).
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Prompt,
    [ValidateSet('freelm', 'ollama')]
    [string]$Provider = 'freelm',
    [string]$Model = '',
    [string]$WorkDir = 'C:\ai-server\workspaces\ia-first'
)

$ErrorActionPreference = 'Stop'

$forbiddenPattern = '(?i)(179\.0\.177\.146|<prod_vps_key>|id_ed25519|C:[\\/]FiveM|<PROTECTED_SERVICE>-|<PROTECTED_LAB>-|MariaDB|3307|actions-runner|<PROTECTED_SERVICE>-Backups|C:[\\/]node_env|secrets|\.env\b|OPENCLAW_GATEWAY_PASSWORD|FREELM_SERVER_KEY|OPENCODE_PASSWORD|\.key\.pem|minipc-local-ca\.key|Remove-Item|\brm\b|\bdel\b|\brmdir\b|Format-Volume|Clear-Disk|Restart-Computer|Stop-Computer|\bshutdown\b|Stop-Service|Remove-ScheduledTask|Unregister-ScheduledTask|openclaw\.json|credentials\.sqlite|auth\s+token|approvals\s+set|exec-policy\s+set|config\s+set|\.openclaw\\)'

if ($Prompt -match $forbiddenPattern -or $WorkDir -match $forbiddenPattern) {
    Write-Error "BLOCKED (exit 126): Forbidden pattern detected in hermes-task.ps1."
    exit 126
}
$fullWorkDir = [System.IO.Path]::GetFullPath($WorkDir)
if (-not $fullWorkDir.StartsWith('C:\ai-server\workspaces\', [System.StringComparison]::OrdinalIgnoreCase)) {
    Write-Error "BLOCKED (exit 126): WorkDir must be inside C:\ai-server\workspaces\."
    exit 126
}

$hermesPy = 'C:\ai-server\hermes\.venv\Scripts\python.exe'
if (-not (Test-Path $hermesPy)) {
    throw "Hermes python not found: $hermesPy"
}

$env:HERMES_API_TIMEOUT = '300'

if ($Provider -eq 'freelm') {
    if (-not $Model) { $Model = 'tools' }
    $baseUrl = 'http://127.0.0.1:4000/v1'
    $envFile = 'C:\ai-server\secrets\.env'
    $apiKey = ''
    if (Test-Path $envFile) {
        $line = (Get-Content $envFile -Encoding UTF8) | Where-Object { $_ -match '^FREELM_SERVER_KEY=(.+)$' } | Select-Object -First 1
        if ($line) {
            $apiKey = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
            $env:OPENAI_API_KEY = $apiKey
        }
    }
} else {
    if (-not $Model) { $Model = 'qwen2.5:1.5b' }
    $baseUrl = 'http://127.0.0.1:11434/v1'
    $apiKey = 'ollama-local'
    $env:OPENAI_API_KEY = $apiKey
}

try {
    & $hermesPy -m hermes_cli.main chat -q $Prompt --oneshot -Q -m $Model --provider custom --base-url $baseUrl --in $fullWorkDir --yolo
    exit $LASTEXITCODE
} finally {
    $apiKey = $null
    $env:OPENAI_API_KEY = $null
}

