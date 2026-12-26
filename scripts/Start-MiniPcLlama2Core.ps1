$ErrorActionPreference = 'Stop'
$existing = Get-NetTCPConnection -LocalPort 11438 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "Mini-PC 2-core llama-server already listening on 127.0.0.1:11438 (PID=$($existing.OwningProcess))."
    exit 0
}
$exe = 'C:\ai-server\llama-cpp\llama-server.exe'
$model = 'C:\ai-server\models-1core\Qwen2.5-3B-Instruct-Q4_K_M.gguf'
if (-not (Test-Path $exe)) { throw "Missing $exe" }
if (-not (Test-Path $model)) { throw "Missing $model" }
$cmd = "`"$exe`" -m `"$model`" --host 127.0.0.1 --port 11438 --threads 2 --threads-batch 2 -c 2048 --reasoning-budget 0"
$res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
Start-Sleep -Seconds 2
$check = Get-NetTCPConnection -LocalPort 11438 -State Listen -ErrorAction SilentlyContinue
if (-not $check) { throw "Failed to start llama-server on 127.0.0.1:11438 (ReturnValue=$($res.ReturnValue))" }
try {
    $p = Get-Process -Id $check.OwningProcess -ErrorAction SilentlyContinue
    if ($p) {
        $p.ProcessorAffinity = 3
        $p.PriorityClass = 'BelowNormal'
    }
} catch {}
Write-Output "Mini-PC 2-core Qwen2.5-3B started persistently on 127.0.0.1:11438 (PID=$($check.OwningProcess), Affinity=3)."
