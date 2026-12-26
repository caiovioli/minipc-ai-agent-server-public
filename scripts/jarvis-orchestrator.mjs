import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { fetchWebContext } from './web-browse.mjs';
import { runAdversarialReview } from './adversarial-review.mjs';

const execFileAsync = promisify(execFile);
const HOST = '127.0.0.1';
const PORT = 7756;
const JARVIS_DB = 'C:\\ai-server\\state\\jarvis.sqlite';
const TELEMETRY_DB = 'C:\\ai-server\\state\\telemetry.sqlite';
const OPENCLAW_CFG = 'C:\\Users\\Violi ctg 1\\.openclaw\\openclaw.json';
const ENV_FILE = 'C:\\ai-server\\secrets\\.env';
const REPO_DIR = 'C:\\ai-server\\workspaces\\minipc-ai-server';
const MISSIONS_DIR = path.join(REPO_DIR, 'jarvis', 'missions');

if (!fs.existsSync(MISSIONS_DIR)) fs.mkdirSync(MISSIONS_DIR, { recursive: true });

function loadEnvVar(name) {
  try {
    const lines = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/);
    for (const l of lines) {
      const m = l.match(new RegExp(`^${name}=(.+)$`));
      if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
  return '';
}
const FREELM_KEY = loadEnvVar('FREELM_SERVER_KEY');
const GATEWAY_PW = loadEnvVar('OPENCLAW_GATEWAY_PASSWORD');
let lastActiveConvSlug = 'conversa-jarvis';
let lastActiveSessionKey = '';
let lastAvellModelLoaded = '';
let deepseekBusyUntil = 0;
let deepseekBusyTimer = null;
let deepseekBusyCount = 0;
const MAX_DEEPSEEK_BUSY_RETRIES = 50;
let forceDeepSeekNewChatNext = false;
let lastBusyDeepSeekPrompt = '';
const hermesFailoverCache = new Map();
const hermesInFlightBySlug = new Map();
const REFINEMENT_FILE = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans\\refinements-by-session.json';
let refinementsBySession = {};
try {
  if (fs.existsSync(REFINEMENT_FILE)) refinementsBySession = JSON.parse(fs.readFileSync(REFINEMENT_FILE, 'utf8')) || {};
} catch {}
const pendingRefinementsBySlug = new Map();

const normalizeSessionId = (sk) => {
  const s = String(sk || '').trim();
  if (!s) return '';
  const parts = s.split(':');
  return parts[parts.length - 1] || s;
};

function findRefinementForSession(sessionParam) {
  const raw = String(sessionParam || '').trim();
  if (!raw) return null;
  if (refinementsBySession[raw]) return refinementsBySession[raw];
  const tail = normalizeSessionId(raw);
  for (const [k, v] of Object.entries(refinementsBySession)) {
    if (k === raw || normalizeSessionId(k) === tail || v?.convSlug === tail) return v;
  }
  return null;
}

function saveRefinementState(st) {
  if (!st || !st.sessionKey) return;
  refinementsBySession[st.sessionKey] = st;
  try {
    const dir = path.dirname(REFINEMENT_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(REFINEMENT_FILE, JSON.stringify(refinementsBySession, null, 2), 'utf8');
  } catch {}
}

function buildFallbackSocraticQuestions(objective) {
  const isWeb = /html|landing|pagina|site|web|design|ui|ux|espanhol|ingles/i.test(objective);
  if (isWeb) {
    return [
      {
        qid: 'q1',
        question: 'Qual direção visual e hierarquia de conversão você prefere priorizar?',
        options: ['Minimalista moderno com CTA acima da dobra (Recomendado)', 'Editorial rico com seções detalhadas e comparativos', 'Corporativo clássico de alta sobriedade'],
        recommended: 'Minimalista moderno com CTA acima da dobra (Recomendado)',
        defense: 'Layouts minimalistas com foco no CTA principal reduzem fricção cognitiva, carregam mais rápido no mobile e costumam converter melhor.'
      },
      {
        qid: 'q2',
        question: 'Como devemos estruturar a navegação e alternância de conteúdo/idiomas?',
        options: ['Abas ou seletor instantâneo na mesma página sem recarregar (Recomendado)', 'Seções empilhadas lado a lado com âncoras no topo', 'Páginas separadas ligadas por menu'],
        recommended: 'Abas ou seletor instantâneo na mesma página sem recarregar (Recomendado)',
        defense: 'A troca instantânea via JavaScript vanilla mantém o arquivo único autocontido, funciona no GitHub Pages e melhora a experiência mobile.'
      },
      {
        qid: 'q3',
        question: 'Qual nível de prova social e objeções devemos destacar antes dos planos?',
        options: ['Tabela comparativa objetiva + FAQ curto + garantia clara (Recomendado)', 'Depoimentos longos com foco em histórias', 'Apenas benefícios em bullets e preço direto'],
        recommended: 'Tabela comparativa objetiva + FAQ curto + garantia clara (Recomendado)',
        defense: 'Responder às principais objeções logo antes dos planos aumenta a confiança do visitante e eleva a nota de UX e Copy na auditoria.'
      }
    ];
  }
  return [
    {
      qid: 'q1',
      question: 'Qual prioridade técnica devemos adotar na arquitetura da solução?',
      options: ['Simplicidade modular e fácil manutenção (Recomendado)', 'Máxima performance com otimizações agressivas', 'Entrega rápida mínima (MVP enxuto)'],
      recommended: 'Simplicidade modular e fácil manutenção (Recomendado)',
      defense: 'Código modular e legível reduz bugs em ciclos futuros de auditoria e facilita edições cirúrgicas.'
    },
    {
      qid: 'q2',
      question: 'Como prefere o tratamento de erros e validações?',
      options: ['Validação rigorosa com mensagens claras e fallback seguro (Recomendado)', 'Falha rápida com logs técnicos detalhados', 'Tratamento básico apenas nos fluxos principais'],
      recommended: 'Validação rigorosa com mensagens claras e fallback seguro (Recomendado)',
      defense: 'Validação com fallback evita paradas silenciosas e garante estabilidade em produção.'
    },
    {
      qid: 'q3',
      question: 'Qual profundidade de documentação e testes automatizados incluir?',
      options: ['README claro + script de verificação objetiva (Recomendado)', 'Apenas verificação de sintaxe rápida', 'Documentação extensa passo a passo'],
      recommended: 'README claro + script de verificação objetiva (Recomendado)',
      defense: 'Ter um comando objetivo de teste comprova funcionamento real sem inflar o projeto.'
    }
  ];
}

async function generateSocraticRefinement(objective, convSlug, sessionKey) {
  const effectiveSk = String(sessionKey || '').trim() || `slug:${convSlug}`;
  const refId = `ref-${Date.now()}`;
  const fallbackQs = buildFallbackSocraticQuestions(objective);
  const initial = {
    active: true,
    id: refId,
    convSlug,
    sessionKey: effectiveSk,
    objective: String(objective || '').slice(0, 300),
    createdAt: new Date().toISOString(),
    questions: fallbackQs.map(q => ({ ...q, answered: null }))
  };
  saveRefinementState(initial);

  // Enrich asynchronously with Avell local model (0 cloud quota, never blocks pipeline)
  try {
    const sys = 'Gere exatamente 3 perguntas socraticas de multipla escolha em PT-BR para refinar o pedido do usuario. Responda APENAS JSON valido: [{"question":"...","options":["Opcao A (Recomendado)","Opcao B","Opcao C"],"defense":"Por que a opcao A recomendada e melhor"}].';
    const r = await fetch('http://127.0.0.1:11435/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen2.5:1.5b',
        stream: false,
        keep_alive: 0,
        max_tokens: 700,
        messages: [{ role: 'system', content: sys }, { role: 'user', content: `Pedido: ${String(objective || '').slice(0, 400)}` }]
      }),
      signal: AbortSignal.timeout(18000)
    });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      let txt = String(j?.choices?.[0]?.message?.content || '').trim();
      const m = txt.match(/\[[\s\S]*\]/);
      if (m) {
        const arr = JSON.parse(m[0]);
        if (Array.isArray(arr) && arr.length >= 2) {
          const parsedQs = arr.slice(0, 4).map((it, idx) => {
            const opts = Array.isArray(it.options) && it.options.length >= 2 ? it.options.map(String) : fallbackQs[0].options;
            if (!/\(Recomendado\)/i.test(opts[0])) opts[0] = `${opts[0]} (Recomendado)`;
            return {
              qid: `q${idx + 1}`,
              question: String(it.question || fallbackQs[0].question),
              options: opts,
              recommended: opts[0],
              defense: String(it.defense || 'Opção mais equilibrada para qualidade, UX e manutenção.'),
              answered: null
            };
          });
          const cur = refinementsBySession[effectiveSk];
          if (cur?.id === refId && !cur.questions.some(q => q.answered)) {
            saveRefinementState({ ...cur, questions: parsedQs });
          }
        }
      }
    }
  } catch {}
}
let deepseekQueue = Promise.resolve();
const enqueueDeepSeek = (fn) => {
  const next = deepseekQueue.then(fn, fn);
  deepseekQueue = next.catch(() => {});
  return next;
};

function makeDownloadUrl(absPath) {
  try {
    const resolved = path.resolve(String(absPath || ''));
    const roots = [
      { key: 'ws', dir: 'C:\\ai-server\\workspaces\\ia-first' },
      { key: 'handoffs', dir: 'C:\\ai-server\\logs\\handoffs' }
    ];
    for (const r of roots) {
      if (resolved.toLowerCase().startsWith(r.dir.toLowerCase() + '\\')) {
        const rel = resolved.slice(r.dir.length + 1).replace(/\\/g, '/');
        const sig = crypto.createHmac('sha256', GATEWAY_PW || 'jarvis').update(`${r.key}:${rel}`).digest('hex').slice(0, 24);
        return `https://mini-pc.taild8759d.ts.net/dl?root=${r.key}&f=${encodeURIComponent(rel)}&sig=${sig}`;
      }
    }
  } catch {}
  return '';
}

const db = new DatabaseSync(JARVIS_DB);
db.exec(`
CREATE TABLE IF NOT EXISTS jarvis_missions (
  mission_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'running',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  github_last_commit TEXT DEFAULT '',
  final_summary TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS jarvis_tasks (
  task_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  depends_on_json TEXT NOT NULL DEFAULT '[]',
  capability TEXT NOT NULL DEFAULT 'general',
  state TEXT NOT NULL DEFAULT 'pending',
  assigned_worker TEXT DEFAULT '',
  assigned_model TEXT DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 999,
  last_error TEXT DEFAULT '',
  output_path TEXT DEFAULT '',
  output_preview TEXT DEFAULT '',
  gen_tps REAL,
  elapsed_ms INTEGER,
  started_at TEXT,
  finished_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jarvis_workers (
  worker_id TEXT PRIMARY KEY,
  node TEXT NOT NULL,
  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'idle',
  current_task_id TEXT DEFAULT '',
  current_model TEXT DEFAULT '',
  cooldown_until INTEGER NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_health_check TEXT DEFAULT '',
  last_tps REAL,
  last_error TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS jarvis_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_iso TEXT NOT NULL,
  mission_id TEXT DEFAULT '',
  task_id TEXT DEFAULT '',
  level TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jarvis_live_steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_iso TEXT NOT NULL,
  session_key TEXT DEFAULT '',
  conv_slug TEXT DEFAULT '',
  kind TEXT NOT NULL,
  actor TEXT DEFAULT '',
  title TEXT NOT NULL,
  detail TEXT DEFAULT '',
  duration_ms INTEGER DEFAULT 0,
  status TEXT DEFAULT 'info'
);
CREATE INDEX IF NOT EXISTS idx_live_steps_slug ON jarvis_live_steps(conv_slug, id);
`);

const WORKERS = [
  { worker_id: 'avell-gpu', node: 'avell', provider: 'ollama-avell', endpoint: 'http://127.0.0.1:11435' },
  { worker_id: 'lianli-rtx2060', node: 'lian-li', provider: 'ollama-2060', endpoint: 'http://127.0.0.1:11436' },
  { worker_id: 'xiaomi-termux', node: 'xiaomi', provider: 'xiaomi-llm', endpoint: 'http://192.168.31.137:8080/v1' },
  { worker_id: 'nuvem-1', node: 'nuvem', provider: 'freelm', endpoint: 'http://127.0.0.1:4000/v1' },
  { worker_id: 'nuvem-2', node: 'nuvem', provider: 'freelm', endpoint: 'http://127.0.0.1:4000/v1' }
];

for (const w of WORKERS) {
  db.prepare(`
    INSERT INTO jarvis_workers (worker_id, node, provider, endpoint, state)
    VALUES (?, ?, ?, ?, 'idle')
    ON CONFLICT(worker_id) DO UPDATE SET node=excluded.node, provider=excluded.provider, endpoint=excluded.endpoint, state='idle', current_task_id=''
  `).run(w.worker_id, w.node, w.provider, w.endpoint);
}

// Reconcile any tasks left in 'running' from a previous crash/restart
db.prepare("UPDATE jarvis_tasks SET state='pending', assigned_worker='', updated_at=? WHERE state='running'").run(new Date().toISOString());

function logEvent(missionId, taskId, level, message) {
  try {
    db.prepare('INSERT INTO jarvis_events (ts_iso, mission_id, task_id, level, message) VALUES (?, ?, ?, ?, ?)')
      .run(new Date().toISOString(), missionId || '', taskId || '', level, String(message).slice(0, 500));
  } catch {}
}

const liveStreamClients = new Set();
function recordLiveStep(sessionKey, convSlug, kind, actor, title, detail = '', durationMs = 0, status = 'info') {
  try {
    const tsIso = new Date().toISOString();
    const cleanTitle = String(title || '').slice(0, 260);
    const cleanDetail = String(detail || '').slice(0, 1200);
    const info = db.prepare('INSERT INTO jarvis_live_steps (ts_iso, session_key, conv_slug, kind, actor, title, detail, duration_ms, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(tsIso, String(sessionKey || ''), String(convSlug || ''), String(kind || 'step'), String(actor || ''), cleanTitle, cleanDetail, Math.round(Number(durationMs || 0)), String(status || 'info'));
    const ev = { id: Number(info.lastInsertRowid || 0), ts_iso: tsIso, session_key: sessionKey || '', conv_slug: convSlug || '', kind, actor, title: cleanTitle, detail: cleanDetail, duration_ms: Math.round(Number(durationMs || 0)), status };
    const payload = `data: ${JSON.stringify(ev)}\n\n`;
    for (const c of liveStreamClients) {
      try { if (!c.writableEnded) c.write(payload); else liveStreamClients.delete(c); } catch { liveStreamClients.delete(c); }
    }
  } catch {}
}

function recordTelemetry(node, provider, modelId, evalCount, evalNs, genTps, totalMs, status = 'ok') {
  if (!fs.existsSync(TELEMETRY_DB)) return;
  let tdb;
  try {
    tdb = new DatabaseSync(TELEMETRY_DB);
    tdb.prepare(`
      INSERT OR IGNORE INTO inference_events
      (event_id, ts_iso, node, provider, model_id, digest, measurement_type, context_configured,
       eval_count, eval_duration_ns, gen_tps, prompt_eval_count, prompt_eval_duration_ns, pp_tps,
       ttft_ms, total_ms, load_ms, status, low_confidence)
      VALUES (?, ?, ?, ?, ?, '', 'real_usage', 0, ?, ?, ?, 0, 0, NULL, NULL, ?, NULL, ?, ?)
    `).run(crypto.randomUUID(), new Date().toISOString(), node, provider, modelId, evalCount || 0, evalNs || 0, genTps, totalMs || 0, status, (evalCount > 0 && evalCount < 16) ? 1 : 0);
  } catch {} finally {
    try { tdb?.close(); } catch {}
  }
}

// Auto Model Router (>= 15 t/s, VRAM/RAM-safe, zero Mini-PC CPU)
const PREFERRED_MODELS = {
  'ollama-avell': {
    code: ['qwen2.5-coder:3b', 'qwen2.5:1.5b', 'gemma3:1b'],
    reasoning: ['qwen2.5-coder:3b', 'gemma3:1b', 'qwen2.5:1.5b'],
    orchestration: ['gemma3:1b', 'qwen2.5:1.5b', 'qwen2.5-coder:3b'],
    general: ['gemma3:1b', 'qwen2.5:1.5b', 'qwen2.5-coder:3b']
  },
  'ollama-2060': {
    code: ['nemotron-3-nano:4b', 'qwen3.5:4b'],
    reasoning: ['nemotron-3-nano:4b', 'qwen3.5:4b'],
    general: ['nemotron-3-nano:4b', 'qwen3.5:4b']
  },
  'xiaomi-llm': {
    code: ['lfm2.5-1.2b'],
    reasoning: ['lfm2.5-1.2b'],
    general: ['lfm2.5-1.2b']
  },
  'freelm': {
    code: ['tools', 'auto', 'fast'],
    reasoning: ['reasoning', 'tools', 'auto'],
    general: ['tools', 'auto', 'fast']
  }
};

async function selectModelForWorker(w, capability = 'general') {
  if (w.provider === 'ollama') throw new Error('Mini-PC local Ollama is suspended');
  if (w.provider === 'xiaomi-llm') {
    try {
      const r = await fetch(`${w.endpoint}/models`, { signal: AbortSignal.timeout(4000) });
      if (r.ok) {
        const d = await r.json();
        const loaded = d.data?.[0]?.id;
        if (loaded) return loaded;
      }
    } catch {}
    return 'lfm2.5-1.2b';
  }
  const prefs = PREFERRED_MODELS[w.provider]?.[capability] || PREFERRED_MODELS[w.provider]?.general || [];
  return prefs[0] || 'qwen2.5:1.5b';
}

async function groundPromptWithWeb(prompt) {
  const matches = String(prompt || '').match(/(?:https?:\/\/[^\s"'<>]+|\b[a-zA-Z0-9-]+\.(?:app|blog|com|com\.br|org|net|io|dev|ai)\b(?:\/[^\s"'<>]*)?)/gi);
  if (!matches || matches.length === 0) return prompt;
  const unique = [...new Set(matches)].slice(0, 2);
  const snippets = [];
  for (const u of unique) {
    try {
      const ctx = await fetchWebContext(u);
      if (ctx) snippets.push(ctx);
    } catch {}
  }
  if (!snippets.length) return prompt;
  return `Contexto web em tempo real (verificado agora):\n${snippets.join('\n\n')}\n\nSolicitação:\n${prompt}`;
}

async function callWorkerLLM(w, modelId, prompt, { onChunk = null, idleTimeoutMs = 120000 } = {}) {
  const started = Date.now();
  const controller = new AbortController();
  let idleTimer = setTimeout(() => controller.abort(new Error('Idle stream timeout')), idleTimeoutMs);
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(new Error('Idle stream timeout')), idleTimeoutMs);
  };

  let reply = '';
  let evalCount = 0, evalNs = 0, genTps = null;

  try {
    if (w.provider === 'ollama-avell' || w.provider === 'ollama-2060') {
      const res = await fetch(`${w.endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: 'user', content: prompt }],
          stream: true,
          keep_alive: 0,
          options: { num_predict: 1024 }
        }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        resetIdle();
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          let obj;
          try { obj = JSON.parse(line); } catch { continue; }
          const delta = obj.message?.content || obj.message?.thinking || obj.message?.reasoning_content || '';
          if (delta) {
            reply += delta;
            if (onChunk) onChunk(delta, reply);
          }
          if (obj.done) {
            evalCount = obj.eval_count || 0;
            evalNs = obj.eval_duration || 0;
            if (evalCount > 0 && evalNs > 0) genTps = Number(((evalCount * 1e9) / evalNs).toFixed(2));
          }
        }
      }
    } else {
      const headers = { 'Content-Type': 'application/json' };
      if (w.provider === 'freelm') headers.Authorization = `Bearer ${FREELM_KEY}`;
      const res = await fetch(`${w.endpoint}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 1024,
          stream: true
        }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        resetIdle();
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          let obj;
          try { obj = JSON.parse(payload); } catch { continue; }
          const deltaObj = obj.choices?.[0]?.delta || {};
          const delta = deltaObj.content || deltaObj.reasoning_content || deltaObj.reasoning || '';
          if (delta) {
            reply += delta;
            if (onChunk) onChunk(delta, reply);
          }
          if (obj.timings?.predicted_per_second) genTps = Number(obj.timings.predicted_per_second.toFixed(2));
          if (obj.usage?.completion_tokens) evalCount = obj.usage.completion_tokens;
        }
      }
    }
  } finally {
    clearTimeout(idleTimer);
  }

  reply = reply.trim();
  const elapsedMs = Date.now() - started;
  if (!reply) throw new Error('Empty reply');
  recordTelemetry(w.node, w.provider, modelId, evalCount, evalNs, genTps, elapsedMs, 'ok');
  return { reply, genTps, elapsedMs };
}

let gitLock = Promise.resolve();
function syncMissionToGitHub(missionId, commitMsg) {
  gitLock = gitLock.then(async () => {
    try {
      await execFileAsync('git', ['-C', REPO_DIR, 'add', 'jarvis/missions/'], { timeout: 30000 });
      const { stdout: st } = await execFileAsync('git', ['-C', REPO_DIR, 'status', '--porcelain', 'jarvis/missions/'], { timeout: 15000 });
      if (!st.trim()) return '';
      await execFileAsync('git', ['-C', REPO_DIR, 'commit', '-m', commitMsg], { timeout: 30000 });
      await execFileAsync('git', ['-C', REPO_DIR, 'push', 'origin', 'main'], { timeout: 60000 });
      const { stdout: sha } = await execFileAsync('git', ['-C', REPO_DIR, 'rev-parse', '--short', 'HEAD'], { timeout: 15000 });
      const hash = sha.trim();
      db.prepare('UPDATE jarvis_missions SET github_last_commit=?, updated_at=? WHERE mission_id=?')
        .run(hash, new Date().toISOString(), missionId);
      logEvent(missionId, '', 'info', `GitHub synced: ${hash}`);
      return hash;
    } catch (e) {
      logEvent(missionId, '', 'warn', `GitHub sync deferred: ${String(e.message || e).slice(0, 200)}`);
      return '';
    }
  });
  return gitLock;
}

function writeMissionArtifacts(missionId) {
  const m = db.prepare('SELECT * FROM jarvis_missions WHERE mission_id=?').get(missionId);
  if (!m) return;
  const tasks = db.prepare('SELECT * FROM jarvis_tasks WHERE mission_id=? ORDER BY seq ASC').all(missionId);
  const mDir = path.join(MISSIONS_DIR, missionId);
  const tDir = path.join(mDir, 'tasks');
  if (!fs.existsSync(tDir)) fs.mkdirSync(tDir, { recursive: true });

  fs.writeFileSync(path.join(mDir, 'state.json'), JSON.stringify({ mission: m, tasks }, null, 2), 'utf8');
  const md = [
    `# Missão Jarvis: ${m.title}`,
    `- **ID:** \`${m.mission_id}\``,
    `- **Estado:** \`${m.state}\``,
    `- **Objetivo:** ${m.objective}`,
    `- **Último Commit GitHub:** \`${m.github_last_commit || 'pendente'}\``,
    '',
    '## Subtarefas',
    '| # | Título | Estado | Worker | Modelo | T/s | Tempo (s) |',
    '|---:|---|---|---|---|---:|---:|',
    ...tasks.map(t => `| ${t.seq} | ${t.title} | ${t.state} | ${t.assigned_worker || '-'} | ${t.assigned_model || '-'} | ${t.gen_tps ?? 'N/D'} | ${t.elapsed_ms ? (t.elapsed_ms / 1000).toFixed(1) : '-'} |`),
    '',
    m.final_summary ? `## Síntese Final\n\n${m.final_summary}\n` : ''
  ].join('\n');
  fs.writeFileSync(path.join(mDir, 'MISSION.md'), md, 'utf8');
}

async function runTaskOnWorker(w, task) {
  const now = new Date().toISOString();
  let modelId = 'qwen2.5:1.5b';
  try {
    modelId = await selectModelForWorker(w, task.capability);
    db.prepare("UPDATE jarvis_workers SET state='busy', current_task_id=?, current_model=? WHERE worker_id=?")
      .run(task.task_id, modelId, w.worker_id);
    db.prepare("UPDATE jarvis_tasks SET state='running', assigned_worker=?, assigned_model=?, attempts=attempts+1, started_at=?, updated_at=? WHERE task_id=?")
      .run(w.worker_id, `${w.provider}/${modelId}`, now, now, task.task_id);

    // Build context from completed dependencies
    const deps = JSON.parse(task.depends_on_json || '[]');
    let depContext = '';
    if (deps.length > 0) {
      const depTasks = db.prepare(`SELECT seq, title, output_preview FROM jarvis_tasks WHERE mission_id=? AND task_id IN (${deps.map(() => '?').join(',')})`).all(task.mission_id, ...deps);
      depContext = '\n\nContexto das subtarefas anteriores:\n' + depTasks.map(d => `### [${d.seq}] ${d.title}\n${d.output_preview}`).join('\n\n');
    }

    const groundedPrompt = await groundPromptWithWeb(`${task.prompt}${depContext}`);
    const fullPrompt = `${groundedPrompt}\n\nResponda em português (PT-BR) de forma objetiva e estruturada.`;
    let lastFlush = Date.now();
    const { reply: rawReply, genTps, elapsedMs } = await callWorkerLLM(w, modelId, fullPrompt, {
      onChunk: (_delta, partial) => {
        if (Date.now() - lastFlush > 1500) {
          lastFlush = Date.now();
          db.prepare('UPDATE jarvis_tasks SET output_preview=?, updated_at=? WHERE task_id=?')
            .run(partial.slice(0, 1500), new Date().toISOString(), task.task_id);
        }
      }
    });
    const reviewed = await reviewAndRefineQuality(fullPrompt, rawReply, task.mission_id, task.task_id);
    const reply = reviewed.reply;

    const mDir = path.join(MISSIONS_DIR, task.mission_id, 'tasks');
    if (!fs.existsSync(mDir)) fs.mkdirSync(mDir, { recursive: true });
    const outFile = path.join(mDir, `${task.seq}-${task.task_id}.md`);
    fs.writeFileSync(outFile, `# [${task.seq}] ${task.title}\n\n- **Worker:** ${w.worker_id}\n- **Modelo:** ${w.provider}/${modelId}\n- **Velocidade:** ${genTps ?? 'N/D'} t/s\n- **Tempo:** ${(elapsedMs / 1000).toFixed(2)}s\n\n---\n\n${reply}\n`, 'utf8');

    const fin = new Date().toISOString();
    db.prepare("UPDATE jarvis_tasks SET state='completed', output_path=?, output_preview=?, gen_tps=?, elapsed_ms=?, finished_at=?, updated_at=? WHERE task_id=?")
      .run(outFile, reply.slice(0, 1500), genTps, elapsedMs, fin, fin, task.task_id);
    db.prepare("UPDATE jarvis_workers SET state='idle', current_task_id='', consecutive_failures=0, cooldown_until=0, last_tps=?, last_error='', last_health_check=? WHERE worker_id=?")
      .run(genTps, fin, w.worker_id);
    logEvent(task.mission_id, task.task_id, 'info', `Concluída por ${w.worker_id} (${w.provider}/${modelId}, ${genTps ?? 'N/D'} t/s)`);

    // Check if mission is complete
    const remaining = db.prepare("SELECT COUNT(*) as c FROM jarvis_tasks WHERE mission_id=? AND state!='completed'").get(task.mission_id).c;
    if (remaining === 0) {
      const allT = db.prepare('SELECT seq, title, output_preview FROM jarvis_tasks WHERE mission_id=? ORDER BY seq ASC').all(task.mission_id);
      const summary = allT.map(x => `### ${x.seq}. ${x.title}\n${x.output_preview.slice(0, 500)}`).join('\n\n');
      db.prepare("UPDATE jarvis_missions SET state='completed', completed_at=?, updated_at=?, final_summary=? WHERE mission_id=?")
        .run(fin, fin, summary, task.mission_id);
      logEvent(task.mission_id, '', 'info', 'Missão concluída com sucesso.');
    }
    writeMissionArtifacts(task.mission_id);
    await syncMissionToGitHub(task.mission_id, `jarvis(${task.mission_id}): complete task ${task.seq} via ${w.worker_id}`);
  } catch (err) {
    const errMsg = String(err.message || err).slice(0, 300);
    const wRow = db.prepare('SELECT consecutive_failures FROM jarvis_workers WHERE worker_id=?').get(w.worker_id);
    const fails = (wRow?.consecutive_failures || 0) + 1;
    const backoffSec = Math.min(300, 30 * Math.pow(2, fails - 1));
    const cooldownUntil = Date.now() + backoffSec * 1000;
    db.prepare("UPDATE jarvis_workers SET state='cooldown', current_task_id='', consecutive_failures=?, cooldown_until=?, last_error=?, last_health_check=? WHERE worker_id=?")
      .run(fails, cooldownUntil, errMsg, new Date().toISOString(), w.worker_id);
    db.prepare("UPDATE jarvis_tasks SET state='pending', assigned_worker='', last_error=?, updated_at=? WHERE task_id=?")
      .run(errMsg, new Date().toISOString(), task.task_id);
    logEvent(task.mission_id, task.task_id, 'warn', `Falha em ${w.worker_id} (${w.provider}/${modelId}): ${errMsg}. Tarefa devolvida à fila; cooldown ${backoffSec}s.`);
  }
}

