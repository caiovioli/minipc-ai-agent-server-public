$ErrorActionPreference = 'Stop'
$envFile = 'C:\ai-server\secrets\.env'
$logFile = 'C:\ai-server\logs\freelm.log'
$stopFile = 'C:\ai-server\logs\freelm.stop'
$nodeExe = 'C:\ai-server\node\node.exe'
$serverScript = 'C:\ai-server\scripts\freelm-server.mjs'

if (Test-Path $stopFile) { Remove-Item $stopFile -Force -ErrorAction SilentlyContinue }

function Import-EnvFile {
  param([string]$Path)
  if (-not (Test-Path $Path)) { throw "Missing env file: $Path" }
  foreach ($line in Get-Content $Path) {
    $t = $line.Trim()
    if (-not $t -or $t.StartsWith('#')) { continue }
    $idx = $t.IndexOf('=')
    if ($idx -gt 0) {
      $k = $t.Substring(0, $idx).Trim()
      $v = $t.Substring($idx + 1).Trim()
      if ($v.Length -gt 0) {
        [Environment]::SetEnvironmentVariable($k, $v, 'Process')
      }
    }
  }
}

while (-not (Test-Path $stopFile)) {
  try {
    Import-EnvFile -Path $envFile
    if ((Test-Path $logFile) -and ((Get-Item $logFile).Length -gt 5MB)) {
      Move-Item $logFile "$logFile.1" -Force
    }
    $ts = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $logFile -Value "[$ts] Starting FreeLM resilient wrapper on 127.0.0.1:4000..."
    $cmdLine = "`"`"$nodeExe`" `"$serverScript`" >> `"$logFile`" 2>&1`""
    $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', $cmdLine) -WorkingDirectory 'C:\ai-server\freelm' -WindowStyle Hidden -PassThru
    $proc.WaitForExit()
    $ts2 = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $logFile -Value "[$ts2] FreeLM exited with code $($proc.ExitCode)"
  } catch {
    $tsErr = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $logFile -Value "[$tsErr] Supervisor error: $($_.Exception.Message)"
  }
  if (-not (Test-Path $stopFile)) { Start-Sleep -Seconds 3 }
}
