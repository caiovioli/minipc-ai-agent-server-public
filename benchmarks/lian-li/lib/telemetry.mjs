import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export const OLLAMA_URL = process.env.OLLAMA_HOST_URL || 'http://127.0.0.1:11434';
export const OLLAMA_EXE = 'C:\\Users\\VIOLI\\AppData\\Local\\Programs\\Ollama\\ollama.exe';

export async function fetchJson(path, opts = {}) {
  const { method = 'GET', body = null, timeoutMs = 10000 } = opts;
  const res = await fetch(`${OLLAMA_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} on ${path}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return res.json();
}

export async function getOllamaTags() {
  return fetchJson('/api/tags', { timeoutMs: 8000 });
}

export async function getOllamaPs() {
  return fetchJson('/api/ps', { timeoutMs: 8000 });
}

export async function unloadAllModels() {
  const ps = await getOllamaPs().catch(() => ({ models: [] }));
  for (const m of ps.models || []) {
    await fetchJson('/api/generate', {
      method: 'POST',
      body: { model: m.name, keep_alive: 0 },
      timeoutMs: 15000,
    }).catch(() => {});
  }
  // Wait briefly for llama-server to exit
  for (let i = 0; i < 10; i++) {
    const cur = await getOllamaPs().catch(() => ({ models: [] }));
    if (!cur.models || cur.models.length === 0) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

export async function getNvidiaMetrics() {
  const { stdout } = await execFileAsync(
    'nvidia-smi',
    [
      '--query-gpu=memory.total,memory.used,memory.free,utilization.gpu,utilization.memory,temperature.gpu,power.draw',
      '--format=csv,noheader,nounits',
    ],
    { timeout: 8000 }
  );
  const parts = stdout.trim().split('\n')[0].split(',').map((s) => Number.parseFloat(s.trim()));
  return {
    vram_total_mib: parts[0] ?? null,
    vram_used_mib: parts[1] ?? null,
    vram_free_mib: parts[2] ?? null,
    gpu_util_pct: parts[3] ?? null,
    gpu_mem_util_pct: parts[4] ?? null,
    gpu_temp_c: parts[5] ?? null,
    gpu_power_w: Number.isFinite(parts[6]) ? parts[6] : null,
  };
}

const PS_TELEMETRY_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
$procs = Get-Process -Name ollama,llama-server | Select-Object Id, ProcessName, @{N='ws_mb';E={[math]::Round($_.WorkingSet64/1MB,1)}}, @{N='pm_mb';E={[math]::Round($_.PrivateMemorySize64/1MB,1)}}
$gpuMap = @{}
$samples = (Get-Counter -Counter '\\GPU Adapter Memory(*)\\Dedicated Usage','\\GPU Adapter Memory(*)\\Shared Usage').CounterSamples
foreach ($s in $samples) {
  if ($s.Path -match 'gpu adapter memory\\(([^)]+)\\)\\\\(dedicated|shared) usage') {
    $luid = $matches[1]
    $kind = $matches[2]
    if (-not $gpuMap.ContainsKey($luid)) { $gpuMap[$luid] = @{ luid = $luid; dedicated_mib = 0; shared_mib = 0 } }
    $gpuMap[$luid][($kind + '_mib')] = [math]::Round($s.CookedValue / 1MB, 1)
  }
}
[pscustomobject]@{
  ram_total_mb = [math]::Round($os.TotalVisibleMemorySize / 1024, 1)
  ram_free_mb  = [math]::Round($os.FreePhysicalMemory / 1024, 1)
  commit_total_mb = [math]::Round($os.TotalVirtualMemorySize / 1024, 1)
  commit_free_mb  = [math]::Round($os.FreeVirtualMemory / 1024, 1)
  cpu_util_pct = [math]::Round($cpu, 1)
  inference_procs = @($procs)
  gpu_adapters = @($gpuMap.Values)
} | ConvertTo-Json -Depth 4 -Compress
`.trim();

export async function getSystemAndGpuCounters(nvidiaUsedMib = null) {
  const { stdout } = await execFileAsync(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', PS_TELEMETRY_SCRIPT],
    { timeout: 10000 }
  );
  const data = JSON.parse(stdout.trim());
  const ramUsedMb = Number((data.ram_total_mb - data.ram_free_mb).toFixed(1));
  const commitUsedMb = Number((data.commit_total_mb - data.commit_free_mb).toFixed(1));
  const commitUsedPct = data.commit_total_mb > 0 ? Number(((commitUsedMb / data.commit_total_mb) * 100).toFixed(1)) : 0;

  const procs = Array.isArray(data.inference_procs) ? data.inference_procs : data.inference_procs ? [data.inference_procs] : [];
  const inferenceRamMb = Number(procs.reduce((acc, p) => acc + (p.ws_mb || 0), 0).toFixed(1));

  // Identify RTX 2060 adapter by closest dedicated_mib to nvidia-smi vram_used_mib (or largest dedicated_mib)
  const adapters = Array.isArray(data.gpu_adapters) ? data.gpu_adapters : [];
  let rtxAdapter = null;
  if (adapters.length > 0) {
    if (Number.isFinite(nvidiaUsedMib)) {
      rtxAdapter = adapters.slice().sort((a, b) => Math.abs(a.dedicated_mib - nvidiaUsedMib) - Math.abs(b.dedicated_mib - nvidiaUsedMib))[0];
    } else {
      rtxAdapter = adapters.slice().sort((a, b) => b.dedicated_mib - a.dedicated_mib)[0];
    }
  }

  return {
    ram_total_mb: data.ram_total_mb,
    ram_free_mb: data.ram_free_mb,
    ram_used_mb: ramUsedMb,
    commit_used_mb: commitUsedMb,
    commit_used_pct: commitUsedPct,
    cpu_util_pct: data.cpu_util_pct,
    inference_procs: procs,
    inference_ram_mb: inferenceRamMb,
    wddm_dedicated_mib: rtxAdapter ? rtxAdapter.dedicated_mib : null,
    wddm_shared_mib: rtxAdapter ? rtxAdapter.shared_mib : null,
    wddm_luid: rtxAdapter ? rtxAdapter.luid : null,
  };
}

export async function sampleSnapshot(baselineRamUsedMb = null) {
  const [nv, ps] = await Promise.all([
    getNvidiaMetrics().catch(() => ({})),
    getOllamaPs().catch(() => ({ models: [] })),
  ]);
  const sys = await getSystemAndGpuCounters(nv.vram_used_mib).catch(() => ({}));
  const ramIncrementalMb =
    Number.isFinite(baselineRamUsedMb) && Number.isFinite(sys.ram_used_mb)
      ? Number((sys.ram_used_mb - baselineRamUsedMb).toFixed(1))
      : null;

  const loaded = (ps.models && ps.models[0]) || null;
  let modelGpuPct = null;
  let modelCpuPct = null;
  if (loaded && loaded.size > 0) {
    modelGpuPct = Number(((loaded.size_vram / loaded.size) * 100).toFixed(1));
    modelCpuPct = Number((100 - modelGpuPct).toFixed(1));
  }

  return {
    ts: new Date().toISOString(),
    ...nv,
    ...sys,
    ram_incremental_mb: ramIncrementalMb,
    loaded_model: loaded ? loaded.name : null,
    loaded_size_mb: loaded ? Number((loaded.size / (1024 * 1024)).toFixed(1)) : null,
    loaded_vram_mb: loaded ? Number((loaded.size_vram / (1024 * 1024)).toFixed(1)) : null,
    model_gpu_pct: modelGpuPct,
    model_cpu_pct: modelCpuPct,
  };
}

export function evaluateGuard(snap, opts = {}) {
  const {
    maxTempC = 82,
    abortTempC = 87,
    minFreeRamMb = 900,
    maxCommitPct = 92,
    maxSharedGpuMiB = 3200,
  } = opts;

  if (Number.isFinite(snap.gpu_temp_c) && snap.gpu_temp_c >= abortTempC) {
    return { ok: false, severity: 'abort', reason: `GPU_TEMP_ABORT (${snap.gpu_temp_c}C >= ${abortTempC}C)` };
  }
  if (Number.isFinite(snap.gpu_temp_c) && snap.gpu_temp_c >= maxTempC) {
    return { ok: false, severity: 'cooldown', reason: `GPU_TEMP_HIGH (${snap.gpu_temp_c}C >= ${maxTempC}C)` };
  }
  if (Number.isFinite(snap.ram_free_mb) && snap.ram_free_mb < minFreeRamMb) {
    return { ok: false, severity: 'abort', reason: `LOW_RAM (${snap.ram_free_mb} MB < ${minFreeRamMb} MB)` };
  }
  if (Number.isFinite(snap.commit_used_pct) && snap.commit_used_pct >= maxCommitPct) {
    return { ok: false, severity: 'abort', reason: `HIGH_COMMIT (${snap.commit_used_pct}% >= ${maxCommitPct}%)` };
  }
  if (Number.isFinite(snap.wddm_shared_mib) && snap.wddm_shared_mib >= maxSharedGpuMiB) {
    return { ok: false, severity: 'spillover', reason: `HIGH_SHARED_GPU (${snap.wddm_shared_mib} MiB >= ${maxSharedGpuMiB} MiB)` };
  }
  return { ok: true, severity: 'ok', reason: 'OK' };
}

export async function waitForIdleGpu(logFn = () => {}, maxWaitMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const snap = await sampleSnapshot();
    const guard = evaluateGuard(snap);
    if (!guard.ok && guard.severity === 'cooldown') {
      logFn(`Cooldown wait: ${guard.reason}`);
      await new Promise((r) => setTimeout(r, 8000));
      continue;
    }
    if (!snap.loaded_model && Number.isFinite(snap.gpu_util_pct) && snap.gpu_util_pct >= 80) {
      logFn(`External GPU busy (${snap.gpu_util_pct}%), waiting...`);
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    return snap;
  }
  return sampleSnapshot();
}
