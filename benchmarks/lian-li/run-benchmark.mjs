import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  OLLAMA_URL,
  fetchJson,
  getOllamaTags,
  getOllamaPs,
  unloadAllModels,
  sampleSnapshot,
  evaluateGuard,
  waitForIdleGpu,
} from './lib/telemetry.mjs';
import {
  OFFICIAL_CATALOG,
  getScreeningSuites,
  getSupervisorCpuSuites,
  buildContextProbe,
  splitThinkingAndResponse,
} from './lib/suites.mjs';
import {
  NVME_STORE,
  ARCHIVE_STORE,
  MIN_C_FREE_GIB,
  getFreeDiskGiB,
  assertNvmeReserve,
  verifyModelIntegrity,
  hydrateFromArchive,
  reconcileNvmeStorage,
} from './lib/storage.mjs';

const execFileAsync = promisify(execFile);
const ROOT = 'Z:\\AI\\ia-first\\benchmark';
const RESULTS_DIR = path.join(ROOT, 'results');
const LOGS_DIR = path.join(ROOT, 'logs');
const TMP_DIR = path.join(ROOT, 'tmp');

function parseArgs(argv) {
  const [cmd = 'help', ...rest] = argv;
  const opts = { cmd };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
      opts[k] = v;
    }
  }
  return opts;
}

async function logLine(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  await fs.mkdir(LOGS_DIR, { recursive: true });
  await fs.appendFile(path.join(LOGS_DIR, 'runner.log'), line + '\n', 'utf8').catch(() => {});
}

async function writeStatus(statusObj) {
  await fs.mkdir(RESULTS_DIR, { recursive: true });
  await fs.writeFile(
    path.join(RESULTS_DIR, 'status.json'),
    JSON.stringify({ updated_at: new Date().toISOString(), ...statusObj }, null, 2),
    'utf8'
  );
}

async function cmdInventory() {
  const tags = await getOllamaTags().catch(() => ({ models: [] }));
  const localMap = new Map((tags.models || []).map((m) => [m.name, m]));
  const cFreeGiB = await getFreeDiskGiB('C');
  const zFreeGiB = await getFreeDiskGiB('Z');
  const items = [];
  for (const c of OFFICIAL_CATALOG) {
    const loc = localMap.get(c.id);
    const archCheck = await verifyModelIntegrity(ARCHIVE_STORE, c.id, { verifyHash: false });
    items.push({
      ...c,
      local: Boolean(loc),
      local_nvme: Boolean(loc),
      archived_z: archCheck.ok,
      disk_gib: loc ? Number((loc.size / (1024 ** 3)).toFixed(2)) : (archCheck.ok ? Number((archCheck.totalBytes / (1024 ** 3)).toFixed(2)) : null),
      actual_quant: loc?.details?.quantization_level || c.quant,
      actual_params: loc?.details?.parameter_size || c.params,
      digest: loc?.digest ? loc.digest.slice(0, 19) : null,
    });
  }
  const out = { generated_at: new Date().toISOString(), c_free_gib: cFreeGiB, z_free_gib: zFreeGiB, models: items };
  await fs.mkdir(RESULTS_DIR, { recursive: true });
  await fs.writeFile(path.join(RESULTS_DIR, 'inventory.json'), JSON.stringify(out, null, 2), 'utf8');
  console.log(JSON.stringify(out, null, 2));
  return out;
}

async function pullModel(modelId, expectedGiB = 4) {
  // 1. Reuse intact model from Archive Z: without re-downloading
  const archCheck = await verifyModelIntegrity(ARCHIVE_STORE, modelId, { verifyHash: true });
  if (archCheck.ok) {
    await logLine(`Archive hit on Z: for ${modelId} (SHA-256 verified). Hydrating to NVMe C:...`);
    const hyd = await hydrateFromArchive(modelId, { verifyHash: false, checkOllamaApi: true });
    await logLine(`Hydrated ${modelId} to NVMe C: (${hyd.hydratedBlobs} blobs, ${hyd.hydratedGiB} GiB copied).`);
    return;
  }

  // 2. Enforce 40 GiB minimum free reserve on C: before pulling from internet
  const freeC = await assertNvmeReserve(expectedGiB);
  await logLine(`Pulling ${modelId} to NVMe C: (expected ~${expectedGiB} GiB, C: free ${freeC} GiB, min reserve ${MIN_C_FREE_GIB} GiB)...`);
  const res = await fetch(`${OLLAMA_URL}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: modelId, stream: true }),
    signal: AbortSignal.timeout(25 * 60 * 1000),
  });
  if (!res.ok) throw new Error(`Pull failed HTTP ${res.status}: ${await res.text()}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let lastLog = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const ln of lines) {
      if (!ln.trim()) continue;
      let evt;
      try { evt = JSON.parse(ln); } catch { continue; }
      if (evt.error) throw new Error(`Pull error for ${modelId}: ${evt.error}`);
      const now = Date.now();
      if (evt.total && evt.completed && now - lastLog > 10000) {
        const pct = ((evt.completed / evt.total) * 100).toFixed(1);
        await writeStatus({ state: 'pulling', model: modelId, progress_pct: Number(pct), status: evt.status });
        await logLine(`Pull ${modelId}: ${pct}% (${evt.status})`);
        lastLog = now;
      }
    }
  }
  const nvmeCheck = await verifyModelIntegrity(NVME_STORE, modelId, { verifyHash: true });
  if (!nvmeCheck.ok) {
    throw new Error(`NVMe integrity validation failed after pull for ${modelId}: ${nvmeCheck.reason}`);
  }
  await logLine(`Pull completed and SHA-256 verified on NVMe C:: ${modelId}`);
}

