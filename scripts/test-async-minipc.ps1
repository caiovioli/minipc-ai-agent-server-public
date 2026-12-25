$ErrorActionPreference = "Stop"
$env:Path = "C:\ai-server\node24;C:\ai-server\bin;" + $env:Path

Write-Output "=== STEP A: DISPATCH 3 PARALLEL ASYNC TASKS VIA OPENCLAW ==="
$p1 = "Use exec para iniciar 3 tarefas paralelas independentes no OpenCode (nao aguarde terminarem, apenas dispare as 3 e retorne os sessionIds): (1) pwsh -NoProfile -File C:\ai-server\scripts\opencode-async.ps1 -Action start -Title 'Async1' -Prompt 'Crie o arquivo C:\ai-server\workspaces\async-test-1\t1.txt com o texto ASYNC_OK_1' -WorkDir 'C:\ai-server\workspaces\async-test-1' -Effort instant (2) pwsh -NoProfile -File C:\ai-server\scripts\opencode-async.ps1 -Action start -Title 'Async2' -Prompt 'Crie o arquivo C:\ai-server\workspaces\async-test-2\t2.txt com o texto ASYNC_OK_2' -WorkDir 'C:\ai-server\workspaces\async-test-2' -Effort medium (3) pwsh -NoProfile -File C:\ai-server\scripts\opencode-async.ps1 -Action start -Title 'Async3' -Prompt 'Crie o arquivo C:\ai-server\workspaces\async-test-3\t3.txt com o texto ASYNC_OK_3' -WorkDir 'C:\ai-server\workspaces\async-test-3' -Effort high"
$r1 = & C:\ai-server\bin\openclaw.cmd agent --agent main --session-id "homolog-async" --thinking off --timeout 90 --json --message $p1 2>&1
$r1 | Select-String -Pattern "schemaChars|promptTokens|sessionId|text|durationMs" | Select-Object -First 12

Write-Output "=== STEP B: CONTINUOUS CONVERSATION WHILE TASKS RUN ==="
$r2 = & C:\ai-server\bin\openclaw.cmd agent --agent main --session-id "homolog-async" --thinking off --timeout 60 --json --message "Enquanto as 3 tarefas rodam em segundo plano, responda em 1 frase curta em portugues: qual o papel do OpenCode no MINI-PC?" 2>&1
$r2 | Select-String -Pattern '"text":|"durationMs":' | Select-Object -First 4

Write-Output "=== STEP C: CHECK STATUS LIST VIA OPENCLAW ==="
$r3 = & C:\ai-server\bin\openclaw.cmd agent --agent main --session-id "homolog-async" --thinking off --timeout 60 --json --message "Consulte o status das tarefas em segundo plano rodando 'pwsh -NoProfile -File C:\ai-server\scripts\opencode-async.ps1 -Action list' e resuma em portugues." 2>&1
$r3 | Select-String -Pattern '"text":|"durationMs":' | Select-Object -First 4

Write-Output "=== STEP D: WAIT FOR COMPLETION & VERIFY ARTIFACTS ==="
for ($i=0; $i -lt 30; $i++) {
  $list = & pwsh -NoProfile -File C:\ai-server\scripts\opencode-async.ps1 -Action list | ConvertFrom-Json
  $running = @($list | Where-Object { $_.title -in @("Async1","Async2","Async3") -and $_.status -eq "running" })
  if ($running.Count -eq 0) { break }
  Start-Sleep -Seconds 2
}
& pwsh -NoProfile -File C:\ai-server\scripts\opencode-async.ps1 -Action list | ConvertFrom-Json | Where-Object { $_.title -in @("Async1","Async2","Async3") } | Select-Object sessionId, title, effort, status | Format-Table -AutoSize
foreach ($f in @("C:\ai-server\workspaces\async-test-1\t1.txt","C:\ai-server\workspaces\async-test-2\t2.txt","C:\ai-server\workspaces\async-test-3\t3.txt")) {
  if (Test-Path $f) { Write-Output ("FILE OK: $f -> " + (Get-Content $f -Raw).Trim()) } else { Write-Output ("FILE MISSING: $f") }
}
