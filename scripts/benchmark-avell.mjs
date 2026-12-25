import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const MODELS = [
  'gemma3:270m', 'functiongemma:270m', 'qwen3.5:0.8b', 'gemma3:1b',
  'llama3.2:1b', 'lfm2.5-thinking:1.2b', 'qwen2.5-coder:1.5b', 'deepseek-r1:1.5b',
  'qwen3.5:2b', 'gemma4:e2b', 'exaone-deep:2.4b', 'llama3.2:3b',
  'nemotron-3-nano:4b', 'nemotron-mini:4b'
];
const BASE = 'http://127.0.0.1:11435';
const PROMPT = 'Explique em 2 frases curtas em portugues brasileiro o que e um servidor HTTP.';
const results = [];

async function benchModel(model) {
  const t0 = performance.now();
  let ttftMs = null;
  let finalEvt = null;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 90000);

  try {
    const res = await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ac.signal,
      body: JSON.stringify({
        model,
        stream: true,
        keep_alive: '2m',
        options: { num_ctx: 4096, num_predict: 128 },
        messages: [{ role: 'user', content: PROMPT }]
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const obj = JSON.parse(line);
        if (ttftMs === null && obj.message && obj.message.content) {
          ttftMs = Math.round(performance.now() - t0);
        }
        if (obj.done) finalEvt = obj;
      }
    }
    clearTimeout(timer);

    let vramMB = 0, sizeMB = 0;
    try {
      const ps = await (await fetch(`${BASE}/api/ps`)).json();
      const found = (ps.models || []).find(m => m.name === model);
      if (found) {
        vramMB = Math.round((found.size_vram || 0) / (1024 * 1024));
        sizeMB = Math.round((found.size || 0) / (1024 * 1024));
      }
    } catch {}

    await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, keep_alive: 0, messages: [] })
    }).catch(() => {});

    const evalCount = finalEvt?.eval_count || 0;
    const evalNs = finalEvt?.eval_duration || 0;
    const promptCount = finalEvt?.prompt_eval_count || 0;
    const promptNs = finalEvt?.prompt_eval_duration || 0;
    const totalMs = Math.round((finalEvt?.total_duration || 0) / 1e6);
    const loadMs = Math.round((finalEvt?.load_duration || 0) / 1e6);
    const genTps = evalNs > 0 ? Number(((evalCount * 1e9) / evalNs).toFixed(2)) : 0;
    const ppTps = promptNs > 0 ? Number(((promptCount * 1e9) / promptNs).toFixed(2)) : 0;
    const gpuPct = sizeMB > 0 ? Math.round((vramMB / sizeMB) * 100) : 0;

    execFileSync('C:\\ai-server\\node24\\node.exe', [
      'C:\\ai-server\\scripts\\telemetry-store.mjs', 'record',
      '--node', 'avell', '--provider', 'ollama-avell', '--model_id', model,
      '--measurement_type', 'benchmark', '--context_configured', '4096',
      '--eval_count', String(evalCount), '--eval_duration_ns', String(evalNs),
      '--prompt_eval_count', String(promptCount), '--prompt_eval_duration_ns', String(promptNs),
      '--ttft_ms', String(ttftMs ?? totalMs), '--total_ms', String(totalMs), '--load_ms', String(loadMs)
    ], { stdio: 'ignore' });

    const row = { model, status: 'ok', gen_tps: genTps, pp_tps: ppTps, ttft_ms: ttftMs ?? totalMs, vram_mb: vramMB, gpu_pct: gpuPct, load_ms: loadMs, total_ms: totalMs };
    results.push(row);
    console.log(`BENCH_OK ${model} gen_tps=${genTps} pp_tps=${ppTps} ttft_ms=${row.ttft_ms} vram_mb=${vramMB} gpu_pct=${gpuPct}%`);
  } catch (e) {
    clearTimeout(timer);
    await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, keep_alive: 0, messages: [] }) }).catch(() => {});
    results.push({ model, status: 'error', error: e.message });
    console.log(`BENCH_ERR ${model}: ${e.message}`);
  }
}

for (const m of MODELS) {
  await benchModel(m);
}
fs.writeFileSync('C:\\ai-server\\tmp\\avell-benchmark-results.json', JSON.stringify(results, null, 2));
console.log('BENCHMARK_BATCH_DONE');