async function streamChat({ model, messages, tools, think, numCtx, maxTokens, numGpu, keepAlive = '5m', timeoutMs = 180000 }) {
  const t0 = performance.now();
  let ttftMs = null;
  let thinkingAcc = '';
  let contentAcc = '';
  let toolCalls = [];
  let finalMeta = null;

  const body = {
    model,
    messages,
    stream: true,
    keep_alive: keepAlive,
    options: {
      num_ctx: numCtx,
      num_predict: maxTokens,
      temperature: 0.2,
      ...(typeof numGpu === 'number' ? { num_gpu: numGpu } : {}),
    },
  };
  if (typeof think === 'boolean') body.think = think;
  if (tools) body.tools = tools;

  let res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok && typeof body.think === 'boolean') {
    const errTxt = await res.text().catch(() => '');
    if (res.status === 400 && /think/i.test(errTxt)) {
      delete body.think;
      res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } else {
      const err = new Error(`Chat HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
      err.status = res.status;
      err.body = errTxt;
      throw err;
    }
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const err = new Error(`Chat HTTP ${res.status}: ${txt.slice(0, 300)}`);
    err.status = res.status;
    err.body = txt;
    throw err;
  }

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const ln of lines) {
      if (!ln.trim()) continue;
      let chunk;
      try { chunk = JSON.parse(ln); } catch { continue; }
      const msg = chunk.message || {};
      const hasDelta = Boolean(msg.content || msg.thinking || (msg.tool_calls && msg.tool_calls.length));
      if (hasDelta && ttftMs === null) {
        ttftMs = Number((performance.now() - t0).toFixed(1));
      }
      if (msg.thinking) thinkingAcc += msg.thinking;
      if (msg.content) contentAcc += msg.content;
      if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
        toolCalls = toolCalls.concat(msg.tool_calls);
      }
      if (chunk.done) {
        finalMeta = chunk;
      }
    }
  }

  const wallMs = Number((performance.now() - t0).toFixed(1));
  if (ttftMs === null) ttftMs = wallMs;

  const split = splitThinkingAndResponse({ thinking: thinkingAcc, content: contentAcc });
  const loadMs = finalMeta?.load_duration ? Number((finalMeta.load_duration / 1e6).toFixed(1)) : null;
  const promptTokens = finalMeta?.prompt_eval_count ?? null;
  const promptMs = finalMeta?.prompt_eval_duration ? finalMeta.prompt_eval_duration / 1e6 : null;
  const evalTokens = finalMeta?.eval_count ?? null;
  const evalMs = finalMeta?.eval_duration ? finalMeta.eval_duration / 1e6 : null;

  const ppTps = promptTokens && promptMs > 0 ? Number((promptTokens / (promptMs / 1000)).toFixed(2)) : null;
  const tgTps = evalTokens && evalMs > 0 ? Number((evalTokens / (evalMs / 1000)).toFixed(2)) : null;

  // Estimate thinking vs response token split if thinking is present
  const totalChars = split.thinking.length + split.content.length;
  let thinkingTokens = 0;
  let responseTokens = evalTokens ?? 0;
  if (split.thinking.length > 0 && evalTokens > 0 && totalChars > 0) {
    thinkingTokens = Math.round(evalTokens * (split.thinking.length / totalChars));
    responseTokens = Math.max(0, evalTokens - thinkingTokens);
  }

  return {
    ok: true,
    wall_ms: wallMs,
    load_ms: loadMs,
    ttft_ms: ttftMs,
    prompt_tokens: promptTokens,
    eval_tokens: evalTokens,
    thinking_tokens: thinkingTokens,
    response_tokens: responseTokens,
    thinking_chars: split.thinking.length,
    response_chars: split.content.length,
    pp_tps: ppTps,
    tg_tps: tgTps,
    thinking: split.thinking,
    content: split.content,
    tool_calls: toolCalls,
  };
}

function median(nums) {
  const arr = nums.filter((n) => Number.isFinite(n)).slice().sort((a, b) => a - b);
  if (arr.length === 0) return null;
  const mid = Math.floor(arr.length / 2);
  const v = arr.length % 2 === 1 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
  return Number(v.toFixed(2));
}

function maxNum(nums) {
  const arr = nums.filter((n) => Number.isFinite(n));
  return arr.length ? Math.max(...arr) : null;
}

async function appendRunRecord(rec) {
  await fs.mkdir(RESULTS_DIR, { recursive: true });
  await fs.appendFile(path.join(RESULTS_DIR, 'runs.ndjson'), JSON.stringify(rec) + '\n', 'utf8');
}

async function loadExistingSummaries() {
  const p = path.join(RESULTS_DIR, 'results.json');
  try {
    const raw = await fs.readFile(p, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { generated_at: new Date().toISOString(), summaries: [] };
  }
}

async function saveResults(summaries) {
  await fs.mkdir(RESULTS_DIR, { recursive: true });
  await fs.writeFile(
    path.join(RESULTS_DIR, 'results.json'),
    JSON.stringify({ generated_at: new Date().toISOString(), summaries }, null, 2),
    'utf8'
  );

  const cols = [
    'phase', 'storage_tier', 'exec_mode', 'think_mode',
    'model', 'label', 'quant', 'disk_gib', 'num_ctx', 'ok', 'status_reason',
    'cold_load_ms', 'cold_load_nvme_ms', 'cold_ttft_ms', 'warm_ttft_ms', 'warm_pp_tps', 'warm_tg_tps',
    'thinking_tokens_med', 'response_tokens_med',
    'ram_total_mb', 'ram_peak_mb', 'ram_incremental_mb', 'inference_ram_mb',
    'vram_used_mib', 'wddm_shared_mib', 'model_gpu_pct', 'model_cpu_pct',
    'cpu_util_pct', 'gpu_util_pct', 'gpu_temp_c', 'gpu_power_w',
    'conv_score', 'reasoning_score', 'tools_supported', 'tool_score', 'coding_score', 'delegation_score',
    'intelligence_score', 'economy_cost_index', 'ctx_accuracy',
  ];
  const lines = [cols.join(',')];
  for (const s of summaries) {
    const row = cols.map((c) => {
      const v = s[c];
      if (v === null || v === undefined) return '';
      const str = String(v);
      return str.includes(',') || str.includes('"') ? `"${str.replace(/"/g, '""')}"` : str;
    });
    lines.push(row.join(','));
  }
  await fs.writeFile(path.join(RESULTS_DIR, 'results.csv'), lines.join('\n') + '\n', 'utf8');
}

