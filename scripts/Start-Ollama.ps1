$ErrorActionPreference = "Stop"
$env:OLLAMA_HOST = "127.0.0.1:11434"
$env:OLLAMA_MODELS = "C:\Users\<WINDOWS_USER>\.ollama\models"

$existing = Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
  Write-Output "Ollama already listening on 127.0.0.1:11434 (PID=$($existing.OwningProcess))."
  exit 0
}

& "C:\ai-server\ollama\ollama.exe" serve