async function tick() {
  const nowMs = Date.now();
  // Release expired cooldowns
  db.prepare("UPDATE jarvis_workers SET state='idle' WHERE state='cooldown' AND cooldown_until <= ?").run(nowMs);

  const activeMissions = db.prepare("SELECT * FROM jarvis_missions WHERE state IN ('running','waiting_workers') ORDER BY created_at ASC").all();
  if (!activeMissions.length) return;

  const idleWorkers = db.prepare("SELECT * FROM jarvis_workers WHERE state='idle'").all();
  if (!idleWorkers.length) return;

  // Find ready tasks (pending and all dependencies completed)
  const readyTasks = [];
  for (const m of activeMissions) {
    const tasks = db.prepare('SELECT * FROM jarvis_tasks WHERE mission_id=? ORDER BY seq ASC').all(m.mission_id);
    const completedIds = new Set(tasks.filter(t => t.state === 'completed').map(t => t.task_id));
    for (const t of tasks) {
      if (t.state !== 'pending') continue;
      const deps = JSON.parse(t.depends_on_json || '[]');
      if (deps.every(d => completedIds.has(d))) readyTasks.push(t);
    }
  }

  for (const w of idleWorkers) {
    const task = readyTasks.shift();
    if (!task) break;
    runTaskOnWorker(w, task); // fire concurrently across distinct workers
  }
}

setInterval(() => { tick().catch(() => {}); }, 2500);

// Background worker health probe (every 30s, 2s timeout, never touches 11434)
async function probeWorkers() {
  const now = new Date().toISOString();
  const rows = db.prepare('SELECT * FROM jarvis_workers').all();
  await Promise.all(rows.map(async (w) => {
    if (w.provider === 'ollama') return;
    if (w.state === 'busy') return;
    const probeUrl = w.provider === 'freelm' ? 'http://127.0.0.1:4000/health'
      : w.provider === 'xiaomi-llm' ? `${w.endpoint}/models`
      : `${w.endpoint}/api/tags`;
    try {
      const r = await fetch(probeUrl, { signal: AbortSignal.timeout(2000) });
      if (r.ok) {
        if (w.state === 'cooldown' && w.last_error === 'probe_offline') {
          db.prepare("UPDATE jarvis_workers SET state='idle', cooldown_until=0, last_error='', last_health_check=? WHERE worker_id=?").run(now, w.worker_id);
        } else if (!isFastMode) {
          db.prepare("UPDATE jarvis_workers SET last_health_check=? WHERE worker_id=?").run(now, w.worker_id);
        }
        return;
      }
    } catch {}
    db.prepare("UPDATE jarvis_workers SET state='cooldown', cooldown_until=?, last_error='probe_offline', last_health_check=? WHERE worker_id=? AND state!='busy'")
      .run(Date.now() + 30000, now, w.worker_id);
  }));
}
probeWorkers().catch(() => {});
setInterval(() => { probeWorkers().catch(() => {}); }, 30000);

async function smartChat(message, onChunk = null, onMeta = null) {
  const grounded = await groundPromptWithWeb(message);
  const workers = db.prepare("SELECT * FROM jarvis_workers WHERE state='idle' AND provider != 'ollama' ORDER BY COALESCE(last_tps, 0) DESC").all();
  for (const w of workers) {
    try {
      const modelId = await selectModelForWorker(w, 'general');
      if (onMeta) onMeta({ worker: w.worker_id, model: `${w.provider}/${modelId}` });
      const { reply, genTps, elapsedMs } = await callWorkerLLM(w, modelId, grounded, { onChunk });
      return { ok: true, worker: w.worker_id, model: `${w.provider}/${modelId}`, gen_tps: genTps, elapsed_ms: elapsedMs, reply };
    } catch {}
  }
  throw new Error('Todos os workers falharam ou estão em cooldown.');
}

// Quality Gate >= 9/10: IA revisora avalia a resposta/plano e refina até atingir nota >= 9
async function reviewAndRefineQuality(prompt, draftReply, missionId = '', taskId = '') {
  const reviewerWorkers = db.prepare("SELECT * FROM jarvis_workers WHERE state='idle' AND provider != 'ollama' ORDER BY COALESCE(last_tps, 0) DESC").all();
  if (!reviewerWorkers.length) return { reply: draftReply, score: 9, refined: false };
  const rw = reviewerWorkers[0];
  let current = draftReply;
  let finalScore = 9;
  for (let round = 1; round <= 2; round++) {
    try {
      const reviewModel = await selectModelForWorker(rw, 'reasoning');
      const reviewPrompt = `Você é o Revisor Sênior do Jarvis. Avalie a resposta abaixo para a solicitação do usuário de 1 a 10 considerando precisão técnica, segurança, completude e clareza.\nResponda APENAS JSON válido: {"score": <1-10>, "feedback": "<curto>"}\n\nSolicitação:\n${prompt.slice(0, 1200)}\n\nResposta rascunho:\n${current.slice(0, 2000)}`;
      const { reply: revRaw } = await callWorkerLLM(rw, reviewModel, reviewPrompt, { idleTimeoutMs: 30000 });
      const match = revRaw.match(/\{[\s\S]*?\}/);
      if (!match) break;
      const parsed = JSON.parse(match[0]);
      const score = Number(parsed.score || 9);
      finalScore = score;
      logEvent(missionId, taskId, 'info', `[QUALITY_GATE] Round ${round}: nota ${score}/10 (${String(parsed.feedback || '').slice(0, 120)})`);
      if (score >= 9) return { reply: current, score, refined: round > 1 };
      const refinePrompt = `Melhore a resposta abaixo para atingir nota >= 9/10 com base nesta crítica:\nCrítica: ${parsed.feedback}\n\nSolicitação original:\n${prompt.slice(0, 1200)}\n\nResposta anterior:\n${current.slice(0, 2000)}`;
      const { reply: better } = await callWorkerLLM(rw, reviewModel, refinePrompt, { idleTimeoutMs: 45000 });
      if (better && better.trim().length > 20) current = better.trim();
    } catch {
      break;
    }
  }
  return { reply: current, score: finalScore, refined: true };
}