async function runConfig({ modelMeta, phase, numCtx, repeats, execMode = 'gpu', suitesOverride = null, storageTier = 'nvme_c' }) {
  const model = modelMeta.id;
  const numGpu = execMode === 'cpu_only' ? 0 : undefined;
  await unloadAllModels();
  const baseSnap = await waitForIdleGpu(logLine);
  const baseGuard = evaluateGuard(baseSnap);
  if (!baseGuard.ok && baseGuard.severity === 'abort') {
    return {
      phase, storage_tier: storageTier, exec_mode: execMode, think_mode: 'off',
      model, label: modelMeta.label, quant: modelMeta.actual_quant || modelMeta.quant,
      disk_gib: modelMeta.disk_gib, num_ctx: numCtx, ok: false, status_reason: baseGuard.reason,
    };
  }

  const baselineRamMb = baseSnap.ram_used_mb;
  await logLine(`=== [${phase}/${execMode}] ${model} @ ctx=${numCtx} (baseline RAM ${baselineRamMb} MB, VRAM ${baseSnap.vram_used_mib} MiB) ===`);

  // 1. Cold Load run
  let coldRes = null;
  let coldSnap = null;
  try {
    coldRes = await streamChat({
      model,
      messages: [{ role: 'user', content: 'Responda apenas: OK' }],
      think: false,
      numCtx,
      maxTokens: 32,
      numGpu,
      keepAlive: '10m',
      timeoutMs: 180000,
    });
    coldSnap = await sampleSnapshot(baselineRamMb);
    await appendRunRecord({ kind: 'cold', phase, exec_mode: execMode, storage_tier: storageTier, model, num_ctx: numCtx, ...coldRes, snapshot: coldSnap });
    const g = evaluateGuard(coldSnap);
    if (!g.ok && g.severity === 'abort') {
      await unloadAllModels();
      return {
        phase, storage_tier: storageTier, exec_mode: execMode, think_mode: 'off',
        model, label: modelMeta.label, quant: modelMeta.actual_quant || modelMeta.quant,
        disk_gib: modelMeta.disk_gib, num_ctx: numCtx, ok: false, status_reason: g.reason,
        cold_load_ms: coldRes.load_ms, cold_load_nvme_ms: storageTier.startsWith('nvme_c') ? coldRes.load_ms : null,
        cold_ttft_ms: coldRes.ttft_ms,
        ram_incremental_mb: coldSnap.ram_incremental_mb, vram_used_mib: coldSnap.vram_used_mib,
        wddm_shared_mib: coldSnap.wddm_shared_mib,
      };
    }
  } catch (err) {
    await unloadAllModels();
    return {
      phase, storage_tier: storageTier, exec_mode: execMode, think_mode: 'off',
      model, label: modelMeta.label, quant: modelMeta.actual_quant || modelMeta.quant,
      disk_gib: modelMeta.disk_gib, num_ctx: numCtx, ok: false, status_reason: `COLD_FAIL: ${err.message.slice(0, 120)}`,
    };
  }

  // 2. Warm runs
  const warmSnaps = [coldSnap];
  const ttfts = [];
  const pps = [];
  const tgs = [];
  const thinkToks = [];
  const respToks = [];

  let convScores = [];
  let reasonScores = [];
  let toolPosScores = [];
  let toolNegScores = [];
  let codingScores = [];
  let delegationScores = [];
  let ctxScores = [];
  let toolsSupported = true;
  let abortReason = null;
  let forcedThinkDetected = false;

  if (phase === 'screening' || phase === 'cpu_supervisor') {
    const suites = suitesOverride || getScreeningSuites();
    for (let rep = 1; rep <= repeats; rep++) {
      for (const suite of suites) {
        if (suite.tools && !toolsSupported) continue;
        try {
          const r = await streamChat({
            model,
            messages: suite.messages,
            tools: suite.tools,
            think: suite.think,
            numCtx,
            maxTokens: suite.maxTokens,
            numGpu,
            keepAlive: '10m',
            timeoutMs: 180000,
          });
          const snap = await sampleSnapshot(baselineRamMb);
          warmSnaps.push(snap);
          ttfts.push(r.ttft_ms);
          if (r.pp_tps) pps.push(r.pp_tps);
          if (r.tg_tps) tgs.push(r.tg_tps);
          thinkToks.push(r.thinking_tokens);
          respToks.push(r.response_tokens);
          if (r.thinking_tokens > 0 && suite.think === false) forcedThinkDetected = true;

          const ev = await suite.evaluate({
            content: r.content,
            thinking: r.thinking,
            toolCalls: r.tool_calls,
            tmpDir: TMP_DIR,
            tag: `${model}_${execMode}_${rep}`,
          });

          if (suite.id === 'conv_pt') convScores.push(ev.score);
          if (suite.id === 'reasoning') reasonScores.push(ev.score);
          if (suite.id === 'tools_call') toolPosScores.push(ev.score);
          if (suite.id === 'tools_no_call') toolNegScores.push(ev.score);
          if (suite.id === 'coding') codingScores.push(ev.score);
          if (suite.id === 'supervisor_delegation') delegationScores.push(ev.score);

          await appendRunRecord({
            kind: 'warm', phase, exec_mode: execMode, storage_tier: storageTier, model, num_ctx: numCtx, rep, suite: suite.id,
            ttft_ms: r.ttft_ms, pp_tps: r.pp_tps, tg_tps: r.tg_tps,
            thinking_tokens: r.thinking_tokens, response_tokens: r.response_tokens,
            score: ev.score, eval_details: ev.details, snapshot: snap,
          });

          const g = evaluateGuard(snap);
          if (!g.ok && g.severity === 'abort') {
            abortReason = g.reason;
            break;
          }
          if (!g.ok && g.severity === 'cooldown') {
            await logLine(`Thermal cooldown after ${suite.id}: ${g.reason}`);
            await new Promise((res) => setTimeout(res, 10000));
          }
        } catch (err) {
          if (suite.tools && err.status === 400 && /does not support tools/i.test(err.body || err.message)) {
            toolsSupported = false;
            await logLine(`${model} does not support native tools.`);
            await appendRunRecord({ kind: 'warm_err', phase, exec_mode: execMode, model, num_ctx: numCtx, rep, suite: suite.id, error: 'tools_unsupported' });
          } else {
            abortReason = `WARM_FAIL(${suite.id}): ${err.message.slice(0, 120)}`;
            await appendRunRecord({ kind: 'warm_err', phase, exec_mode: execMode, model, num_ctx: numCtx, rep, suite: suite.id, error: err.message });
            break;
          }
        }
      }
      if (abortReason) break;
    }
  } else {
    // Expanded context probe: 3 repeats of ctx_probe
    const probe = buildContextProbe(numCtx);
    for (let rep = 1; rep <= repeats; rep++) {
      try {
        const r = await streamChat({
          model,
          messages: probe.messages,
          think: false,
          numCtx,
          maxTokens: 128,
          numGpu,
          keepAlive: '10m',
          timeoutMs: 240000,
        });
        const snap = await sampleSnapshot(baselineRamMb);
        warmSnaps.push(snap);
        ttfts.push(r.ttft_ms);
        if (r.pp_tps) pps.push(r.pp_tps);
        if (r.tg_tps) tgs.push(r.tg_tps);
        thinkToks.push(r.thinking_tokens);
        respToks.push(r.response_tokens);
        const ev = probe.evaluate({ content: r.content });
        ctxScores.push(ev.score);
        await appendRunRecord({
          kind: 'warm', phase, exec_mode: execMode, storage_tier: storageTier, model, num_ctx: numCtx, rep, suite: probe.id,
          ttft_ms: r.ttft_ms, pp_tps: r.pp_tps, tg_tps: r.tg_tps,
          score: ev.score, eval_details: ev.details, snapshot: snap,
        });
        const g = evaluateGuard(snap);
        if (!g.ok && g.severity === 'abort') {
          abortReason = g.reason;
          break;
        }
      } catch (err) {
        abortReason = `CTX_FAIL: ${err.message.slice(0, 120)}`;
        await appendRunRecord({ kind: 'warm_err', phase, exec_mode: execMode, model, num_ctx: numCtx, rep, suite: probe.id, error: err.message });
        break;
      }
    }
  }

  await unloadAllModels();

  const toolCombined = toolsSupported && toolPosScores.length
    ? median(toolPosScores.map((p, idx) => (p + (toolNegScores[idx] ?? 0)) / 2))
    : 0;

  const summary = {
    phase,
    storage_tier: storageTier,
    exec_mode: execMode,
    think_mode: forcedThinkDetected ? 'forced_on' : 'off',
    model,
    label: modelMeta.label,
    quant: modelMeta.actual_quant || modelMeta.quant,
    disk_gib: modelMeta.disk_gib,
    num_ctx: numCtx,
    ok: !abortReason && tgs.length >= repeats,
    status_reason: abortReason || 'OK',
    cold_load_ms: coldRes.load_ms,
    cold_load_nvme_ms: storageTier.startsWith('nvme_c') ? coldRes.load_ms : null,
    cold_ttft_ms: coldRes.ttft_ms,
    warm_ttft_ms: median(ttfts),
    warm_pp_tps: median(pps),
    warm_tg_tps: median(tgs),
    thinking_tokens_med: median(thinkToks),
    response_tokens_med: median(respToks),
    ram_total_mb: warmSnaps[0]?.ram_total_mb ?? null,
    ram_peak_mb: maxNum(warmSnaps.map((s) => s.ram_used_mb)),
    ram_incremental_mb: maxNum(warmSnaps.map((s) => s.ram_incremental_mb)),
    inference_ram_mb: maxNum(warmSnaps.map((s) => s.inference_ram_mb)),
    vram_used_mib: maxNum(warmSnaps.map((s) => s.vram_used_mib)),
    wddm_shared_mib: maxNum(warmSnaps.map((s) => s.wddm_shared_mib)),
    model_gpu_pct: median(warmSnaps.map((s) => s.model_gpu_pct)),
    model_cpu_pct: median(warmSnaps.map((s) => s.model_cpu_pct)),
    cpu_util_pct: median(warmSnaps.map((s) => s.cpu_util_pct)),
    gpu_util_pct: median(warmSnaps.map((s) => s.gpu_util_pct)),
    gpu_temp_c: maxNum(warmSnaps.map((s) => s.gpu_temp_c)),
    gpu_power_w: median(warmSnaps.map((s) => s.gpu_power_w)),
    conv_score: median(convScores),
    reasoning_score: median(reasonScores),
    tools_supported: toolsSupported,
    tool_score: toolCombined,
    coding_score: median(codingScores),
    delegation_score: median(delegationScores),
    ctx_accuracy: median(ctxScores),
  };
  return enrichSummaryScores(summary);
}

