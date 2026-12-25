import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const OLLAMA_URL = 'http://127.0.0.1:11434';
const DIR = 'C:\\ai-server\\benchmarks';

const MODELS = [
  { id: 'lfm2.5-thinking:1.2b', label: 'LFM2.5 Thinking 1.2B', expectedGiB: 0.68 },
  { id: 'gemma3:1b', label: 'Gemma 3 1B', expectedGiB: 0.75 },
  { id: 'qwen2.5:1.5b', label: 'Qwen 2.5 1.5B', expectedGiB: 0.92 },
  { id: 'qwen3.5:0.8b', label: 'Qwen 3.5 0.8B', expectedGiB: 1.23 },
  { id: 'llama3.2:1b', label: 'Llama 3.2 1B', expectedGiB: 1.23 },
  { id: 'qwen2.5:3b', label: 'Qwen 2.5 3B', expectedGiB: 1.80 },
  { id: 'qwen3.5:2b', label: 'Qwen 3.5 2B', expectedGiB: 2.50 },
];

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_system_health',
      description: 'Retorna uso atual de CPU e memoria RAM livre do servidor.',
      parameters: {
        type: 'object',
        properties: { include_procs: { type: 'boolean' } },
        required: ['include_procs'],
      },
    },
  },
];

async function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  await fs.mkdir(DIR, { recursive: true });
  await fs.appendFile(path.join(DIR, 'runner.log'), line + '\n', 'utf8').catch(() => {});
}

async function writeStatus(obj) {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(path.join(DIR, 'status.json'), JSON.stringify({ updated_at: new Date().toISOString(), ...obj }, null, 2));
}

async function getSysMetrics() {
  const ps = `
$os = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
$procs = Get-Process -Name ollama,llama-server -ErrorAction SilentlyContinue | Select-Object @{N='ws';E={[math]::Round($_.WorkingSet64/1MB,1)}}
$cFree = [math]::Round((Get-PSDrive C).Free / 1GB, 2)
[pscustomobject]@{
  ram_total_mb = [math]::Round($os.TotalVisibleMemorySize/1024,1)
  ram_free_mb = [math]::Round($os.FreePhysicalMemory/1024,1)
  cpu_pct = [math]::Round($cpu,1)
  inf_ram_mb = [math]::Round(($procs | Measure-Object -Property ws -Sum).Sum,1)
  c_free_gib = $cFree
} | ConvertTo-Json -Compress
`.trim();
  const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', ps], { timeout: 10000 });
  const d = JSON.parse(stdout.trim());
  d.ram_used_mb = Number((d.ram_total_mb - d.ram_free_mb).toFixed(1));
  return d;
}

async function fetchJson(p, opts = {}) {
  const res = await fetch(`${OLLAMA_URL}${p}`, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs || 10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return res.json();
}

async function unloadAll() {
  const ps = await fetchJson('/api/ps').catch(() => ({ models: [] }));
  for (const m of ps.models || []) {
    await fetchJson('/api/generate', { method: 'POST', body: { model: m.name, keep_alive: 0 }, timeoutMs: 15000 }).catch(() => {});
  }
  await new Promise((r) => setTimeout(r, 800));
}

async function pullIfNeeded(modelId, expectedGiB) {
  const tags = await fetchJson('/api/tags').catch(() => ({ models: [] }));
  const found = (tags.models || []).find((m) => m.name === modelId);
  if (found) return Number((found.size / (1024 ** 3)).toFixed(2));

  const sys = await getSysMetrics();
  if (sys.c_free_gib < expectedGiB + 15) {
    throw new Error(`Low disk C: (${sys.c_free_gib} GiB free)`);
  }
  await log(`Pulling ${modelId} (~${expectedGiB} GiB)...`);
  const res = await fetch(`${OLLAMA_URL}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: modelId, stream: true }),
    signal: AbortSignal.timeout(20 * 60 * 1000),
  });
  if (!res.ok) throw new Error(`Pull HTTP ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let last = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const ln of lines) {
      if (!ln.trim()) continue;
      let e; try { e = JSON.parse(ln); } catch { continue; }
      if (e.error) throw new Error(e.error);
      if (e.total && e.completed && Date.now() - last > 8000) {
        const pct = Number(((e.completed / e.total) * 100).toFixed(1));
        await writeStatus({ state: 'pulling', model: modelId, progress_pct: pct });
        last = Date.now();
      }
    }
  }
  const tags2 = await fetchJson('/api/tags').catch(() => ({ models: [] }));
  const m2 = (tags2.models || []).find((m) => m.name === modelId);
  return m2 ? Number((m2.size / (1024 ** 3)).toFixed(2)) : expectedGiB;
}

