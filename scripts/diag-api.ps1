$baseUrl = "http://127.0.0.1:4096"

$paths = @(
  "/api/session",
  "/api/sessions",
  "/session",
  "/sessions",
  "/api/health",
  "/health",
  "/api",
  "/v1/session",
  "/v1/sessions"
)

foreach ($p in $paths) {
  Write-Output "=== GET $p ==="
  try {
    $r = Invoke-RestMethod -Uri "$baseUrl$p" -Method Get -TimeoutSec 5 -ErrorAction SilentlyContinue
    Write-Output ("OK: " + ($r | ConvertTo-Json -Depth 3 -Compress))
  } catch {
    Write-Output ("ERRO: " + $_.Exception.Message)
  }
}

# Tentar POST /api/session
Write-Output "=== POST /api/session ==="
try {
  $headers = @{ Authorization = "Basic opencode" }
  $body = @{ title = "test" } | ConvertTo-Json -Compress
  $r = Invoke-RestMethod -Uri "$baseUrl/api/session" -Method Post -Headers $headers -ContentType "application/json" -Body $body -TimeoutSec 5 -ErrorAction SilentlyContinue
  Write-Output ("OK: " + ($r | ConvertTo-Json -Depth 3 -Compress))
} catch {
  Write-Output ("ERRO: " + $_.Exception.Message)
}