function enrichSummaryScores(s) {
  if (!s.ok) {
    s.intelligence_score = 0;
    s.economy_cost_index = null;
    return s;
  }
  const toolVal = s.tools_supported ? (s.tool_score ?? 0) : 0;
  if (s.exec_mode === 'cpu_only') {
    s.intelligence_score = Number((
      0.35 * (s.conv_score ?? 0) +
      0.35 * toolVal +
      0.30 * (s.delegation_score ?? 0)
    ).toFixed(2));
  } else {
    s.intelligence_score = Number((
      0.25 * (s.reasoning_score ?? 0) +
      0.25 * (s.coding_score ?? 0) +
      0.20 * toolVal +
      0.15 * (s.conv_score ?? 0) +
      0.15 * (s.delegation_score ?? 0)
    ).toFixed(2));
  }
  const vram = s.vram_used_mib ?? 0;
  const ramInc = Math.max(0, s.ram_incremental_mb ?? 0);
  const shared = s.wddm_shared_mib ?? 0;
  const pwr = s.gpu_power_w ?? 0;
  const ttft = s.warm_ttft_ms ?? 0;
  s.economy_cost_index = Number((
    vram * 0.35 +
    ramInc * 0.30 +
    shared * 0.20 +
    pwr * 5.0 +
    ttft * 0.25
  ).toFixed(1));
  return s;
}