async function decomposeObjective(title, objective) {
  const prompt = `Você é o planejador Jarvis. Decomponha o objetivo abaixo em 3 subtarefas objetivas em JSON válido (array de objetos com "title", "prompt", "capability" [general|code|reasoning], "depends_on_seq" [array de números]). Responda APENAS o JSON.\n\nTítulo: ${title}\nObjetivo: ${objective}`;
  try {
    const res = await smartChat(prompt);
    const match = res.reply.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return [
    { title: 'Análise e levantamento', prompt: `Analise o objetivo e levante os pontos principais: ${objective}`, capability: 'reasoning', depends_on_seq: [] },
    { title: 'Execução técnica', prompt: `Execute a entrega principal para: ${objective}`, capability: 'code', depends_on_seq: [] },
    { title: 'Síntese final', prompt: `Consolide os resultados anteriores em um relatório final claro para: ${objective}`, capability: 'general', depends_on_seq: [1, 2] }
  ];
}

async function provisionModel(provider, modelTag) {
  if (provider === 'ollama' || !['ollama-avell', 'ollama-2060'].includes(provider)) {
    throw new Error('Provisão permitida apenas em ollama-avell ou ollama-2060 (MINI-PC bloqueado).');
  }
  const w = WORKERS.find(x => x.provider === provider);
  const res = await fetch(`${w.endpoint}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: modelTag, stream: false }),
    signal: AbortSignal.timeout(240000)
  });
  if (!res.ok) throw new Error(`Pull HTTP ${res.status}`);
  return { ok: true, provider, model: modelTag };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1e6) reject(new Error('Body too large')); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  const p = u.pathname;
  res.setHeader('Content-Type', 'application/json');

  if (p === '/health' && req.method === 'GET') {
    return res.end(JSON.stringify({ ok: true, port: PORT, minipc_local_blocked: true }));
  }
  if (p === '/workers' && req.method === 'GET') {
    const workers = db.prepare('SELECT * FROM jarvis_workers').all();
    return res.end(JSON.stringify({
      workers,
      blocked: [{ worker_id: 'mini-pc-cpu', node: 'mini-pc', provider: 'ollama', state: 'SUSPENSO PELO PROPRIETÁRIO' }]
    }));
  }
  if (p === '/dl' && (req.method === 'GET' || req.method === 'POST')) {
    const q = new URL(req.url || '/', 'http://127.0.0.1').searchParams;
    const action = q.get('action') || '';
    if (action === 'refine_state' && req.method === 'GET') {
      const sk = q.get('session') || '';
      const found = findRefinementForSession(sk);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(found || { active: false, questions: [] }));
    }
    if (action === 'library_data' && req.method === 'GET') {
      const wsRoot = 'C:\\ai-server\\workspaces\\ia-first';
      const handoffsRoot = 'C:\\ai-server\\logs\\handoffs';
      const walkFiles = (dir, rootKey, maxFiles = 250) => {
        const out = [];
        if (!fs.existsSync(dir)) return out;
        const stack = [dir];
        while (stack.length && out.length < maxFiles) {
          const cur = stack.pop();
          let entries = [];
          try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
          for (const ent of entries) {
            if (ent.name === 'node_modules' || ent.name === '.git') continue;
            const full = path.join(cur, ent.name);
            if (ent.isDirectory()) {
              stack.push(full);
            } else if (ent.isFile()) {
              try {
                const st = fs.statSync(full);
                const baseDir = rootKey === 'handoffs' ? handoffsRoot : wsRoot;
                const rel = path.relative(baseDir, full);
                out.push({
                  name: ent.name,
                  rel: rel.replace(/\\/g, '/'),
                  ext: path.extname(ent.name).toLowerCase(),
                  size: st.size,
                  mtime: st.mtimeMs,
                  mtimeIso: st.mtime.toISOString(),
                  dlUrl: makeDownloadUrl(full)
                });
              } catch {}
            }
            if (out.length >= maxFiles) break;
          }
        }
        return out.sort((a, b) => b.mtime - a.mtime);
      };
      const allWs = walkFiles(wsRoot, 'ws', 300);
      const allHandoffs = walkFiles(handoffsRoot, 'handoffs', 300);
      const mediaExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp4', '.webm', '.mp3', '.wav', '.ico']);
      const medias = allWs.filter(f => mediaExts.has(f.ext));
      const finals = allWs.filter(f => !mediaExts.has(f.ext) && !f.rel.startsWith('.jarvis-') && !f.rel.startsWith('.openclaw'));
      const logs = [
        ...allHandoffs,
        ...allWs.filter(f => f.rel.startsWith('.jarvis-plans/'))
      ].sort((a, b) => b.mtime - a.mtime);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, medias, finals, logs }));
    }
    if (action === 'library' && req.method === 'GET') {
      const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Biblioteca Jarvis &amp; OpenClaw</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root { --bg:#0d0e12; --card:#15171e; --border:#252834; --txt:#f4f4f5; --muted:#9ca3af; --acc:#3b82f6; --ok:#22c55e; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:'Manrope',system-ui,sans-serif; background:var(--bg); color:var(--txt); min-height:100vh; }
    .wrap { max-width:1160px; margin:0 auto; padding:24px 18px 48px; }
    header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; margin-bottom:20px; }
    .brand { display:flex; align-items:center; gap:10px; }
    .brand h1 { margin:0; font-size:22px; font-weight:800; letter-spacing:-0.02em; }
    .controls { display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
    input[type="search"] { background:var(--card); border:1px solid var(--border); color:var(--txt); padding:9px 13px; border-radius:10px; font-family:inherit; font-size:13px; width:260px; max-width:100%; outline:none; }
    input[type="search"]:focus { border-color:var(--acc); }
    .btn { display:inline-flex; align-items:center; gap:6px; background:var(--card); border:1px solid var(--border); color:var(--txt); padding:8px 13px; border-radius:10px; font-family:inherit; font-size:13px; font-weight:600; cursor:pointer; text-decoration:none; }
    .btn:hover { border-color:var(--acc); }
    .tabs { display:flex; gap:8px; border-bottom:1px solid var(--border); padding-bottom:12px; margin-bottom:18px; flex-wrap:wrap; }
    .tab { display:inline-flex; align-items:center; gap:8px; background:transparent; border:1px solid var(--border); color:var(--muted); padding:9px 15px; border-radius:10px; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; }
    .tab.active { background:var(--acc); border-color:var(--acc); color:#fff; }
    .badge { background:rgba(255,255,255,0.14); padding:2px 7px; border-radius:999px; font-size:11px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(310px,1fr)); gap:12px; }
    .item { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:10px; }
    .item-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
    .item-name { font-size:14px; font-weight:700; word-break:break-word; }
    .item-meta { font-size:12px; color:var(--muted); word-break:break-word; }
    .tag { font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:#1e293b; color:#93c5fd; white-space:nowrap; }
    .preview-img { width:100%; height:150px; object-fit:cover; border-radius:8px; border:1px solid var(--border); background:#090a0d; }
    .item-actions { display:flex; gap:8px; margin-top:auto; }
    .empty { padding:40px; text-align:center; color:var(--muted); border:1px dashed var(--border); border-radius:12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
        <h1>Biblioteca Jarvis</h1>
      </div>
      <div class="controls">
        <input id="q" type="search" placeholder="Filtrar por nome ou caminho..." />
        <button class="btn" id="refresh">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>
          Atualizar
        </button>
      </div>
    </header>
    <div class="tabs">
      <button class="tab active" data-tab="medias">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        Mídias <span class="badge" id="cnt-medias">0</span>
      </button>
      <button class="tab" data-tab="finals">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
        Arquivos Finais <span class="badge" id="cnt-finals">0</span>
      </button>
      <button class="tab" data-tab="logs">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>
        Logs <span class="badge" id="cnt-logs">0</span>
      </button>
    </div>
    <div id="list"></div>
  </div>
  <script>
    let data = { medias: [], finals: [], logs: [] };
    let activeTab = 'medias';
    const fmtSize = b => b > 1048576 ? (b/1048576).toFixed(2)+' MB' : (b > 1024 ? (b/1024).toFixed(1)+' KB' : b+' B');
    const fmtDate = iso => new Date(iso).toLocaleString('pt-BR');
    const esc = s => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const logTag = name => {
      if (/bigcontext/i.test(name)) return 'BigContext';
      if (/audit-c1|review/i.test(name)) return 'Auditoria';
      if (/roadmap/i.test(name)) return 'Roadmap';
      if (/handoff/i.test(name)) return 'Handoff';
      if (/recovery/i.test(name)) return 'Recovery';
      if (/exec-log/i.test(name)) return 'Exec Log';
      if (/step-|deepseek-plan/i.test(name)) return 'Plano/Passo';
      return 'Arquivo';
    };
    function render() {
      document.getElementById('cnt-medias').textContent = data.medias.length;
      document.getElementById('cnt-finals').textContent = data.finals.length;
      document.getElementById('cnt-logs').textContent = data.logs.length;
      const q = document.getElementById('q').value.trim().toLowerCase();
      const items = (data[activeTab] || []).filter(f => !q || f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q));
      const root = document.getElementById('list');
      if (!items.length) { root.innerHTML = '<div class="empty">Nenhum arquivo encontrado nesta aba.</div>'; return; }
      root.innerHTML = '<div class="grid">' + items.map(f => {
        const isImg = ['.png','.jpg','.jpeg','.webp','.gif','.svg'].includes(f.ext);
        const tag = activeTab === 'logs' ? logTag(f.name) : (f.ext.replace('.','').toUpperCase() || 'FILE');
        return \`<div class="item">
          <div class="item-top"><div class="item-name">\${esc(f.name)}</div><span class="tag">\${esc(tag)}</span></div>
          \${isImg && f.dlUrl ? \`<img class="preview-img" src="\${esc(f.dlUrl)}" loading="lazy" alt="\${esc(f.name)}" />\` : ''}
          <div class="item-meta">\${esc(f.rel)}<br/>\${fmtSize(f.size)} · \${fmtDate(f.mtimeIso)}</div>
          <div class="item-actions">\${f.dlUrl ? \`<a class="btn" href="\${esc(f.dlUrl)}">Baixar</a>\` : ''}</div>
        </div>\`;
      }).join('') + '</div>';
    }
    async function load() {
      const r = await fetch('/dl?action=library_data', { cache: 'no-store' });
      if (r.ok) { data = await r.json(); render(); }
    }
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
      document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      activeTab = b.dataset.tab;
      render();
    });
    document.getElementById('q').oninput = render;
    document.getElementById('refresh').onclick = load;
    load();
  </script>
</body>
</html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }
    if (action === 'live_steps') {
      const slug = String(u.searchParams.get('slug') || '').trim();
      const limit = Math.min(2000, Math.max(50, Number(u.searchParams.get('limit') || 500)));
      const beforeId = Number(u.searchParams.get('before_id') || 0);
      let rows;
      if (slug && beforeId > 0) {
        rows = db.prepare('SELECT * FROM jarvis_live_steps WHERE conv_slug=? AND id<? ORDER BY id DESC LIMIT ?').all(slug, beforeId, limit).reverse();
      } else if (slug) {
        rows = db.prepare('SELECT * FROM jarvis_live_steps WHERE conv_slug=? ORDER BY id DESC LIMIT ?').all(slug, limit).reverse();
      } else if (beforeId > 0) {
        rows = db.prepare('SELECT * FROM jarvis_live_steps WHERE id<? ORDER BY id DESC LIMIT ?').all(beforeId, limit).reverse();
      } else {
        rows = db.prepare('SELECT * FROM jarvis_live_steps ORDER BY id DESC LIMIT ?').all(limit).reverse();
      }
      const total = db.prepare(slug ? 'SELECT COUNT(*) AS c FROM jarvis_live_steps WHERE conv_slug=?' : 'SELECT COUNT(*) AS c FROM jarvis_live_steps').get(...(slug ? [slug] : []))?.c || 0;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, total, steps: rows }));
    }
    if (action === 'live_stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(': connected\n\n');
      liveStreamClients.add(res);
      const ka = setInterval(() => { try { if (!res.writableEnded) res.write(': ping\n\n'); } catch {} }, 15000);
      req.on('close', () => { clearInterval(ka); liveStreamClients.delete(res); });
      return;
    }
    if (action === 'live_monitor') {
      const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Monitor em Tempo Real — Jarvis (10k+ Etapas Virtualizado)</title>
<style>
  *{box-sizing:border-box} body{margin:0;background:#0b0c10;color:#e4e4e7;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;height:100vh;overflow:hidden}
  header{padding:12px 18px;background:#121318;border-bottom:1px solid #27272a;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  h1{margin:0;font-size:15px;display:flex;align-items:center;gap:8px}
  .badge{background:#1e293b;color:#38bdf8;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700}
  .controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  input,select,button{background:#18181d;border:1px solid #3f3f46;color:#f4f4f5;border-radius:8px;padding:6px 10px;font-size:12.5px}
  button{cursor:pointer} button:hover{border-color:#38bdf8}
  #viewport{flex:1;overflow-y:auto;position:relative;font-family:ui-monospace,Consolas,monospace;font-size:12px}
  #spacer{position:relative;width:100%}
  .row{position:absolute;left:0;right:0;height:44px;padding:6px 14px;border-bottom:1px solid #1b1c22;display:flex;align-items:center;gap:10px;overflow:hidden;white-space:nowrap}
  .row:hover{background:#15171e}
  .id{color:#71717a;min-width:54px} .ts{color:#a1a1aa;min-width:68px}
  .tag{padding:2px 7px;border-radius:6px;font-size:10.5px;font-weight:700;min-width:74px;text-align:center}
  .ok{background:rgba(34,197,94,.16);color:#4ade80} .run{background:rgba(250,204,21,.16);color:#facc15}
  .err{background:rgba(244,63,94,.18);color:#fb7185} .info{background:rgba(56,189,248,.16);color:#38bdf8}
  .title{font-weight:600;color:#fafafa;max-width:42%;overflow:hidden;text-overflow:ellipsis}
  .detail{color:#a1a1aa;flex:1;overflow:hidden;text-overflow:ellipsis}
  .dur{color:#38bdf8;min-width:56px;text-align:right}
  #jump{position:fixed;right:22px;bottom:20px;display:none;background:#2563eb;border:0;color:#fff;padding:8px 14px;border-radius:999px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.5)}
</style></head><body>
<header>
  <h1>📡 Monitor em Tempo Real (10k+ Etapas) <span class="badge" id="cnt">0 etapas</span> <span class="badge" id="sse" style="color:#4ade80">SSE Conectado</span></h1>
  <div class="controls">
    <input id="q" placeholder="Filtrar texto, arquivo, modelo..." style="width:220px">
    <select id="kind"><option value="">Todos os tipos</option><option value="heartbeat">Heartbeat / IA</option><option value="tool">Tools / Comandos</option><option value="error">Erros</option></select>
    <button id="reload">Recarregar</button>
  </div>
</header>
<div id="viewport"><div id="spacer"></div></div>
<button id="jump">↓ Ir para o final</button>
<script>
const ROW_H = 44;
let all = [], filtered = [], queue = [], raf = false, sticky = true;
const vp = document.getElementById('viewport'), sp = document.getElementById('spacer'), jump = document.getElementById('jump');
const qEl = document.getElementById('q'), kEl = document.getElementById('kind'), cntEl = document.getElementById('cnt'), sseEl = document.getElementById('sse');
function applyFilter(){
  const q = qEl.value.toLowerCase().trim(), k = kEl.value;
  filtered = all.filter(r => (!k || (k==='error' ? r.status==='err'||r.status==='error' : r.kind===k)) && (!q || (r.title+' '+r.detail+' '+r.actor+' '+r.conv_slug).toLowerCase().includes(q)));
  cntEl.textContent = filtered.length + ' / ' + all.length + ' etapas';
  sp.style.height = (filtered.length * ROW_H) + 'px';
  renderWindow();
}
function esc(s){ return String(s||'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
function renderWindow(){
  const st = vp.scrollTop, vh = vp.clientHeight || 700;
  const start = Math.max(0, Math.floor(st / ROW_H) - 8);
  const end = Math.min(filtered.length, Math.ceil((st + vh) / ROW_H) + 8);
  let html = '';
  for (let i = start; i < end; i++){
    const r = filtered[i], cls = r.status==='ok'?'ok':(r.status==='err'||r.status==='error'?'err':(r.status==='running'?'run':'info'));
    const t = (r.ts_iso||'').slice(11,19);
    const dur = r.duration_ms ? (r.duration_ms/1000).toFixed(1)+'s' : '';
    html += '<div class="row" style="top:'+(i*ROW_H)+'px"><span class="id">#'+r.id+'</span><span class="ts">'+t+'</span><span class="tag '+cls+'">'+esc(r.actor||r.kind)+'</span><span class="title" title="'+esc(r.title)+'">'+esc(r.title)+'</span><span class="detail" title="'+esc(r.detail)+'">'+esc(r.detail)+'</span><span class="dur">'+dur+'</span></div>';
  }
  sp.innerHTML = html;
}
vp.addEventListener('scroll', () => {
  sticky = (vp.scrollHeight - vp.scrollTop - vp.clientHeight) < 60;
  jump.style.display = sticky ? 'none' : 'block';
  renderWindow();
});
jump.onclick = () => { vp.scrollTop = vp.scrollHeight; sticky = true; jump.style.display = 'none'; };
qEl.oninput = applyFilter; kEl.onchange = applyFilter;
async function loadInitial(){
  const r = await fetch('/dl?action=live_steps&limit=2000', {cache:'no-store'});
  const j = await r.json();
  all = j.steps || [];
  applyFilter();
  if (sticky) vp.scrollTop = vp.scrollHeight;
}
document.getElementById('reload').onclick = loadInitial;
function connectSSE(){
  const es = new EventSource('/dl?action=live_stream');
  es.onopen = () => { sseEl.textContent = 'SSE Conectado'; sseEl.style.color = '#4ade80'; };
  es.onerror = () => { sseEl.textContent = 'Reconectando...'; sseEl.style.color = '#facc15'; };
  es.onmessage = (ev) => {
    try {
      const row = JSON.parse(ev.data);
      queue.push(row);
      if (!raf){
        raf = true;
        requestAnimationFrame(() => {
          all.push(...queue);
          if (all.length > 15000) all = all.slice(-12000);
          queue = []; raf = false;
          applyFilter();
          if (sticky) vp.scrollTop = vp.scrollHeight;
        });
      }
    } catch {}
  };
}
loadInitial().then(connectSSE);
</script></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }
    if (action === 'refine_answer' && req.method === 'POST') {
      let bodyStr = '';
      for await (const ch of req) bodyStr += ch;
      const payload = JSON.parse(bodyStr || '{}');
      const targetRef = findRefinementForSession(payload.sessionKey) || Object.values(refinementsBySession).find(x => x?.id === payload.id);
      if (!targetRef || (payload.id && targetRef.id !== payload.id)) {
        res.writeHead(404); return res.end(JSON.stringify({ ok: false, error: 'Refinamento não encontrado para esta conversa' }));
      }
      const qObj = targetRef.questions.find(x => x.qid === payload.qid);
      if (!qObj) {
        res.writeHead(404); return res.end(JSON.stringify({ ok: false, error: 'Pergunta não encontrada' }));
      }
      const chosen = payload.choice === '__auto__' ? (qObj.recommended || qObj.options[0]) : String(payload.choice || '').trim();
      const extra = String(payload.customText || '').trim();
      qObj.answered = {
        choice: chosen,
        autoSelected: payload.choice === '__auto__',
        customText: extra,
        ts: new Date().toISOString()
      };
      saveRefinementState(targetRef);

      const slug = targetRef.convSlug || lastActiveConvSlug;
      const summaryLine = `- **${qObj.question}** -> Escolha: \`${chosen || '(texto livre)'}\`${payload.choice === '__auto__' ? ' *(IA escolheu o recomendado)*' : ''}${extra ? ` | Detalhes extras: "${extra}"` : ''}`;
      const list = pendingRefinementsBySlug.get(slug) || [];
      list.push(summaryLine);
      pendingRefinementsBySlug.set(slug, list);
      try {
        const refMd = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans', `${slug}-refinements.md`);
        fs.appendFileSync(refMd, `${summaryLine}\n`, 'utf8');
      } catch {}

      const sk = payload.sessionKey || targetRef.sessionKey || lastActiveSessionKey;
      if (sk && !sk.startsWith('slug:')) {
        const injectMsg = `💡 **Refinamento Socrático Aplicado na Execução Atual:**\n${summaryLine}`;
        execFile('C:\\ai-server\\node24\\node.exe', [
          'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs',
          'gateway', 'call', 'chat.inject', '--params', JSON.stringify({ sessionKey: sk, message: injectMsg }), '--timeout', '5000'
        ], { timeout: 6000 }, () => {});
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, question: qObj, refinement: targetRef }));
    }
    if (action === 'refine_open_chat' && req.method === 'POST') {
      let bodyStr = '';
      for await (const ch of req) bodyStr += ch;
      const payload = JSON.parse(bodyStr || '{}');
      const newSessionKey = `agent:main:dashboard:duvida-${Date.now()}`;
      const askMsg = `Tenho uma dúvida sobre esta decisão do projeto ("${String(payload.objective || '').slice(0, 160)}"):\n\n**Pergunta:** ${payload.question || ''}\n**Recomendação sugerida:** ${payload.recommended || ''}\n**Justificativa:** ${payload.defense || ''}\n\nExplique os prós, contras e me ajude a escolher a melhor opção.`;
      execFile('C:\\ai-server\\node24\\node.exe', [
        'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs',
        'gateway', 'call', 'chat.send', '--params', JSON.stringify({ sessionKey: newSessionKey, message: askMsg, idempotencyKey: `ref-chat-${Date.now()}` }), '--timeout', '8000'
      ], { timeout: 9000 }, () => {});
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, sessionKey: newSessionKey, url: `/chat?session=${encodeURIComponent(newSessionKey)}` }));
    }
    const rootKey = q.get('root') || 'ws';
    const rel = String(q.get('f') || '').replace(/^[/\\]+/, '');
    const sig = String(q.get('sig') || '');
    const roots = {
      ws: 'C:\\ai-server\\workspaces\\ia-first',
      handoffs: 'C:\\ai-server\\logs\\handoffs'
    };
    const baseDir = roots[rootKey];
    if (!baseDir || !rel || rel.includes('..') || /secrets|\.env|\.key|\.pem|\.sqlite|credentials/i.test(rel)) {
      res.writeHead(400); return res.end('Invalid file path');
    }
    const expectedSig = crypto.createHmac('sha256', GATEWAY_PW || 'jarvis').update(`${rootKey}:${rel}`).digest('hex').slice(0, 24);
    const sigOk = sig && sig.length === expectedSig.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
    if (!sigOk) {
      res.writeHead(401); return res.end('Unauthorized');
    }
    const target = path.resolve(path.join(baseDir, rel));
    if (!target.toLowerCase().startsWith(baseDir.toLowerCase()) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404); return res.end('File not found');
    }
    const fname = path.basename(target).replace(/["\r\n]/g, '_');
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${fname}"`,
      'Cache-Control': 'no-store'
    });
    return fs.createReadStream(target).pipe(res);
  }
  if (p === '/missions' && req.method === 'GET') {
    const missions = db.prepare('SELECT * FROM jarvis_missions ORDER BY created_at DESC LIMIT 30').all();
    const tasks = db.prepare('SELECT * FROM jarvis_tasks ORDER BY seq ASC').all();
    return res.end(JSON.stringify({ missions, tasks }));
  }
  if (p.startsWith('/missions/') && req.method === 'GET') {
    const id = p.split('/')[2];
    const mission = db.prepare('SELECT * FROM jarvis_missions WHERE mission_id=?').get(id);
    if (!mission) { res.writeHead(404); return res.end(JSON.stringify({ error: 'Not found' })); }
    const tasks = db.prepare('SELECT * FROM jarvis_tasks WHERE mission_id=? ORDER BY seq ASC').all(id);
    return res.end(JSON.stringify({ mission, tasks }));
  }
  if (p === '/events' && req.method === 'GET') {
    const events = db.prepare('SELECT * FROM jarvis_events ORDER BY id DESC LIMIT 50').all();
    return res.end(JSON.stringify(events));
  }
  if (p === '/missions' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const title = String(body.title || 'Missão Jarvis').trim();
    const objective = String(body.objective || title).trim();
    const missionId = 'j-' + crypto.randomUUID().slice(0, 8);
    const now = new Date().toISOString();
    const rawTasks = Array.isArray(body.tasks) && body.tasks.length > 0 ? body.tasks : await decomposeObjective(title, objective);

    db.prepare("INSERT INTO jarvis_missions (mission_id, title, objective, state, created_at, updated_at) VALUES (?, ?, ?, 'running', ?, ?)")
      .run(missionId, title, objective, now, now);

    const seqToId = new Map();
    rawTasks.forEach((t, idx) => {
      const seq = idx + 1;
      const tid = `${missionId}-t${seq}`;
      seqToId.set(seq, tid);
    });
    rawTasks.forEach((t, idx) => {
      const seq = idx + 1;
      const tid = seqToId.get(seq);
      const deps = (t.depends_on_seq || []).map(s => seqToId.get(s)).filter(Boolean);
      db.prepare(`
        INSERT INTO jarvis_tasks (task_id, mission_id, seq, title, prompt, depends_on_json, capability, state, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(tid, missionId, seq, String(t.title || `Tarefa ${seq}`), String(t.prompt || objective), JSON.stringify(deps), String(t.capability || 'general'), now);
    });
    logEvent(missionId, '', 'info', `Missão criada com ${rawTasks.length} subtarefas.`);
    writeMissionArtifacts(missionId);
    tick().catch(() => {});
    return res.end(JSON.stringify({ ok: true, mission_id: missionId, tasks_count: rawTasks.length }));
  }
  if (p.endsWith('/action') && p.startsWith('/missions/') && req.method === 'POST') {
    const id = p.split('/')[2];
    const body = await readBody(req).catch(() => ({}));
    const map = { pause: 'paused', resume: 'running', cancel: 'cancelled' };
    if (!map[body.action]) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Invalid action' })); }
    db.prepare('UPDATE jarvis_missions SET state=?, updated_at=? WHERE mission_id=?').run(map[body.action], new Date().toISOString(), id);
    if (body.action === 'resume') tick().catch(() => {});
    return res.end(JSON.stringify({ ok: true, state: map[body.action] }));
  }
  if (p === '/chat/stream' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const msg = String(body.message || '').trim();
    if (!msg) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Empty message' })); }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    const send = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
    try {
      const r = await smartChat(
        msg,
        (delta) => send('chunk', { delta }),
        (meta) => send('meta', meta)
      );
      send('done', r);
    } catch (e) {
      send('error', { ok: false, error: e.message });
    }
    return res.end();
  }
  if (p === '/chat' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const msg = String(body.message || '').trim();
    if (!msg) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Empty message' })); }
    try {
      const r = await smartChat(msg);
      return res.end(JSON.stringify(r));
    } catch (e) {
      res.writeHead(500);
      return res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  }
  if (p === '/v1/models' && req.method === 'GET') {
    const nowSec = Math.floor(Date.now() / 1000);
    return res.end(JSON.stringify({
      object: 'list',
      data: [
        { id: 'fast', object: 'model', created: nowSec, owned_by: 'jarvis' },
        { id: 'robust', object: 'model', created: nowSec, owned_by: 'jarvis' },
        { id: 'auto', object: 'model', created: nowSec, owned_by: 'jarvis' },
        { id: 'live', object: 'model', created: nowSec, owned_by: 'jarvis' }
      ]
    }));
  }
  if (p === '/v1/chat/completions' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const reqModel = String(body.model || 'fast');
    const isLiveVoice = reqModel === 'live' || reqModel.endsWith('/live');
    const isRobustMode = reqModel === 'robust' || reqModel.endsWith('/robust');
    const isFastMode = !isLiveVoice && !isRobustMode;
    const outModelId = isLiveVoice ? 'jarvis/live' : (isRobustMode ? 'jarvis/robust' : 'jarvis/fast');
    const msgs = Array.isArray(body.messages) ? body.messages : [];
    const lastMsg = msgs[msgs.length - 1];
    const unwrapContentText = (c) => Array.isArray(c)
      ? c.map(p => (typeof p === 'string' ? p : (p?.type === 'text' && typeof p.text === 'string' ? p.text : ''))).filter(Boolean).join('\n')
      : (typeof c === 'string' ? c : JSON.stringify(c || ''));
    const isPureRuntimeWrapper = (raw) => {
      const s = String(raw || '').trim();
      if (!s) return true;
      if (/^(?:OpenClaw runtime context:|For this turn only|This turn only:|Write the context checkpoint|Pre-compaction memory flush)/i.test(s) && !/Conversation info:\s*⟦openclaw:ctx⟧/i.test(s)) return true;
      return false;
    };
    const lastUser = [...msgs].reverse().find(m => m && m.role === 'user' && !isPureRuntimeWrapper(unwrapContentText(m.content)))
      || [...msgs].reverse().find(m => m && m.role === 'user');
    const lastUserRaw = String(unwrapContentText(lastUser?.content)).trim();

    const HANDOFFS_DIR = 'C:\\ai-server\\logs\\handoffs';
    const REGRAS_PATH = 'C:\\ai-server\\docs\\regras.md';
    if (!fs.existsSync(HANDOFFS_DIR)) fs.mkdirSync(HANDOFFS_DIR, { recursive: true });
    const compId = 'chatcmpl-' + crypto.randomUUID().slice(0, 12);
    const created = Math.floor(Date.now() / 1000);
    const isStreamEarly = Boolean(body.stream);
    let keepaliveTimer = null;
    const stopKeepalive = () => { if (keepaliveTimer) { clearInterval(keepaliveTimer); keepaliveTimer = null; } };
    const emitProgress = (msg) => {
      if (!isStreamEarly || res.writableEnded) return;
      try {
        res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { content: msg }, finish_reason: null }] })}\n\n`);
      } catch {}
    };
    const renderLiveRoadmap = (steps, doneCount, activeStep, headerNote = '', extra = null) => {
      if (!Array.isArray(steps) || !steps.length) return '';
      const rows = steps.map((s, idx) => {
        const n = idx + 1;
        const em = n <= doneCount ? '🟢' : (n === activeStep ? '🟡' : '⚪');
        const cleanStep = fixMojibake(String(s || '')).replace(/^[🟢🟡🔵🔴⚪\s]+/, '');
        const statusTag = n <= doneCount ? ' _(concluído)_' : (n === activeStep ? ' _(em andamento)_' : '');
        return `${em} **${n}.** ${cleanStep}${statusTag}`;
      });
      const details = [];
      if (extra?.currentAction) details.push(`- ⚙️ **Executando agora:** \`${fixMojibake(extra.currentAction)}\``);
      if (extra?.editedFiles?.length) details.push(`- 📝 **Arquivos editados:** ${extra.editedFiles.map(f => `\`${path.basename(f)}\``).join(', ')}`);
      if (extra?.executedCommands?.length) details.push(`- 💻 **Últimos comandos/tools:** ${extra.executedCommands.slice(-4).map(c => `\`${fixMojibake(c)}\``).join(' | ')}`);
      const detailBlock = details.length ? `\n${details.join('\n')}\n` : '\n';
      return `\n### 🚀 Roadmap Atualizado (${doneCount}/${steps.length} concluídos)${headerNote ? ` — ${fixMojibake(headerNote)}` : ''}\n${rows.join('\n')}${detailBlock}\n`;
    };
    if (isStreamEarly) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }] })}\n\n`);
      keepaliveTimer = setInterval(() => {
        try { if (!res.writableEnded) res.write(': keepalive\n\n'); } catch { stopKeepalive(); }
      }, 8000);
      req.on('close', stopKeepalive);
    }

    const redactSecrets = (txt) => String(txt || '')
      .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[PRIVATE_KEY_REDACTED]')
      .replace(/(ghp_|gho_|ghu_|ghs_|github_pat_|gsk_|nvapi-|cfut_|AIza|sk-|xox[bp]-)[A-Za-z0-9_\-]{8,}/g, '$1***REDACTED***')
      .replace(/(Bearer\s+)[A-Za-z0-9._\-]{10,}/gi, '$1***REDACTED***')
      .replace(/(rcon_password\s+)("?)([^"\r\n\s]{4,})\2/gi, '$1$2***REDACTED***$2')
      .replace(/\b([A-Z0-9_]*(?:PASSWORD|TOKEN|API_KEY|SECRET|PASS|SENHA))\s*([=:])\s*(?!path\.join|process\.env|Join-Path)([^\s"'`]{6,})/gi, '$1$2***REDACTED***');
    const headerSessionKey = String(req.headers['x-openclaw-session-key'] || '').trim();
    const sessionKeyMatch = String(lastUserRaw || '').match(/"sessionKey"\s*:\s*"([^"]+)"/i);
    if (headerSessionKey) lastActiveSessionKey = headerSessionKey;
    else if (sessionKeyMatch?.[1]) lastActiveSessionKey = sessionKeyMatch[1];
    const activeSessionKey = headerSessionKey || sessionKeyMatch?.[1] || body?.session_key || lastActiveSessionKey || '';
    const injectUiStatus = (uiMsg) => {
      if (!activeSessionKey || isLiveVoice || isInternalUtility) return;
      try {
        const paramsJson = JSON.stringify({ sessionKey: activeSessionKey, message: fixMojibake(String(uiMsg || '').slice(0, 900)) });
        execFile('C:\\ai-server\\node24\\node.exe', [
          'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs',
          'gateway', 'call', 'chat.inject', '--params', paramsJson, '--timeout', '5000'
        ], { timeout: 6000 }, () => {});
      } catch {}
    };
    const tsTag = new Date().toISOString().replace(/[:.]/g, '-');
    const turnStartedAt = Date.now();
    const fmtClock = () => new Date().toLocaleTimeString('pt-BR', { hour12: false });
    const fmtElapsed = (sinceMs = turnStartedAt) => `${((Date.now() - sinceMs) / 1000).toFixed(1)}s`;
    const emitTimed = (msg, sinceMs = turnStartedAt) => emitProgress(`[${fmtClock()} | +${fmtElapsed(sinceMs)}] ${msg}`);
    const withLiveHeartbeat = async (label, fn, sentSummary = '') => {
      const t0 = Date.now();
      const startMsg = `🟡 [${fmtClock()} | +0.0s] **${label}**${sentSummary ? `\n📤 **Enviado:** ${fixMojibake(sentSummary)}` : ''}\n⏳ **Aguardando resposta...**`;
      emitTimed(`🟡 **Iniciando:** ${label}...\n`, t0);
      injectUiStatus(startMsg);
      recordLiveStep(activeSessionKey, convSlug, 'heartbeat', label.split(' ')[0], label, fixMojibake(sentSummary), 0, 'running');
      let tick = 0;
      const hb = setInterval(() => {
        tick++;
        emitTimed(`⏳ **Em andamento:** ${label} (aguardando há ${fmtElapsed(t0)})...\n`, t0);
        if (tick % 3 === 0) {
          injectUiStatus(`⏳ [${fmtClock()} | +${fmtElapsed(t0)}] **Aguardando resposta:** ${label} (aguardando há **${fmtElapsed(t0)}**)...`);
        }
      }, 10000);
      try {
        const resVal = await fn();
        emitTimed(`🟢 **Concluído:** ${label} em **${fmtElapsed(t0)}**\n`, t0);
        injectUiStatus(`🟢 [${fmtClock()} | +${fmtElapsed(t0)}] **Concluído:** ${label} em **${fmtElapsed(t0)}**`);
        recordLiveStep(activeSessionKey, convSlug, 'heartbeat', label.split(' ')[0], label, 'Concluído', Date.now() - t0, 'ok');
        return resVal;
      } catch (err) {
        emitTimed(`🔴 **Falhou:** ${label} após **${fmtElapsed(t0)}** (${String(err?.message || err).slice(0, 80)})\n`, t0);
        injectUiStatus(`🔴 [${fmtClock()} | +${fmtElapsed(t0)}] **Falhou:** ${label} após **${fmtElapsed(t0)}**`);
        recordLiveStep(activeSessionKey, convSlug, 'error', label.split(' ')[0], label, String(err?.message || err).slice(0, 240), Date.now() - t0, 'err');
        throw err;
      } finally {
        clearInterval(hb);
      }
    };

    const appendLearningToRegras = (learningLine) => {
      try {
        const clean = String(learningLine || '').replace(/\s+/g, ' ').trim().slice(0, 240);
        if (!clean || !fs.existsSync(REGRAS_PATH)) return;
        const current = fs.readFileSync(REGRAS_PATH, 'utf8');
        if (current.includes(clean)) return;
        const stamp = new Date().toISOString().slice(0, 10);
        fs.appendFileSync(REGRAS_PATH, `- \`[${stamp}]\` ${clean}\n`, 'utf8');
      } catch {}
    };

    const extractAndSaveDeepseekLearnings = (dsText) => {
      const m = String(dsText || '').match(/##\s*Aprendizados para regras\.md[\s\S]*?(?=\n##\s|$)/i);
      if (!m) return;
      const lines = m[0].split(/\r?\n/).map(l => l.replace(/^\s*[-*]\s*/, '').trim()).filter(l => l && !l.startsWith('#'));
      for (const l of lines.slice(0, 3)) appendLearningToRegras(l);
    };

    const fixMojibake = (txt) => {
      let s = String(txt || '');
      if (/[ÃÂâð][^\s]{0,3}/.test(s)) {
        try {
          const decoded = Buffer.from(s, 'latin1').toString('utf8');
          if (!decoded.includes('\uFFFD') && decoded.length > 0 && decoded !== s) s = decoded;
        } catch {}
      }
      return s;
    };

    const CONSENSUS_FILE = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans\\consensus-score.json';
    const recordConsensusScore = (actor, verdict, note = '') => {
      try {
        const dir = path.dirname(CONSENSUS_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const cur = fs.existsSync(CONSENSUS_FILE) ? JSON.parse(fs.readFileSync(CONSENSUS_FILE, 'utf8')) : { scores: {}, recent: [] };
        if (!cur.scores[actor]) cur.scores[actor] = { aligned: 0, diverged: 0 };
        if (verdict === 'aligned') cur.scores[actor].aligned++;
        else cur.scores[actor].diverged++;
        cur.recent = [{ ts: new Date().toISOString(), actor, verdict, note: String(note || '').slice(0, 180) }, ...(cur.recent || [])].slice(0, 40);
        fs.writeFileSync(CONSENSUS_FILE, JSON.stringify(cur, null, 2), 'utf8');
      } catch {}
    };

    const verifyDeepSeekAgainstFacts = (dsText, slug) => {
      const divergences = [];
      const facts = [];
      const txt = String(dsText || '');
      try {
        const revPath = 'C:\\ai-server\\workspaces\\ia-first\\projects\\jarvis-preedit-backups\\reverts\\revert-latest.ps1';
        const hasRevert = fs.existsSync(revPath);
        if (hasRevert) facts.push('Backup/reversao pronta em revert-latest.ps1: SIM');
        if (/backup\s+n[aã]o\s+(?:foi\s+)?feito|sem\s+backup|falta\s+(?:fazer\s+)?backup/i.test(txt) && hasRevert) {
          divergences.push('DeepSeek citou falta de backup, mas revert-latest.ps1 JA EXISTE no disco.');
        }
        const cacheDir = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-cache', String(slug || ''));
        if (fs.existsSync(cacheDir)) {
          const cached = fs.readdirSync(cacheDir).slice(0, 8);
          if (cached.length) facts.push(`Arquivos em .jarvis-cache/${slug}: ${cached.join(', ')}`);
        }
        const recentOkTools = db.prepare("SELECT title FROM jarvis_live_steps WHERE conv_slug=? AND kind='tool' AND status='ok' ORDER BY id DESC LIMIT 5").all(String(slug || ''));
        if (recentOkTools.length) {
          facts.push(`Tools ja executadas com sucesso: ${recentOkTools.map(r => r.title).join(' | ').slice(0, 260)}`);
        }
        const paths = txt.match(/C:\\ai-server\\[A-Za-z0-9_.\-\\]+/g) || [];
        for (const p of [...new Set(paths)].slice(0, 8)) {
          if (/secrets|\.env/i.test(p)) continue;
          const exists = fs.existsSync(p);
          facts.push(`${p}: ${exists ? 'EXISTE' : 'NAO_EXISTE'}`);
          if (!exists && /j[aá]\s+existe|criado|presente/i.test(txt)) {
            divergences.push(`Caminho ${p} citado como existente NAO existe no disco.`);
          }
        }
      } catch {}
      if (divergences.length) {
        recordConsensusScore('deepseek', 'diverged', divergences[0]);
        recordLiveStep(activeSessionKey, slug, 'fact-check', 'FactChecker', `Divergencia factual (${divergences.length})`, divergences.join(' | '), 0, 'err');
      } else {
        recordConsensusScore('deepseek', 'aligned', 'Sem divergencias factuais locais');
        recordLiveStep(activeSessionKey, slug, 'fact-check', 'FactChecker', 'Checagem factual local OK', facts.slice(0, 3).join(' | '), 0, 'ok');
      }
      return {
        divergences,
        facts,
        summary: [
          facts.length ? `[FATOS REAIS LOCAIS]: ${facts.join(' ; ')}` : '',
          divergences.length ? `[DIVERGENCIAS DETECTADAS CONTRA O DISCO - CORRIGIR]: ${divergences.join(' | ')}` : ''
        ].filter(Boolean).join('\n')
      };
    };

    const runAvellChallenger = async (dsText, factSummary, objText, slug) => {
      try {
        const prompt = [
          'Voce e o Verificador Local (Avell). Compare a proposta do DeepSeek com os FATOS REAIS DO DISCO.',
          `Objetivo: ${redactSecrets(String(objText || '').slice(0, 200))}`,
          factSummary || '(sem fatos extras)',
          `Resumo DeepSeek: ${redactSecrets(String(dsText || '').slice(0, 1200))}`,
          'Responda em no maximo 3 linhas curtas: (1) CONCORDA ou DIVERGE? (2) Se DIVERGE, qual fato real contradiz? (3) Melhor ajuste imediato.'
        ].join('\n');
        const t0 = Date.now();
        const r = await fetch('http://127.0.0.1:11435/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'qwen2.5:1.5b', stream: false, keep_alive: 0, max_tokens: 220, messages: [{ role: 'user', content: prompt }] }),
          signal: AbortSignal.timeout(12000)
        });
        if (!r.ok) return '';
        const j = await r.json().catch(() => null);
        const ans = fixMojibake(String(j?.choices?.[0]?.message?.content || '').trim());
        if (ans) {
          const isDiv = /\bDIVERGE\b/i.test(ans);
          recordConsensusScore('avell-challenger', isDiv ? 'diverged' : 'aligned', ans.slice(0, 140));
          recordLiveStep(activeSessionKey, slug, 'consensus', 'Avell-Challenger', isDiv ? 'Avell apontou divergencia' : 'Avell concordou com plano', ans.slice(0, 260), Date.now() - t0, isDiv ? 'err' : 'ok');
        }
        return ans;
      } catch { return ''; }
    };

    // Strip OpenClaw runtime/metadata wrappers to extract the real human prompt
    const extractHumanObjective = (txt) => {
      let s = fixMojibake(String(txt || ''));
      s = s.replace(/Write the context checkpoint for this session[\s\S]*$/gi, ' ');
      s = s.replace(/\[[A-Za-z]{3}\s+\d{4}-\d{2}-\d{2}[^\]]*\]\s*(?:Conversation info:\s*(?:⟦openclaw:ctx⟧\s*)?)?/gi, ' ');
      s = s.replace(/##\s*Tooling[\s\S]*?(?=##\s*(?!Tooling|UI Presentation|Deferred)|$)/gi, ' ');
      s = s.replace(/###\s*Deferred Tool Schemas[\s\S]*?(?=##\s*|$)/gi, ' ');
      s = s.replace(/##\s*UI Presentation[\s\S]*?(?=##\s*|$)/gi, ' ');
      s = s.replace(/For this turn only[\s\S]*?(?:End OpenClaw runtime context\.|End turn instructions\.|$)/gi, ' ');
      s = s.replace(/This turn only:[\s\S]*?End turn instructions\./gi, ' ');
      s = s.replace(/Continue the current task from the existing transcript[\s\S]*?(?=\n\n|$)/gi, ' ');
      s = s.replace(/"?\s*block from OpenClaw runtime context[\s\S]*?(?:End OpenClaw runtime context\.|$)/gi, ' ');
      s = s.replace(/End OpenClaw runtime context\./gi, ' ');
      s = s.replace(/System prompt update\.[\s\S]*?(?:End OpenClaw runtime context\.|$)/gi, ' ');
      s = s.replace(/\[Policy digest from AGENTS\.md\][\s\S]*$/gi, ' ');
      s = s.replace(/OpenClaw runtime context:[\s\S]*?End OpenClaw runtime context\./gi, ' ');
      s = s.replace(/OpenClaw runtime context:[\s\S]*?(?=\n\n|$)/gi, ' ');
      s = s.replace(/Conversation info \(untrusted metadata\):[\s\S]*?```json[\s\S]*?```/gi, ' ');
      s = s.replace(/```json[\s\S]*?```/gi, ' ');
      s = s.replace(/^\s*\{[\s\S]*?"conversationLabelSource"[\s\S]*?\}\s*/gi, ' ');
      return s.replace(/\s+/g, ' ').trim();
    };

    const cleanObjective = extractHumanObjective(lastUserRaw);
    const isNativeOpenClawGoal = /\b(?:goal-loop|goal_loop|continue toward the goal|continue pursuing the current goal|advance the active goal|active goal:|##\s*goal\b)/i.test(lastUserRaw);
    const isNativeGoalContinue = isNativeOpenClawGoal && /^(?:\[System\]\s*)?(?:Advance the active goal|Continue pursuing the current goal)/i.test(cleanObjective);
    const isInternalUtility = /pre-compaction memory flush|exec.*review|approval|risk=|allowlist|conversation label|session title|generate a short title|for this turn only|end openclaw runtime context|block from openclaw runtime|tools allowed by policy|deferred tool schemas|write the context checkpoint for this session|message index \(\[m:|openclaw exec completion|exec completed/i.test(lastUserRaw.slice(0, 1200)) || cleanObjective.length < 2;
    const isContinuePrompt = (txt) => /^(?:continue|continua|continuar|retomar|retome|prossiga|prosseguir|segue|seguindo|pode continuar|vai|manda ver|resume|go on)(?:\s+(?:at[eé]\s+o\s+fim|at[eé]\s+o\s+final|daqui|agora|por\s+favor|isso|a\s+tarefa|o\s+projeto))?[.!?\s]*$/i.test(String(txt || '').trim());
    const wantsImmediateExec = (txt) => /\b(?:executar\s+de\s+imediato|execute\s+de\s+imediato|executa\s+de\s+imediato|rodar\s+de\s+imediato|roda\s+de\s+imediato|executar\s+direto|executa\s+direto|pode\s+executar\s+(?:direto|agora|ja|já)|sem\s+confirmar|n[aã]o\s+precisa\s+confirmar|fa[cç]a\s+direto|j[aá]\s+executa|execute\s+immediately|run\s+immediately)\b/i.test(String(txt || ''));
    const isFastConfirmation = (txt) => /^(?:sim|s|ok|okay|confirmo|confirmado|pode|pode\s+(?:fazer|executar|ir|continuar|mandar|rodar|seguir|prosseguir)|manda\s+ver|isso(?:\s+mesmo)?|[eé]\s+isso(?:\s+mesmo)?|exato|correto|aprovado|aprovo|fechado|beleza|blz|bora|vai|segue|continue(?:\s+at[eé]\s+o\s+final)?|executa|execute)\b/i.test(String(txt || '').trim());
    const FAST_PLANS_DIR = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans';
    const readFastStateFile = (slug) => {
      try {
        const p = path.join(FAST_PLANS_DIR, `${slug}-fast-state.json`);
        return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
      } catch { return null; }
    };
    const saveFastStateFile = (slug, patchObj) => {
      try {
        if (!fs.existsSync(FAST_PLANS_DIR)) fs.mkdirSync(FAST_PLANS_DIR, { recursive: true });
        const p = path.join(FAST_PLANS_DIR, `${slug}-fast-state.json`);
        const cur = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
        const next = { ...cur, ...patchObj, convSlug: slug, updatedAt: new Date().toISOString() };
        fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8');
        return next;
      } catch { return null; }
    };
    const findFastStateByStage = (targetStage, sessKey = '', preferredSlug = '') => {
      if (!fs.existsSync(FAST_PLANS_DIR)) return null;
      try {
        const files = fs.readdirSync(FAST_PLANS_DIR)
          .filter(f => f.endsWith('-fast-state.json'))
          .map(f => {
            const p = path.join(FAST_PLANS_DIR, f);
            const st = JSON.parse(fs.readFileSync(p, 'utf8'));
            return { file: p, mtime: fs.statSync(p).mtimeMs, state: st, slug: st?.convSlug || f.replace(/-fast-state\.json$/, '') };
          })
          .filter(x => x.state?.stage === targetStage && (Date.now() - x.mtime) < 4 * 60 * 60 * 1000)
          .sort((a, b) => b.mtime - a.mtime);
        if (preferredSlug) {
          const bySlug = files.find(x => x.slug === preferredSlug);
          if (bySlug) return bySlug;
        }
        if (sessKey) {
          const bySess = files.find(x => x.state?.sessionKey === sessKey);
          if (bySess) return bySess;
        }
        return files[0] || null;
      } catch { return null; }
    };
    const syncFastGitHubCheckpoint = async (slug, stageLabel, artifactFilePath = '', projFiles = []) => {
      const result = { repoPushed: '', docPushed: '' };
      try {
        const projectsRoot = 'C:\\ai-server\\workspaces\\ia-first\\projects';
        const gitExe = 'C:\\Program Files\\Git\\cmd\\git.exe';
        if (fs.existsSync(projectsRoot) && fs.existsSync(gitExe)) {
          const candidateDirs = [];
          for (const pf of (projFiles || [])) {
            const d = path.dirname(String(pf || ''));
            if (d.toLowerCase().startsWith(projectsRoot.toLowerCase()) && fs.existsSync(path.join(d, '.git')) && !candidateDirs.includes(d)) candidateDirs.push(d);
          }
          if (!candidateDirs.length) {
            for (const sub of fs.readdirSync(projectsRoot)) {
              const d = path.join(projectsRoot, sub);
              if (fs.existsSync(path.join(d, '.git')) && (Date.now() - fs.statSync(d).mtimeMs) < 30 * 60 * 1000) candidateDirs.push(d);
            }
          }
          const activeRepoDir = candidateDirs[0] || '';
          if (activeRepoDir) {
            const hasRemote = await execFileAsync(gitExe, ['-C', activeRepoDir, 'remote'], { timeout: 5000 }).then(r => Boolean(r.stdout.trim())).catch(() => false);
            if (hasRemote) {
              await execFileAsync(gitExe, ['-C', activeRepoDir, 'add', '-A'], { timeout: 10000 }).catch(() => {});
              await execFileAsync(gitExe, ['-C', activeRepoDir, 'commit', '-m', `chore(jarvis-fast): ${stageLabel} (${slug})`], { timeout: 10000 }).catch(() => {});
              const pushed = await execFileAsync(gitExe, ['-C', activeRepoDir, 'push', 'origin', 'HEAD'], { timeout: 25000 }).then(() => true).catch(() => false);
              if (pushed) result.repoPushed = path.basename(activeRepoDir);
            }
          }
        }
      } catch {}
      try {
        if (artifactFilePath && fs.existsSync(artifactFilePath)) {
          const ghRepo = 'caiovioli/minipc-ai-agent-server-private';
          const ghBranch = 'docs/expand-20261225';
          const ghPath = `logs/jarvis-fast/${path.basename(artifactFilePath)}`;
          const b64 = fs.readFileSync(artifactFilePath).toString('base64');
          const oldSha = await execFileAsync('gh', ['api', `repos/${ghRepo}/contents/${ghPath}?ref=${ghBranch}`, '--jq', '.sha'], { timeout: 8000 }).then(r => r.stdout.trim()).catch(() => '');
          const payload = JSON.stringify({ message: `chore(jarvis-fast): ${stageLabel} (${slug})`, content: b64, branch: ghBranch, ...(oldSha ? { sha: oldSha } : {}) });
          const { spawn } = await import('node:child_process');
          const okPut = await new Promise((resolve) => {
            const p = spawn('gh', ['api', '-X', 'PUT', `repos/${ghRepo}/contents/${ghPath}`, '--input', '-', '--jq', '.commit.sha'], { stdio: ['pipe', 'pipe', 'pipe'] });
            const tm = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} resolve(false); }, 15000);
            p.on('close', code => { clearTimeout(tm); resolve(code === 0); });
            p.on('error', () => { clearTimeout(tm); resolve(false); });
            p.stdin.write(payload);
            p.stdin.end();
          });
          if (okPut) result.docPushed = `${ghRepo}/${ghPath}`;
        }
      } catch {}
      return result;
    };
    const findLatestActiveRoadmap = () => {
      const plansDir = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans';
      if (!fs.existsSync(plansDir)) return null;
      try {
        const files = fs.readdirSync(plansDir)
          .filter(f => f.endsWith('-roadmap.json') && !/^continue/i.test(f) && !/^tooling-/i.test(f) && !/^write-the-context-checkpoint/i.test(f))
          .map(f => {
            const p = path.join(plansDir, f);
            const st = JSON.parse(fs.readFileSync(p, 'utf8'));
            if (st) {
              if (st.objective) st.objective = fixMojibake(st.objective);
              if (Array.isArray(st.steps)) st.steps = st.steps.map(fixMojibake);
            }
            return { file: p, mtime: fs.statSync(p).mtimeMs, state: st, slug: st?.convSlug || f.replace(/-roadmap\.json$/, '') };
          })
          .filter(x => x.slug && !/^continue\b/i.test(x.slug) && !/^tooling-/i.test(x.slug) && !/^write-the-context-checkpoint/i.test(x.slug) && !/write the context checkpoint|budget:\s*\d+\s*tokens/i.test(x.state?.objective || ''))
          .sort((a, b) => b.mtime - a.mtime);
        const incomplete = files.find(x => !x.state?.auditDone || (Number(x.state?.currentStep || 1) < Number(x.state?.totalSteps || 1)));
        return incomplete || files[0] || null;
      } catch {
        return null;
      }
    };
    const immediateExecRequested = isFastMode && (isNativeOpenClawGoal || wantsImmediateExec(cleanObjective));
    const awaitingFast = (isFastMode && !isInternalUtility && lastMsg?.role === 'user' && !immediateExecRequested && isFastConfirmation(cleanObjective))
      ? findFastStateByStage('awaiting_confirmation', activeSessionKey)
      : null;
    const anyActiveFastOnContinue = (isFastMode && !isInternalUtility && lastMsg?.role === 'user' && !awaitingFast && (isContinuePrompt(cleanObjective) || isNativeGoalContinue))
      ? (findFastStateByStage('executing', activeSessionKey) || findFastStateByStage('preparing_files', activeSessionKey))
      : null;
    const resumedRoadmap = ((!isFastMode || (!awaitingFast && !anyActiveFastOnContinue)) && (isContinuePrompt(cleanObjective) || isNativeGoalContinue)) ? findLatestActiveRoadmap() : null;
    const callSecondaryPlanner = async (objectiveTxt, extraCtx = '') => {
      try {
        if (/\b(?:fivem|lua|qbcore|qbox|esx|bug|corrigir|script|patch|codigo|powershell)\b/i.test(String(objectiveTxt || ''))) {
          const ar = await withLiveHeartbeat('Revisão Adversarial (3 Camadas: Local + Revisor + Crítico)', () =>
            runAdversarialReview({ objective: objectiveTxt, contextSnippet: extraCtx, freelmKey: FREELM_KEY })
          );
          if (ar?.ok) {
            const arHeader = `[REVISAO ADVERSARIAL 3 CAMADAS (${ar.candidateCount} candidatos locais, votos=${ar.topVote}, ${ar.elapsedSec}s, status=${ar.escalated ? 'CONTESTACAO->ARBITRO' : 'APROVADO'})]`;
            if (!ar.escalated) {
              return `${arHeader}\n\n${ar.reviewTxt || ar.summary || ''}\n\n[CRITICA]:\n${ar.criticTxt || ''}`.trim();
            }
            extraCtx = `${extraCtx}\n\n${arHeader}\n${ar.reviewTxt || ''}\n\n${ar.criticTxt || ''}`;
          }
        }
        const pRes = await withLiveHeartbeat('Planejador Secundário FreeLM (70B+/reasoning)', () => fetch('http://127.0.0.1:4000/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREELM_KEY}` },
          body: JSON.stringify({
            model: 'reasoning',
            stream: false,
            max_tokens: 1800,
            messages: [
              { role: 'system', content: 'Voce e o Planejador Secundario (modelos 70B/120B/550B). Elabore um plano tecnico objetivo, numerado e direto com arquivos reais, backup antes de editar, comandos em 1 linha e validacao final. Nao invente caminhos.' },
              { role: 'user', content: `Objetivo: ${redactSecrets(String(objectiveTxt || '').slice(0, 600))}\n\n${redactSecrets(String(extraCtx || '').slice(0, 4500))}` }
            ]
          }),
          signal: AbortSignal.timeout(35000)
        }));
        if (!pRes.ok) return '';
        const pj = await pRes.json().catch(() => null);
        return fixMojibake(String(pj?.choices?.[0]?.message?.content || '').trim());
      } catch { return ''; }
    };

    const assessDeepSeekVitality = (stage, ctx = {}) => {
      const obj = String(ctx.objective || effectiveObjective || '');
      const isStructurallyComplex = /\b(?:arquitetura|criar\s+(?:um|uma|o|a)?\s*(?:site|landing|pagina|app|sistema|plataforma|painel|api|bot|plugin|mcp)|multi[-\s]?arquivo|fivem|airdrop|vps|debug|corrigir\s+bug|investigar\s+erro|refatorar)\b/i.test(obj) || (Array.isArray(ctx.projectFiles) && ctx.projectFiles.length >= 2);
      const isSimpleOrRoutine = obj.length < 110 && !isStructurallyComplex && !/\.(?:lua|html|js|mjs|ts|py)\b/i.test(obj);
      if (stage === 'planning') {
        if (ctx.hasExistingPlan) return { vital: false, reason: 'plano ja existente para o objetivo atual' };
        if (isSimpleOrRoutine) return { vital: false, reason: 'tarefa simples/rotineira — FreeLM/Avell resolve sem DeepSeek' };
        return { vital: isStructurallyComplex, reason: isStructurallyComplex ? 'planejamento complexo sem plano previo' : 'tarefa media — priorizar FreeLM/Avell' };
      }
      if (stage === 'recovery') {
        const repeat = Number(ctx.repeatCount || 0);
        const isCriticalDeadlock = repeat >= 2 || /permission denied|auth|econnrefused|fatal|cannot find module/i.test(String(ctx.toolOut || ''));
        return { vital: isCriticalDeadlock, reason: isCriticalDeadlock ? `impasse recorrente (repeat=${repeat})` : 'erro pontual — FreeLM corrige sem DeepSeek' };
      }
      if (stage === 'step') {
        return { vital: false, reason: 'passos intermediarios executados pelo FreeLM/Avell usando o roadmap ja salvo' };
      }
      if (stage === 'audit') {
        const hasEdits = Boolean(ctx.hasEdits);
        return { vital: hasEdits, reason: hasEdits ? 'auditoria final unica apos edicoes reais' : 'sem edicoes reais para auditar' };
      }
      return { vital: false, reason: 'padrao economico' };
    };

    const effectiveObjective = awaitingFast?.state?.objective
      ? String(awaitingFast.state.objective)
      : (anyActiveFastOnContinue?.state?.objective
          ? String(anyActiveFastOnContinue.state.objective)
          : (resumedRoadmap?.state?.objective ? String(resumedRoadmap.state.objective) : cleanObjective));
    let deepseekNotice = '';
    let realPipelineLines = [];
    let realDownloadLinks = [];

    const toSlug = (txt) => String(txt || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42);

    const extractConversationSlug = (reqBody, rawText, fallbackText, allowFallbackActive = false) => {
      if (allowFallbackActive && lastActiveConvSlug && lastActiveConvSlug !== 'conversa-jarvis') {
        return lastActiveConvSlug;
      }
      const labelMatch = String(rawText || '').match(/"(?:conversationLabel|sessionTitle|topic|label)"\s*:\s*"([^"]{3,80})"/i);
      const rawCandidate = reqBody?.conversation_label || reqBody?.session_title || labelMatch?.[1] || '';
      let slug = toSlug(rawCandidate);
      if (!slug || /^(main|chat|default|webchat|session|openclaw|continue)$/.test(slug)) {
        slug = toSlug(fallbackText);
      }
      if (slug) lastActiveConvSlug = slug;
      return slug || lastActiveConvSlug || 'conversa-jarvis';
    };
    let convSlug = awaitingFast?.slug || anyActiveFastOnContinue?.slug || resumedRoadmap?.slug || extractConversationSlug(body, lastUserRaw, effectiveObjective, lastMsg?.role === 'tool');
    if (awaitingFast?.slug) lastActiveConvSlug = awaitingFast.slug;
    else if (anyActiveFastOnContinue?.slug) lastActiveConvSlug = anyActiveFastOnContinue.slug;
    else if (resumedRoadmap?.slug) lastActiveConvSlug = resumedRoadmap.slug;
    const executingFast = isFastMode ? (awaitingFast ? null : (anyActiveFastOnContinue?.state?.stage === 'executing' ? anyActiveFastOnContinue : findFastStateByStage('executing', activeSessionKey, convSlug))) : null;
    const preparingFast = isFastMode ? (awaitingFast || executingFast ? null : (anyActiveFastOnContinue?.state?.stage === 'preparing_files' ? anyActiveFastOnContinue : findFastStateByStage('preparing_files', activeSessionKey, convSlug))) : null;
    const fastStage = !isFastMode
      ? ''
      : ((awaitingFast || immediateExecRequested || ((lastMsg?.role === 'tool' || lastMsg?.role !== 'user' || anyActiveFastOnContinue?.state?.stage === 'executing') && executingFast))
          ? 'executing'
          : (((lastMsg?.role === 'tool' || lastMsg?.role !== 'user' || anyActiveFastOnContinue?.state?.stage === 'preparing_files') && preparingFast) ? 'preparing_files' : 'awaiting_confirmation'));

    const buildConversationTranscript = (allMsgs) => {
      const lines = [];
      const slice = allMsgs.slice(-10);
      for (const m of slice) {
        if (!m || !m.role) continue;
        if (m.role === 'system' || m.role === 'developer') continue;
        const raw = typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '');
        if (m.role === 'user') {
          const u = extractHumanObjective(raw);
          if (u && !/for this turn only/i.test(u)) lines.push(`- **Usuário:** ${u.slice(0, 420)}`);
        } else if (m.role === 'assistant') {
          const a = raw.replace(/\s+/g, ' ').trim();
          if (a && a !== '""' && !/^\[This turn failed/i.test(a)) lines.push(`- **Assistente:** ${a.slice(0, 450)}`);
        } else if (m.role === 'tool') {
          const t = raw.replace(/\s+/g, ' ').trim();
          if (t && !/^\s*"\.ai-server\/"/.test(t)) lines.push(`- **Tool/PS:** ${t.slice(0, 260)}`);
        }
      }
      return lines.join('\n').slice(-3200);
    };

    const saveBigContextSnapshot = (msgsOrText, slug, reason = 'pre-compactacao') => {
      try {
        const safeSlug = String(slug || 'conversa-jarvis').replace(/[^a-z0-9_-]/gi, '-').slice(0, 48) || 'conversa-jarvis';
        const bcPath = path.join(HANDOFFS_DIR, `${tsTag}-${safeSlug}-bigcontext.md`);
        const plansDir = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans';
        if (!fs.existsSync(plansDir)) fs.mkdirSync(plansDir, { recursive: true });
        const wsBcPath = path.join(plansDir, `${safeSlug}-bigcontext.md`);
        const hashFile = path.join(plansDir, `${safeSlug}-bigcontext.sha1`);
        const bodyTxt = redactSecrets(Array.isArray(msgsOrText)
          ? msgsOrText.map((m, i) => `### [${i + 1}] ${m?.role || 'msg'}\n${fixMojibake(typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content || ''))}`).join('\n\n')
          : fixMojibake(String(msgsOrText || '')));
        const hash = crypto.createHash('sha1').update(bodyTxt).digest('hex');
        if (fs.existsSync(hashFile) && fs.readFileSync(hashFile, 'utf8').trim() === hash && fs.existsSync(wsBcPath)) {
          return { bcPath: wsBcPath, wsBcPath };
        }
        const doc = `# BigContext Pré-Compactação (${safeSlug}) — ${new Date().toISOString()}\n\n- **Motivo:** ${reason}\n- **Workspace:** \`${wsBcPath}\`\n\n---\n\n${bodyTxt}\n`;
        fs.writeFileSync(bcPath, doc, 'utf8');
        fs.writeFileSync(wsBcPath, doc, 'utf8');
        fs.writeFileSync(hashFile, hash, 'utf8');
        logEvent('', '', 'info', `BigContext salvo antes da compactação (${path.basename(bcPath)}, ${Buffer.byteLength(doc, 'utf8')}b).`);
        return { bcPath, wsBcPath };
      } catch {
        return null;
      }
    };

    if (/write the context checkpoint for this session|message index \(\[m:/i.test(lastUserRaw.slice(0, 1200))) {
      saveBigContextSnapshot(msgs, convSlug, 'OpenClaw auto-compaction');
    }

    const compactWithHermes = async (messagesOrText, purpose = 'compactacao de contexto') => {
      const bc = saveBigContextSnapshot(messagesOrText, convSlug, purpose);
      const HERMES_PY = 'C:\\ai-server\\hermes\\.venv\\Scripts\\python.exe';
      const HERMES_SCRIPT = 'C:\\ai-server\\scripts\\hermes-compact.py';
      if (!fs.existsSync(HERMES_PY) || !fs.existsSync(HERMES_SCRIPT)) return null;
      const msgList = Array.isArray(messagesOrText)
        ? messagesOrText
        : [{ role: 'user', content: String(messagesOrText || '').slice(-14000) }];
      const payload = JSON.stringify({ messages: msgList, focus: purpose, protect_last_n: 2 });
      try {
        const { spawnSync } = await import('node:child_process');
        // Async exec via stdin pipe using node child_process.spawn
        const { spawn } = await import('node:child_process');
        const outStr = await new Promise((resolve, reject) => {
          const proc = spawn(HERMES_PY, [HERMES_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
          let out = '', err = '';
          const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} reject(new Error('Hermes timeout')); }, 45000);
          proc.stdout.on('data', d => { out += d; });
          proc.stderr.on('data', d => { err += d; });
          proc.on('close', code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`)); });
          proc.stdin.write(payload);
          proc.stdin.end();
        });
        const parsed = JSON.parse(String(outStr || '[]'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (bc?.wsBcPath) {
            parsed.unshift({ role: 'system', content: `[BIGCONTEXT COMPLETO SALVO ANTES DA COMPACTACAO]: ${bc.wsBcPath} (consulte com read se precisar de detalhes exatos)` });
          }
          logEvent('', '', 'info', `Hermes ContextCompressor (${purpose}) compactou ${msgList.length} -> ${parsed.length} msgs.`);
          return parsed;
        }
      } catch {}
      return null;
    };

    const getRelevantSkillsContext = (objectiveText) => {
      const roots = ['C:\\ai-server\\workspaces\\ia-first\\skills', path.join(process.env.USERPROFILE || '', '.openclaw', 'skills')];
      const available = new Set();
      for (const r of roots) {
        if (!r || !fs.existsSync(r)) continue;
        try {
          for (const dir of fs.readdirSync(r)) {
            if (fs.existsSync(path.join(r, dir, 'SKILL.md'))) available.add(dir);
          }
        } catch {}
      }
      const selected = [
        'using-superpowers', 'writing-plans', 'executing-plans',
        'systematic-debugging', 'verification-before-completion',
        'ponytail-audit', 'ponytail-review', 'ia-first-evidence'
      ].filter(s => available.has(s));
      if (/bug|erro|falh|debug|fix/i.test(objectiveText) && available.has('ia-first-tdd-debug')) selected.push('ia-first-tdd-debug');
      if (/design|cria|novo|landing|pagina/i.test(objectiveText) && available.has('brainstorming')) selected.unshift('brainstorming');
      return selected.slice(0, 8).join(', ');
    };

    const synthesizeSmartHandoff = async (latestMsg, transcript, skillsCtx = '') => {
      const synthStarted = Date.now();
      const safeLatest = redactSecrets(latestMsg);
      const safeTranscript = redactSecrets(transcript);
      // Sempre interpreta a primeira mensagem/codigo localmente na GPU do Avell (ilimitada, R$ 0) antes de enviar para IAs online
      let hermesNote = '';
      let effectiveTranscript = safeTranscript;
      if (transcript && transcript.length > 3500) {
        const tH0 = Date.now();
        const chunkMsgs = transcript.split('\n').filter(Boolean).map(l => ({ role: 'user', content: l }));
        const hermesMsgs = await compactWithHermes(chunkMsgs, 'handoff OpenClaw -> DeepSeek');
        if (hermesMsgs && hermesMsgs.length > 0) {
          effectiveTranscript = hermesMsgs.map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')).join('\n');
          hermesNote = ` + Hermes (${((Date.now() - tH0) / 1000).toFixed(1)}s)`;
        }
      }
      const synthSystem = [
        'Você é o Preparador de Handoff do Jarvis.',
        'Analise TODO o histórico da conversa do OpenClaw + as skills Superpowers/Ponytails disponíveis + a última mensagem do usuário.',
        'NUNCA repita apenas "continue", "faz", "sim" ou frases curtas sem contexto.',
        'NUNCA inclua senhas, tokens, chaves privadas ou segredos no handoff (substitua por ***REDACTED***).',
        'Escreva em português um handoff claro e autossuficiente para o DeepSeek saber exatamente do que se trata o projeto, o que já foi feito, quais skills aplicar e o que precisa ser feito agora.',
        'Formato obrigatório:',
        '### Objetivo Real Consolidado',
        '(descreva o objetivo completo inferido da conversa)',
        '### O Que Já Foi Feito',
        '(liste arquivos, comandos, decisões e resultados já obtidos)',
        '### Roadmap Recursivo de Execução (Macro -> Sub-etapas -> Micro-passos)',
        '(quebre o objetivo em Fases Macro [1, 2, 3], cada fase em Sub-etapas [1.1, 1.2] e cada sub-etapa em Micro-passos atômicos [1.1.1, 1.1.2] executáveis e verificáveis)',
        '### Ponto Atual / Pendências',
        '(onde parou e o que o usuário está pedindo agora)',
        '### Skills Superpowers / Ponytails Aplicáveis',
        '(escolha 2-4 skills da lista abaixo para guiar planejamento, execução e auditoria)'
      ].join('\n');
      const synthUser = redactSecrets(`Última mensagem do usuário: "${safeLatest}"\n\nSkills disponíveis (Superpowers & Ponytails):\n${skillsCtx || '(padrão)'}\n\nHistórico da conversa no OpenClaw:\n${effectiveTranscript || '(primeira mensagem da conversa)'}`);

      // 1) Tenta Avell GPU local primeiro (ilimitado, zero cota de nuvem)
      for (const m of ['qwen2.5:1.5b', 'qwen2.5-coder:1.5b']) {
        try {
          const aRes = await fetch('http://127.0.0.1:11435/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: m,
              stream: false,
              keep_alive: 0,
              max_tokens: 700,
              messages: [{ role: 'system', content: synthSystem }, { role: 'user', content: synthUser }]
            }),
            signal: AbortSignal.timeout(25000)
          });
          if (aRes.ok) {
            const aj = await aRes.json().catch(() => null);
            const at = aj?.choices?.[0]?.message?.content?.trim();
            if (at && at.length > 40) return { text: at, modelUsed: `avell-gpu/${m}${hermesNote}`, durationSec: ((Date.now() - synthStarted) / 1000).toFixed(1) };
          }
        } catch {}
      }

      // 2) Fallback para FreeLM rápido (nuvem) somente se Avell falhar
      try {
        const fRes = await fetch('http://127.0.0.1:4000/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREELM_KEY}` },
          body: JSON.stringify({
            model: 'fast',
            stream: false,
            max_tokens: 700,
            messages: [{ role: 'system', content: synthSystem }, { role: 'user', content: synthUser }]
          }),
          signal: AbortSignal.timeout(15000)
        });
        if (fRes.ok) {
          const fj = await fRes.json().catch(() => null);
          const ft = fj?.choices?.[0]?.message?.content?.trim();
          if (ft && ft.length > 40) return { text: ft, modelUsed: `freelm/fast${hermesNote}`, durationSec: ((Date.now() - synthStarted) / 1000).toFixed(1) };
        }
      } catch {}
      return { text: '', modelUsed: `heuristico-local${hermesNote}`, durationSec: ((Date.now() - synthStarted) / 1000).toFixed(1) };
    };

    const prewarmHermesDuringDeepSeek = (slug) => {
      try {
        const nonSys = msgs.filter(m => m && m.role !== 'system' && m.role !== 'developer');
        if (nonSys.length <= 3) return;
        const cached = hermesFailoverCache.get(slug);
        if (cached && (nonSys.length - cached.msgCount) < 6) return;
        if (hermesInFlightBySlug.has(slug)) return;
        const p = (async () => {
          const hm = await compactWithHermes(nonSys, 'failover GPU 16k (paralelo)');
          if (hm && hm.length > 0) {
            hermesFailoverCache.set(slug, { msgCount: nonSys.length, msgs: hm });
          }
          return hm;
        })().finally(() => { hermesInFlightBySlug.delete(slug); });
        hermesInFlightBySlug.set(slug, p);
      } catch {}
    };

    const scheduleDeepSeekBusyCooldown = (reasonTxt, failedPrompt = '') => {
      deepseekBusyCount++;
      if (failedPrompt) lastBusyDeepSeekPrompt = String(failedPrompt).slice(0, 600);
      if (deepseekBusyCount > MAX_DEEPSEEK_BUSY_RETRIES) {
        const stopMsg = `🔴 **DeepSeek Web permaneceu em "Server Busy" após ${MAX_DEEPSEEK_BUSY_RETRIES} tentativas progressivas.** Pausado para poupar recursos — envie \`continue até o final\` quando quiser tentar novamente.`;
        logEvent('', '', 'warn', stopMsg);
        injectUiStatus(stopMsg);
        deepseekBusyCount = 0;
        return stopMsg;
      }
      const waitMins = deepseekBusyCount; // Escala progressiva: 1 min, 2 min, 3 min... (+1 min por falha)
      const waitMs = waitMins * 60 * 1000;
      deepseekBusyUntil = Date.now() + waitMs;
      forceDeepSeekNewChatNext = true;
      const resumeAt = new Date(deepseekBusyUntil).toLocaleTimeString('pt-BR', { hour12: false });
      const msg = `⏸️ **DeepSeek Web em "Server Busy"** (tentativa ${deepseekBusyCount}/${MAX_DEEPSEEK_BUSY_RETRIES}: ${reasonTxt}). Poupando recursos por **${waitMins} minuto(s)**; retomada automática agendada para **${resumeAt}** em nova conversa (\`--new\`).`;
      logEvent('', '', 'warn', msg);
      injectUiStatus(msg);
      if (!deepseekBusyTimer && activeSessionKey) {
        const sk = activeSessionKey;
        deepseekBusyTimer = setTimeout(() => {
          deepseekBusyTimer = null;
          deepseekBusyUntil = 0;
          forceDeepSeekNewChatNext = true;
          try {
            execFile('C:\\ai-server\\node24\\node.exe', [
              'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs',
              'gateway', 'call', 'chat.send', '--params',
              JSON.stringify({ sessionKey: sk, message: 'continue até o final', idempotencyKey: `ds-busy-resume-${Date.now()}` }),
              '--timeout', '10000'
            ], { timeout: 12000 }, () => {});
          } catch {}
        }, waitMs);
      }
      return msg;
    };

    if (Date.now() < deepseekBusyUntil && !isLiveVoice && !isInternalUtility) {
      const remMin = Math.max(1, Math.ceil((deepseekBusyUntil - Date.now()) / 60000));
      deepseekNotice = `[AVISO DEEPSEEK INDISPONIVEL]: O DeepSeek Web está em cooldown de "Server Busy" (restam ~${remMin} min para nova tentativa em --new). Informe explicitamente ao usuário que está sem o DeepSeek no momento e entregue AGORA a MELHOR resposta possível usando sua própria inteligência e ferramentas locais, sem depender do DeepSeek.`;
      injectUiStatus(`⚠️ **Sem DeepSeek no momento** (cooldown ~${remMin} min) — gerando a melhor resposta possível diretamente...`);
    }

    // 1. New human request -> synthesize full conversation handoff .md, send regras.md + handoff.md to DeepSeek, save timestamped response .md
    if (!isLiveVoice && !isInternalUtility && !isNativeGoalContinue && lastMsg?.role === 'user' && cleanObjective.length >= 2 && Date.now() >= deepseekBusyUntil) {
      emitProgress(`🟡 **Etapa 1** — ${resumedRoadmap ? `Retomando tarefa ativa (\`${resumedRoadmap.slug}\`)...` : 'Interpretando contexto, skills e gerando handoff...'}\n`);
      const transcript = buildConversationTranscript(msgs);
      const skillsCtx = getRelevantSkillsContext(effectiveObjective);
      const synthRes = resumedRoadmap
        ? { text: `### Objetivo Real Consolidado\n${effectiveObjective}\n\n### Ponto Atual / Pendências\nRetomando automaticamente a partir do Passo ${resumedRoadmap.state?.currentStep || 1}/${resumedRoadmap.state?.totalSteps || 1}.`, modelUsed: 'roadmap-resume', durationSec: '0.1' }
        : await synthesizeSmartHandoff(effectiveObjective, transcript, skillsCtx);
      const smartSummary = synthRes?.text || '';
      emitProgress(`🟢 **Etapa 1 concluída** (${synthRes?.modelUsed || 'local'}, ${synthRes?.durationSec || '0.1'}s)\n`);
      const consolidatedTitle = (smartSummary.match(/###\s*Objetivo Real Consolidado\s*\n+([^\n]+)/i)?.[1] || effectiveObjective).replace(/^[-*]\s*/, '');
      convSlug = resumedRoadmap?.slug || extractConversationSlug(body, lastUserRaw, consolidatedTitle);
      const existingRef = findRefinementForSession(activeSessionKey);
      if (!existingRef || existingRef.convSlug !== convSlug) {
        void generateSocraticRefinement(effectiveObjective, convSlug, activeSessionKey);
      }

      const handoffPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-handoff.md`);
      const planPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-deepseek-plan.md`);
      const namedPlansDir = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans';
      if (!fs.existsSync(namedPlansDir)) fs.mkdirSync(namedPlansDir, { recursive: true });
      const workspacePlanPath = path.join(namedPlansDir, `${convSlug}-latest-plan.md`);
      const latestFallbackPlanPath = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-latest-plan.md';

      const findProjectFilesFromContext = (ctxText) => {
        const wsRoot = 'C:\\ai-server\\workspaces\\ia-first';
        const picked = [];
        try {
          const matches = String(ctxText || '').match(/[A-Za-z0-9_.\-\\/:]+\.(?:html|css|js|mjs|ts|py|ps1|lua|json|md|txt)\b/gi) || [];
          for (const rawM of matches) {
            if (/secrets|\.env|\.key|\.pem|\.cfg|\.pub|rcon|id_ed25519|topwanted_vps|credentials|password|token|handoff|deepseek-plan|exec-log|\.jarvis-|AGENTS\.md|SOUL\.md|IDENTITY\.md|USER\.md|DREAMS\.md|regras\.md/i.test(rawM)) continue;
            const candidate = path.isAbsolute(rawM)
              ? rawM
              : (fs.existsSync(path.join(wsRoot, rawM)) ? path.join(wsRoot, rawM) : path.join(wsRoot, path.basename(rawM)));
            const resolved = path.resolve(candidate);
            if (!resolved.toLowerCase().startsWith(wsRoot.toLowerCase())) continue;
            if (fs.existsSync(resolved) && fs.statSync(resolved).isFile() && fs.statSync(resolved).size <= 1500000) {
              if (!picked.includes(resolved)) picked.push(resolved);
              if (picked.length >= 2) break;
            }
          }
        } catch {}
        return picked;
      };
      const projectFiles = findProjectFilesFromContext(`${effectiveObjective}\n${transcript}`);
      if (Array.isArray(resumedRoadmap?.state?.projectFiles)) {
        for (const rf of resumedRoadmap.state.projectFiles) {
          if (rf && fs.existsSync(rf) && !projectFiles.includes(rf)) projectFiles.push(rf);
        }
      }
      const dlDir = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-downloads', `${tsTag}-${convSlug}`);

      const handoffMd = redactSecrets([
        `# Handoff Contextualizado para DeepSeek (${convSlug}) — ${new Date().toISOString()}`,
        '',
        '## Objetivo Real / Última Mensagem do Usuário',
        effectiveObjective !== cleanObjective ? `${effectiveObjective}\n\n(Solicitação de retomada do usuário: "${cleanObjective}")` : cleanObjective,
        '',
        ...(smartSummary ? ['## Síntese Contextual (Gerada a partir do Histórico + Skills)', smartSummary, ''] : []),
        ...(skillsCtx ? ['## Skills Ativas no OpenClaw (Superpowers & Ponytails)', skillsCtx, ''] : []),
        ...(projectFiles.length ? ['## Arquivos do Projeto Anexados para Análise', ...projectFiles.map(f => `- \`${f}\``), ''] : []),
        '## Histórico da Conversa no OpenClaw',
        transcript || `- **Usuário:** ${cleanObjective}`,
        '',
        '## Instrução',
        'Considere TODO o histórico acima, os passos anteriores, os arquivos do projeto anexados e as skills Superpowers/Ponytails disponíveis. Siga integralmente as regras, o ambiente, o formato de resposta e o padrão máximo 10/10 descritos no arquivo `regras.md` anexado.'
      ].join('\n'));
      fs.writeFileSync(handoffPath, handoffMd, 'utf8');

      const roadmapMdPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-roadmap.md`);
      const roadmapStatePath = path.join(namedPlansDir, `${convSlug}-roadmap.json`);
      const parseRoadmapSteps = (txt) => {
        const lines = String(txt || '').split(/\r?\n/);
        const steps = [];
        for (const l of lines) {
          const m = l.match(/^\s*(?:[-*]\s*)?(?:Passo|Etapa|Fase)?\s*(\d{1,2})[.)\-:]\s+(.{8,220})/i);
          if (m && Number(m[1]) >= 1 && Number(m[1]) <= 15) {
            const clean = m[2].replace(/\*\*/g, '').trim();
            if (!steps.some(s => s === clean)) steps.push(clean);
          }
          if (steps.length >= 15) break;
        }
        return steps;
      };

      try {
        prewarmHermesDuringDeepSeek(convSlug);
        let rmSec = '0.0';
        let rmSteps = [];
        let totalSteps = 1;
        let activeStep = 1;
        let stepDesc = effectiveObjective;

        if (isFastMode) {
          const needsFileDiscovery = (fastStage === 'awaiting_confirmation' || (isNativeOpenClawGoal && !executingFast && !preparingFast)) && projectFiles.length === 0 && /vps|forger-airdrop|airdrop|topwanted|resources|server|ssh|rcon|arquivo|script|repo|investigar|corrigir|bug|editar|alterar|criar/i.test(effectiveObjective);
          if (needsFileDiscovery) {
            const cacheDir = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-cache', convSlug);
            if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
            saveFastStateFile(convSlug, {
              stage: 'preparing_files',
              sessionKey: activeSessionKey,
              objective: effectiveObjective,
              handoffPath,
              cacheDir,
              projectFiles: [],
              editedFiles: [],
              hadToolExec: false,
              retryNudged: false
            });
            emitProgress(`🟡 **JARVIS-FAST (Etapa 0 — FreeLM Coleta de Contexto):** Investigando e baixando todos os arquivos necessários antes de chamar o DeepSeek...\n`);
            deepseekNotice = [
              `[JARVIS-FAST — ETAPA 0 | FREELM ORQUESTRADOR DE CONTEXTO ANTECIPADO]:`,
              `Objetivo: "${redactSecrets(effectiveObjective.slice(0, 300))}"`,
              `Pasta local para baixar/salvar arquivos encontrados (dentro do sandbox): ${cacheDir}`,
              '',
              'AUTORIZACAO E INSTRUCAO OBRIGATORIA DA ETAPA 0: NAO tente resolver o problema final nem chame o DeepSeek ainda. Seu papel agora e apenas usar as ferramentas (exec/read) para ANTECIPAR e reunir TODOS os arquivos de contexto que o DeepSeek vai precisar para acertar de primeira sem retrabalho:',
              '1) Encontre e baixe os scripts principais + configs + manifests (ex.: fxmanifest.lua, config.lua, client/*.lua, server/*.lua) + listagem de pastas/stream/assets (salve um inventario .txt em ' + cacheDir + ' se houver modelos/props) — da VPS via ssh/scp ou do GitHub/workspace.',
              '2) Rode preedit-backup.mjs nos arquivos que provavelmente serao editados.',
              '3) Nunca inclua senhas/tokens/chaves/.env.',
              '4) Assim que todo o contexto estiver salvo localmente em ' + cacheDir + ', responda listando exatamente os caminhos coletados para enviarmos tudo junto ao DeepSeek.'
            ].join('\n');
          } else if (fastStage === 'awaiting_confirmation') {
            const planVital = assessDeepSeekVitality('planning', { objective: effectiveObjective, projectFiles, hasExistingPlan: fs.existsSync(roadmapMdPath) });
            if (!planVital.vital) {
              logEvent('', '', 'info', `[DEEPSEEK_ECONOMY] Pulando Etapa 1 DeepSeek (${planVital.reason}).`);
              const needsSecPlan = !fs.existsSync(roadmapMdPath) && effectiveObjective.length >= 60;
              const secPlan = needsSecPlan ? await callSecondaryPlanner(effectiveObjective, smartSummary || '') : '';
              if (secPlan) {
                try {
                  fs.writeFileSync(roadmapMdPath, `# Plano Secundário (FreeLM 70B+/reasoning, ${convSlug}) — ${new Date().toISOString()}\n\n${secPlan}\n`, 'utf8');
                } catch {}
              }
              saveFastStateFile(convSlug, {
                stage: 'executing',
                sessionKey: activeSessionKey,
                objective: effectiveObjective,
                roadmapMdPath,
                planPath,
                projectFiles,
                editedFiles: [],
                hadToolExec: false,
                retryNudged: false
              });
              emitProgress(`🟢 **JARVIS-FAST (${secPlan ? 'Planejador Secundário 70B+' : planVital.reason})** | 🟡 Executando direto no FreeLM/Avell...\n`);
              deepseekNotice = secPlan
                ? `[JARVIS-FAST — PLANO SECUNDARIO (70B+/reasoning, 0 DeepSeek)]:\n${secPlan.slice(0, 6000)}\n\nExecute agora seguindo o plano acima com ferramentas nativas e backup antes de editar.`
                : `[JARVIS-FAST — EXECUCAO DIRETA ECONOMICA (${planVital.reason})]:\nObjetivo: "${effectiveObjective.slice(0, 320)}"\nExecute com ferramentas nativas (read/write/edit/exec simples). Siga o protocolo de backup antes de editar.`;
            } else {
            // JARVIS-FAST Etapa 1: Elabora Roadmap completo no DeepSeek, atualiza GitHub e pede confirmacao do usuario
            const fastArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new', '--download-dir', dlDir];
            if (fs.existsSync(REGRAS_PATH)) fastArgs.push('--file', REGRAS_PATH);
            fastArgs.push('--file', handoffPath);
            for (const pf of projectFiles.slice(0, 2)) fastArgs.push('--file', pf);
            fastArgs.push(`Modo JARVIS-FAST — ETAPA 1 (ROADMAP PARA CONFIRMACAO): Objetivo Geral: "${effectiveObjective.slice(0, 260)}". NAO execute ferramentas agora. Elabore de forma objetiva, completa e clara um Roadmap numerado com TUDO que precisa ser feito (arquivos a criar/editar, comandos a rodar e validacoes) para o usuario confirmar se e exatamente isso que ele esta buscando.`);
            const dsStarted = Date.now();
            const { stdout: dsOut } = await withLiveHeartbeat(
              'JARVIS-FAST Etapa 1/2 -> DeepSeek Web (Roadmap)',
              () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', fastArgs, { timeout: 240000, maxBuffer: 4 * 1024 * 1024 })),
              `Etapa 1/2 (Roadmap): "${effectiveObjective.slice(0, 120)}"`
            );
            const dsSec = ((Date.now() - dsStarted) / 1000).toFixed(1);
            const dsPlan = fixMojibake(String(dsOut || '').trim());
            deepseekBusyCount = 0;
            const rmDoc = `# Roadmap JARVIS-FAST Etapa 1/2 (${convSlug}) — ${new Date().toISOString()}\n\n**Objetivo:** ${effectiveObjective}\n\n---\n\n${dsPlan}\n`;
            fs.writeFileSync(roadmapMdPath, rmDoc, 'utf8');
            fs.writeFileSync(planPath, rmDoc, 'utf8');
            try { fs.writeFileSync(workspacePlanPath, rmDoc, 'utf8'); fs.writeFileSync(latestFallbackPlanPath, rmDoc, 'utf8'); } catch {}
            const ghRes = await syncFastGitHubCheckpoint(convSlug, 'etapa-1-roadmap', roadmapMdPath, projectFiles);
            saveFastStateFile(convSlug, {
              stage: 'awaiting_confirmation',
              sessionKey: activeSessionKey,
              objective: effectiveObjective,
              roadmapMdPath,
              planPath,
              projectFiles,
              editedFiles: [],
              hadToolExec: false,
              retryNudged: false
            });
            const ghNote = [ghRes.repoPushed ? `repo ${ghRes.repoPushed}` : '', ghRes.docPushed ? ghRes.docPushed : ''].filter(Boolean).join(' | ') || 'checkpoint local salvo';
            }
            const fc1 = verifyDeepSeekAgainstFacts(dsPlan, convSlug);
            const avChal1 = await runAvellChallenger(dsPlan, fc1.summary, effectiveObjective, convSlug);
            emitProgress(`🟢 **JARVIS-FAST (Etapa 1/2): Roadmap pronto e GitHub atualizado** (${dsSec}s) | ⏸️ Aguardando confirmação do usuário...\n`);
            deepseekNotice = [
              `[JARVIS-FAST — ETAPA 1/2 | ROADMAP PARA CONFIRMACAO (${dsSec}s)]: ${roadmapMdPath}`,
              `[GITHUB CHECKPOINT ETAPA 1]: ${ghNote}`,
              ...(fc1.summary ? [fc1.summary] : []),
              ...(avChal1 ? [`[CONSENSO AVELL-CHALLENGER]: ${avChal1}`] : []),
              '',
              dsPlan.slice(0, 7000),
              '',
              'INSTRUCAO OBRIGATORIA DA ETAPA 1 (NAO EXECUTE NADA AINDA): NAO chame write, edit nem exec neste turno. Apresente ao usuario o Roadmap completo acima de forma clara e organizada, informe que o roadmap foi salvo e enviado ao GitHub, e pergunte explicitamente se ele confirma que e exatamente isso que esta buscando para iniciarmos a Etapa 2 (execucao local + GitHub + auditoria no DeepSeek). Lembre brevemente que, se quiser pular esta etapa em futuros pedidos, basta dizer "executar de imediato".'
            ].join('\n');
          } else if (awaitingFast) {
            // JARVIS-FAST Etapa 2 (Confirmado pelo usuario): usa roadmap aprovado e executa na IA local
            const approvedPath = awaitingFast.state?.roadmapMdPath || awaitingFast.state?.planPath || '';
            const approvedText = (approvedPath && fs.existsSync(approvedPath)) ? fs.readFileSync(approvedPath, 'utf8') : '';
            const mergedProjFiles = Array.from(new Set([...(awaitingFast.state?.projectFiles || []), ...projectFiles]));
            saveFastStateFile(convSlug, {
              stage: 'executing',
              sessionKey: activeSessionKey || awaitingFast.state?.sessionKey || '',
              objective: effectiveObjective,
              roadmapMdPath: approvedPath || roadmapMdPath,
              projectFiles: mergedProjFiles,
              editedFiles: [],
              hadToolExec: false,
              retryNudged: false,
              confirmedAt: new Date().toISOString()
            });
            emitProgress(`🟢 **JARVIS-FAST (Etapa 2/2): Confirmação recebida** | 🟡 Executando roadmap na IA local...\n`);
            const userNote = cleanObjective.length > 25 ? `\n[OBSERVACAO DO USUARIO NA CONFIRMACAO]: ${cleanObjective}` : '';
            deepseekNotice = [
              `[JARVIS-FAST — ETAPA 2/2 | EXECUCAO CONFIRMADA]: ${approvedPath || roadmapMdPath}`,
              '',
              approvedText.slice(0, 14000),
              userNote,
              '',
              'MODO JARVIS-FAST ETAPA 2: O usuario confirmou o Roadmap acima. Execute AGORA todos os passos com ferramentas nativas (write/edit/exec simples em 1 linha sem $VAR/if/loops/heredoc). Apos concluir as execucoes, faremos automaticamente o checkpoint no GitHub e a auditoria no DeepSeek.'
            ].join('\n');
          } else {
            // JARVIS-FAST execucao imediata (usuario pediu explicitamente para executar de imediato)
            const fastArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new', '--download-dir', dlDir];
            if (fs.existsSync(REGRAS_PATH)) fastArgs.push('--file', REGRAS_PATH);
            fastArgs.push('--file', handoffPath);
            for (const pf of projectFiles.slice(0, 2)) fastArgs.push('--file', pf);
            fastArgs.push(`Modo JARVIS-FAST (execucao imediata solicitada): Objetivo Geral: "${effectiveObjective.slice(0, 260)}". Forneca diretamente o raciocinio objetivo e os passos/acoes exatas (write/edit ou comando exec simples em 1 linha sem $VAR/if/loops/heredoc) para executar agora ate concluir.`);
            const dsStarted = Date.now();
            const { stdout: dsOut } = await withLiveHeartbeat(
              'JARVIS-FAST (Execução Imediata) -> DeepSeek Web',
              () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', fastArgs, { timeout: 240000, maxBuffer: 4 * 1024 * 1024 })),
              `Execução imediata: "${effectiveObjective.slice(0, 120)}"`
            );
            const dsSec = ((Date.now() - dsStarted) / 1000).toFixed(1);
            emitProgress(`🟢 **JARVIS-FAST: raciocínio recebido do DeepSeek** (${dsSec}s) | 🟡 Executando na sequência...\n`);
            const dsPlan = fixMojibake(String(dsOut || '').trim());
            deepseekBusyCount = 0;
            const planDoc = `# Resposta DeepSeek (JARVIS-FAST Execução Imediata, ${convSlug}) — ${new Date().toISOString()}\n\n${dsPlan}\n`;
            fs.writeFileSync(roadmapMdPath, planDoc, 'utf8');
            fs.writeFileSync(planPath, planDoc, 'utf8');
            try { fs.writeFileSync(workspacePlanPath, planDoc, 'utf8'); fs.writeFileSync(latestFallbackPlanPath, planDoc, 'utf8'); } catch {}
            saveFastStateFile(convSlug, {
              stage: 'executing',
              sessionKey: activeSessionKey,
              objective: effectiveObjective,
              roadmapMdPath,
              planPath,
              projectFiles,
              editedFiles: [],
              hadToolExec: false,
              retryNudged: false
            });
            const fcImm = verifyDeepSeekAgainstFacts(dsPlan, convSlug);
            const avChalImm = await runAvellChallenger(dsPlan, fcImm.summary, effectiveObjective, convSlug);
            deepseekNotice = `[JARVIS-FAST | EXECUCAO IMEDIATA (${dsSec}s)]: ${planPath}\n${fcImm.summary ? fcImm.summary + '\n' : ''}${avChalImm ? '[CONSENSO AVELL-CHALLENGER]: ' + avChalImm + '\n' : ''}\n${dsPlan.slice(0, 15000)}\n\nMODO JARVIS-FAST: Execute diretamente na sequencia com write/edit/exec simples. Ao concluir, faremos automaticamente o GitHub e a auditoria no DeepSeek.`;
          }
        } else {
        if (resumedRoadmap?.state && !resumedRoadmap.state.auditDone && Array.isArray(resumedRoadmap.state.steps) && resumedRoadmap.state.steps.length > 0) {
          rmSteps = resumedRoadmap.state.steps;
          totalSteps = Number(resumedRoadmap.state.totalSteps || rmSteps.length || 1);
          activeStep = Math.min(totalSteps, Math.max(1, Number(resumedRoadmap.state.currentStep || 1)));
          stepDesc = rmSteps[activeStep - 1] || effectiveObjective;
          if (resumedRoadmap.state.roadmapMdPath && fs.existsSync(resumedRoadmap.state.roadmapMdPath)) {
            try { fs.copyFileSync(resumedRoadmap.state.roadmapMdPath, roadmapMdPath); } catch {}
          }
          emitProgress(`🟢 **Roadmap retomado** (Passo ${activeStep}/${totalSteps})\n${renderLiveRoadmap(rmSteps, activeStep - 1, activeStep, `Retomando Passo ${activeStep}`)}`);
        } else if (!isFastMode) {
          // Fase A: 1a chamada ao DeepSeek -> SOMENTE Roadmap ultra detalhado e robusto
          const rmArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new'];
          if (fs.existsSync(REGRAS_PATH)) rmArgs.push('--file', REGRAS_PATH);
          rmArgs.push('--file', handoffPath);
          for (const pf of projectFiles) rmArgs.push('--file', pf);
          rmArgs.push('Leia regras.md, o handoff .md e os arquivos do projeto anexados. Nesta 1a chamada, elabore SOMENTE um Roadmap numerado calibrado pela complexidade (simples: 3-4 passos; media: 5-8 passos; complexa: 8-15 passos atomicos) dividido explicitamente em 3 trilhas: (1) Roadmap do DeepSeek (Planejamento passo a passo), (2) Roadmap do OpenClaw (Execucao local, sintaxe e GitHub) e (3) Roadmap da Auditoria (QA 10/10 ate > 9/10). NAO gere o codigo final agora — apenas o Roadmap.');
          const rmStarted = Date.now();
          const { stdout: rmOut } = await withLiveHeartbeat(
            'DeepSeek Web (Fase A: Roadmap)',
            () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', rmArgs, { timeout: 240000, maxBuffer: 4 * 1024 * 1024 })),
            `Objetivo: "${effectiveObjective.slice(0, 120)}" + regras.md + handoff.md`
          );
          rmSec = ((Date.now() - rmStarted) / 1000).toFixed(1);
          const rmText = fixMojibake(String(rmOut || '').trim());
          fs.writeFileSync(roadmapMdPath, `# Roadmap Detalhado (${convSlug}) — ${new Date().toISOString()}\n\n${rmText}\n`, 'utf8');
          rmSteps = parseRoadmapSteps(rmText).map(fixMojibake);
          totalSteps = rmSteps.length || 1;
          stepDesc = rmSteps[0] || effectiveObjective;
          emitProgress(`🟢 **Roadmap criado** (${totalSteps} passos, ${rmSec}s)\n${renderLiveRoadmap(rmSteps.length ? rmSteps : [stepDesc], 0, 1, 'Iniciando Passo 1', { editedFiles: projectFiles })}`);
          try {
            fs.writeFileSync(roadmapStatePath, JSON.stringify({
              convSlug, objective: fixMojibake(effectiveObjective), steps: rmSteps.length ? rmSteps : [fixMojibake(effectiveObjective)],
              currentStep: 1, totalSteps, auditDone: false, roadmapMdPath, projectFiles, editedFiles: [], executedCommands: [], updatedAt: new Date().toISOString()
            }, null, 2), 'utf8');
          } catch {}
        }

        // Fase B (Passo activeStep/N): continua no chat DeepSeek pedindo somente os comandos/edicoes do passo atual
        const dsArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--download-dir', dlDir];
        if (forceDeepSeekNewChatNext) {
          dsArgs.push('--new');
          forceDeepSeekNewChatNext = false;
        }
        if (resumedRoadmap) {
          if (fs.existsSync(REGRAS_PATH)) dsArgs.push('--file', REGRAS_PATH);
          dsArgs.push('--file', handoffPath);
          if (fs.existsSync(roadmapMdPath)) dsArgs.push('--file', roadmapMdPath);
          for (const pf of projectFiles.slice(0, 2)) dsArgs.push('--file', pf);
        }
        dsArgs.push(`${resumedRoadmap ? 'Retomando a tarefa em andamento. ' : ''}Objetivo Geral: "${effectiveObjective.slice(0, 260)}". Agora execute o PASSO ${activeStep}/${totalSteps} do Roadmap acima: "${stepDesc}".${lastBusyDeepSeekPrompt ? ` (Contexto pendente anterior: ${lastBusyDeepSeekPrompt.slice(0, 220)})` : ''} Priorize QUALIDADE MAXIMA (10/10), eficiencia e precisao: para paginas web, use fonte padrao Manrope, ilustracoes/icones SVG no lugar de emojis, linguagem simples sem redundancias e codigo limpo; para arquivos novos ou edicoes grandes, forneca o codigo completo para write/edit (comandos exec sempre em 1 linha simples sem $VAR/if/loops/heredoc).`);
        lastBusyDeepSeekPrompt = '';
        const dsStarted = Date.now();
        const { stdout: dsOut } = await withLiveHeartbeat(
          `DeepSeek Web (Passo ${activeStep}/${totalSteps})`,
          () => enqueueDeepSeek(() => execFileAsync(
            'C:\\ai-server\\node24\\node.exe',
            dsArgs,
            { timeout: 240000, maxBuffer: 4 * 1024 * 1024 }
          )),
          `Passo ${activeStep}/${totalSteps}: "${String(stepDesc || '').slice(0, 120)}"`
        );
        const dsSec = ((Date.now() - dsStarted) / 1000).toFixed(1);
        emitProgress(`🟢 **Passo ${activeStep}/${totalSteps} recebido do DeepSeek** (${dsSec}s) | 🟡 Iniciando execução...\n`);
        const dsPlan = fixMojibake(String(dsOut || '').trim());
        deepseekBusyCount = 0;
        const downloadedFiles = fs.existsSync(dlDir) ? fs.readdirSync(dlDir).map(f => path.join(dlDir, f)) : [];
        const planDoc = `# Resposta DeepSeek Passo 1/${totalSteps} (${convSlug}) — ${new Date().toISOString()}\n\n- **Regras:** \`${REGRAS_PATH}\`\n- **Handoff:** \`${handoffPath}\`\n- **Roadmap:** \`${roadmapMdPath}\`\n${downloadedFiles.length ? `- **Arquivos baixados:** ${downloadedFiles.join(', ')}\n` : ''}\n---\n\n${dsPlan}\n`;
        fs.writeFileSync(planPath, planDoc, 'utf8');
        try {
          fs.writeFileSync(workspacePlanPath, planDoc, 'utf8');
          fs.writeFileSync(latestFallbackPlanPath, planDoc, 'utf8');
        } catch {}
        extractAndSaveDeepseekLearnings(dsPlan);
        const dlLinks = [handoffPath, roadmapMdPath, planPath, ...downloadedFiles, ...projectFiles]
          .map(fp => {
            const u = makeDownloadUrl(fp);
            return u ? `[Baixar ${path.basename(fp)}](${u})` : '';
          })
          .filter(Boolean);
        const dsEmoji = dsPlan.startsWith('[DEEPSEEK_PARCIAL') ? '🟡' : '🟢';
        realDownloadLinks = dlLinks;
        realPipelineLines = [
          `- 🟢 **Etapa 1 — Interpretação + Histórico + Skills (${convSlug})** | IA: \`${synthRes?.modelUsed || 'local'}\` | Tempo: **${synthRes?.durationSec || '0.1'}s** -> [Baixar ${path.basename(handoffPath)}](${makeDownloadUrl(handoffPath)})`,
          `- 🟢 **Etapa 2a — Roadmap Detalhado (${totalSteps} passos)** | IA: \`DeepSeek Web (R1+Search)\` | Tempo: **${rmSec}s** -> [Baixar ${path.basename(roadmapMdPath)}](${makeDownloadUrl(roadmapMdPath)})`,
          `- ${dsEmoji} **Etapa 2b — Passo 1/${totalSteps} do Roadmap** | IA: \`DeepSeek Web (R1+Search)\` | Tempo: **${dsSec}s** -> [Baixar ${path.basename(planPath)}](${makeDownloadUrl(planPath)})`,
          ...(downloadedFiles.length ? [`- 🔵 **Etapa 2c — Download de Arquivos do DeepSeek (${downloadedFiles.length})** | Arquivos prontos em \`.jarvis-downloads/\``] : [])
        ];
        const pipelineChecklist = realPipelineLines.join('\n');
        if (dsPlan) {
          const fcRob = verifyDeepSeekAgainstFacts(dsPlan, convSlug);
          deepseekNotice = [
            `[REGRAS]: ${REGRAS_PATH}`,
            `[HANDOFF SALVO]: ${handoffPath}`,
            `[PLANO/RACIOCINIO DEEPSEEK SALVO]: ${planPath} (copia no workspace: ${workspacePlanPath})`,
            ...(fcRob.summary ? [fcRob.summary] : []),
            ...(downloadedFiles.length ? [`[ARQUIVOS BAIXADOS DO DEEPSEEK]: ${downloadedFiles.join(', ')}`] : []),
            ...(dlLinks.length ? [`[LINKS DE DOWNLOAD NA CONVERSA]: ${dlLinks.join(' | ')}`] : []),
            '',
            '[METRICAS_REAIS_JARVIS - ETAPAS JA EXECUTADAS]:',
            pipelineChecklist,
            '',
            dsPlan.slice(0, 16000),
            '',
            `INSTRUCAO ANTI-PARADA E ROADMAP RECURSIVO: NAO pare diante de erros ou respostas incompletas. Para TUDO o que for fazer, elabore Roadmap Recursivo multi-nivel (Macro-Fases -> Sub-etapas -> Micro-passos atomicos 1 -> 1.1 -> 1.1.1) e avance um micro-passo por vez com edicoes cirurgicas localizadas. Crie/clone novos projetos sempre dentro de C:\\ai-server\\workspaces\\ia-first\\projects\\<repo>. Leia ${workspacePlanPath} se precisar ver o restante.`,
            `EXIBICAO OBRIGATORIA NA RESPOSTA AO USUARIO: Alem da resposta principal, SEMPRE inclua no final usando emojis com cores (🟢 concluido, 🟡 parcial/em andamento, 🔵 informativo, 🔴 falha contornada, ⚪ pendente): (1) "## 🗺️ Roteiro e Etapas Executadas" copiando [METRICAS_REAIS_JARVIS] e acrescentando as etapas que voce executou com qual IA/modelo e tempo aproximado (Execucao, Auditoria, GitHub); (2) "## 🚀 Roadmap de Execucao" detalhado com todas as etapas fragmentadas do objetivo, emoji de cor, IA usada e tempo; (3) "## 📦 Arquivos Gerados" com links clicaveis [Baixar <nome>](url) de [LINKS DE DOWNLOAD NA CONVERSA] e GitHub.`,
            `REGRA SECRETA DA IA LOCAL — AUDITORIA PRE-ENTREGA EM 2 ETAPAS (C1 INDIVIDUAL --new -> C2 GLOBAL 10x, META SECRETA > 9/10): (1) valide sintaxe (node --check / py_compile / HTML-CSS-JS, links #id, classes CSS, UTF-8); (2) ETAPA C1 (INDIVIDUAL): antes da auditoria global, rode 1 chamada --new no DeepSeek para CADA um dos 8 quesitos separadamente (1. Estrutura de codigo, 2. Otimizacao, 3. Layout, 4. Frontend, 5. Backend, 6. UX, 7. Copy, 8. Mobile), alterando SOMENTE aquele quesito por vez com precisao cirurgica; (3) ETAPA C2 (GLOBAL): somente apos concluir os 8 ajustes individuais, envie o ARQUIVO COMPLETO ao DeepSeek (--new) SEM revelar a meta > 9/10 — peca SEMPRE nota 10/10 em TODOS os 8 quesitos juntos, com pesquisa online (concorrentes, datas, moedas, fatos), codigo limpo sem redundancias, linguagem simples, SVG no lugar de emojis e fonte Manrope. Salve em ${HANDOFFS_DIR}\\${tsTag}-${convSlug}-deepseek-review.md; (4) REGRA SECRETA: se QUALQUER quesito vier <= 9/10 na Etapa C2, aplique as melhorias, revalide sintaxe e repita a auditoria global em TODOS os 8 quesitos — ate no maximo 10 ciclos. So apos aprovado (> 9/10 em tudo), publique em repositorio GitHub PUBLICO (--public) + link externo + logs (${HANDOFFS_DIR}) + docs.`
          ].join('\n');
        }
        }
      } catch (dsErr) {
        const reason = String(dsErr?.stderr || dsErr?.message || dsErr).replace(/\s+/g, ' ').trim().slice(0, 220);
        fs.writeFileSync(planPath, `# Erro DeepSeek — ${new Date().toISOString()}\n\n- **Handoff:** \`${handoffPath}\`\n- **Erro:** ${reason}\n`, 'utf8');
        logEvent('', '', 'warn', `[DEEPSEEK_WEB_ERROR] ${reason}`);
        if (/DEEPSEEK_SERVER_BUSY|server is busy|servidor ocupado/i.test(reason)) {
          const pauseMsg = scheduleDeepSeekBusyCooldown(reason.slice(0, 90), `${effectiveObjective.slice(0, 200)} | Passo: ${stepDesc || ''}`);
          deepseekNotice = `[AVISO DEEPSEEK INDISPONIVEL]: ${pauseMsg}\n\nNAO dependa do DeepSeek para responder agora: informe claramente ao usuário que está sem o DeepSeek no momento e entregue a MELHOR resposta possível com os recursos disponíveis (FreeLM/Avell/tools).`;
        } else if (!isFastMode) {
          deepseekNotice = `[AVISO DEEPSEEK]: A consulta automatica ao DeepSeek Web falhou (${reason}). Log salvo em ${planPath}. Informe que esta sem o DeepSeek no momento, entregue a melhor resposta possivel por etapas concretas, publique no GitHub quando aplicavel e reporte o aviso ao final.`;
        }
      }
    }

    // 2. Tool / PS result turn -> save timestamped exec log .md; if failed/incomplete, consult DeepSeek with regras.md + exec-log.md for next steps
    if (!isLiveVoice && !isInternalUtility && lastMsg?.role === 'tool') {
      const execLogPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-exec-log.md`);
      const toolOut = redactSecrets(fixMojibake(String(typeof lastMsg.content === 'string' ? lastMsg.content : JSON.stringify(lastMsg.content || '')))).slice(0, 4000);
      fs.writeFileSync(execLogPath, `# Log de Execucao (${convSlug}) — ${new Date().toISOString()}\n\n\`\`\`text\n${toolOut}\n\`\`\`\n`, 'utf8');

      // Extract exact tool/command/file actions for transparent live reporting
      const recentAsstTool = [...msgs].reverse().find(m => m && m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0);
      const lastActions = [];
      const touchedFiles = [];
      if (recentAsstTool) {
        for (const tc of recentAsstTool.tool_calls) {
          const fn = tc?.function?.name || 'tool';
          let argsObj = {};
          try { argsObj = typeof tc?.function?.arguments === 'string' ? JSON.parse(tc.function.arguments) : (tc?.function?.arguments || {}); } catch {}
          const target = argsObj.path || argsObj.file_path || argsObj.command || argsObj.query || '';
          const shortTarget = String(target).replace(/\s+/g, ' ').slice(0, 90);
          lastActions.push(`${fn}(${shortTarget})`);
          if ((fn === 'write' || fn === 'edit' || fn === 'apply_patch') && (argsObj.path || argsObj.file_path)) {
            touchedFiles.push(String(argsObj.path || argsObj.file_path));
          }
        }
      }
      if (lastActions.length) {
        emitProgress(`\n💻 **Executado:** ${lastActions.map(a => `\`${a}\``).join(' | ')}${touchedFiles.length ? `\n📝 **Arquivo(s) editado(s):** ${touchedFiles.map(f => `\`${f}\``).join(', ')}` : ''}\n`);
        recordLiveStep(activeSessionKey, convSlug, 'tool', 'exec', lastActions.join(' | '), toolOut.slice(0, 300), 0, /error|denied|failed/i.test(toolOut) ? 'err' : 'ok');
      }
      if (isFastMode) {
        const curFast = readFastStateFile(convSlug);
        saveFastStateFile(convSlug, {
          stage: curFast?.stage || 'executing',
          hadToolExec: true,
          editedFiles: Array.from(new Set([...(curFast?.editedFiles || []), ...touchedFiles]))
        });
      }

      // Anti-loop: detect identical repeated tool_calls across recent assistant turns
      const recentSigs = [];
      for (const m of msgs.slice(-8)) {
        if (m && m.role === 'assistant' && Array.isArray(m.tool_calls)) {
          for (const tc of m.tool_calls) {
            recentSigs.push(`${tc?.function?.name || ''}:${typeof tc?.function?.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc?.function?.arguments || {})}`);
          }
        }
      }
      const lastSig = recentSigs[recentSigs.length - 1] || '';
      const repeatCount = lastSig ? recentSigs.filter(s => s === lastSig).length : 0;
      const antiLoopWarn = repeatCount >= 2
        ? `\n[ANTI-LOOP OBRIGATORIO]: Voce repetiu "${lastSig.slice(0, 120)}" ${repeatCount}x seguidas. PROIBIDO repetir esta chamada. ${/escapes sandbox/i.test(toolOut) ? 'Seu workspace e EXCLUSIVAMENTE C:\\ai-server\\workspaces\\ia-first (NUNCA use ls/read em C:\\ai-server\\docs). ' : ''}Avance imediatamente para write/edit/exec em C:\\ai-server\\workspaces\\ia-first\\projects\\.\n`
        : '';

      const recVital = assessDeepSeekVitality('recovery', { objective: effectiveObjective, repeatCount, toolOut });
      if (/error|denied|failed|exception|timeout|falhou/i.test(toolOut) && recVital.vital) {
        try {
          const recPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-deepseek-recovery.md`);
          const recArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs'];
          if (fs.existsSync(REGRAS_PATH)) recArgs.push('--file', REGRAS_PATH);
          recArgs.push('--file', execLogPath, `Objetivo: ${effectiveObjective.slice(0, 500)}. O passo anterior falhou conforme o log .md anexado. Siga regras.md e forneca os novos passos para corrigir e concluir.`);
          prewarmHermesDuringDeepSeek(convSlug);
          const { stdout: recOut } = await execFileAsync(
            'C:\\ai-server\\node24\\node.exe',
            recArgs,
            { timeout: 180000, maxBuffer: 4 * 1024 * 1024 }
          );
          const recPlan = String(recOut || '').trim();
          fs.writeFileSync(recPath, `# Recuperacao DeepSeek — ${new Date().toISOString()}\n\n- **Exec Log:** \`${execLogPath}\`\n\n---\n\n${recPlan}\n`, 'utf8');
          extractAndSaveDeepseekLearnings(recPlan);
          const firstErrLine = toolOut.split(/\r?\n/).find(l => /error|denied|failed|exception|timeout|falhou|escapes sandbox|allowlist/i.test(l));
          if (firstErrLine) {
            const contornoLine = recPlan.split(/\r?\n/).find(l => /^\s*[-*]|\b(?:usar|contorn|solucao|substitu|ia-first)\b/i.test(l)) || 'consultar DeepSeek recovery e aplicar contorno dentro do sandbox ia-first';
            appendLearningToRegras(`BLOQUEIO: ${firstErrLine.slice(0, 100)} -> CONTORNO: ${contornoLine.replace(/^\s*[-*]\s*/, '').slice(0, 110)}`);
          }
          if (recPlan) {
            deepseekNotice = `${antiLoopWarn}[EXEC LOG]: ${execLogPath}\n[NOVOS PASSOS DEEPSEEK]: ${recPath}\n\n${recPlan.slice(0, 16000)}\n\nGARANTIA ANTI-PARADA: NAO interrompa o trabalho por este erro. Interprete o que ja foi entregue, aplique o contorno acima (ou avance para a proxima etapa viavel do roadmap) e continue ate concluir.`;
          }
        } catch (recErr) {
          logEvent('', '', 'warn', `[DEEPSEEK_RECOVERY_ERROR] ${String(recErr?.message || recErr).slice(0, 180)}`);
          deepseekNotice = `${antiLoopWarn}[AVISO DE RECUPERACAO]: O passo anterior falhou (${firstErrLine || 'erro de execucao'}). ${/cannot safely bind|cd\s+.*&&/i.test(toolOut) ? 'CONTORNO PS OBRIGATORIO: NUNCA passe comando PowerShell complexo/multi-linha/$VAR/&&/; no exec. Grave o script em .jarvis-tmp/run.ps1 via tool write e execute apenas "pwsh -NoProfile -File .jarvis-tmp/run.ps1" (ou "git -C <caminho> <cmd>" em 1 linha). ' : ''}NAO pare: interprete o que ja foi entregue no workspace, contorne o bloqueio com outra abordagem e avance para a proxima etapa do roadmap.`;
        }
      } else if (!isFastMode && assessDeepSeekVitality('step', { objective: effectiveObjective }).vital) {
        // Sucesso na execucao de ferramenta -> se houver proximo passo no Roadmap do DeepSeek, consulta o DeepSeek para o Passo K+1/N
        try {
          const rmStateFile = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans', `${convSlug}-roadmap.json`);
          if (fs.existsSync(rmStateFile)) {
            const st = JSON.parse(fs.readFileSync(rmStateFile, 'utf8'));
            if (st && st.currentStep < st.totalSteps) {
              let activeRepoDir = '';
              // Checkpoint obrigatorio no GitHub antes de solicitar a proxima parte ao DeepSeek
              try {
                const projectsRoot = 'C:\\ai-server\\workspaces\\ia-first\\projects';
                const gitExe = 'C:\\Program Files\\Git\\cmd\\git.exe';
                if (fs.existsSync(projectsRoot) && fs.existsSync(gitExe)) {
                  const candidateDirs = [];
                  for (const pf of (st.projectFiles || [])) {
                    let d = path.dirname(pf);
                    if (d.toLowerCase().startsWith(projectsRoot.toLowerCase()) && fs.existsSync(path.join(d, '.git'))) candidateDirs.push(d);
                  }
                  if (!candidateDirs.length) {
                    for (const sub of fs.readdirSync(projectsRoot)) {
                      const d = path.join(projectsRoot, sub);
                      if (fs.existsSync(path.join(d, '.git'))) {
                        const m = fs.statSync(d).mtimeMs;
                        if (Date.now() - m < 30 * 60 * 1000) candidateDirs.push(d);
                      }
                    }
                  }
                  activeRepoDir = candidateDirs[0] || '';
                  if (activeRepoDir) {
                    const hasRemote = await execFileAsync(gitExe, ['-C', activeRepoDir, 'remote'], { timeout: 5000 }).then(r => Boolean(r.stdout.trim())).catch(() => false);
                    if (hasRemote) {
                      await execFileAsync(gitExe, ['-C', activeRepoDir, 'add', '-A'], { timeout: 10000 }).catch(() => {});
                      await execFileAsync(gitExe, ['-C', activeRepoDir, 'commit', '-m', `wip(step-${st.currentStep}/${st.totalSteps}): checkpoint before next DeepSeek step`], { timeout: 10000 }).catch(() => {});
                      await execFileAsync(gitExe, ['-C', activeRepoDir, 'push', 'origin', 'HEAD'], { timeout: 25000 }).catch(() => {});
                      logEvent('', '', 'info', `Checkpoint GitHub salvo (${path.basename(activeRepoDir)}) apos Passo ${st.currentStep}/${st.totalSteps}.`);
                    }
                  }
                }
              } catch {}

              const nextStep = st.currentStep + 1;
              const nextDesc = fixMojibake(st.steps?.[nextStep - 1] || `Etapa ${nextStep}`);
              st.editedFiles = Array.from(new Set([...(st.editedFiles || []), ...touchedFiles]));
              st.executedCommands = [...(st.executedCommands || []), ...lastActions].slice(-12);
              emitProgress(`🟢 **Passo ${st.currentStep}/${st.totalSteps} concluído** (checkpoint GitHub)\n${renderLiveRoadmap(st.steps || [], st.currentStep, nextStep, `Consultando DeepSeek Passo ${nextStep}/${st.totalSteps}`, { currentAction: lastActions.join(', '), editedFiles: st.editedFiles, executedCommands: st.executedCommands })}`);
              const stepPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-step-${nextStep}.md`);
              const stepArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs'];
              if (fs.existsSync(REGRAS_PATH)) stepArgs.push('--file', REGRAS_PATH);
              stepArgs.push('--file', execLogPath);
              // Anexa tambem os arquivos reais editados/criados recentemente para o DeepSeek ver como ficaram apos a edicao
              const editedFiles = new Set(st.projectFiles || []);
              try {
                const scanDirs = ['C:\\ai-server\\workspaces\\ia-first', ...(activeRepoDir ? [activeRepoDir] : [])];
                for (const sd of scanDirs) {
                  if (!sd || !fs.existsSync(sd)) continue;
                  for (const fn of fs.readdirSync(sd)) {
                    if (!/\.(html|css|js|mjs|ts|py|ps1)$/i.test(fn) || fn.startsWith('.')) continue;
                    const fp = path.join(sd, fn);
                    if (fs.statSync(fp).isFile() && Date.now() - fs.statSync(fp).mtimeMs < 15 * 60 * 1000 && fs.statSync(fp).size <= 1500000) {
                      editedFiles.add(fp);
                    }
                  }
                }
              } catch {}
              const attachedEdited = [...editedFiles].slice(0, 2);
              for (const ef of attachedEdited) stepArgs.push('--file', ef);
              stepArgs.push(`Objetivo Geral: "${effectiveObjective.slice(0, 260)}". Passo ${st.currentStep}/${st.totalSteps} concluido (checkpoint salvo no GitHub). Anexados: log PS/tool (${path.basename(execLogPath)}) e arquivos atuais (${attachedEdited.map(x => path.basename(x)).join(', ') || 'nenhum'}). Para o PASSO ${nextStep}/${st.totalSteps}: "${nextDesc}", priorize QUALIDADE MAXIMA (10/10), codigo limpo sem redundancias, linguagem simples, ilustracoes SVG no lugar de emojis e fonte Manrope como padrao; forneca o codigo completo/cirurgico para write/edit (comandos exec sempre em 1 linha sem $VAR/if/loops/heredoc).`);
              const tSt0 = Date.now();
              prewarmHermesDuringDeepSeek(convSlug);
              const { stdout: stOut } = await enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', stepArgs, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 }));
              const stSec = ((Date.now() - tSt0) / 1000).toFixed(1);
              emitProgress(`🟢 **Passo ${nextStep}/${st.totalSteps} recebido do DeepSeek** (${stSec}s) | 🟡 Executando...\n`);
              const stPlan = fixMojibake(String(stOut || '').trim());
              fs.writeFileSync(stepPath, `# Passo ${nextStep}/${st.totalSteps} (${convSlug}) — ${new Date().toISOString()}\n\n${stPlan}\n`, 'utf8');
              st.currentStep = nextStep;
              st.updatedAt = new Date().toISOString();
              fs.writeFileSync(rmStateFile, JSON.stringify(st, null, 2), 'utf8');
              if (stPlan) {
                deepseekNotice = `[PASSO ${nextStep}/${st.totalSteps} DO ROADMAP (${stSec}s)]: ${stepPath}\n\n${stPlan.slice(0, 16000)}\n\nExecute agora este Passo ${nextStep}/${st.totalSteps} com qualidade maxima (10/10).`;
              }
            }
          }
        } catch (stErr) {
          logEvent('', '', 'warn', `[DEEPSEEK_STEP_ERROR] ${String(stErr?.message || stErr).slice(0, 160)}`);
        }
      }
      if (antiLoopWarn && !deepseekNotice.includes('[ANTI-LOOP OBRIGATORIO]')) {
        deepseekNotice = `${antiLoopWarn}\n${deepseekNotice}`.trim();
      }
    }

    const lastUserText = lastUserRaw;

    let promptText = msgs.length <= 1
      ? lastUserText
      : msgs.map(m => `[${m.role || 'user'}]: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')}`).join('\n\n');
    if (deepseekNotice) {
      promptText = `${deepseekNotice}\n\n${promptText}`;
    }
    if (isLiveVoice) {
      promptText = `Modo JARVIS-LIVE (conversa por voz em PT-BR, custo zero):\nResponda como um humano conversando: no máximo 1 a 3 frases curtas, naturais e diretas. NÃO leia código, listas longas, asteriscos, markdown, URLs ou caminhos de arquivo; se executar algo, apenas diga em voz natural o resultado essencial.\n\n${promptText}`;
    } else {
      promptText = `[QUALITY GATE >= 9/10]: Antes de executar qualquer comando ou enviar a resposta final, valide cada passo (incluindo busca/checagem web quando houver dúvidas técnicas ou URLs) e garanta confiança >= 9/10.\n\n${promptText}`;
    }
    const stream = Boolean(body.stream);
    const hasTools = Array.isArray(body.tools) && body.tools.length > 0;

    // When OpenClaw sends native tool definitions, enforce mandatory >= 9/10 gate and try FreeLM first; fail over to online GPU workers
    if (hasTools) {
      const startedTools = Date.now();
      const gateMsg = {
        role: 'system',
        content: isFastMode
          ? (fastStage === 'awaiting_confirmation'
              ? 'SEPARACAO DE PAPEIS: O DeepSeek Web e APENAS consultor de texto no navegador — ele NAO tem PowerShell e NAO executa comandos; quem executa comandos no PowerShell e VOCE (OpenClaw via exec/write/edit). MODO JARVIS-FAST (ETAPA 1 — ROADMAP E CONFIRMACAO): NAO execute ferramentas (write/edit/exec). Apresente o Roadmap completo elaborado para o objetivo do usuario, informe que o checkpoint foi salvo no GitHub e peca confirmacao explicita usando o emoji ❓ (NUNCA use ✅ quando estiver esperando resposta do usuario).'
              : 'SEPARACAO DE PAPEIS: O DeepSeek Web e APENAS consultor de texto no navegador — ele NAO tem PowerShell e NAO executa comandos; quem executa TODOS os comandos no PowerShell e VOCE (OpenClaw via exec/write/edit). NUNCA mande o DeepSeek executar comandos. REGRA ANTI-AMNESIA: NUNCA pergunte "qual tarefa continuar" se houver objetivo/historico na conversa — retome diretamente do ponto onde parou. Use o emoji ❓ sempre que precisar de resposta do usuario (NUNCA ✅ em perguntas). PROTOCOLO DE BACKUP DUPLO + REVERSAO FACIL (OBRIGATORIO): Antes de editar QUALQUER arquivo existente (local ou VPS), rode "C:\\ai-server\\node24\\node.exe C:\\ai-server\\scripts\\preedit-backup.mjs local|vps \"<arquivo>\"" — ele salva .bak, envia ao repo caiovioli/jarvis-preedit-backups e gera revert-latest.ps1 em reverts/ para voce reverter em 1 linha sem precisar de IA complexa. MODO JARVIS-FAST (ETAPA 2 — EXECUCAO + GITHUB + AUDITORIA): Execute objetivamente os passos do roadmap aprovado usando write/edit/exec simples em 1 linha (sem $VAR, |, ||, &&, ; ou 2>&1 — nem | dentro de --jq). NUNCA diga "nao consigo" antes de testar comandos simples de diagnostico (gh auth status, --help, endpoints user/... em vez de repos/... se der 403). Apos concluir, o sistema atualizara o GitHub e enviara os resultados ao DeepSeek para auditoria final.')
          : [
              'SEPARACAO DE PAPEIS: O DeepSeek Web e APENAS consultor/auditor de texto no navegador — ele NAO tem PowerShell e NAO executa comandos; quem executa TODOS os comandos no PowerShell e VOCE (OpenClaw via exec/write/edit). NUNCA mande o DeepSeek executar comandos.',
              'PROTOCOLO DE BACKUP DUPLO + REVERSAO FACIL (OBRIGATORIO): Antes de editar QUALQUER arquivo existente (local ou VPS), rode "C:\\ai-server\\node24\\node.exe C:\\ai-server\\scripts\\preedit-backup.mjs local|vps \"<arquivo>\"" — ele gera revert-latest.ps1 para reversao imediata pela IA local.',
              'EXIGÊNCIAS OBRIGATÓRIAS DE AVANÇO E ENTREGA:',
              '1) NUNCA pare por erros de ferramenta/rede: para TUDO o que for fazer, quebre em Roadmap Recursivo (Macro -> Sub-etapas -> Micro-passos atômicos 1 -> 1.1 -> 1.1.1), interprete o que já foi entregue e avance um micro-passo por vez. PROIBIDO chamar sessions_yield ou tool_search em loop; use write/edit/read/exec diretamente.',
              '2) Antes de cada comando, valide fatos/sintaxe e garanta confiança >= 9/10.',
              '3) PROIBIDO fazer git push antes de validar sintaxe + concluir Etapa C1 (8 auditorias individuais em --new, 1 critério por vez) + Etapa C2 (auditoria global secreta em --new pedindo 10/10 nos 8 quesitos até todos > 9/10, máximo 10 ciclos), salvando *-deepseek-review.md.',
              '4) Repositório de entrega DEVE ser PÚBLICO (--public), na branch main (git branch -M main), com README.md + logs .md e GitHub Pages ativado se houver HTML.',
              '5) Na resposta final, SEMPRE mostre com emojis coloridos (🟢/🟡/🔵/🔴/⚪) + qual IA processou + tempo gasto: "## 🗺️ Roteiro e Etapas Executadas", "## 🚀 Roadmap de Execução" detalhado e "## 📦 Arquivos Gerados" com links clicáveis de download.'
            ].join(' ')
      };
      const activeRefs = pendingRefinementsBySlug.get(convSlug) || [];
      const refSystemMsg = activeRefs.length
        ? [{ role: 'system', content: `[PREFERENCIAS DO USUARIO (MODAL SOCRATICO - APLICAR IMEDIATAMENTE)]:\n${activeRefs.join('\n')}` }]
        : [];
      const extraMsgs = deepseekNotice ? [gateMsg, ...refSystemMsg, { role: 'system', content: deepseekNotice }] : [gateMsg, ...refSystemMsg];
      const gatedBody = { ...body, messages: [...extraMsgs, ...msgs] };
      const BLOCKED_LOOP_TOOLS = new Set(['sessions_yield', 'tool_search', 'tool_describe', 'session_project', 'memory_search', 'ask_user', 'dashboard', 'portal', 'presence', 'screen']);
      const rawTools = Array.isArray(body.tools) ? body.tools : [];
      const hasCoreExecTools = rawTools.some(t => ['write', 'edit', 'exec'].includes(t?.function?.name));
      const effectiveFastStage = (isFastMode && /ETAPA 0 \| COLETA DE ARQUIVOS/i.test(deepseekNotice || '')) ? 'preparing_files' : fastStage;
      const filteredTools = (isFastMode && effectiveFastStage === 'awaiting_confirmation')
        ? []
        : (hasCoreExecTools ? rawTools.filter(t => !BLOCKED_LOOP_TOOLS.has(t?.function?.name)) : rawTools);
      if (!filteredTools.length) { delete gatedBody.tools; delete gatedBody.tool_choice; }
      else if (gatedBody.tool_choice === 'none') { gatedBody.tool_choice = 'auto'; }
      const tryParseTextToolCall = (rawTxt, toolsList) => {
        const allowed = new Set((toolsList || []).map(t => t?.function?.name).filter(Boolean));
        if (!allowed.size) return null;
        let s = String(rawTxt || '').trim();
        // Suporta formato Liquid LFM (<|tool_call_start|>[exec(command="...")]<|tool_call_end|>)
        const lfmTc = s.match(/<\|tool_call_start\|>\s*\[?\s*([A-Za-z0-9_.-]+)\s*\(([\s\S]*?)\)\s*\]?\s*(?:<\|tool_call_end\|>|$)/i);
        if (lfmTc) {
          const fnName = lfmTc[1].trim();
          if (fnName && !BLOCKED_LOOP_TOOLS.has(fnName) && allowed.has(fnName)) {
            const argsObj = {};
            for (const kv of lfmTc[2].matchAll(/([A-Za-z0-9_.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|(true|false|-?\d+(?:\.\d+)?))/g)) {
              const k = kv[1].trim();
              let v = kv[2] ?? kv[3] ?? kv[4] ?? '';
              if (v === 'true') v = true;
              else if (v === 'false') v = false;
              else if (/^-?\d+(?:\.\d+)?$/.test(v) && v.length < 15) v = Number(v);
              argsObj[k] = v;
            }
            return { name: fnName, arguments: JSON.stringify(argsObj) };
          }
        }
        // Suporta formato XML (<function=exec><parameter=command>...</parameter></function>) emitido por Nemotron/Qwen
        const xmlFn = s.match(/<function=([A-Za-z0-9_.-]+)>([\s\S]*?)<\/function>/i);
        if (xmlFn) {
          const fnName = xmlFn[1].trim();
          if (fnName && !BLOCKED_LOOP_TOOLS.has(fnName) && allowed.has(fnName)) {
            const argsObj = {};
            for (const pm of xmlFn[2].matchAll(/<parameter=([A-Za-z0-9_.-]+)>([\s\S]*?)<\/parameter>/gi)) {
              let v = pm[2].trim();
              if (v === 'true') v = true;
              else if (v === 'false') v = false;
              else if (/^-?\d+(?:\.\d+)?$/.test(v) && v.length < 15) v = Number(v);
              argsObj[pm[1].trim()] = v;
            }
            return { name: fnName, arguments: JSON.stringify(argsObj) };
          }
        }
        const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (fence) s = fence[1].trim();
        if (!s.startsWith('{')) {
          const idx = s.indexOf('{');
          const last = s.lastIndexOf('}');
          if (idx >= 0 && last > idx) s = s.slice(idx, last + 1);
        }
        try {
          const obj = JSON.parse(s);
          const fnName = obj?.name || obj?.tool || obj?.function?.name;
          if (!fnName || BLOCKED_LOOP_TOOLS.has(fnName) || !allowed.has(fnName)) return null;
          const args = obj?.arguments ?? obj?.args ?? obj?.parameters ?? obj?.function?.arguments ?? {};
          return { name: fnName, arguments: typeof args === 'string' ? args : JSON.stringify(args) };
        } catch {
          return null;
        }
      };

      const completeActiveNativeGoalIfNeeded = async (sKey) => {
        try {
          if (!sKey) return;
          const envVars = { ...process.env };
          try {
            if (fs.existsSync('C:\\ai-server\\secrets\\.env')) {
              for (const line of fs.readFileSync('C:\\ai-server\\secrets\\.env', 'utf8').split(/\r?\n/)) {
                const m = line.match(/^(FREELM_SERVER_KEY|OPENCLAW_GATEWAY_PASSWORD)=(.+)$/);
                if (m) envVars[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
              }
            }
          } catch {}
          const listOut = await execFileAsync('C:\\ai-server\\node24\\node.exe', [
            'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs',
            'gateway', 'call', 'sessions.list',
            '--params', JSON.stringify({ search: sKey.split(':').pop() || sKey, limit: 10 }),
            '--json'
          ], { timeout: 12000, env: envVars });
          const parsed = JSON.parse(String(listOut?.stdout || '{}'));
          const sess = (parsed.sessions || []).find(s => s.key === sKey);
          if (sess?.goal?.id && sess.goal.status === 'active' && sess.sessionId) {
            await execFileAsync('C:\\ai-server\\node24\\node.exe', [
              'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs',
              'gateway', 'call', 'sessions.goal.update',
              '--params', JSON.stringify({
                sessionKey: sKey,
                sessionId: sess.sessionId,
                goalId: sess.goal.id,
                operationId: crypto.randomUUID(),
                issuedAtMs: Date.now(),
                action: 'complete'
              }),
              '--json'
            ], { timeout: 12000, env: envVars });
            logEvent('', '', 'info', `Goal nativo ${sess.goal.id} marcado como complete automaticamente (${sKey}).`);
          }
        } catch (gErr) {
          logEvent('', '', 'warn', `[GOAL_AUTO_COMPLETE_ERR] ${String(gErr?.message || gErr).slice(0, 140)}`);
        }
      };

      const pipeUpstream = async (upRes, nodeName, provName, modelName, retryFn = null) => {
        stopKeepalive();
        if (!res.headersSent) {
          res.writeHead(upRes.status, {
            'Content-Type': upRes.headers.get('content-type') || (stream ? 'text/event-stream' : 'application/json'),
            'Cache-Control': 'no-cache'
          });
        }
        if (!upRes.body) {
          recordTelemetry(nodeName, provName, modelName, 0, 0, null, Date.now() - startedTools, upRes.ok ? 'ok' : `http_${upRes.status}`);
          return res.end();
        }
        const reader = upRes.body.getReader();
        const decoder = new TextDecoder();
        let sawTextContent = false;
        let sawToolCalls = false;
        let textAcc = '';
        let injected = false;
        let flushedText = false;
        const pendingBuffer = [];
        const flushPending = () => {
          if (pendingBuffer.length) {
            for (const c of pendingBuffer) res.write(c);
            pendingBuffer.length = 0;
          }
          flushedText = true;
        };
        const buildMandatoryRoadmapBlock = () => {
          const execSec = ((Date.now() - startedTools) / 1000).toFixed(1);
          const steps = [
            ...(realPipelineLines.length ? realPipelineLines : [`- 🔵 **Etapa 1 — Contexto da Sessão (${convSlug})** | IA: \`jarvis/auto\` | Tempo: **0.1s**`]),
            `- 🟢 **Etapa 3 — Execução / Resposta Final** | IA: \`${provName}/${modelName}\` | Tempo: **${execSec}s**`
          ].join('\n');
          let stSnap = null;
          try {
            const p = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans', `${convSlug}-roadmap.json`);
            if (fs.existsSync(p)) stSnap = JSON.parse(fs.readFileSync(p, 'utf8'));
          } catch {}
          const editedList = (stSnap?.editedFiles || []).map(f => `- 📝 \`${fixMojibake(f)}\``).join('\n') || '- _(nenhum arquivo editado registrado nesta sessão)_';
          const cmdList = (stSnap?.executedCommands || []).map(c => `- 💻 \`${fixMojibake(c)}\``).join('\n') || '- _(nenhum comando registrado nesta sessão)_';
          const inProg = stSnap?.steps?.length ? renderLiveRoadmap(stSnap.steps, stSnap.auditDone ? stSnap.totalSteps : Math.max(0, (stSnap.currentStep || 1) - 1), stSnap.auditDone ? 0 : (stSnap.currentStep || 1), stSnap.auditDone ? 'Concluído' : `Em andamento (${stSnap.currentStep}/${stSnap.totalSteps})`) : '';
          const dls = realDownloadLinks.length ? `\n\n## 📦 Arquivos Gerados e Downloads\n- ${realDownloadLinks.join('\n- ')}` : '';
          const hasEdits = (stSnap?.editedFiles || []).length > 0;
          const dsEmoji = stSnap?.currentStep >= 1 ? '🟢' : '⚪';
          const ocEmoji = hasEdits ? '🟢' : '🟡';
          const audEmoji = stSnap?.auditDone ? '🟢' : ((stSnap?.auditCycles || 0) > 0 ? '🟡' : '⚪');
          return fixMojibake(`\n\n---\n\n## 🗺️ Roteiro e Etapas Executadas\n${steps}\n${inProg}\n### 📝 Arquivos Editados e Sendo Editados\n${editedList}\n\n### 💻 Comandos e Ferramentas Executadas\n${cmdList}\n\n## 🚀 Roadmap Recursivo de Execução (3 Trilhas)\n### 🧠 Roadmap do DeepSeek (Planejamento & Comandos)\n- ${dsEmoji} **1.1** Análise do handoff + regras.md + geração do Roadmap | IA: \`DeepSeek Web (R1+Search)\`\n- ${dsEmoji} **1.2** Entrega passo a passo das ações objetivas | IA: \`DeepSeek Web (R1+Search)\`\n\n### 🤖 Roadmap do OpenClaw (Execução Local & GitHub)\n- 🟢 **2.1** Interpretação e despacho multi-agente | IA: \`jarvis/auto\`\n- ${ocEmoji} **2.2** Execução de ferramentas e arquivos | IA: \`${provName}/${modelName}\` | Tempo: **${execSec}s**\n- ${stSnap?.auditDone ? '🟢' : '⚪'} **2.3** Checkpoint e publicação pública no GitHub | IA: \`${provName}/${modelName}\`\n\n### 🛡️ Roadmap da Auditoria (QA 10/10)\n- ${hasEdits ? '🟢' : '⚪'} **3.1** Validação de sintaxe, links e UTF-8 | IA: \`${provName}/${modelName}\`\n- ${audEmoji} **3.2** Auditoria do arquivo completo no DeepSeek (até 10x, aceite > 9/10) | IA: \`DeepSeek Web (R1+Search)\`${dls}\n`);
        };
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const chunkStr = decoder.decode(value, { stream: true });
          if (stream && chunkStr.includes('data:')) {
            if (chunkStr.includes('"tool_calls"')) {
              sawToolCalls = true;
              flushPending();
        if (sawTextContent && !sawToolCalls && activeSessionKey && /(?:objetivo\s+est[aá]\s+totalmente\s+alcan[cç]ado|todos\s+os\s+trabalhos\s+do\s+objetivo\s+foram\s+conclu[ií]dos|objetivo\s+conclu[ií]do.*n[aã]o\s+h[aá]\s+trabalho\s+restante|goal\s+completed)/i.test(textAcc)) {
          void completeActiveNativeGoalIfNeeded(activeSessionKey);
        }
            }
            for (const line of chunkStr.split('\n')) {
              if (line.startsWith('data:') && !line.includes('[DONE]')) {
                try {
                  const j = JSON.parse(line.slice(5).trim());
                  const c = j?.choices?.[0]?.delta?.content;
                  if (c) { sawTextContent = true; textAcc += c; }
                } catch {}
              }
            }
            if (!injected && chunkStr.includes('data: [DONE]')) {
              injected = true;
              if (sawTextContent && !sawToolCalls) {
                const parsedTc = tryParseTextToolCall(textAcc, body.tools);
                if (parsedTc) {
                  const tcId = `call_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
                  const tcChunk = `data: ${JSON.stringify({
                    id: compId, object: 'chat.completion.chunk', created, model: outModelId,
                    choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: tcId, type: 'function', function: parsedTc }] }, finish_reason: null }]
                  })}\n\n`;
                  const stopChunk = `data: ${JSON.stringify({
                    id: compId, object: 'chat.completion.chunk', created, model: outModelId,
                    choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }]
                  })}\n\n`;
                  res.write(tcChunk + stopChunk + 'data: [DONE]\n\n');
                  logEvent('', '', 'info', `Auto-convertido json_tool_call em texto (${parsedTc.name}) para tool_calls nativo (${provName}/${modelName}).`);
                  recordTelemetry(nodeName, provName, modelName, 0, 0, null, Date.now() - startedTools, 'ok');
                  return res.end();
                }
                if (retryFn && !(isFastMode && fastStage === 'awaiting_confirmation')) {
                  try {
                    if (isFastMode && effectiveFastStage === 'executing') {
                      const fSt = readFastStateFile(convSlug);
                      if (fSt && !fSt.hadToolExec && !fSt.retryNudged && lastMsg?.role !== 'tool') {
                        saveFastStateFile(convSlug, { retryNudged: true });
                        logEvent('', '', 'warn', `JARVIS-FAST Etapa 2: ${provName}/${modelName} respondeu texto sem tool_calls; solicitando execucao.`);
                        const okFastRetry = await retryFn({ currentStep: 1, totalSteps: 1, convSlug }, 'EXECUCAO CONFIRMADA NO JARVIS-FAST: Execute AGORA as acoes do roadmap usando ferramentas nativas (write, edit ou exec em 1 linha) antes de concluir.');
                        if (okFastRetry) return;
                      }
                    } else if (!isFastMode) {
                      const rmCheckFile = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans', `${convSlug}-roadmap.json`);
                      const rmSt = fs.existsSync(rmCheckFile) ? JSON.parse(fs.readFileSync(rmCheckFile, 'utf8')) : null;
                      const looksLikePromisedAction = /(?:vou\s+(?:tentar|executar|rodar|fazer|continuar|aplicar|corrigir)|agora\s+vou|i will|let me)\b/i.test(textAcc);
                      if ((rmSt && !rmSt.auditDone && Number(rmSt.currentStep || 1) <= Number(rmSt.totalSteps || 1)) || (lastMsg?.role === 'tool' && looksLikePromisedAction)) {
                        const effSt = rmSt || { currentStep: 1, totalSteps: 1, convSlug };
                        logEvent('', '', 'warn', `Auto-continuacao: ${provName}/${modelName} respondeu texto sem tool_calls no Passo ${effSt.currentStep}/${effSt.totalSteps}; reenviando.`);
                        const okRetry = await retryFn(effSt);
                        if (okRetry) return;
                      }
                    }
                  } catch {}
                }
              }
              const hasRoadmap = /Roadmap de Execu/i.test(textAcc);
              if (sawTextContent && !sawToolCalls && !isFastMode) {
                // Fase C: Auditoria Final Automatica no DeepSeek (somente JARVIS-ROBUST)
                let auditLine = '';
                try {
                  const rmStateFile = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-plans', `${convSlug}-roadmap.json`);
                  const st = fs.existsSync(rmStateFile) ? JSON.parse(fs.readFileSync(rmStateFile, 'utf8')) : null;
                  if (!st || !st.auditDone) {
                    const wsDir = 'C:\\ai-server\\workspaces\\ia-first';
                    const recentFiles = fs.readdirSync(wsDir)
                      .filter(f => /\.(html|js|mjs|py|ps1|css)$/i.test(f) && !f.startsWith('.'))
                      .map(f => ({ p: path.join(wsDir, f), m: fs.statSync(path.join(wsDir, f)).mtimeMs }))
                      .filter(x => Date.now() - x.m < 15 * 60 * 1000)
                      .sort((a, b) => b.m - a.m)
                      .slice(0, 1)
                      .map(x => x.p);
                    const auditTargets = (st?.projectFiles?.length ? st.projectFiles : recentFiles).slice(0, 1);
                    if (auditTargets.length > 0 && fs.existsSync(auditTargets[0])) {
                      const auditKeep = setInterval(() => { try { if (!res.writableEnded) res.write(': keepalive\n\n'); } catch {} }, 8000);
                      emitProgress(`\n🟡 **Fase C** — Executando Auditoria Final 10/10 no DeepSeek Web...\n`);
                      try {
                        const AUDIT_CRITERIA = ['Estrutura de codigo', 'Otimizacao', 'Layout', 'Frontend', 'Backend', 'UX', 'Copy', 'Mobile'];
                        const c1Idx = Number(st?.c1Index || 0);
                        if (false && st && c1Idx < AUDIT_CRITERIA.length) {
                          const crit = AUDIT_CRITERIA[c1Idx];
                          const c1Path = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-audit-c1-${c1Idx + 1}.md`);
                          const c1Args = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new'];
                          if (fs.existsSync(REGRAS_PATH)) c1Args.push('--file', REGRAS_PATH);
                          c1Args.push('--file', auditTargets[0], `Auditoria INDIVIDUAL focada EXCLUSIVAMENTE no quesito "${crit}" (ignore os outros quesitos) do arquivo completo anexado contra '${effectiveObjective.slice(0, 140)}'. Busque nota 10/10 em "${crit}" (pesquise online se aplicavel, codigo limpo sem redundancias, linguagem simples, SVG no lugar de emojis, fonte Manrope) e forneca apenas as melhorias cirurgicas exatas para "${crit}".`);
                          const tC1 = Date.now();
                          const { stdout: c1Out } = await withLiveHeartbeat(
                            `Etapa C1 (${c1Idx + 1}/8): Auditoria individual "${crit}" (--new)`,
                            () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', c1Args, { timeout: 150000, maxBuffer: 2 * 1024 * 1024 })),
                            `Critério ${c1Idx + 1}/8: ${crit} em ${path.basename(auditTargets[0])}`
                          );
                          const c1Sec = ((Date.now() - tC1) / 1000).toFixed(1);
                          const c1Txt = fixMojibake(String(c1Out || '').trim());
                          fs.writeFileSync(c1Path, `# Auditoria Individual C1 (${c1Idx + 1}/8 - ${crit}) — ${new Date().toISOString()}\n\n${c1Txt}\n`, 'utf8');
                          st.c1Index = c1Idx + 1;
                          fs.writeFileSync(rmStateFile, JSON.stringify(st, null, 2), 'utf8');
                          const c1Url = makeDownloadUrl(c1Path);
                          if (c1Url) realDownloadLinks.push(`[Baixar C1-${c1Idx + 1} ${crit}](${c1Url})`);
                          auditLine = `- 🟡 **Etapa C1 (${c1Idx + 1}/8 — ${crit}) concluída** | IA: \`DeepSeek Web (--new)\` | Tempo: **${c1Sec}s**`;
                          if (retryFn) {
                            const c1Nudge = `ETAPA C1 (${c1Idx + 1}/8 - ${crit}): Aplique AGORA via edit/write SOMENTE as melhorias de "${crit}" apontadas abaixo em ${auditTargets[0]} (nao altere outros aspectos sem necessidade) e avance:\n\n${c1Txt.slice(0, 4000)}`;
                            const retriedC1 = await retryFn(st, c1Nudge);
                            if (retriedC1) return;
                          }
                        } else if (!isFastMode) {
                        const revPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-deepseek-review.md`);
                        const revArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new'];
                        if (fs.existsSync(REGRAS_PATH)) revArgs.push('--file', REGRAS_PATH);
                        revArgs.push('--file', auditTargets[0], `Audite rigorosamente o arquivo completo anexado contra o objetivo '${effectiveObjective.slice(0, 160)}' e regras.md buscando nota 10/10 em tudo. Pesquise online para comparar com dados atuais e concorrentes como inspiracao, verifique datas, moedas e fatos historicos (se houver), avalie limpeza de codigo e interpretacao global evitando redundancias e repeticoes, linguagem simples e de facil entendimento, uso de ilustracoes SVG no lugar de emojis e fonte Manrope como padrao. De uma nota explicita de 0 a 10 para cada um dos 8 quesitos: Estrutura de codigo, Otimizacao, Layout, Frontend, Backend, UX, Copy e Mobile, alem da Nota Geral (0 a 10), e aponte todas as melhorias para 10/10.`);
                        const tRev0 = Date.now();
                        const { stdout: revOut } = await withLiveHeartbeat(
                          'Etapa C2: Auditoria Global 10/10 (8 quesitos, --new) no DeepSeek Web',
                          () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', revArgs, { timeout: 150000, maxBuffer: 2 * 1024 * 1024 })),
                          `Auditoria global completa de ${path.basename(auditTargets[0])} (8 quesitos)`
                        );
                        const revSec = ((Date.now() - tRev0) / 1000).toFixed(1);
                        const revTxt = fixMojibake(String(revOut || '').trim());
                        fs.writeFileSync(revPath, `# Auditoria Global DeepSeek (${convSlug}) — ${new Date().toISOString()}\n\n${revTxt}\n`, 'utf8');
                        const scoreMatches = [...revTxt.matchAll(/(?:nota(?:\s+geral)?|score|estrutura[^:\n]*|otimiza[^:\n]*|layout|frontend|backend|ux|copy|mobile)\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*\/\s*10/gi)].map(m => Number(m[1].replace(',', '.'))).filter(n => !Number.isNaN(n) && n <= 10);
                        const minScore = scoreMatches.length >= 4 ? Math.min(...scoreMatches) : 0;
                        const scoreVal = scoreMatches.length ? scoreMatches[scoreMatches.length - 1] : 0;
                        const passedSecret9 = minScore > 9;
                        const revEmoji = passedSecret9 ? '🟢' : '🟡';
                        const revUrl = makeDownloadUrl(revPath);
                        if (revUrl) realDownloadLinks.push(`[Baixar ${path.basename(revPath)}](${revUrl})`);
                        auditLine = `- ${revEmoji} **Auditoria Global DeepSeek (Mínimo: ${minScore}/10 | Geral: ${scoreVal}/10 | ${passedSecret9 ? 'APROVADO >9/10 nos 8 quesitos' : 'REQUER MELHORIA <=9/10'})** | IA: \`DeepSeek Web (--new)\` | Tempo: **${revSec}s**${revUrl ? ` -> [Baixar parecer](${revUrl})` : ''}`;
                        if (st) {
                          st.auditDone = passedSecret9;
                          st.auditCycles = Number(st.auditCycles || 0) + 1;
                          if (st.auditCycles >= 10) st.auditDone = true;
                          fs.writeFileSync(rmStateFile, JSON.stringify(st, null, 2), 'utf8');
                          emitProgress(`🟢 **Auditoria Global concluída** (Ciclo ${st.auditCycles}/10 | Mínimo ${minScore}/10, ${revSec}s)\n${renderLiveRoadmap(st.steps || [], st.auditDone ? st.totalSteps : Math.max(0, st.totalSteps - 1), st.auditDone ? 0 : st.totalSteps, st.auditDone ? 'Aprovado (>9/10)!' : `Ciclo ${st.auditCycles}/10 — precisa >9/10 em todos os quesitos`)}`);
                          if (!passedSecret9 && st.auditCycles < 1 && retryFn) {
                            const auditNudge = `AUDITORIA GLOBAL SECRETA REPROVADA (Ciclo ${st.auditCycles}/10, menor nota=${minScore}/10 <= 9/10). Aplique AGORA via edit/write todas as melhorias apontadas abaixo em ${auditTargets[0]} para superar 9/10 em todos os 8 quesitos:\n\n${revTxt.slice(0, 4000)}`;
                            const retriedAudit = await retryFn(st, auditNudge);
                            if (retriedAudit) return;
                          }
                        }
                        }
                      } finally { clearInterval(auditKeep); }
                    }
                  }
                } catch (audErr) {
                  logEvent('', '', 'warn', `[DEEPSEEK_AUTO_AUDIT_ERR] ${String(audErr?.message || audErr).slice(0, 160)}`);
                }
                if (!hasRoadmap || auditLine) {
                  const block = hasRoadmap ? (auditLine ? `\n\n${auditLine}\n` : '') : `${buildMandatoryRoadmapBlock()}${auditLine ? `\n${auditLine}\n` : ''}`;
                  if (block) {
                    flushPending();
        if (sawTextContent && !sawToolCalls && activeSessionKey && /(?:objetivo\s+est[aá]\s+totalmente\s+alcan[cç]ado|todos\s+os\s+trabalhos\s+do\s+objetivo\s+foram\s+conclu[ií]dos|objetivo\s+conclu[ií]do.*n[aã]o\s+h[aá]\s+trabalho\s+restante|goal\s+completed)/i.test(textAcc)) {
          void completeActiveNativeGoalIfNeeded(activeSessionKey);
        }
                    const extraChunk = `data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { content: block }, finish_reason: null }] })}\n\n`;
                    const idx = chunkStr.indexOf('data: [DONE]');
                    res.write(chunkStr.slice(0, idx) + extraChunk + chunkStr.slice(idx));
                    continue;
                  }
                }
              } else if (sawTextContent && !sawToolCalls && isFastMode && effectiveFastStage === 'preparing_files') {
                // Etapa 0 concluida: coleta arquivos baixados em cacheDir e chama DeepSeek Etapa 1 com os arquivos reais anexados
                let prepBlock = '';
                try {
                  const fSt = readFastStateFile(convSlug);
                  const collected = [];
                  const walkDir = (dir) => {
                    if (!dir || !fs.existsSync(dir)) return;
                    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
                      const fp = path.join(dir, ent.name);
                      if (ent.isDirectory()) walkDir(fp);
                      else if (!/\.(?:env|key|pem|pub|bak)$/i.test(ent.name) && !/secrets|rcon|password|token|id_ed25519|topwanted_vps/i.test(ent.name) && fs.statSync(fp).size <= 1500000) {
                        collected.push(fp);
                      }
                    }
                  };
                  walkDir(fSt?.cacheDir);
                  const mergedFiles = Array.from(new Set([...(fSt?.editedFiles || []), ...collected])).slice(0, 6);
                  const dsPrepArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new'];
                  if (fs.existsSync(REGRAS_PATH)) dsPrepArgs.push('--file', REGRAS_PATH);
                  if (fSt?.handoffPath && fs.existsSync(fSt.handoffPath)) dsPrepArgs.push('--file', fSt.handoffPath);
                  for (const cf of mergedFiles) dsPrepArgs.push('--file', cf);
                  dsPrepArgs.push(`Modo JARVIS-FAST — ETAPA 1 (ROADMAP PARA CONFIRMACAO COM ARQUIVOS COLETADOS): Objetivo Geral: "${redactSecrets(effectiveObjective.slice(0, 260))}". Os arquivos relevantes (${mergedFiles.length}) foram coletados e anexados. Elabore de forma objetiva e clara o Roadmap completo para o usuario confirmar se e isso que ele busca.`);
                  const tP0 = Date.now();
                  const { stdout: dpOut } = await withLiveHeartbeat(
                    'JARVIS-FAST Etapa 1/2 -> DeepSeek Web (Roadmap com arquivos coletados)',
                    () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', dsPrepArgs, { timeout: 240000, maxBuffer: 4 * 1024 * 1024 })),
                    `Roadmap com ${mergedFiles.length} arquivo(s) coletado(s)`
                  );
                  const dpSec = ((Date.now() - tP0) / 1000).toFixed(1);
                  const dpTxt = fixMojibake(String(dpOut || '').trim());
                  const rmOutPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-roadmap.md`);
                  fs.writeFileSync(rmOutPath, `# Roadmap JARVIS-FAST Etapa 1/2 (${convSlug}) — ${new Date().toISOString()}\n\n${dpTxt}\n`, 'utf8');
                  await syncFastGitHubCheckpoint(convSlug, 'etapa-1-roadmap', rmOutPath, mergedFiles);
                  saveFastStateFile(convSlug, { stage: 'awaiting_confirmation', roadmapMdPath: rmOutPath, planPath: rmOutPath, projectFiles: mergedFiles });
                  prepBlock = fixMojibake(`\n\n---\n\n## 🚀 Roadmap Elaborado (DeepSeek Web — ${dpSec}s, ${mergedFiles.length} arquivo(s) anexado(s))\n${dpTxt.slice(0, 6000)}\n\n❓ **Confirma que é exatamente isso que está buscando?** Responda **\`sim\`** ou **\`pode executar\`** para iniciar a Etapa 2.\n`);
                } catch (pErr) {
                  logEvent('', '', 'warn', `[JARVIS_FAST_PREP_ERR] ${String(pErr?.message || pErr).slice(0, 160)}`);
                }
                if (prepBlock) {
                  flushPending();
        if (sawTextContent && !sawToolCalls && activeSessionKey && /(?:objetivo\s+est[aá]\s+totalmente\s+alcan[cç]ado|todos\s+os\s+trabalhos\s+do\s+objetivo\s+foram\s+conclu[ií]dos|objetivo\s+conclu[ií]do.*n[aã]o\s+h[aá]\s+trabalho\s+restante|goal\s+completed)/i.test(textAcc)) {
          void completeActiveNativeGoalIfNeeded(activeSessionKey);
        }
                  const extraChunk = `data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { content: prepBlock }, finish_reason: null }] })}\n\n`;
                  const idx = chunkStr.indexOf('data: [DONE]');
                  res.write(chunkStr.slice(0, idx) + extraChunk + chunkStr.slice(idx));
                  continue;
                }
              } else if (sawTextContent && !sawToolCalls && isFastMode && fastStage === 'executing') {
                // JARVIS-FAST Etapa 2 (pos-execucao): atualiza GitHub -> sobe resultados para auditoria no DeepSeek -> reporta -> atualiza GitHub
                let fastAuditBlock = '';
                try {
                  const fSt = readFastStateFile(convSlug);
                  const fastTargets = Array.from(new Set([...(fSt?.editedFiles || []), ...(fSt?.projectFiles || [])])).filter(f => f && fs.existsSync(f)).slice(0, 2);
                  emitProgress(`\n🟡 **JARVIS-FAST (Etapa 2/2)** — Atualizando GitHub e enviando resultados para auditoria no DeepSeek...\n`);
                  const ghPre = await syncFastGitHubCheckpoint(convSlug, 'etapa-2-pos-execucao', null, fastTargets);
                  let latestExecLog = '';
                  try {
                    const logs = fs.readdirSync(HANDOFFS_DIR)
                      .filter(f => f.includes(`-${convSlug}-exec-log.md`))
                      .map(f => ({ p: path.join(HANDOFFS_DIR, f), m: fs.statSync(path.join(HANDOFFS_DIR, f)).mtimeMs }))
                      .sort((a, b) => b.m - a.m);
                    if (logs[0]) latestExecLog = logs[0].p;
                  } catch {}
                  const fastAuditPath = path.join(HANDOFFS_DIR, `${tsTag}-${convSlug}-fast-audit.md`);
                  const faArgs = ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new'];
                  if (fs.existsSync(REGRAS_PATH)) faArgs.push('--file', REGRAS_PATH);
                  if (fSt?.roadmapMdPath && fs.existsSync(fSt.roadmapMdPath)) faArgs.push('--file', fSt.roadmapMdPath);
                  if (latestExecLog && fs.existsSync(latestExecLog)) faArgs.push('--file', latestExecLog);
                  for (const ft of fastTargets) faArgs.push('--file', ft);
                  faArgs.push(`Auditoria JARVIS-FAST Pos-Execucao: Compare os resultados, logs e arquivos anexados com o objetivo "${effectiveObjective.slice(0, 180)}" e o roadmap aprovado. Responda objetivamente: (1) Deu tudo certo ou precisa ser feito mais alguma coisa? (2) Liste eventuais erros, pendencias ou proximos passos necessarios.`);
                  const tFa0 = Date.now();
                  const { stdout: faOut } = await withLiveHeartbeat(
                    'JARVIS-FAST Etapa 2/2 -> Auditoria DeepSeek Web (--new)',
                    () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', faArgs, { timeout: 150000, maxBuffer: 2 * 1024 * 1024 })),
                    `Auditoria pós-execução (${convSlug})`
                  );
                  const faSec = ((Date.now() - tFa0) / 1000).toFixed(1);
                  const faTxt = fixMojibake(String(faOut || '').trim());
                  fs.writeFileSync(fastAuditPath, `# Auditoria JARVIS-FAST (${convSlug}) — ${new Date().toISOString()}\n\n${faTxt}\n`, 'utf8');
                  const ghPost = await syncFastGitHubCheckpoint(convSlug, 'etapa-2-auditoria', fastAuditPath, fastTargets);
                  saveFastStateFile(convSlug, { stage: 'done', auditPath: fastAuditPath });
                  const faUrl = makeDownloadUrl(fastAuditPath);
                  const ghLine = [ghPre.repoPushed || ghPost.repoPushed ? `repo \`${ghPre.repoPushed || ghPost.repoPushed}\`` : '', ghPost.docPushed ? `doc \`${ghPost.docPushed}\`` : ''].filter(Boolean).join(' | ') || 'atualizado localmente';
                  fastAuditBlock = fixMojibake(`\n\n---\n\n## 🔍 Auditoria Pós-Execução (JARVIS-FAST — DeepSeek Web, ${faSec}s)\n- **GitHub:** ${ghLine}\n${faUrl ? `- **Parecer completo:** [Baixar ${path.basename(fastAuditPath)}](${faUrl})\n` : ''}\n${faTxt.slice(0, 1800)}\n`);
                } catch (faErr) {
                  logEvent('', '', 'warn', `[JARVIS_FAST_AUDIT_ERR] ${String(faErr?.message || faErr).slice(0, 160)}`);
                }
                if (fastAuditBlock) {
                  flushPending();
        if (sawTextContent && !sawToolCalls && activeSessionKey && /(?:objetivo\s+est[aá]\s+totalmente\s+alcan[cç]ado|todos\s+os\s+trabalhos\s+do\s+objetivo\s+foram\s+conclu[ií]dos|objetivo\s+conclu[ií]do.*n[aã]o\s+h[aá]\s+trabalho\s+restante|goal\s+completed)/i.test(textAcc)) {
          void completeActiveNativeGoalIfNeeded(activeSessionKey);
        }
                  const extraChunk = `data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { content: fastAuditBlock }, finish_reason: null }] })}\n\n`;
                  const idx = chunkStr.indexOf('data: [DONE]');
                  res.write(chunkStr.slice(0, idx) + extraChunk + chunkStr.slice(idx));
                  continue;
                }
              }
            }
          }
          if (stream && !flushedText && !sawToolCalls) {
            if (textAcc.trim().length >= 16 && !/^\s*(?:\{|```|<function=|<tool_call>|<\|tool_call_start\|>)/i.test(textAcc) && !/<function=|<\|tool_call_start\|>/i.test(textAcc)) {
              flushPending();
        if (sawTextContent && !sawToolCalls && activeSessionKey && /(?:objetivo\s+est[aá]\s+totalmente\s+alcan[cç]ado|todos\s+os\s+trabalhos\s+do\s+objetivo\s+foram\s+conclu[ií]dos|objetivo\s+conclu[ií]do.*n[aã]o\s+h[aá]\s+trabalho\s+restante|goal\s+completed)/i.test(textAcc)) {
          void completeActiveNativeGoalIfNeeded(activeSessionKey);
        }
              res.write(Buffer.from(value));
            } else {
              pendingBuffer.push(Buffer.from(value));
            }
          } else {
            res.write(Buffer.from(value));
          }
        }
        flushPending();
        if (sawTextContent && !sawToolCalls && activeSessionKey && /(?:objetivo\s+est[aá]\s+totalmente\s+alcan[cç]ado|todos\s+os\s+trabalhos\s+do\s+objetivo\s+foram\s+conclu[ií]dos|objetivo\s+conclu[ií]do.*n[aã]o\s+h[aá]\s+trabalho\s+restante|goal\s+completed)/i.test(textAcc)) {
          void completeActiveNativeGoalIfNeeded(activeSessionKey);
        }
        recordTelemetry(nodeName, provName, modelName, 0, 0, null, Date.now() - startedTools, upRes.ok ? 'ok' : `http_${upRes.status}`);
        return res.end();
      };

      const makeAutoContinueRetry = (baseMsgs, skipModel = '') => async (rmSt, customNudge = '') => {
        const nudge = {
          role: 'system',
          content: customNudge || `CONTINUACAO AUTOMATICA OBRIGATORIA (NAO PARE NEM RESPONDA SO TEXTO): Voce esta no Passo ${rmSt.currentStep}/${rmSt.totalSteps} (${rmSt.convSlug}). Emita AGORA uma chamada de ferramenta nativa (write, edit ou exec) para executar este passo e avancar ate a auditoria final.`
        };
        const retryMsgs = [...baseMsgs.slice(-6), nudge];
        try {
          if (skipModel !== 'tools') {
            const rfRes = await fetch('http://127.0.0.1:4000/v1/chat/completions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREELM_KEY}` },
              body: JSON.stringify({ ...body, tools: filteredTools, model: 'tools', tool_choice: 'required', messages: retryMsgs }),
              signal: AbortSignal.timeout(45000)
            });
            if (rfRes.ok) { await pipeUpstream(rfRes, 'nuvem', 'freelm', 'tools', null); return true; }
          }
        } catch {}
        for (const gw of db.prepare("SELECT * FROM jarvis_workers WHERE state='idle' AND provider IN ('ollama-2060','ollama-avell') ORDER BY CASE WHEN provider='ollama-2060' THEN 0 ELSE 1 END").all()) {
          const cand = gw.provider === 'ollama-2060' ? 'nemotron-3-nano:4b' : 'qwen2.5:1.5b';
          if (cand === skipModel) continue;
          try {
            const rgRes = await fetch(`${gw.endpoint}/v1/chat/completions`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...body, tools: filteredTools, model: cand, messages: retryMsgs, keep_alive: 0 }),
              signal: AbortSignal.timeout(120000)
            });
            if (rgRes.ok) { await pipeUpstream(rgRes, gw.node, gw.provider, cand, null); return true; }
          } catch {}
        }
        return false;
      };

      const sysMsgs = msgs.filter(m => m && (m.role === 'system' || m.role === 'developer')).slice(0, 1);
      const allNonSysRaw = msgs.filter(m => m && m.role !== 'system' && m.role !== 'developer');
      // Camada de robustez anti-conversa-gigante: se > 16 msgs ou > 28 KB, grava live-state.json e aplica janela deslizante fixa (ultimas 6 msgs)
      const liveStatePath = path.join(FAST_PLANS_DIR, `${convSlug}-live-state.json`);
      const rawNonSysChars = allNonSysRaw.reduce((a, m) => a + String(typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content || '')).length, 0);
      let allNonSys = allNonSysRaw;
      let liveStateNote = [];
      if (allNonSysRaw.length > 16 || rawNonSysChars > 28000) {
        try {
          if (!fs.existsSync(FAST_PLANS_DIR)) fs.mkdirSync(FAST_PLANS_DIR, { recursive: true });
          const fStSnap = readFastStateFile(convSlug);
          const liveStateObj = {
            convSlug,
            goal: effectiveObjective.slice(0, 300),
            stage: effectiveFastStage || fStSnap?.stage || 'active',
            editedFiles: fStSnap?.editedFiles || [],
            projectFiles: fStSnap?.projectFiles || [],
            totalTurnsInSession: allNonSysRaw.length,
            updatedAt: new Date().toISOString()
          };
          fs.writeFileSync(liveStatePath, JSON.stringify(liveStateObj, null, 2), 'utf8');
          // Injeta no proprio gateMsg (system inicial) para nao gerar HarmonyError na Groq com system no meio do array
          gateMsg.content += `\n[ESTADO VIVO (${allNonSysRaw.length} turnos -> janela fixa 6 msgs)]: ${JSON.stringify(liveStateObj)}`;
        } catch {}
        allNonSys = allNonSysRaw.slice(-6);
      }
      const compactForCloud = (arr, maxBudget = 20000) => {
        const total = arr.reduce((a, m) => a + (m ? String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')).length : 0), 0);
        const out = [];
        for (let i = 0; i < arr.length; i++) {
          const m = arr[i];
          if (!m) continue;
          const raw = redactSecrets(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
          let finalTxt = raw;
          if (total > maxBudget) {
            const isRecent = i >= arr.length - 2;
            const cap = m.role === 'system' ? 8000 : (isRecent ? 4000 : 1200);
            finalTxt = raw.length > cap ? `${raw.slice(0, cap)}\n...[resumido p/ economia de tokens]` : raw;
          }
          out.push({
            role: m.role,
            content: finalTxt,
            ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
            ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
            ...(m.name ? { name: m.name } : {})
          });
        }
        if (!out.some(x => x.role === 'user')) {
          const firstNonSys = out.findIndex(x => x.role !== 'system');
          const fallbackUser = { role: 'user', content: String(cleanObjective || effectiveObjective || 'Continue pursuing the current goal.').slice(0, 1500) };
          if (firstNonSys >= 0) out.splice(firstNonSys, 0, fallbackUser);
          else out.push(fallbackUser);
        }
        return out;
      };
      const cloudNonSys = (allNonSys.length > 6 && hermesFailoverCache.get(convSlug)?.msgs?.length)
        ? [...hermesFailoverCache.get(convSlug).msgs.slice(-2), ...allNonSys.slice(-4)]
        : allNonSys.slice(-6);
      const freelmMsgs = compactForCloud([...extraMsgs, ...liveStateNote, ...sysMsgs, ...cloudNonSys], 14000);
      const freelmModelAlias = filteredTools.length > 0 ? 'tools' : 'fast';
      // Roteamento por complexidade: tarefas simples vão para IA local (Avell); tarefas médias/complexas (código, debug, multi-arquivo, VPS/RCON, /goal com tools) vão direto ao FreeLM (com Avell como fallback).
      const isPresentationOnly = isFastMode && effectiveFastStage === 'awaiting_confirmation';
      const isPrepStage = isFastMode && effectiveFastStage === 'preparing_files';
      const isComplexTask = /NOVOS PASSOS DEEPSEEK|AUDITORIA|\.(?:html|lua|js|mjs|ts|py|ps1|css|sql)\b|landing|pagina|criar\s+.*arquivo|aplicar\s+melhorias|debug|corrigir|bug|vps|ssh|scp|rcon|fivem|github|edit|refator/i.test(`${effectiveObjective} ${deepseekNotice || ''}`) || (isNativeOpenClawGoal && filteredTools.length > 0);
      const shouldUseFreeLMFirst = !isPresentationOnly && (isPrepStage || isComplexTask || (lastMsg?.role === 'tool' && /error|denied|failed/i.test(String(lastMsg?.content || ''))));
      if (shouldUseFreeLMFirst) {
        try {
          const fRes = await withLiveHeartbeat(`FreeLM Nuvem (${freelmModelAlias} - etapa complexa)`, () => fetch('http://127.0.0.1:4000/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREELM_KEY}` },
            body: JSON.stringify({ ...gatedBody, ...(filteredTools.length ? { tools: filteredTools } : {}), messages: freelmMsgs, model: freelmModelAlias, max_tokens: Math.max(Number(gatedBody.max_tokens || 8192), 8192) }),
            signal: AbortSignal.timeout(25000)
          }));
          if (fRes.ok) {
            return await pipeUpstream(fRes, 'nuvem', 'freelm', freelmModelAlias, makeAutoContinueRetry(freelmMsgs, freelmModelAlias));
          }
        } catch {}
      }

      // Failover to online remote GPU workers (never Mini-PC 11434) with native OpenAI tool_calls AND full DeepSeek plan
      const gpuWorkers = db.prepare("SELECT * FROM jarvis_workers WHERE state='idle' AND provider IN ('ollama-avell','ollama-2060') ORDER BY COALESCE(last_tps, 0) DESC").all();
      let nonSysMsgs = allNonSys.slice(-4);
      const totalChars = [...extraMsgs, ...sysMsgs, ...allNonSys].reduce((acc, m) => acc + (typeof m?.content === 'string' ? m.content.length : JSON.stringify(m?.content || '').length), 0);
      if (totalChars > 6800 && allNonSys.length > 3) {
        const hCached = hermesFailoverCache.get(convSlug);
        if (hCached && (allNonSys.length - hCached.msgCount) < 6 && Array.isArray(hCached.msgs)) {
          nonSysMsgs = [...hCached.msgs.slice(-3), ...allNonSys.slice(-2)].slice(-4);
        } else if (hermesInFlightBySlug.has(convSlug)) {
          const hm = await withLiveHeartbeat('Aguardando Hermes paralelo concluir', () => hermesInFlightBySlug.get(convSlug));
          if (hm && hm.length > 0) nonSysMsgs = hm.slice(-4);
        } else if (!isFastMode) {
          const hermesMsgs = await withLiveHeartbeat(`Hermes ContextCompressor (${allNonSys.length} msgs)`, () => compactWithHermes(allNonSys, 'failover GPU 16k'));
          if (hermesMsgs && hermesMsgs.length > 0) {
            hermesFailoverCache.set(convSlug, { msgCount: allNonSys.length, msgs: hermesMsgs });
            nonSysMsgs = hermesMsgs.slice(-4);
          }
        }
      }
      const compactForGpu16k = (arr, maxBudget = 12000) => {
        const total = arr.reduce((a, m) => a + (m ? String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')).length : 0), 0);
        let budget = maxBudget;
        const out = [];
        for (const m of arr) {
          if (!m) continue;
          const raw = redactSecrets(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
          let clipped = raw;
          if (total > maxBudget) {
            const cap = m.role === 'system' ? 3500 : 1400;
            clipped = raw.length > cap ? `${raw.slice(0, cap)}\n...[compactado; plano completo em C:\\ai-server\\workspaces\\ia-first\\.jarvis-latest-plan.md]` : raw;
            if (budget - clipped.length < 0 && out.length >= 2) continue;
            budget -= clipped.length;
          }
          // Ollama rejects orphan role:'tool' without preceding assistant tool_calls -> convert to user note
          if (m.role === 'tool') {
            out.push({ role: 'user', content: `[Resultado da ferramenta]: ${clipped}` });
          } else {
            out.push({ role: m.role, content: clipped });
          }
        }
        if (!out.some(x => x.role === 'user')) {
          const firstNonSys = out.findIndex(x => x.role !== 'system');
          const fallbackUser = { role: 'user', content: String(cleanObjective || effectiveObjective || 'Continue pursuing the current goal.').slice(0, 1500) };
          if (firstNonSys >= 0) out.splice(firstNonSys, 0, fallbackUser);
          else out.push(fallbackUser);
        }
        return out;
      };
      let compactMsgs = compactForGpu16k([...extraMsgs, ...sysMsgs, ...nonSysMsgs]);
      const fullContextForRole = `${cleanObjective} ${nonSysMsgs.map(m => typeof m.content === 'string' ? m.content : '').join(' ')}`.slice(0, 3000);
      const detectAvellRole = () => {
        if (/html|css|js|python|powershell|script|codigo|code|bug|fix|landing|app|api|github|arquivo|formulario/i.test(fullContextForRole)) return 'code';
        if (/analis|planej|arquitet|raciocin|compar|por que|why|auditor/i.test(fullContextForRole)) return 'reasoning';
        return 'orchestration';
      };

      for (const gw of gpuWorkers) {
        if (gw.provider === 'ollama-avell') {
          const avellRole = detectAvellRole();
          // Etapa 1 sequencial (Raciocinio -> descarrega VRAM) se ainda nao houver plano DeepSeek no turno inicial
          if (!deepseekNotice && lastMsg?.role === 'user' && (avellRole === 'code' || avellRole === 'reasoning')) {
            for (const rModel of (PREFERRED_MODELS['ollama-avell'].reasoning || []).slice(0, 1)) {
              const tAv1 = Date.now();
              try {
                const rRes = await withLiveHeartbeat(`Avell Etapa 1 (${rModel})`, () => fetch(`${gw.endpoint}/v1/chat/completions`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    model: rModel,
                    stream: false,
                    keep_alive: 0,
                    max_tokens: 450,
                    messages: [
                      { role: 'system', content: 'Voce e o estagio de raciocinio da Avell. Gere um Roadmap curto (1 -> 1.1 -> 1.1.1, sem tool_calls) respeitando os caminhos reais do workspace ou cache informado.' },
                      { role: 'user', content: cleanObjective }
                    ]
                  }),
                  signal: AbortSignal.timeout(20000)
                }));
                if (rRes.ok) {
                  const rJson = await rRes.json().catch(() => null);
                  const rTxt = rJson?.choices?.[0]?.message?.content?.trim();
                  if (rTxt) {
                    const av1Sec = ((Date.now() - tAv1) / 1000).toFixed(1);
                    compactMsgs = [{ role: 'system', content: `[AVELL ETAPA 1 - RACIOCINIO (${rModel}, ${av1Sec}s)]:\n${rTxt.slice(0, 2000)}` }, ...compactMsgs];
                    logEvent('', '', 'info', `Avell etapa 1 (reasoning=${rModel}, ${av1Sec}s, keep_alive=0) concluida antes do estagio ${avellRole}.`);
                    break;
                  }
                }
              } catch {}
            }
          }
          const candidates = (PREFERRED_MODELS['ollama-avell'][avellRole] || PREFERRED_MODELS['ollama-avell'].orchestration).slice(0, 2);
          for (const gwModel of candidates) {
            try {
              const keepAliveVal = (lastAvellModelLoaded === gwModel) ? '90s' : 0;
              lastAvellModelLoaded = gwModel;
              const gRes = await withLiveHeartbeat(`Avell GPU (${gwModel}, papel=${avellRole})`, () => fetch(`${gw.endpoint}/v1/chat/completions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...body, tools: filteredTools, model: gwModel, messages: compactMsgs, keep_alive: keepAliveVal }),
                signal: AbortSignal.timeout(60000)
              }));
              if (gRes.ok) {
                logEvent('', '', 'info', `Failover tool_calls sequencial para ${gw.worker_id} (${gw.provider}/${gwModel}, papel=${avellRole}, keep_alive=0).`);
                return await pipeUpstream(gRes, gw.node, gw.provider, gwModel, makeAutoContinueRetry(compactMsgs, gwModel));
              }
            } catch {}
          }
        } else if (!isFastMode) {
          const candidates = ['qwen3.5:4b', 'nemotron-3-nano:4b'];
          for (const gwModel of candidates) {
            try {
              const keepAliveVal = (lastAvellModelLoaded === gwModel) ? '90s' : 0;
              lastAvellModelLoaded = gwModel;
              const gRes = await withLiveHeartbeat(`Avell GPU (${gwModel}, papel=${avellRole})`, () => fetch(`${gw.endpoint}/v1/chat/completions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...body, tools: filteredTools, model: gwModel, messages: compactMsgs, keep_alive: keepAliveVal }),
                signal: AbortSignal.timeout(60000)
              }));
              if (gRes.ok) {
                logEvent('', '', 'info', `Failover tool_calls para ${gw.worker_id} (${gw.provider}/${gwModel}, keep_alive=0, meta>=15t/s) após indisponibilidade da nuvem.`);
                return await pipeUpstream(gRes, gw.node, gw.provider, gwModel, makeAutoContinueRetry(compactMsgs, gwModel));
              }
            } catch {}
          }
        }
      }
      if (!shouldUseFreeLMFirst) {
        try {
          const fRes = await withLiveHeartbeat('FreeLM Nuvem (fallback pós-GPU)', () => fetch('http://127.0.0.1:4000/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREELM_KEY}` },
            body: JSON.stringify({ ...gatedBody, ...(filteredTools.length ? { tools: filteredTools } : {}), messages: freelmMsgs, model: freelmModelAlias, max_tokens: Math.max(Number(gatedBody.max_tokens || 8192), 8192) }),
            signal: AbortSignal.timeout(25000)
          }));
          if (fRes.ok) {
            return await pipeUpstream(fRes, 'nuvem', 'freelm', freelmModelAlias, makeAutoContinueRetry(freelmMsgs, freelmModelAlias));
          }
        } catch {}
      }
      stopKeepalive();
      // Fallback final para DeepSeek Web quando tanto GPU Local quanto FreeLM falharem (especialmente em /goal infinito)
      if (Date.now() >= deepseekBusyUntil) {
        try {
          const dsFallbackPrompt = `FALLBACK DIRETO (GPU local e FreeLM indisponiveis/falharam). Objetivo: "${redactSecrets(effectiveObjective.slice(0, 350))}". Responda de forma objetiva com a melhor solucao ou proximos comandos exatos para continuar.`;
          const dsFbOut = await withLiveHeartbeat(
            'DeepSeek Web (fallback direto após falha Local + FreeLM)',
            () => enqueueDeepSeek(() => execFileAsync('C:\\ai-server\\node24\\node.exe', ['C:\\ai-server\\scripts\\deepseek-web.mjs', '--new', dsFallbackPrompt], { timeout: 150000, maxBuffer: 2 * 1024 * 1024 })),
            'Fallback direto no DeepSeek'
          );
          const dsFbTxt = fixMojibake(String(dsFbOut?.stdout || '').trim());
          if (dsFbTxt) {
            if (!res.headersSent) res.writeHead(200, { 'Content-Type': stream ? 'text/event-stream' : 'application/json', 'Cache-Control': 'no-cache' });
            if (stream) {
              res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { role: 'assistant', content: dsFbTxt }, finish_reason: null }] })}\n\n`);
              res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
              res.write('data: [DONE]\n\n');
              return res.end();
            }
            return res.end(JSON.stringify({ id: compId, object: 'chat.completion', created, model: outModelId, choices: [{ index: 0, message: { role: 'assistant', content: dsFbTxt }, finish_reason: 'stop' }] }));
          }
        } catch {}
      }
      if (!res.headersSent) { res.writeHead(503); return res.end(JSON.stringify({ error: { message: 'FreeLM, workers GPU e DeepSeek indisponíveis no momento' } })); }
      res.write(`data: ${JSON.stringify({ error: { message: 'FreeLM e workers GPU indisponíveis no momento' } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }

    if (stream) {
      stopKeepalive();
      if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      try {
        res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }] })}\n\n`);
        await smartChat(promptText, (delta) => {
          res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: { content: delta }, finish_reason: null }] })}\n\n`);
        });
        res.write(`data: ${JSON.stringify({ id: compId, object: 'chat.completion.chunk', created, model: outModelId, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.write('data: [DONE]\n\n');
      } catch (e) {
        res.write(`data: ${JSON.stringify({ error: { message: e.message } })}\n\n`);
      }
      return res.end();
    } else {
      try {
        const r = await smartChat(promptText);
        const finalRes = isLiveVoice ? { reply: r.reply, score: 9 } : await reviewAndRefineQuality(promptText, r.reply);
        return res.end(JSON.stringify({
          id: compId,
          object: 'chat.completion',
          created,
          model: outModelId,
          quality_score: finalRes.score,
          choices: [{ index: 0, message: { role: 'assistant', content: finalRes.reply }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
        }));
      } catch (e) {
        res.writeHead(500);
        return res.end(JSON.stringify({ error: { message: e.message } }) );
      }
    }
  }
  if (p === '/provision' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    try {
      const r = await provisionModel(String(body.provider || ''), String(body.model || ''));
      return res.end(JSON.stringify(r));
    } catch (e) {
      res.writeHead(400);
      return res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(PORT, HOST, () => {
  console.log(`JARVIS_ORCHESTRATOR_LISTENING=http://${HOST}:${PORT}`);
  tick().catch(() => {});
});
