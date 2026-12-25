try {
  $resp = Invoke-RestMethod -Uri 'http://127.0.0.1:4096/session' -Method Get -TimeoutSec 5
  Write-Output ("GET /session OK: " + ($resp | ConvertTo-Json -Depth 3))
} catch {
  Write-Output ("GET /session ERRO: " + $_.Exception.Message)
}
try {
  $resp = Invoke-RestMethod -Uri 'http://127.0.0.1:4096/' -Method Get -TimeoutSec 5
  Write-Output ("GET / OK: " + ($resp | ConvertTo-Json -Depth 3))
} catch {
  Write-Output ("GET / ERRO: " + $_.Exception.Message)
}