async function computeChampions(summaries) {
  const enriched = summaries.map((s) => enrichSummaryScores({ ...s }));
  const gpuOk = enriched.filter((s) => s.phase === 'screening' && (s.exec_mode || 'gpu') === 'gpu' && s.ok);
  const cpuOk = enriched.filter((s) => s.exec_mode === 'cpu_only' && s.ok);

  const intelSorted = gpuOk.slice().sort((a, b) => {
    if ((b.intelligence_score ?? 0) !== (a.intelligence_score ?? 0)) {
      return (b.intelligence_score ?? 0) - (a.intelligence_score ?? 0);
    }
    if (a.think_mode !== b.think_mode) return a.think_mode === 'off' ? -1 : 1;
    if ((a.wddm_shared_mib ?? 9999) !== (b.wddm_shared_mib ?? 9999)) {
      return (a.wddm_shared_mib ?? 9999) - (b.wddm_shared_mib ?? 9999);
    }
    return (b.warm_tg_tps ?? 0) - (a.warm_tg_tps ?? 0);
  });

  const econEligible = enriched.filter((s) =>
    s.ok &&
    s.tools_supported === true &&
    (s.tool_score ?? 0) >= 80 &&
    (s.delegation_score ?? 0) >= 70 &&
    (s.conv_score ?? 0) >= 70
  );
  const econSorted = econEligible.slice().sort((a, b) =>
    (a.economy_cost_index ?? 999999) - (b.economy_cost_index ?? 999999)
  );

  const codingSorted = gpuOk.slice().sort((a, b) => {
    if ((b.coding_score ?? 0) !== (a.coding_score ?? 0)) return (b.coding_score ?? 0) - (a.coding_score ?? 0);
    if ((b.intelligence_score ?? 0) !== (a.intelligence_score ?? 0)) return (b.intelligence_score ?? 0) - (a.intelligence_score ?? 0);
    return (b.warm_tg_tps ?? 0) - (a.warm_tg_tps ?? 0);
  });

  const cpuSorted = cpuOk.slice().sort((a, b) => {
    if ((b.intelligence_score ?? 0) !== (a.intelligence_score ?? 0)) return (b.intelligence_score ?? 0) - (a.intelligence_score ?? 0);
    return (b.warm_tg_tps ?? 0) - (a.warm_tg_tps ?? 0);
  });

  const ratioSorted = gpuOk
    .filter((s) => (s.intelligence_score ?? 0) > 0 && (s.economy_cost_index ?? 0) > 0)
    .map((s) => ({ ...s, quality_per_cost: Number(((s.intelligence_score / s.economy_cost_index) * 1000).toFixed(2)) }))
    .sort((a, b) => b.quality_per_cost - a.quality_per_cost);

  const out = {
    updated_at: new Date().toISOString(),
    intelligence_champion: intelSorted[0] || null,
    economy_champion: econSorted[0] || null,
    best_coding: codingSorted[0] || null,
    best_cpu_only: cpuSorted[0] || null,
    best_quality_cost_ratio: ratioSorted[0] || null,
  };
  await fs.mkdir(RESULTS_DIR, { recursive: true });
  await fs.writeFile(path.join(RESULTS_DIR, 'champions.json'), JSON.stringify(out, null, 2), 'utf8');
  return out;
}

