<#
.SYNOPSIS
  Starts Chromium with CDP (127.0.0.1:9222) and persistent profile for DeepSeek Web (https://chat.deepseek.com).
#>
$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 9222 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
  Write-Output "DeepSeek Chromium already listening on 127.0.0.1:9222 (PID=$($existing.OwningProcess))."
  exit 0
}

$chromeExe = "$env:LOCALAPPDATA\ms-playwright\chromium-1260\chrome-win64\chrome.exe"
if (-not (Test-Path $chromeExe)) {
  throw "Chromium not found at $chromeExe"
}

$profileDir = 'C:\ai-server\state\deepseek-browser-profile'
if (-not (Test-Path $profileDir)) { New-Item -ItemType Directory -Force -Path $profileDir | Out-Null }

Start-Process -FilePath $chromeExe -ArgumentList @(
  '--remote-debugging-port=9222',
  '--remote-debugging-address=127.0.0.1',
  "--user-data-dir=$profileDir",
  '--no-first-run',
  '--no-default-browser-check',
  'https://chat.deepseek.com'
)

for ($i = 0; $i -lt 15; $i++) {
  Start-Sleep -Seconds 1
  $check = Get-NetTCPConnection -LocalPort 9222 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($check) {
    Write-Output "DeepSeek Chromium started on 127.0.0.1:9222 (PID=$($check.OwningProcess)). Faça login em https://chat.deepseek.com na janela aberta."
    exit 0
  }
}
throw "Chromium started but port 9222 did not open within 15s."
