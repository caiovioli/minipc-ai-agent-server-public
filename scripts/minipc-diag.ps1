<#
.SYNOPSIS
  Read-only diagnostic wrapper for Mini-PC DESKTOP-H99S3IU.
  Safe for autonomous OpenClaw execution (zero secrets, zero destructive actions).
#>
param(
    [ValidateSet('system','ports','tasks','ollama','services','files','all')]
    [string]$Action = 'system'
)

$ErrorActionPreference = 'Stop'

function Show-System {
    $os = Get-CimInstance Win32_OperatingSystem
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
    $drive = Get-PSDrive C
    [PSCustomObject]@{
        Hostname   = $env:COMPUTERNAME
        User       = $env:USERNAME
        CPU        = $cpu.Name.Trim()
        Cores      = $cpu.NumberOfCores
        RAMTotalGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
        RAMFreeGB  = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
        DiskCFreeGB = [math]::Round($drive.Free / 1GB, 2)
    } | ConvertTo-Json -Compress
}

function Show-Ports {
    Get-NetTCPConnection -LocalPort 4000,4096,7753,7754,11434,11435,11436,3307 -State Listen -ErrorAction SilentlyContinue |
        Select-Object LocalAddress,LocalPort,OwningProcess |
        ConvertTo-Json -Compress
}

function Show-Tasks {
    Get-ScheduledTask -TaskName 'MiniPC-AI-*' -ErrorAction SilentlyContinue | ForEach-Object {
        $info = Get-ScheduledTaskInfo -TaskName $_.TaskName -TaskPath $_.TaskPath -ErrorAction SilentlyContinue
        [PSCustomObject]@{
            TaskName = $_.TaskName
            State = "$($_.State)"
            LastTaskResult = ('0x{0:X8}' -f $info.LastTaskResult)
        }
    } | ConvertTo-Json -Compress
}

function Show-Ollama {
    $nodes = @(
        @{ Name = 'local'; Port = 11434 },
        @{ Name = 'avell'; Port = 11435 },
        @{ Name = 'lianli'; Port = 11436 }
    )
    $res = foreach ($n in $nodes) {
        try {
            $tags = Invoke-RestMethod -Uri ("http://127.0.0.1:$($n.Port)/api/tags") -TimeoutSec 3
            $m = @($tags.models | ForEach-Object { $_.name })
            [PSCustomObject]@{ Node = $n.Name; Port = $n.Port; Status = 'UP'; ModelCount = $m.Count; Models = $m }
        } catch {
            [PSCustomObject]@{ Node = $n.Name; Port = $n.Port; Status = 'DOWN'; Error = $_.Exception.Message }
        }
    }
    $res | ConvertTo-Json -Compress
}

function Show-Files {
    $dirs = @('C:\ai-server\logs', 'C:\ai-server\config')
    $out = foreach ($d in $dirs) {
        if (Test-Path $d) {
            $items = Get-ChildItem -Path $d -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -notmatch '\.env|secret' } |
                Select-Object Name, Length
            [PSCustomObject]@{ Dir = $d; Files = @($items) }
        }
    }
    $out | ConvertTo-Json -Compress -Depth 3
}

function Show-Services {
    $ts = Get-Service -Name 'Tailscale' -ErrorAction SilentlyContinue
    [PSCustomObject]@{
        TailscaleService = if ($ts) { "$($ts.Status)/$($ts.StartType)" } else { 'MISSING' }
    } | ConvertTo-Json -Compress
}

switch ($Action) {
    'system'   { Show-System }
    'ports'    { Show-Ports }
    'tasks'    { Show-Tasks }
    'ollama'   { Show-Ollama }
    'services' { Show-Services }
    'files'    { Show-Files }
    'all'      { Show-System; Show-Ports; Show-Tasks; Show-Ollama; Show-Services; Show-Files }
}