async function runDeltaNvmeForLegacy({ modelMeta, existingSummary, repeats }) {
  const model = modelMeta.id;
  await unloadAllModels();
  const baseSnap = await waitForIdleGpu(logLine);
  const baselineRamMb = baseSnap.ram_used_mb;
  await logLine(`=== [nvme_c_delta] ${model} @ ctx=4096 (preserving HDD baseline, running NVMe cold-load + supervisor_delegation) ===`);

  let coldRes = null;
  try {
    coldRes = await streamChat({
      model,
      messages: [{ role: 'user', content: 'Responda apenas: OK' }],
      think: false,
      numCtx: 4096,
      maxTokens: 32,
      keepAlive: '10m',
      timeoutMs: 180000,
    });
    const coldSnap = await sampleSnapshot(baselineRamMb);
    await appendRunRecord({ kind: 'cold_nvme_delta', phase: 'screening', exec_mode: 'gpu', storage_tier: 'nvme_c_delta', model, num_ctx: 4096, ...coldRes, snapshot: coldSnap });
  } catch (err) {
    await unloadAllModels();
    return enrichSummaryScores({ ...existingSummary, storage_tier: 'nvme_c_delta', delegation_score: 0 });
  }

  const delSuite = getScreeningSuites().find((s) => s.id === 'supervisor_delegation');
  const delScores = [];
  for (let rep = 1; rep <= repeats; rep++) {
    try {
      const r = await streamChat({
        model,
        messages: delSuite.messages,
        think: delSuite.think,
        numCtx: 4096,
        maxTokens: delSuite.maxTokens,
        keepAlive: '10m',
        timeoutMs: 180000,
      });
      const snap = await sampleSnapshot(baselineRamMb);
      const ev = await delSuite.evaluate({ content: r.content, thinking: r.thinking, toolCalls: r.tool_calls, tmpDir: TMP_DIR, tag: `${model}_delta_${rep}` });
      delScores.push(ev.score);
      await appendRunRecord({
        kind: 'warm_nvme_delta', phase: 'screening', exec_mode: 'gpu', storage_tier: 'nvme_c_delta', model, num_ctx: 4096,
        rep, suite: delSuite.id, ttft_ms: r.ttft_ms, pp_tps: r.pp_tps, tg_tps: r.tg_tps, score: ev.score, eval_details: ev.details, snapshot: snap,
      });
    } catch (err) {
      delScores.push(0);
    }
  }
  await unloadAllModels();

  return enrichSummaryScores({
    ...existingSummary,
    storage_tier: 'nvme_c_delta',
    exec_mode: 'gpu',
    think_mode: existingSummary.think_mode || (existingSummary.thinking_tokens_med > 0 ? 'forced_on' : 'off'),
    cold_load_nvme_ms: coldRes?.load_ms ?? null,
    delegation_score: median(delScores),
  });
}

