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