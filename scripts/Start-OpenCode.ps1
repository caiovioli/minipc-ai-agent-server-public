$ErrorActionPreference = 'Stop'
$envFile = 'C:\ai-server\secrets\.env'
$logFile = 'C:\ai-server\logs\opencode.log'
$stopFile = 'C:\ai-server\logs\opencode.stop'
$opencodeExe = 'C:\ai-server\bin\opencode.exe'

if (Test-Path $stopFile) { Remove-Item $stopFile -Force -ErrorAction SilentlyContinue }

$env:PATH = "C:\ai-server\bin;C:\Program Files\Git\cmd;C:\Program Files\GitHub CLI;C:\node_env\node-v20.11.1-win-x64;$env:PATH"

function Import-OpenCodeSecrets {
  param([string]$Path)
  if (-not (Test-Path $Path)) { throw "Missing env file: $Path" }
  $allowed = @('OPENCODE_PASSWORD', 'FREELM_SERVER_KEY')
  foreach ($line in Get-Content $Path) {
    $t = $line.Trim()
    if (-not $t -or $t.StartsWith('#')) { continue }
    $idx = $t.IndexOf('=')
    if ($idx -gt 0) {
      $k = $t.Substring(0, $idx).Trim()
      $v = $t.Substring($idx + 1).Trim()
      if (($allowed -contains $k) -and ($v.Length -gt 0)) {
        [Environment]::SetEnvironmentVariable($k, $v, 'Process')
      }
    }
  }
  [Environment]::SetEnvironmentVariable('OPENCODE_DISABLE_FREE_MODELS', '1', 'Process')
}

while (-not (Test-Path $stopFile)) {
  try {
    Import-OpenCodeSecrets -Path $envFile
    if ((Test-Path $logFile) -and ((Get-Item $logFile).Length -gt 5MB)) {
      Move-Item $logFile "$logFile.1" -Force
    }
    $ts = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $logFile -Value "[$ts] Starting OpenCode server on 0.0.0.0:4096..."
    $psi = [System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $opencodeExe
    $psi.Arguments = 'serve --hostname 0.0.0.0 --port 4096 --print-logs --log-level info'
    $psi.WorkingDirectory = 'C:\ai-server\workspaces'
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $outTask = $proc.StandardOutput.ReadToEndAsync()
    $errTask = $proc.StandardError.ReadToEndAsync()
    $proc.WaitForExit()
    if ($outTask.Result) { Add-Content -Path $logFile -Value $outTask.Result }
    if ($errTask.Result) { Add-Content -Path $logFile -Value $errTask.Result }
    $ts2 = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $logFile -Value "[$ts2] OpenCode exited with code $($proc.ExitCode)"
  } catch {
    $tsErr = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $logFile -Value "[$tsErr] Supervisor error: $($_.Exception.Message)"
  }
  if (-not (Test-Path $stopFile)) { Start-Sleep -Seconds 3 }
}