async function streamChat({ model, messages, tools, numCtx = 2048, maxTokens = 256, timeoutMs = 180000 }) {
  const t0 = performance.now();
  let ttftMs = null;
  let content = '';
  let toolCalls = [];
  let meta = null;

  const body = {
    model,
    messages,
    stream: true,
    think: false,
    keep_alive: '3m',
    options: { num_ctx: numCtx, num_predict: maxTokens, temperature: 0.2 },
  };
  if (tools) body.tools = tools;

  let res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    if (res.status === 400 && /think/i.test(txt)) {
      delete body.think;
      res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } else {
      const err = new Error(`HTTP ${res.status}: ${txt.slice(0, 200)}`);
      err.status = res.status;
      err.body = txt;
      throw err;
    }
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${txt.slice(0, 200)}`);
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
      let c; try { c = JSON.parse(ln); } catch { continue; }
      const m = c.message || {};
      if ((m.content || (m.tool_calls && m.tool_calls.length)) && ttftMs === null) {
        ttftMs = Number((performance.now() - t0).toFixed(1));
      }
      if (m.content) content += m.content;
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) toolCalls = toolCalls.concat(m.tool_calls);
      if (c.done) meta = c;
    }
  }

  const wallMs = Number((performance.now() - t0).toFixed(1));
  const loadMs = meta?.load_duration ? Number((meta.load_duration / 1e6).toFixed(1)) : null;
  const ppTps = meta?.prompt_eval_count && meta?.prompt_eval_duration > 0
    ? Number((meta.prompt_eval_count / (meta.prompt_eval_duration / 1e9)).toFixed(2))
    : null;
  const tgTps = meta?.eval_count && meta?.eval_duration > 0
    ? Number((meta.eval_count / (meta.eval_duration / 1e9)).toFixed(2))
    : null;

  return { ttft_ms: ttftMs ?? wallMs, load_ms: loadMs, pp_tps: ppTps, tg_tps: tgTps, content: content.trim(), tool_calls: toolCalls };
}

function scorePtChat(text) {
  if (!text || text.length < 25) return 0;
  const lower = text.toLowerCase();
  const hasCjk = /[\u4e00-\u9fff]/.test(text);
  const ptWords = (lower.match(/\b(um|uma|para|com|que|nao|não|servidor|local|cpu|modelos|vantagem|dados|privacidade|internet)\b/g) || []).length;
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 5).length;
  let score = 0;
  if (!hasCjk) score += 25;
  if (ptWords >= 4) score += 45;
  else if (ptWords >= 2) score += 25;
  if (sentences >= 1 && sentences <= 5) score += 30;
  else score += 10;
  return Math.min(100, score);
}

function scorePtInstruct(text) {
  if (!text || text.length < 25) return 0;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const bullets = lines.filter((l) => /^[-*]\s+/.test(l)).length;
  const hasRec = lines.some((l) => /^Recomenda[cç][aã]o:/i.test(l));
  const hasCjk = /[\u4e00-\u9fff]/.test(text);
  let score = 0;
  if (!hasCjk) score += 20;
  if (bullets === 3) score += 50;
  else if (bullets >= 2 && bullets <= 4) score += 25;
  if (hasRec) score += 30;
  return Math.min(100, score);
}

function median(arr) {
  const a = arr.filter((x) => Number.isFinite(x)).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return Number((a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2).toFixed(2));
}

async function main() {
  await fs.mkdir(DIR, { recursive: true });
  const results = [];

  for (let i = 0; i < MODELS.length; i++) {
    const m = MODELS[i];
    await writeStatus({ state: 'running', model: m.id, index: i + 1, total: MODELS.length });
    let diskGib = null;
    try {
      diskGib = await pullIfNeeded(m.id, m.expectedGiB);
    } catch (err) {
      await log(`Pull failed for ${m.id}: ${err.message}`);
      results.push({ model: m.id, label: m.label, ok: false, status_reason: `PULL_FAIL: ${err.message}` });
      continue;
    }

    await unloadAll();
    const base = await getSysMetrics();
    if (base.ram_free_mb < 1200) {
      results.push({ model: m.id, label: m.label, disk_gib: diskGib, ok: false, status_reason: `LOW_RAM_BEFORE (${base.ram_free_mb} MB)` });
      continue;
    }

    await log(`=== Testing ${m.id} (baseline free RAM ${base.ram_free_mb} MB) ===`);
    let cold;
    try {
      cold = await streamChat({
        model: m.id,
        messages: [{ role: 'user', content: 'Responda apenas: OK' }],
        maxTokens: 24,
        timeoutMs: 180000,
      });
    } catch (err) {
      await unloadAll();
      results.push({ model: m.id, label: m.label, disk_gib: diskGib, ok: false, status_reason: `COLD_FAIL: ${err.message}` });
      continue;
    }

    const ttfts = [];
    const pps = [];
    const tgs = [];
    const ptScores = [];
    const instScores = [];
    const toolScores = [];
    let toolsSupported = true;
    let peakRam = base.ram_used_mb;
    let maxInfRam = 0;
    let maxCpu = base.cpu_pct;
    let sampleReply = '';
    let failReason = null;

    for (let rep = 1; rep <= 3; rep++) {
      try {
        const r1 = await streamChat({
          model: m.id,
          messages: [{ role: 'user', content: 'Explique em portugues do Brasil, em no maximo 3 frases curtas, o que e um servidor local de IA e qual a vantagem de rodar modelos pequenos na CPU.' }],
          maxTokens: 220,
        });
        if (!sampleReply) sampleReply = r1.content.replace(/\s+/g, ' ').slice(0, 260);
        ttfts.push(r1.ttft_ms);
        if (r1.pp_tps) pps.push(r1.pp_tps);
        if (r1.tg_tps) tgs.push(r1.tg_tps);
        ptScores.push(scorePtChat(r1.content));

        const s1 = await getSysMetrics();
        peakRam = Math.max(peakRam, s1.ram_used_mb);
        maxInfRam = Math.max(maxInfRam, s1.inf_ram_mb);
        maxCpu = Math.max(maxCpu, s1.cpu_pct);
        if (s1.ram_free_mb < 700) {
          failReason = `LOW_RAM_DURING (${s1.ram_free_mb} MB)`;
          break;
        }

        const r2 = await streamChat({
          model: m.id,
          messages: [{ role: 'user', content: 'Responda em portugues do Brasil com exatamente 3 itens iniciados por "- " listando cuidados ao rodar IA em um computador sem GPU dedicada, e na ultima linha escreva: Recomendacao: <frase curta>.' }],
          maxTokens: 240,
        });
        ttfts.push(r2.ttft_ms);
        if (r2.pp_tps) pps.push(r2.pp_tps);
        if (r2.tg_tps) tgs.push(r2.tg_tps);
        instScores.push(scorePtInstruct(r2.content));

        if (toolsSupported) {
          try {
            const r3 = await streamChat({
              model: m.id,
              messages: [{ role: 'user', content: 'Verifique a saude do sistema agora incluindo os processos.' }],
              tools: TOOLS,
              maxTokens: 160,
            });
            const tc = r3.tool_calls?.[0];
            toolScores.push(tc?.function?.name === 'get_system_health' ? 100 : 0);
          } catch (te) {
            if (te.status === 400 && /tool/i.test(te.body || te.message)) {
              toolsSupported = false;
            }
          }
        }
      } catch (err) {
        failReason = `WARM_FAIL: ${err.message.slice(0, 120)}`;
        break;
      }
    }

    await unloadAll();
    const ptCombined = median(ptScores.map((s, idx) => (s + (instScores[idx] ?? 0)) / 2));
    const summary = {
      model: m.id,
      label: m.label,
      disk_gib: diskGib,
      ok: !failReason && tgs.length >= 3,
      status_reason: failReason || 'OK',
      cold_load_ms: cold.load_ms,
      cold_ttft_ms: cold.ttft_ms,
      warm_ttft_ms: median(ttfts),
      warm_pp_tps: median(pps),
      warm_tg_tps: median(tgs),
      ram_peak_mb: peakRam,
      ram_incremental_mb: Number((peakRam - base.ram_used_mb).toFixed(1)),
      inference_ram_mb: maxInfRam,
      cpu_peak_pct: maxCpu,
      pt_quality_score: ptCombined,
      tools_supported: toolsSupported,
      tool_score: toolsSupported ? median(toolScores) : 0,
      sample_pt_reply: sampleReply,
    };
    results.push(summary);

    await fs.writeFile(path.join(DIR, 'results.json'), JSON.stringify({ generated_at: new Date().toISOString(), summaries: results }, null, 2));
    const cols = ['model', 'label', 'disk_gib', 'ok', 'status_reason', 'cold_load_ms', 'warm_ttft_ms', 'warm_pp_tps', 'warm_tg_tps', 'ram_incremental_mb', 'inference_ram_mb', 'cpu_peak_pct', 'pt_quality_score', 'tools_supported', 'tool_score', 'sample_pt_reply'];
    const csv = [cols.join(','), ...results.map((r) => cols.map((c) => {
      const v = r[c] ?? '';
      const s = String(v);
      return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(','))].join('\n') + '\n';
    await fs.writeFile(path.join(DIR, 'results.csv'), csv, 'utf8');
    await log(`Done ${m.id}: tg=${summary.warm_tg_tps} t/s, ttft=${summary.warm_ttft_ms}ms, pt=${summary.pt_quality_score}, tools=${summary.tools_supported ? summary.tool_score : 'N/A'}`);
  }

  const md = [
    '# MINI-PC — Benchmark CPU de Modelos Locais (PT-BR)',
    '',
    `Gerado em: ${new Date().toISOString()}`,
    '',
    '| Modelo | Disco (GiB) | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | RAM Incr (MB) | Inf RAM (MB) | PT-BR Score | Tools | Status |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
    ...results.map((r) => `| ${r.model} | ${r.disk_gib ?? '-'} | ${r.cold_load_ms ?? '-'} | ${r.warm_ttft_ms ?? '-'} | ${r.warm_pp_tps ?? '-'} | ${r.warm_tg_tps ?? '-'} | ${r.ram_incremental_mb ?? '-'} | ${r.inference_ram_mb ?? '-'} | ${r.pt_quality_score ?? '-'} | ${r.tools_supported ? r.tool_score : 'N/A'} | ${r.status_reason} |`),
    '',
    '## Amostras de Resposta em Portugues',
    '',
    ...results.map((r) => `- **${r.model}**: ${r.sample_pt_reply || '(sem resposta)'}`),
  ].join('\n') + '\n';
  await fs.writeFile(path.join(DIR, 'REPORT.md'), md, 'utf8');
  await writeStatus({ state: 'completed', total: MODELS.length });
  await log('ALL DONE');
}

main().catch(async (err) => {
  await log(`FATAL: ${err.message}`);
  await writeStatus({ state: 'error', error: err.message }).catch(() => {});
  process.exit(1);
});

