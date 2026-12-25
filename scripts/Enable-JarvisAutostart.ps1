$ErrorActionPreference = 'Stop'

$pwsh = (Get-Command pwsh).Source
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
$principal = New-ScheduledTaskPrincipal -UserId "<WINDOWS_USER>" -LogonType S4U -RunLevel Highest
$trigger = New-ScheduledTaskTrigger -AtStartup

$actJarvis = New-ScheduledTaskAction -Execute $pwsh -Argument '-NoProfile -NonInteractive -WindowStyle Hidden -File "C:\ai-server\scripts\Start-JarvisOrchestrator.ps1"' -WorkingDirectory "C:\ai-server\scripts"
$actTop = New-ScheduledTaskAction -Execute $pwsh -Argument '-NoProfile -NonInteractive -WindowStyle Hidden -File "C:\ai-server\scripts\Start-TopCommandCenter.ps1"' -WorkingDirectory "C:\ai-server\scripts"

Set-ScheduledTask -TaskName "MiniPC-AI-Jarvis" -Action $actJarvis -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
Set-ScheduledTask -TaskName "MiniPC-AI-TopCommandCenter" -Action $actTop -Trigger $trigger -Principal $principal -Settings $settings | Out-Null

Write-Host "OK: MiniPC-AI-Jarvis e MiniPC-AI-TopCommandCenter atualizadas para AtStartup (pwsh + S4U + Highest)." -ForegroundColor Green
Get-ScheduledTask -TaskName "MiniPC-AI-Jarvis", "MiniPC-AI-TopCommandCenter" | Select-Object TaskName, State, @{N='Trigger';E={$_.Triggers[0].CimClass.CimClassName}}, @{N='LogonType';E={$_.Principal.LogonType}} | Format-Table -AutoSize

