$ErrorActionPreference = 'SilentlyContinue'
New-Item -ItemType File -Path 'C:\ai-server\logs\opencode.stop' -Force | Out-Null
New-Item -ItemType File -Path 'C:\ai-server\logs\freelm.stop' -Force | Out-Null

Stop-ScheduledTask -TaskName 'MiniPC-AI-OpenCode'
Stop-ScheduledTask -TaskName 'MiniPC-AI-FreeLM'
Unregister-ScheduledTask -TaskName 'MiniPC-AI-OpenCode' -Confirm:$false
Unregister-ScheduledTask -TaskName 'MiniPC-AI-FreeLM' -Confirm:$false
Remove-NetFirewallRule -DisplayName 'MiniPC-AI-OpenCode-LAN'

Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -match 'C:\\ai-server\\'
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force
}

Write-Host "Rollback complete: MiniPC-AI-* tasks, firewall rule, and C:\ai-server processes stopped/removed."
