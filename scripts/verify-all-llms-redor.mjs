import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const OPENCLAW_CFG = 'C:\\Users\\<WINDOWS_USER>\\.openclaw\\openclaw.json';
const ENV_FILE = 'C:\\ai-server\\secrets\\.env';
const TELEMETRY_DB = 'C:\\ai-server\\state\\telemetry.sqlite';
const REDOR_CACHE = 'C:\\ai-server\\state\\redor-context.txt';
const RESULTS_FILE = 'C:\\ai-server\\state\\redor-verification-results.json';
const SUMMARIES_DIR = 'C:\\ai-server\\workspaces\\minipc-ai-server\\docs\\redor-summaries';
const REPORT_FILE = 'C:\\ai-server\\workspaces\\minipc-ai-server\\docs\\TOP_COMMAND_CENTER_AND_LLM_VERIFICATION_2026-12-17.md';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = (i + 1 < argv.length && !argv[i + 1].startsWith('--')) ? argv[++i] : 'true';
      out[k] = v;
    }
  }
  return out;
}

function loadFreeLMKey() {
  const lines = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/);
  for (const l of lines) {
    const m = l.match(/^FREELM_SERVER_KEY=(.+)$/);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  throw new Error('FREELM_SERVER_KEY missing');
}

function assertMiniPcLocalDisabled(cfg) {
  if (cfg.models?.providers?.ollama) {
    throw new Error('ABORT: Mini-PC local ollama provider found in openclaw.json');
  }
  const out = execSync('powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue) -ne $null"', { encoding: 'utf8' }).trim();
  if (out === 'True') {
    throw new Error('ABORT: Port 11434 is open on Mini-PC');
  }
}

async function fetchRedorContext() {
  const res = await fetch('https://redor.app', { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`redor.app HTTP ${res.status}`);
  const html = await res.text();
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
  const desc = (html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] || '').trim();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
  const ctx = `URL: https://redor.app\nTÃ­tulo: ${title}\nDescriÃ§Ã£o: ${desc}\nTrecho do conteÃºdo: ${text}`;
  fs.writeFileSync(REDOR_CACHE, ctx, 'utf8');
  return ctx;
}

