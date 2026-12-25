$ErrorActionPreference = 'Stop'
$envFile = 'C:\ai-server\secrets\.env'
$ocPass = ((Get-Content $envFile | Where-Object { $_ -match '^OPENCODE_PASSWORD=' }) -replace '^OPENCODE_PASSWORD=','').Trim()

$freelm = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/health' -TimeoutSec 5
Write-Host "FreeLM: $($freelm.status) v$($freelm.version) keys=$($freelm.keys.Count)"

$pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("opencode:$ocPass"))
$oc = Invoke-RestMethod -Uri 'http://127.0.0.1:4096/api/info' -Headers @{ Authorization = "Basic $pair" } -TimeoutSec 5
Write-Host "OpenCode: OK ($($oc | ConvertTo-Json -Compress))"