async function cmdReport() {
  const { summaries } = await loadExistingSummaries();
  const champs = await computeChampions(summaries);
  const screening = summaries.filter((s) => s.phase === 'screening' && (s.exec_mode || 'gpu') === 'gpu');
  const cpuOnly = summaries.filter((s) => s.exec_mode === 'cpu_only');
  const expanded = summaries.filter((s) => s.phase === 'expanded');
  const cFree = await getFreeDiskGiB('C').catch(() => null);
  const zFree = await getFreeDiskGiB('Z').catch(() => null);

  const lines = [
    '# IA-FIRST — Relatorio Completo de Benchmarks Locais (LIAN-LI)',
    '',
    `Gerado em: ${new Date().toISOString()}`,
    `Armazenamento: NVMe C: (${cFree ?? '?'} GiB livres, reserva min ${MIN_C_FREE_GIB} GiB) | Archive Z: (${zFree ?? '?'} GiB livres)`,
    '',
    '## Classificacao e Destaques',
    '',
    `- **Campeao de Inteligencia**: ${champs.intelligence_champion ? `${champs.intelligence_champion.model} (IntelScore=${champs.intelligence_champion.intelligence_score}, think=${champs.intelligence_champion.think_mode})` : 'N/A'}`,
    `- **Campeao de Economia (Supervisor IA-FIRST)**: ${champs.economy_champion ? `${champs.economy_champion.model} [${champs.economy_champion.exec_mode}] (CostIdx=${champs.economy_cost_index ?? champs.economy_champion.economy_cost_index}, VRAM=${champs.economy_champion.vram_used_mib} MiB, RAM Incr=${champs.economy_champion.ram_incremental_mb} MB)` : 'N/A'}`,
    `- **Melhor Modelo de Programacao**: ${champs.best_coding ? `${champs.best_coding.model} (Coding=${champs.best_coding.coding_score}, IntelScore=${champs.best_coding.intelligence_score})` : 'N/A'}`,
    `- **Melhor Modelo Exclusivamente CPU**: ${champs.best_cpu_only ? `${champs.best_cpu_only.model} (SupervisorScore=${champs.best_cpu_only.intelligence_score}, TG=${champs.best_cpu_only.warm_tg_tps} t/s, RAM Incr=${champs.best_cpu_only.ram_incremental_mb} MB)` : 'N/A'}`,
    `- **Melhor Relacao Qualidade/Consumo**: ${champs.best_quality_cost_ratio ? `${champs.best_quality_cost_ratio.model} (Ratio=${champs.best_quality_cost_ratio.quality_per_cost})` : 'N/A'}`,
    '',
    '## Triagem GPU (Contexto 4096)',
    '',
    '| Modelo | Tier | Think | Quant | Disco (GiB) | Cold NVMe (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | VRAM (MiB) | Shared (MiB) | GPU/CPU % | Temp (C) | Power (W) | RAM Incr (MB) | Conv | Reason | Tools | Code | Deleg | IntelScore | Status |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const s of screening) {
    lines.push(
      `| ${s.model} | ${s.storage_tier || 'hdd_z'} | ${s.think_mode || 'off'} | ${s.quant} | ${s.disk_gib ?? '-'} | ${s.cold_load_nvme_ms ?? s.cold_load_ms ?? '-'} | ${s.warm_ttft_ms ?? '-'} | ${s.warm_pp_tps ?? '-'} | ${s.warm_tg_tps ?? '-'} | ${s.vram_used_mib ?? '-'} | ${s.wddm_shared_mib ?? '-'} | ${s.model_gpu_pct ?? '-'}%/${s.model_cpu_pct ?? '-'}% | ${s.gpu_temp_c ?? '-'} | ${s.gpu_power_w ?? '-'} | ${s.ram_incremental_mb ?? '-'} | ${s.conv_score ?? '-'} | ${s.reasoning_score ?? '-'} | ${s.tools_supported ? s.tool_score : 'N/A'} | ${s.coding_score ?? '-'} | ${s.delegation_score ?? '-'} | ${s.intelligence_score ?? '-'} | ${s.status_reason} |`
    );
  }

  if (cpuOnly.length > 0) {
    lines.push('', '## Avaliacao Exclusivamente CPU (Supervisor IA-FIRST, num_gpu=0)', '');
    lines.push('| Modelo | Quant | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | CPU % | RAM Total (MB) | RAM Incr (MB) | Conv | Tools | Deleg | SupScore | Status |');
    lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
    for (const s of cpuOnly) {
      lines.push(
        `| ${s.model} | ${s.quant} | ${s.cold_load_ms ?? '-'} | ${s.warm_ttft_ms ?? '-'} | ${s.warm_pp_tps ?? '-'} | ${s.warm_tg_tps ?? '-'} | ${s.cpu_util_pct ?? '-'}% | ${s.ram_total_mb ?? '-'} | ${s.ram_incremental_mb ?? '-'} | ${s.conv_score ?? '-'} | ${s.tools_supported ? s.tool_score : 'N/A'} | ${s.delegation_score ?? '-'} | ${s.intelligence_score ?? '-'} | ${s.status_reason} |`
      );
    }
  }

  if (expanded.length > 0) {
    lines.push('', '## Expansao de Contexto (2048 a 32768)', '');
    lines.push('| Modelo | Contexto | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | VRAM (MiB) | Shared GPU (MiB) | GPU % | Acuracia | Status |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
    for (const s of expanded) {
      lines.push(
        `| ${s.model} | ${s.num_ctx} | ${s.cold_load_ms ?? '-'} | ${s.warm_ttft_ms ?? '-'} | ${s.warm_pp_tps ?? '-'} | ${s.warm_tg_tps ?? '-'} | ${s.vram_used_mib ?? '-'} | ${s.wddm_shared_mib ?? '-'} | ${s.model_gpu_pct ?? '-'}% | ${s.ctx_accuracy ?? '-'}% | ${s.status_reason} |`
      );
    }
  }

  const md = lines.join('\n') + '\n';
  await fs.writeFile(path.join(RESULTS_DIR, 'REPORT.md'), md, 'utf8');
  console.log(md);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.cmd === 'inventory') {
    await cmdInventory();
    return;
  }
  if (opts.cmd === 'report') {
    await cmdReport();
    return;
  }
  if (opts.cmd === 'pull') {
    const inv = await cmdInventory();
    const filter = opts.models ? String(opts.models).split(',').map((s) => s.trim()) : null;
    for (const m of inv.models) {
      if (filter && !filter.includes(m.id)) continue;
      if (!m.local) await pullModel(m.id, m.expectedGiB);
    }
    await cmdInventory();
    return;
  }
  if (opts.cmd === 'run') {
    const phase = opts.phase || 'screening';
    const contexts = String(opts.contexts || '4096').split(',').map((n) => Number.parseInt(n.trim(), 10));
    const repeats = Number.parseInt(opts.repeats || '3', 10);
    const autoPull = Boolean(opts['auto-pull']);
    const filter = opts.models ? String(opts.models).split(',').map((s) => s.trim()) : null;

    let inv = await cmdInventory();
    const data = await loadExistingSummaries();
    const summaries = data.summaries || [];

    const targets = inv.models.filter((m) => !filter || filter.includes(m.id));
    for (let i = 0; i < targets.length; i++) {
      let m = targets[i];
      if (!m.local) {
        if (!autoPull) {
          await logLine(`Skipping ${m.id} (not local, pass --auto-pull to download).`);
          continue;
        }
        await writeStatus({ state: 'pulling', model: m.id, index: i + 1, total: targets.length });
        await pullModel(m.id, m.expectedGiB);
        inv = await cmdInventory();
        m = inv.models.find((x) => x.id === m.id) || m;
      }

      for (const ctx of contexts) {
        const exists = summaries.find((s) => s.phase === phase && s.model === m.id && s.num_ctx === ctx && s.ok);
        if (exists) {
          await logLine(`Already completed: ${phase} ${m.id} @ ${ctx}, skipping.`);
          continue;
        }
        await writeStatus({ state: 'running', phase, model: m.id, num_ctx: ctx, index: i + 1, total: targets.length });
        const summary = await runConfig({ modelMeta: m, phase, numCtx: ctx, repeats });
        const idx = summaries.findIndex((s) => s.phase === phase && s.model === m.id && s.num_ctx === ctx);
        if (idx >= 0) summaries[idx] = summary;
        else summaries.push(summary);
        await saveResults(summaries);
        await logLine(`Done ${phase} ${m.id} @ ${ctx}: ok=${summary.ok}, tg_tps=${summary.warm_tg_tps}, gpu=${summary.model_gpu_pct}%, shared=${summary.wddm_shared_mib}MiB, reason=${summary.status_reason}`);

        if (phase === 'expanded' && (!summary.ok || (summary.warm_tg_tps !== null && summary.warm_tg_tps < 3.0 && summary.wddm_shared_mib > 3072))) {
          await logLine(`Stopping larger contexts for ${m.id} due to ceiling at ctx=${ctx}.`);
          break;
        }
      }
    }

    await writeStatus({ state: 'completed', phase });
    await cmdReport();
    return;
  }

  if (opts.cmd === 'restore') {
    const modelId = opts.model;
    if (!modelId) throw new Error('Pass --model <id> to restore from Archive Z: to NVMe C:');
    const res = await hydrateFromArchive(String(modelId), { verifyHash: true, checkOllamaApi: true });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (opts.cmd === 'adaptive') {
    const contexts = String(opts.contexts || '4096').split(',').map((n) => Number.parseInt(n.trim(), 10));
    const numCtx = contexts[0] || 4096;
    const repeats = Number.parseInt(opts.repeats || '3', 10);
    const filter = opts.models ? String(opts.models).split(',').map((s) => s.trim()) : null;

    let inv = await cmdInventory();
    const data = await loadExistingSummaries();
    const summaries = data.summaries || [];
    const targets = inv.models.filter((m) => !filter || filter.includes(m.id));

    for (let i = 0; i < targets.length; i++) {
      let m = targets[i];
      try {
        await assertNvmeReserve(0);
      } catch (err) {
        if (err.code === 'DISK_RESERVE_BLOCKED') {
          await logLine(`ABORTED: ${err.message}`);
          await writeStatus({ state: 'blocked_disk_reserve', model: m.id, error: err.message });
          await cmdReport();
          return;
        }
        throw err;
      }

      if (!m.local_nvme) {
        await writeStatus({ state: 'hydrating_or_pulling', model: m.id, index: i + 1, total: targets.length });
        try {
          await pullModel(m.id, m.expectedGiB);
        } catch (err) {
          if (err.code === 'DISK_RESERVE_BLOCKED') {
            await logLine(`ABORTED: ${err.message}`);
            await writeStatus({ state: 'blocked_disk_reserve', model: m.id, error: err.message });
            await cmdReport();
            return;
          }
          await logLine(`Pull failed for ${m.id}: ${err.message}`);
          continue;
        }
        inv = await cmdInventory();
        m = inv.models.find((x) => x.id === m.id) || m;
      }

      // GPU Screening (or NVMe delta for preserved HDD results)
      const existingGpu = summaries.find((s) => s.phase === 'screening' && (s.exec_mode || 'gpu') === 'gpu' && s.model === m.id && s.num_ctx === numCtx);
      if (existingGpu && existingGpu.ok && existingGpu.delegation_score !== undefined && existingGpu.delegation_score !== null && String(existingGpu.storage_tier || '').startsWith('nvme_c')) {
        await logLine(`Already completed on NVMe: screening ${m.id} @ ${numCtx}, skipping.`);
      } else if (existingGpu && existingGpu.ok && existingGpu.storage_tier === 'hdd_z' && (existingGpu.delegation_score === undefined || existingGpu.delegation_score === null)) {
        await writeStatus({ state: 'running_delta', phase: 'screening', model: m.id, num_ctx: numCtx, index: i + 1, total: targets.length });
        const updated = await runDeltaNvmeForLegacy({ modelMeta: m, existingSummary: existingGpu, repeats });
        const idx = summaries.indexOf(existingGpu);
        summaries[idx] = updated;
        await saveResults(summaries);
      } else {
        await writeStatus({ state: 'running', phase: 'screening', exec_mode: 'gpu', model: m.id, num_ctx: numCtx, index: i + 1, total: targets.length });
        const summary = await runConfig({ modelMeta: m, phase: 'screening', numCtx, repeats, execMode: 'gpu', storageTier: 'nvme_c' });
        const idx = summaries.findIndex((s) => s.phase === 'screening' && (s.exec_mode || 'gpu') === 'gpu' && s.model === m.id && s.num_ctx === numCtx);
        if (idx >= 0) summaries[idx] = summary;
        else summaries.push(summary);
        await saveResults(summaries);
      }

      // CPU-Only Supervisor evaluation for models <= 3.5 GiB
      if ((m.disk_gib ?? m.expectedGiB ?? 99) <= 3.5) {
        const existingCpu = summaries.find((s) => s.exec_mode === 'cpu_only' && s.model === m.id && s.num_ctx === numCtx && s.ok);
        if (!existingCpu) {
          await writeStatus({ state: 'running', phase: 'cpu_supervisor', exec_mode: 'cpu_only', model: m.id, num_ctx: numCtx, index: i + 1, total: targets.length });
          const cpuSum = await runConfig({
            modelMeta: m,
            phase: 'cpu_supervisor',
            numCtx,
            repeats: 1,
            execMode: 'cpu_only',
            suitesOverride: getSupervisorCpuSuites(),
            storageTier: 'nvme_c',
          });
          const idx = summaries.findIndex((s) => s.exec_mode === 'cpu_only' && s.model === m.id && s.num_ctx === numCtx);
          if (idx >= 0) summaries[idx] = cpuSum;
          else summaries.push(cpuSum);
          await saveResults(summaries);
        }
      }

      // Recompute champions and reconcile NVMe storage (archive non-champions to Z:)
      const champs = await computeChampions(summaries);
      const keepIds = Array.from(new Set([
        champs.intelligence_champion?.model,
        champs.economy_champion?.model,
      ].filter(Boolean)));
      if (keepIds.length > 0) {
        await writeStatus({ state: 'reconciling_storage', keeping: keepIds, index: i + 1, total: targets.length });
        const rec = await reconcileNvmeStorage(keepIds);
        await logLine(`Storage reconciled. Kept on NVMe C: [${rec.kept.join(', ')}]. Archived to Z:: ${rec.archived.map((a) => `${a.modelId}(-${a.freedGiB}GiB)`).join(', ') || 'none'}`);
      }
    }

    await writeStatus({ state: 'completed', phase: 'adaptive' });
    await cmdReport();
    return;
  }

  console.log('Usage: node run-benchmark.mjs <inventory|pull|run|adaptive|restore|report>');
}

main().catch(async (err) => {
  await logLine(`FATAL: ${err.stack || err.message}`);
  await writeStatus({ state: 'error', error: err.message }).catch(() => {});
  process.exit(1);
});