function loadResults() {
  if (!fs.existsSync(RESULTS_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf8')); } catch { return {}; }
}
function saveResults(r) {
  fs.writeFileSync(RESULTS_FILE, JSON.stringify(r, null, 2), 'utf8');
}

function recordTelemetry(row) {
  if (!fs.existsSync(TELEMETRY_DB)) return;
  const db = new DatabaseSync(TELEMETRY_DB);
  try {
    db.prepare(`
      INSERT OR IGNORE INTO inference_events
      (event_id, ts_iso, node, provider, model_id, digest, measurement_type, context_configured,
       eval_count, eval_duration_ns, gen_tps, prompt_eval_count, prompt_eval_duration_ns, pp_tps,
       ttft_ms, total_ms, load_ms, status, low_confidence)
      VALUES (?, ?, ?, ?, ?, '', 'benchmark', ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(), new Date().toISOString(), row.node, row.provider, row.model_id,
      row.contextWindow || 0, row.eval_count || 0, row.eval_duration_ns || 0, row.gen_tps,
      row.prompt_eval_count || 0, row.prompt_eval_duration_ns || 0, row.pp_tps,
      row.total_ms, row.load_ms || null, row.status === 'OK' ? 'ok' : 'error',
      (row.eval_count > 0 && row.eval_count < 16) ? 1 : 0
    );
  } finally {
    db.close();
  }
}

async function testModel(provName, prov, m, prompt, freelmKey, xiaomiLoaded) {
  const fullId = `${provName}/${m.id}`;
  const node = provName === 'freelm' ? 'nuvem'
    : provName === 'ollama-avell' ? 'avell'
    : provName === 'ollama-2060' ? 'lian-li' : 'xiaomi';
  const started = Date.now();

  if (provName === 'xiaomi-llm' && xiaomiLoaded && !xiaomiLoaded.includes(m.id)) {
    return {
      full_id: fullId, provider: provName, model_id: m.id, node,
      status: 'NOT_LOADED_ON_SERVER',
      note: `Servidor Xiaomi estÃ¡ com ${xiaomiLoaded.join(', ')} carregado`,
      total_ms: 0, gen_tps: null, pp_tps: null, summary_file: null
    };
  }

  try {
    let reply = '';
    let evalCount = 0, evalNs = 0, promptCount = 0, promptNs = 0, genTps = null, ppTps = null, loadMs = null;

    if (prov.api === 'ollama') {
      const res = await fetch(`${prov.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: m.id,
          messages: [{ role: 'user', content: prompt }],
          stream: false,
          keep_alive: 0,
          options: { num_predict: 320 }
        }),
        signal: AbortSignal.timeout(90000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      reply = (d.message?.content || '').trim();
      evalCount = d.eval_count || 0;
      evalNs = d.eval_duration || 0;
      promptCount = d.prompt_eval_count || 0;
      promptNs = d.prompt_eval_duration || 0;
      loadMs = d.load_duration ? Number((d.load_duration / 1e6).toFixed(1)) : null;
      if (evalCount > 0 && evalNs > 0) genTps = Number(((evalCount * 1e9) / evalNs).toFixed(2));
      if (promptCount > 0 && promptNs > 0) ppTps = Number(((promptCount * 1e9) / promptNs).toFixed(2));
    } else {
      const headers = { 'Content-Type': 'application/json' };
      if (provName === 'freelm') headers.Authorization = `Bearer ${freelmKey}`;
      const res = await fetch(`${prov.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: m.id,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 400
        }),
        signal: AbortSignal.timeout(90000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      reply = (d.choices?.[0]?.message?.content || '').trim();
      if (d.timings?.predicted_per_second) genTps = Number(d.timings.predicted_per_second.toFixed(2));
      if (d.timings?.prompt_per_second) ppTps = Number(d.timings.prompt_per_second.toFixed(2));
      evalCount = d.usage?.completion_tokens || 0;
      promptCount = d.usage?.prompt_tokens || 0;
    }

    const totalMs = Date.now() - started;
    if (!reply) throw new Error('Empty reply');

    if (!fs.existsSync(SUMMARIES_DIR)) fs.mkdirSync(SUMMARIES_DIR, { recursive: true });
    const safeName = `${provName}__${m.id.replace(/[^a-zA-Z0-9._-]/g, '_')}.md`;
    const summaryPath = path.join(SUMMARIES_DIR, safeName);
    fs.writeFileSync(summaryPath, `# Resumo redor.app â€” ${fullId}\n\n- **NÃ³:** ${node}\n- **Tempo:** ${(totalMs / 1000).toFixed(2)}s\n- **GeraÃ§Ã£o:** ${genTps ?? 'N/D'} t/s\n\n---\n\n${reply}\n`, 'utf8');

    const row = {
      full_id: fullId, provider: provName, model_id: m.id, node,
      contextWindow: m.contextWindow || 0,
      status: 'OK', total_ms: totalMs, gen_tps: genTps, pp_tps: ppTps, load_ms: loadMs,
      eval_count: evalCount, eval_duration_ns: evalNs,
      prompt_eval_count: promptCount, prompt_eval_duration_ns: promptNs,
      summary_file: `docs/redor-summaries/${safeName}`,
      ts_iso: new Date().toISOString()
    };
    recordTelemetry(row);
    return row;
  } catch (err) {
    return {
      full_id: fullId, provider: provName, model_id: m.id, node,
      status: 'FAIL', note: String(err.message || err),
      total_ms: Date.now() - started, gen_tps: null, pp_tps: null, summary_file: null,
      ts_iso: new Date().toISOString()
    };
  }
}

function generateReport(cfg) {
  const results = loadResults();
  const rows = [];
  for (const [provName, prov] of Object.entries(cfg.models?.providers || {})) {
    if (provName === 'ollama') continue;
    for (const m of (prov.models || [])) {
      const k = `${provName}/${m.id}`;
      rows.push(results[k] || { full_id: k, provider: provName, model_id: m.id, node: provName, status: 'NOT_TESTED' });
    }
  }
  const okCount = rows.filter(r => r.status === 'OK').length;
  const lines = [
    '# RelatÃ³rio /top Command Center & VerificaÃ§Ã£o das 27 LLMs (`redor.app`) â€” 2026-12-17',
    '',
    '## 1. ReconstruÃ§Ã£o do `/top` (Roadmap `/cc` â€” MissÃµes 000â€“012)',
    '- **URL PÃºblica:** `https://<TAILSCALE_HOST>.ts.net/top/` (porta local `127.0.0.1:7755`, Tailscale Funnel `/top`).',
    '- **Agente:** `top` (`agent:top:*`), com isolamento de estado em `top-chats.json` e `top-queue.json`.',
    '- **Recursos:** AutenticaÃ§Ã£o (`Basic Auth` + cookie `top_session` + device token + rate limit), Chats 50/50 com sidebar de sessÃµes, fila persistente `/goal` + SSE, MissÃµes (`missions.sqlite`), Modelos & Benchmarks (`telemetry.sqlite`), Generative UI declarativa (`ia-chart`, `ia-table`, `ia-cards`, `ia-timeline`), tema claro/escuro e PWA.',
    '- **Mini-PC Ollama Local:** Mantido **desativado** (`PORT_11434_OPEN=False`, provedor `ollama` ausente).',
    '',
    `## 2. VerificaÃ§Ã£o das LLMs (${okCount}/${rows.length} OK no teste \`redor.app\`)`,
    '',
    '| Modelo | NÃ³ | Status | Tempo (s) | Gen (t/s) | PP (t/s) | Resumo |',
    '|---|---|---|---:|---:|---:|---|'
  ];
  for (const r of rows) {
    const t = r.total_ms ? (r.total_ms / 1000).toFixed(2) : '-';
    const link = r.summary_file ? `[${path.basename(r.summary_file)}](${r.summary_file.replace('docs/', '')})` : (r.note || '-');
    lines.push(`| \`${r.full_id}\` | ${r.node} | **${r.status}** | ${t} | ${r.gen_tps ?? 'N/D'} | ${r.pp_tps ?? 'N/D'} | ${link} |`);
  }
  lines.push('');
  fs.writeFileSync(REPORT_FILE, lines.join('\n'), 'utf8');
  console.log(`REPORT_WRITTEN=${REPORT_FILE} OK=${okCount}/${rows.length}`);
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const cfg = JSON.parse(fs.readFileSync(OPENCLAW_CFG, 'utf8'));
  assertMiniPcLocalDisabled(cfg);

  if (args['fetch-redor'] === 'true' || !fs.existsSync(REDOR_CACHE)) {
    await fetchRedorContext();
  }
  if (args.report === 'true') {
    generateReport(cfg);
    return;
  }

  const provName = args.provider;
  if (!provName || !cfg.models?.providers?.[provName]) {
    throw new Error(`Invalid or missing --provider: ${provName}`);
  }
  const prov = cfg.models.providers[provName];
  const models = prov.models || [];
  const start = Number(args.start || 0);
  const count = Number(args.count || models.length);
  const slice = models.slice(start, start + count);

  const redorCtx = fs.readFileSync(REDOR_CACHE, 'utf8');
  const prompt = `Com base exclusivamente no conteÃºdo abaixo do site redor.app, escreva um resumo claro em portuguÃªs (Markdown) com 3 seÃ§Ãµes curtas: "O que o site faz", "Principais caracterÃ­sticas" e "Resumo em uma frase".\n\n${redorCtx}`;

  let xiaomiLoaded = null;
  if (provName === 'xiaomi-llm') {
    const xm = await fetch('http://192.168.31.137:8080/v1/models', { signal: AbortSignal.timeout(10000) }).then(r => r.json());
    xiaomiLoaded = (xm.data || []).map(x => x.id);
  }
  const freelmKey = provName === 'freelm' ? loadFreeLMKey() : '';
  const results = loadResults();

  for (const m of slice) {
    const r = await testModel(provName, prov, m, prompt, freelmKey, xiaomiLoaded);
    results[r.full_id] = r;
    saveResults(results);
    console.log(`${r.full_id}: ${r.status} (${(r.total_ms / 1000).toFixed(2)}s, gen=${r.gen_tps ?? 'N/D'} t/s)`);
  }
})();

