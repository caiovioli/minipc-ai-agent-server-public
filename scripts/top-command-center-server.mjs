import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const execFileAsync = promisify(execFile);
const HOST = '127.0.0.1';
const PORT = 7755;
const NODE_EXE = 'C:\\ai-server\\node24\\node.exe';
const OPENCLAW_MJS = 'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs';
const MISSION_ENGINE = 'C:\\ai-server\\scripts\\mission-engine.mjs';
const TELEMETRY_DB = 'C:\\ai-server\\state\\telemetry.sqlite';
const MISSIONS_DB = 'C:\\ai-server\\state\\missions.sqlite';
const CHATS_FILE = 'C:\\ai-server\\state\\top-chats.json';
const QUEUE_FILE = 'C:\\ai-server\\state\\top-queue.json';
const OPENCLAW_CFG = 'C:\\Users\\<WINDOWS_USER>\\.openclaw\\openclaw.json';
const OPENCLAW_SQLITE = 'C:\\Users\\<WINDOWS_USER>\\.openclaw\\state\\openclaw.sqlite';
const ENV_FILE = 'C:\\ai-server\\secrets\\.env';
const CA_PEM = 'C:\\ai-server\\secrets\\tls\\minipc-local-ca.crt.pem';

function loadGatewayPassword() {
  const lines = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/);
  for (const l of lines) {
    const m = l.match(/^OPENCLAW_GATEWAY_PASSWORD=(.+)$/);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  throw new Error('OPENCLAW_GATEWAY_PASSWORD missing');
}
const GATEWAY_PW = loadGatewayPassword();

// Rate limiter: max 5 failed auth attempts per 60s -> 60s lockout
const authFails = new Map();
function isRateLimited(ip) {
  const rec = authFails.get(ip);
  if (!rec) return false;
  if (rec.lockUntil && Date.now() < rec.lockUntil) return true;
  if (Date.now() - rec.firstAt > 60000) { authFails.delete(ip); return false; }
  return false;
}
function recordAuthFail(ip) {
  const now = Date.now();
  const rec = authFails.get(ip) || { count: 0, firstAt: now, lockUntil: 0 };
  if (now - rec.firstAt > 60000) { rec.count = 0; rec.firstAt = now; }
  rec.count += 1;
  if (rec.count >= 5) rec.lockUntil = now + 60000;
  authFails.set(ip, rec);
}

const SESSION_SECRET = crypto.createHmac('sha256', GATEWAY_PW || 'fallback').update('top-session-v1').digest();
function signSession() {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}
function verifySession(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)top_session=([^;]+)/);
  if (!match) return false;
  const parts = decodeURIComponent(match[1]).split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (Number(payload) < Date.now()) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function verifyGatewayPassword(pass) {
  if (typeof pass !== 'string' || !GATEWAY_PW) return false;
  const a = Buffer.from(pass, 'utf8');
  const b = Buffer.from(GATEWAY_PW, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function verifyOpenClawDeviceToken(deviceId, token) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 512 || /\s/.test(token)) return false;
  let db;
  try {
    db = new DatabaseSync(OPENCLAW_SQLITE, { readOnly: true });
    const rows = (typeof deviceId === 'string' && deviceId.length > 0)
      ? db.prepare('SELECT device_id, tokens_json FROM device_pairing_paired WHERE device_id = ?').all(deviceId)
      : db.prepare('SELECT device_id, tokens_json FROM device_pairing_paired').all();
    const a = Buffer.from(token, 'utf8');
    for (const row of rows) {
      if (!row?.tokens_json) continue;
      let tokensObj;
      try { tokensObj = JSON.parse(row.tokens_json); } catch { continue; }
      for (const entry of Object.values(tokensObj || {})) {
        if (!entry || entry.revokedAtMs || typeof entry.token !== 'string') continue;
        const b = Buffer.from(entry.token, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    try { db?.close(); } catch {}
  }
}
function checkAuth(req) {
  if (verifySession(req)) return true;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const decoded = Buffer.from(h.slice(6), 'base64').toString('utf8');
  const idx = decoded.indexOf(':');
  if (idx === -1) return false;
  return verifyGatewayPassword(decoded.slice(idx + 1));
}

function readSanitizedModels() {
  try {
    const raw = JSON.parse(fs.readFileSync(OPENCLAW_CFG, 'utf8'));
    const out = [];
    for (const [provName, prov] of Object.entries(raw.models?.providers || {})) {
      if (provName === 'ollama') continue; // Mini-PC CPU suspended
      const nodeLabel = provName === 'freelm' ? 'NUVEM'
        : provName === 'ollama-avell' ? 'AVELL - GPU'
        : provName === 'ollama-2060' ? 'LIAN-LI - RTX 2060'
        : provName === 'xiaomi-llm' ? 'XIAOMI - Termux'
        : provName.toUpperCase();
      for (const m of (prov.models || [])) {
        out.push({
          provider: provName,
          node: nodeLabel,
          id: m.id,
          full_id: `${provName}/${m.id}`,
          contextWindow: m.contextWindow || 0,
          maxTokens: m.maxTokens || 0,
          reasoning: Boolean(m.reasoning)
        });
      }
    }
    return {
      models: out,
      suspendedNodes: [
        { node: 'MINI-PC - CPU', provider: 'ollama', status: 'SUSPENSO PELO PROPRIETÃRIO', selectable: false }
      ]
    };
  } catch {
    return { models: [], suspendedNodes: [] };
  }
}

function readTelemetry() {
  if (!fs.existsSync(TELEMETRY_DB)) return [];
  const db = new DatabaseSync(TELEMETRY_DB, { readOnly: true });
  try {
    const groups = db.prepare('SELECT DISTINCT node, provider, model_id, measurement_type FROM inference_events ORDER BY node, provider, model_id').all();
    const out = [];
    for (const g of groups) {
      const rows = db.prepare("SELECT ts_iso, eval_count, eval_duration_ns, gen_tps, ttft_ms, total_ms FROM inference_events WHERE node=? AND provider=? AND model_id=? AND measurement_type=? AND status='ok' ORDER BY ts_iso DESC LIMIT 20").all(g.node, g.provider, g.model_id, g.measurement_type);
      if (!rows.length) continue;
      const sumEval = rows.reduce((s, r) => s + (r.eval_count || 0), 0);
      const sumNs = rows.reduce((s, r) => s + (r.eval_duration_ns || 0), 0);
      out.push({
        node: g.node, provider: g.provider, model_id: g.model_id, measurement_type: g.measurement_type,
        samples_n: rows.length, latest_ts: rows[0].ts_iso,
        latest_tps: rows[0].gen_tps !== null ? Number(rows[0].gen_tps.toFixed(2)) : null,
        weighted_avg_tps: (sumEval > 0 && sumNs > 0) ? Number(((sumEval * 1e9) / sumNs).toFixed(2)) : null,
        latest_ttft_ms: rows[0].ttft_ms,
        latest_total_ms: rows[0].total_ms
      });
    }
    return out;
  } finally {
    db.close();
  }
}

function recordPassiveTelemetry(modelFullId, totalMs, status = 'ok') {
  if (!fs.existsSync(TELEMETRY_DB) || !modelFullId) return;
  const parts = String(modelFullId).split('/');
  const provider = parts[0] || 'unknown';
  const modelId = parts.slice(1).join('/') || 'unknown';
  const node = provider === 'freelm' ? 'nuvem'
    : provider === 'ollama-avell' ? 'avell'
    : provider === 'ollama-2060' ? 'lian-li'
    : provider === 'xiaomi-llm' ? 'xiaomi' : 'mini-pc';
  let db;
  try {
    db = new DatabaseSync(TELEMETRY_DB);
    db.prepare(`
      INSERT OR IGNORE INTO inference_events
      (event_id, ts_iso, node, provider, model_id, digest, measurement_type, context_configured,
       eval_count, eval_duration_ns, gen_tps, prompt_eval_count, prompt_eval_duration_ns, pp_tps,
       ttft_ms, total_ms, load_ms, status, low_confidence)
      VALUES (?, ?, ?, ?, ?, '', 'real_usage', 0, 0, 0, NULL, 0, 0, NULL, NULL, ?, NULL, ?, 1)
    `).run(crypto.randomUUID(), new Date().toISOString(), node, provider, modelId, totalMs, status);
  } catch {} finally {
    try { db?.close(); } catch {}
  }
}

function readMissions() {
  if (!fs.existsSync(MISSIONS_DB)) return { missions: [], tasks: [] };
  const db = new DatabaseSync(MISSIONS_DB, { readOnly: true });
  try {
    const missions = db.prepare('SELECT mission_id, plan_version, state, title, target_host, updated_at FROM missions ORDER BY updated_at DESC LIMIT 30').all();
    const tasks = db.prepare('SELECT task_id, mission_id, description, model_id, state, result_summary, updated_at FROM task_queue ORDER BY updated_at DESC LIMIT 30').all();
    return { missions, tasks };
  } finally {
    db.close();
  }
}

function loadChats() {
  if (!fs.existsSync(CHATS_FILE)) return { 'top-left': [], 'top-right': [] };
  try { return JSON.parse(fs.readFileSync(CHATS_FILE, 'utf8')); } catch { return { 'top-left': [], 'top-right': [] }; }
}
function saveChats(chats) {
  fs.writeFileSync(CHATS_FILE, JSON.stringify(chats, null, 2), 'utf8');
}

function loadQueue() {
  if (!fs.existsSync(QUEUE_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8')); } catch { return []; }
}
function saveQueue(q) {
  fs.writeFileSync(QUEUE_FILE, JSON.stringify(q, null, 2), 'utf8');
}

// SSE clients
const sseClients = new Set();
function broadcastEvent(type, data) {
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch { sseClients.delete(res); }
  }
}

// Sequential server-side /goal & background queue runner (per session)
let queueRunning = false;
async function runAgentTop(sid, model, message) {
  const env = { ...process.env, NODE_EXTRA_CA_CERTS: CA_PEM, OPENCLAW_GATEWAY_PASSWORD: GATEWAY_PW };
  const started = Date.now();
  if (model) {
    await execFileAsync(NODE_EXE, [OPENCLAW_MJS, 'gateway', 'call', 'sessions.patch', '--params', JSON.stringify({ key: `agent:top:${sid}`, model: String(model) })], { env, timeout: 15000 });
  }
  const { stdout } = await execFileAsync(NODE_EXE, [OPENCLAW_MJS, 'agent', '--agent', 'top', '--session-id', sid, '--message', message], { env, timeout: 290000 });
  const elapsedMs = Date.now() - started;
  recordPassiveTelemetry(model || 'freelm/tools', elapsedMs, 'ok');
  return { reply: stdout.trim(), elapsedMs };
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (true) {
      const q = loadQueue();
      const next = q.find(item => item.state === 'aguardando');
      if (!next) break;
      next.state = 'executando';
      next.startedAt = new Date().toISOString();
      saveQueue(q);
      broadcastEvent('queue', q);

      try {
        const { reply, elapsedMs } = await runAgentTop(next.sessionId, next.model, next.goal);
        const q2 = loadQueue();
        const item = q2.find(x => x.id === next.id);
        if (item && item.state === 'executando') {
          item.state = 'concluido';
          item.finishedAt = new Date().toISOString();
          item.elapsedMs = elapsedMs;
          item.result = reply.slice(0, 1200);
          saveQueue(q2);
          const chats = loadChats();
          chats[next.sessionId] = chats[next.sessionId] || [];
          chats[next.sessionId].push({ role: 'bot', text: `[GOAL CONCLUÃDO em ${(elapsedMs / 1000).toFixed(1)}s]\n${reply}` });
          saveChats(chats);
          broadcastEvent('queue', q2);
          broadcastEvent('chats', { sessionId: next.sessionId });
        }
      } catch (err) {
        const q2 = loadQueue();
        const item = q2.find(x => x.id === next.id);
        if (item && item.state === 'executando') {
          item.state = 'falhou';
          item.finishedAt = new Date().toISOString();
          item.error = String(err.message || err).slice(0, 400);
          saveQueue(q2);
          broadcastEvent('queue', q2);
        }
      }
    }
  } finally {
    queueRunning = false;
  }
}

// Reconcile any 'executando' items left from a previous crash/restart
(() => {
  const q = loadQueue();
  let changed = false;
  for (const item of q) {
    if (item.state === 'executando') {
      item.state = 'aguardando';
      changed = true;
    }
  }
  if (changed) saveQueue(q);
})();

function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1e6) reject(new Error('Body too large')); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

const MANIFEST = JSON.stringify({
  name: 'IA-FIRST TOP Command Center',
  short_name: 'IA-FIRST TOP',
  start_url: '/top/',
  display: 'standalone',
  background_color: '#0f172a',
  theme_color: '#38bdf8'
});

const HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<link rel="manifest" href="manifest.webmanifest"/>
<title>IA-FIRST TOP Command Center</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700&display=swap" rel="stylesheet"/>
<style>
:root{--bg:#0f172a;--card:#1e293b;--fg:#f8fafc;--muted:#94a3b8;--accent:#38bdf8;--border:#334155;--ok:#22c55e;--warn:#f59e0b;--err:#ef4444;}
.light{--bg:#f8fafc;--card:#ffffff;--fg:#0f172a;--muted:#64748b;--accent:#0284c7;--border:#cbd5e1;}
*{box-sizing:border-box;font-family:'Manrope',system-ui,sans-serif;}
body{margin:0;background:var(--bg);color:var(--fg);display:flex;flex-direction:column;height:100vh;overflow:hidden;}
header{display:flex;justify-content:space-between;align-items:center;padding:8px 14px;border-bottom:1px solid var(--border);background:var(--card);gap:8px;flex-wrap:wrap;}
.tabs{display:flex;gap:6px;flex-wrap:wrap;}
.tab.active{background:var(--accent);color:#0f172a;font-weight:700;}
.main-wrap{display:flex;flex:1;overflow:hidden;}
.sidebar{width:220px;border-right:1px solid var(--border);background:var(--card);padding:10px;display:flex;flex-direction:column;gap:8px;overflow:auto;}
.sidebar.collapsed{display:none;}
.sess-btn{text-align:left;width:100%;padding:6px 8px;border-radius:6px;background:var(--bg);border:1px solid var(--border);color:var(--fg);font-size:12px;}
.sess-btn.active{border-color:var(--accent);color:var(--accent);font-weight:700;}
.content{flex:1;display:flex;flex-direction:column;overflow:hidden;}
.view{display:none;flex:1;overflow:hidden;}
.view.active{display:flex;}
.split{display:flex;flex:1;overflow:hidden;}
.pane{padding:10px;overflow:auto;min-width:220px;display:flex;flex-direction:column;gap:8px;}
#left{width:50%;} #right{flex:1;}
#divider{width:6px;cursor:col-resize;background:var(--border);}
.chat-box{flex:1;overflow:auto;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;}
.msg{padding:8px 10px;border-radius:8px;max-width:92%;white-space:pre-wrap;font-size:13px;word-break:break-word;}
.msg.user{align-self:flex-end;background:var(--accent);color:#0f172a;}
.msg.bot{align-self:flex-start;background:var(--card);border:1px solid var(--border);}
.row{display:flex;gap:6px;align-items:center;}
.row input,.row select{flex:1;}
.card{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;width:100%;overflow:auto;}
.drawer{border-top:1px solid var(--border);background:var(--card);padding:8px 12px;max-height:190px;overflow:auto;}
.drawer.collapsed{display:none;}
table{width:100%;border-collapse:collapse;font-size:12px;}
th,td{padding:6px 8px;border-bottom:1px solid var(--border);text-align:left;}
th{cursor:pointer;}
button,select,input{background:var(--bg);color:var(--fg);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px;cursor:pointer;}
.badge{display:inline-block;padding:2px 6px;border-radius:4px;font-size:11px;font-weight:600;border:1px solid var(--border);}
.badge.ok{color:var(--ok);border-color:var(--ok);}
.badge.warn{color:var(--warn);border-color:var(--warn);}
.badge.err{color:var(--err);border-color:var(--err);}
.mobile-nav{display:none;border-top:1px solid var(--border);background:var(--card);padding:6px;justify-content:space-around;}
@media(max-width:860px){
  .sidebar{position:absolute;z-index:20;height:calc(100vh - 96px);top:48px;left:0;}
  .split{flex-direction:column;}
  #left{width:100%;height:50%;}
  #divider{width:100%;height:6px;cursor:row-resize;}
  header .tabs{display:none;}
  .mobile-nav{display:flex;}
}
</style>
</head>
<body>
<header>
  <div class="row">
    <button onclick="document.getElementById('sidebar').classList.toggle('collapsed')">SessÃµes</button>
    <strong>IA-FIRST /top</strong>
  </div>
  <div class="tabs">
    <button class="tab active" onclick="showTab('jarvis',this)">Jarvis</button>
    <button class="tab" onclick="showTab('chats',this)">Chats 50/50</button>
    <button class="tab" onclick="showTab('missions',this)">MissÃµes</button>
    <button class="tab" onclick="showTab('models',this)">Modelos & Benchmarks</button>
  </div>
  <div class="row">
    <button onclick="document.getElementById('queue-drawer').classList.toggle('collapsed')">Fila /goal (<span id="q-count">0</span>)</button>
    <button onclick="toggleTheme()">Tema</button>
    <button onclick="loadAll()">Atualizar</button>
  </div>
</header>
<div id="auth-bar" style="display:none;align-items:center;gap:8px;padding:10px 14px;background:var(--card);border-bottom:1px solid var(--border);flex-wrap:wrap;">
  <span>SessÃ£o nÃ£o autenticada:</span>
  <input id="auth-pw" type="password" placeholder="Senha do OpenClaw" onkeydown="if(event.key==='Enter')unlockWithPassword()" />
  <button onclick="unlockWithPassword()">Desbloquear</button>
  <span id="auth-err" style="color:var(--err)"></span>
</div>
<div class="main-wrap">
  <aside id="sidebar" class="sidebar collapsed">
    <strong>SessÃµes (/top)</strong>
    <button onclick="createSession()">+ Nova SessÃ£o</button>
    <div id="sess-list"></div>
  </aside>
  <div class="content">
    <div id="v-jarvis" class="view active" style="padding:14px;overflow:auto;flex-direction:column;">
      <div class="card">
        <h3>Jarvis â€” Nova MissÃ£o AutÃ´noma</h3>
        <div class="row" style="flex-wrap:wrap;">
          <input id="jv-title" placeholder="TÃ­tulo da missÃ£o"/>
          <input id="jv-obj" placeholder="Descreva a tarefa (Jarvis decompÃµe, paraleliza, realoca e salva no GitHub)..."/>
          <button onclick="createJarvisMission()">Iniciar MissÃ£o</button>
        </div>
      </div>
      <div class="card">
        <h3>Pool de Workers ao Vivo (MINI-PC CPU Bloqueado)</h3>
        <div id="jv-workers"></div>
      </div>
      <div class="card">
        <h3>MissÃµes & Subtarefas Jarvis</h3>
        <div id="jv-missions"></div>
      </div>
      <div class="card">
        <h3>Provisionar Modelo Externo (AVELL / LIAN-LI)</h3>
        <div class="row" style="flex-wrap:wrap;">
          <select id="jv-prov"><option value="ollama-avell">AVELL - GPU</option><option value="ollama-2060">LIAN-LI - RTX 2060</option></select>
          <input id="jv-model" placeholder="Ex: qwen2.5:1.5b"/>
          <button onclick="provisionJarvisModel()">Baixar Modelo</button>
          <span id="jv-prov-res"></span>
        </div>
      </div>
    </div>
    <div id="v-chats" class="view">
      <div class="split">
        <div id="left" class="pane">
          <div class="row"><select id="m-left"></select></div>
          <div id="c-left" class="chat-box"></div>
          <div class="row">
            <input id="i-left" placeholder="Mensagem ou /goal <objetivo>..." onkeydown="if(event.key==='Enter')sendChat('top-left','m-left','i-left','c-left')"/>
            <button onclick="sendChat('top-left','m-left','i-left','c-left')">Enviar</button>
          </div>
        </div>
        <div id="divider"></div>
        <div id="right" class="pane">
          <div class="row"><select id="m-right"></select></div>
          <div id="c-right" class="chat-box"></div>
          <div class="row">
            <input id="i-right" placeholder="Mensagem ou /goal <objetivo>..." onkeydown="if(event.key==='Enter')sendChat('top-right','m-right','i-right','c-right')"/>
            <button onclick="sendChat('top-right','m-right','i-right','c-right')">Enviar</button>
          </div>
        </div>
      </div>
    </div>
    <div id="v-missions" class="view" style="padding:14px;overflow:auto;flex-direction:column;">
      <div class="card">
        <h3>Propor Nova MissÃ£o</h3>
        <div class="row" style="flex-wrap:wrap;">
          <input id="ms-title" placeholder="TÃ­tulo da missÃ£o"/>
          <input id="ms-scope" placeholder="Escopo (ex: C:\\ai-server\\workspaces\\minipc-ai-server)"/>
          <button onclick="proposeMission()">Propor</button>
        </div>
      </div>
      <div class="card"><h3>MissÃµes & GovernanÃ§a</h3><div id="missions"></div></div>
    </div>
    <div id="v-models" class="view" style="padding:14px;overflow:auto;flex-direction:column;">
      <div class="card">
        <h3>Modelos & Benchmarks (MINI-PC CPU Suspenso)</h3>
        <div class="row" style="margin-bottom:8px;flex-wrap:wrap;">
          <input id="filter" placeholder="Filtrar nÃ³/modelo..." oninput="renderModels()"/>
          <select id="node-filter" onchange="renderModels()">
            <option value="">Todos os nÃ³s</option>
            <option value="NUVEM">NUVEM (FreeLM)</option>
            <option value="AVELL">AVELL - GPU</option>
            <option value="LIAN-LI">LIAN-LI - RTX 2060</option>
            <option value="XIAOMI">XIAOMI - Termux</option>
          </select>
        </div>
        <div id="chart" style="margin:10px 0;"></div>
        <div id="models"></div>
      </div>
    </div>
    <div id="queue-drawer" class="drawer collapsed">
      <div class="row" style="justify-content:space-between;margin-bottom:6px;">
        <strong>Fila /goal & Background</strong>
        <button onclick="queueAction('','clear')">Limpar concluÃ­dos</button>
      </div>
      <div id="queue-list"></div>
    </div>
  </div>
</div>
<nav class="mobile-nav">
  <button onclick="showTab('chats',this)">Chats</button>
  <button onclick="showTab('missions',this)">MissÃµes</button>
  <button onclick="showTab('models',this)">Modelos</button>
</nav>
<script>
const API_BASE = location.pathname.startsWith('/top') ? '/top/api' : '/api';
let state = { models: [], suspendedNodes: [], telemetry: [], missions: [], chats: {}, queue: [] };
let leftSid = 'top-left', rightSid = 'top-right', sortCol = 'node', sortAsc = true;

if (localStorage.getItem('top_theme') === 'light') document.body.classList.add('light');
function toggleTheme() {
  document.body.classList.toggle('light');
  localStorage.setItem('top_theme', document.body.classList.contains('light') ? 'light' : 'dark');
}
function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function showTab(id, btn) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
  document.getElementById('v-' + id).classList.add('active');
  if (btn && btn.classList.contains('tab')) btn.classList.add('active');
}
function renderGenerativeUI(text) {
  let extra = '';
  const blocks = [...String(text || '').matchAll(/\`\`\`(ia-chart|ia-table|ia-cards|ia-timeline)\\n([\\s\\S]*?)\\n\`\`\`/g)];
  for (const m of blocks) {
    try {
      const kind = m[1], d = JSON.parse(m[2]);
      if (kind === 'ia-chart' && Array.isArray(d.items)) {
        const max = Math.max(1, ...d.items.map(x => Number(x.value) || 0));
        extra += '<div style="margin-top:6px;"><strong>' + esc(d.title || '') + '</strong><svg width="100%" height="' + (d.items.length * 24 + 8) + '">' +
          d.items.map((x, i) => '<text x="0" y="' + (i * 24 + 15) + '" fill="currentColor" font-size="11">' + esc(x.label) + ' (' + esc(x.value) + ')</text><rect x="145" y="' + (i * 24 + 4) + '" width="' + Math.round(((Number(x.value) || 0) / max) * 175) + '" height="13" fill="var(--accent)" rx="3"/></svg>').join('') + '</div>';
      } else if (kind === 'ia-table' && Array.isArray(d.headers) && Array.isArray(d.rows)) {
        extra += '<table><tr>' + d.headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' +
          d.rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table>';
      } else if (kind === 'ia-cards' && Array.isArray(d.items)) {
        extra += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">' + d.items.map(c => '<div class="badge">' + esc(c.title) + ': ' + esc(c.value) + '</div>').join('') + '</div>';
      } else if (kind === 'ia-timeline' && Array.isArray(d.items)) {
        extra += '<ul style="margin:6px 0;padding-left:16px;">' + d.items.map(t => '<li><strong>' + esc(t.time || '') + '</strong> ' + esc(t.label || '') + '</li>').join('') + '</ul>';
      }
    } catch {}
  }
  return extra;
}
function renderChat(boxId, arr) {
  const box = document.getElementById(boxId);
  box.innerHTML = (arr || []).map(m => {
    const ui = m.role === 'bot' ? renderGenerativeUI(m.text) : '';
    return '<div class="msg ' + esc(m.role) + '">' + esc(m.text) + ui + '</div>';
  }).join('');
  box.scrollTop = box.scrollHeight;
}
async function sendChat(sid, selId, inpId, boxId) {
  const inp = document.getElementById(inpId), txt = inp.value.trim();
  if (!txt) return;
  const model = document.getElementById(selId).value;
  inp.value = '';
  state.chats[sid] = state.chats[sid] || [];
  state.chats[sid].push({ role: 'user', text: txt });
  if (model === 'auto' && !txt.startsWith('/mission ') && !txt.startsWith('/jarvis ') && !txt.startsWith('/goal ')) {
    const botMsg = { role: 'bot', text: 'â³ Jarvis roteando...' };
    state.chats[sid].push(botMsg);
    renderChat(boxId, state.chats[sid]);
    const res = await fetch(API_BASE + '/chat/stream', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid, message: txt })
    });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', header = '', bodyTxt = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\\n\\n');
      buf = parts.pop() || '';
      for (const part of parts) {
        const ev = part.match(/^event:\\s*(.+)$/m)?.[1];
        const dt = part.match(/^data:\\s*(.+)$/m)?.[1];
        if (!ev || !dt) continue;
        const obj = JSON.parse(dt);
        if (ev === 'meta') header = '[Jarvis via ' + obj.worker + ' | ' + obj.model + ']\\n';
        if (ev === 'chunk') { bodyTxt += obj.delta; botMsg.text = header + bodyTxt; renderChat(boxId, state.chats[sid]); }
        if (ev === 'done') { botMsg.text = '[Jarvis via ' + obj.worker + ' | ' + obj.model + (obj.gen_tps ? ' | ' + obj.gen_tps + ' t/s' : '') + ']\\n' + obj.reply; renderChat(boxId, state.chats[sid]); }
        if (ev === 'error') { botMsg.text = 'Erro: ' + obj.error; renderChat(boxId, state.chats[sid]); }
      }
    }
    return;
  }
  renderChat(boxId, state.chats[sid]);
  const r = await fetch(API_BASE + '/chat', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: sid, model, message: txt })
  }).then(x => x.json());
  state.chats[sid].push({ role: 'bot', text: r.reply || r.error || 'Sem resposta' });
  renderChat(boxId, state.chats[sid]);
  if (txt.startsWith('/goal ')) loadQueue();
}
async function createSession() {
  const name = prompt('Nome da nova sessÃ£o:');
  if (!name) return;
  const r = await fetch(API_BASE + '/chats/new', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  }).then(x => x.json());
  if (r.sessionId) { leftSid = r.sessionId; loadAll(); }
}
function renderSessions() {
  const keys = Object.keys(state.chats || {});
  document.getElementById('sess-list').innerHTML = keys.map(k =>
    '<button class="sess-btn ' + (k === leftSid ? 'active' : '') + '" onclick="leftSid=\\'' + esc(k) + '\\';renderChat(\\'c-left\\',state.chats[leftSid]);renderSessions();">' + esc(k) + ' (' + (state.chats[k]?.length || 0) + ')</button>'
  ).join('');
}
async function missionAct(id, action) {
  await fetch(API_BASE + '/missions/action', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, action })
  });
  loadAll();
}
async function proposeMission() {
  const title = document.getElementById('ms-title').value.trim();
  const scope = document.getElementById('ms-scope').value.trim();
  if (!title) return;
  await fetch(API_BASE + '/missions/action', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'propose', title, scope })
  });
  document.getElementById('ms-title').value = '';
  loadAll();
}
async function queueAction(id, action) {
  await fetch(API_BASE + '/queue/action', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, action })
  });
  loadQueue();
}
async function loadQueue() {
  const r = await fetch(API_BASE + '/queue', { credentials: 'same-origin' });
  if (!r.ok) return;
  state.queue = await r.json();
  document.getElementById('q-count').textContent = state.queue.filter(x => x.state === 'aguardando' || x.state === 'executando').length;
  document.getElementById('queue-list').innerHTML = '<table><tr><th>SessÃ£o</th><th>Modelo</th><th>Estado</th><th>Objetivo</th><th>AÃ§Ãµes</th></tr>' +
    state.queue.map(q => '<tr><td>' + esc(q.sessionId) + '</td><td>' + esc(q.model) + '</td><td><span class="badge">' + esc(q.state) + '</span></td><td>' + esc(q.goal) + '</td><td>' +
      '<button onclick="queueAction(\\'' + esc(q.id) + '\\',\\'pause\\')">Pausar</button> ' +
      '<button onclick="queueAction(\\'' + esc(q.id) + '\\',\\'resume\\')">Retomar</button> ' +
      '<button onclick="queueAction(\\'' + esc(q.id) + '\\',\\'cancel\\')">Cancelar</button></td></tr>').join('') + '</table>';
}
function sortBy(col) {
  if (sortCol === col) sortAsc = !sortAsc; else { sortCol = col; sortAsc = true; }
  renderModels();
}
function renderMissions() {
  document.getElementById('missions').innerHTML = '<table><tr><th>ID</th><th>Estado</th><th>TÃ­tulo</th><th>AÃ§Ãµes</th></tr>' +
    state.missions.map(x => '<tr><td>' + esc(x.mission_id) + '</td><td>' + esc(x.state) + '</td><td>' + esc(x.title) + '</td><td>' +
      '<button onclick="missionAct(\\'' + esc(x.mission_id) + '\\',\\'approve\\')">Aprovar</button> ' +
      '<button onclick="missionAct(\\'' + esc(x.mission_id) + '\\',\\'reject\\')">Rejeitar</button> ' +
      '<button onclick="missionAct(\\'' + esc(x.mission_id) + '\\',\\'revoke\\')">Revogar</button></td></tr>').join('') + '</table>';
}
function renderModels() {
  const q = (document.getElementById('filter').value || '').toLowerCase();
  const nf = document.getElementById('node-filter').value;
  const telMap = Object.fromEntries(state.telemetry.map(t => [t.provider + '/' + t.model_id, t]));
  let rows = state.models.filter(m => (!nf || m.node.includes(nf)) && (m.full_id.toLowerCase().includes(q) || m.node.toLowerCase().includes(q)));
  rows.sort((a, b) => {
    const va = a[sortCol] ?? '', vb = b[sortCol] ?? '';
    return sortAsc ? String(va).localeCompare(String(vb), undefined, { numeric: true }) : String(vb).localeCompare(String(va), undefined, { numeric: true });
  });
  const bench = state.telemetry.filter(t => t.latest_tps);
  const maxTps = Math.max(1, ...bench.map(b => b.latest_tps));
  document.getElementById('chart').innerHTML = '<svg width="100%" height="' + (bench.length * 24 + 10) + '">' +
    bench.map((b, i) => '<text x="0" y="' + (i * 24 + 15) + '" fill="currentColor" font-size="11">' + esc(b.provider + '/' + b.model_id) + ' (' + esc(b.latest_tps) + ' t/s)</text>' +
    '<rect x="230" y="' + (i * 24 + 4) + '" width="' + Math.round((b.latest_tps / maxTps) * 200) + '" height="13" fill="var(--accent)" rx="3"/>').join('') + '</svg>';
  const suspHtml = (state.suspendedNodes || []).map(s =>
    '<tr><td>' + esc(s.node) + '</td><td>' + esc(s.provider) + '</td><td>-</td><td>-</td><td>-</td><td><span class="badge warn">' + esc(s.status) + '</span></td></tr>'
  ).join('');
  document.getElementById('models').innerHTML = '<table><tr><th onclick="sortBy(\\'node\\')">NÃ³</th><th onclick="sortBy(\\'id\\')">Modelo</th><th onclick="sortBy(\\'contextWindow\\')">Ctx</th><th>Ãšlt. T/s</th><th>MÃ©dia T/s</th><th>Amostras / Estado</th></tr>' +
    suspHtml +
    rows.map(m => {
      const t = telMap[m.full_id] || {};
      return '<tr><td>' + esc(m.node) + '</td><td>' + esc(m.id) + '</td><td>' + esc(m.contextWindow) + '</td><td>' + esc(t.latest_tps ?? 'N/D') + '</td><td>' + esc(t.weighted_avg_tps ?? 'N/D') + '</td><td>' + esc(t.samples_n ?? 0) + '</td></tr>';
    }).join('') + '</table>';
}
async function loadAll() {
  const r0 = await fetch(API_BASE + '/models', { credentials: 'same-origin' });
  if (r0.status === 401) { document.getElementById('auth-bar').style.display = 'flex'; return; }
  document.getElementById('auth-bar').style.display = 'none';
  const [mData, t, ms, ch] = await Promise.all([
    r0.json(),
    fetch(API_BASE + '/telemetry', { credentials: 'same-origin' }).then(r => r.json()),
    fetch(API_BASE + '/missions', { credentials: 'same-origin' }).then(r => r.json()),
    fetch(API_BASE + '/chats', { credentials: 'same-origin' }).then(r => r.json())
  ]);
  state.models = mData.models || [];
  state.suspendedNodes = mData.suspendedNodes || [];
  state.telemetry = t;
  state.missions = ms.missions || [];
  state.chats = ch;
  const telMap = Object.fromEntries(t.map(x => [x.provider + '/' + x.model_id, x]));
  const opts = '<option value="auto" selected>ðŸ¤– Auto (Jarvis â€” streaming em partes, sob demanda, web/browser)</option>' + state.models.map(x => {
    const tps = telMap[x.full_id]?.latest_tps;
    return '<option value="' + esc(x.full_id) + '">[' + esc(x.node) + '] ' + esc(x.id) + (tps ? ' (' + tps + ' t/s)' : '') + '</option>';
  }).join('');
  if (!document.getElementById('m-left').innerHTML) {
    document.getElementById('m-left').innerHTML = opts;
    document.getElementById('m-right').innerHTML = opts;
  }
  renderSessions();
  renderChat('c-left', ch[leftSid]);
  renderChat('c-right', ch[rightSid]);
  renderMissions();
  renderModels();
  loadQueue();
  loadJarvis();
}
async function loadJarvis() {
  try {
    const [w, m] = await Promise.all([
      fetch(API_BASE + '/jarvis/workers', { credentials: 'same-origin' }).then(r => r.json()),
      fetch(API_BASE + '/jarvis/missions', { credentials: 'same-origin' }).then(r => r.json())
    ]);
    const wRows = [...(w.workers || []), ...(w.blocked || [])];
    document.getElementById('jv-workers').innerHTML = '<table><tr><th>Worker</th><th>NÃ³</th><th>Provedor</th><th>Estado</th><th>Modelo</th><th>Ãšlt. T/s</th></tr>' +
      wRows.map(x => '<tr><td>' + esc(x.worker_id) + '</td><td>' + esc(x.node) + '</td><td>' + esc(x.provider) + '</td><td><span class="badge">' + esc(x.state) + '</span></td><td>' + esc(x.current_model || '-') + '</td><td>' + esc(x.last_tps ?? 'N/D') + '</td></tr>').join('') + '</table>';
    const tasksByM = {};
    for (const t of (m.tasks || [])) { (tasksByM[t.mission_id] = tasksByM[t.mission_id] || []).push(t); }
    document.getElementById('jv-missions').innerHTML = '<table><tr><th>ID</th><th>TÃ­tulo</th><th>Estado</th><th>Progresso</th><th>GitHub</th><th>AÃ§Ãµes</th></tr>' +
      (m.missions || []).map(x => {
        const ts = tasksByM[x.mission_id] || [];
        const done = ts.filter(t => t.state === 'completed').length;
        return '<tr><td>' + esc(x.mission_id) + '</td><td>' + esc(x.title) + '</td><td><span class="badge">' + esc(x.state) + '</span></td><td>' + done + '/' + ts.length + '</td><td>' + esc(x.github_last_commit || '-') + '</td><td>' +
          '<button onclick="jarvisAct(\\'' + esc(x.mission_id) + '\\',\\'pause\\')">Pausar</button> ' +
          '<button onclick="jarvisAct(\\'' + esc(x.mission_id) + '\\',\\'resume\\')">Retomar</button> ' +
          '<button onclick="jarvisAct(\\'' + esc(x.mission_id) + '\\',\\'cancel\\')">Cancelar</button></td></tr>';
      }).join('') + '</table>';
  } catch {}
}
async function createJarvisMission() {
  const title = document.getElementById('jv-title').value.trim();
  const objective = document.getElementById('jv-obj').value.trim();
  if (!objective) return;
  await fetch(API_BASE + '/jarvis/missions', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: title || objective.slice(0, 40), objective }) });
  document.getElementById('jv-title').value = '';
  document.getElementById('jv-obj').value = '';
  loadJarvis();
}
async function jarvisAct(id, action) {
  await fetch(API_BASE + '/jarvis/missions/action', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }) });
  loadJarvis();
}
async function provisionJarvisModel() {
  const provider = document.getElementById('jv-prov').value;
  const model = document.getElementById('jv-model').value.trim();
  if (!model) return;
  document.getElementById('jv-prov-res').textContent = 'Baixando...';
  const r = await fetch(API_BASE + '/jarvis/provision', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, model }) }).then(x => x.json());
  document.getElementById('jv-prov-res').textContent = r.ok ? 'OK: ' + model : 'Erro: ' + (r.error || '');
  loadAll();
}
const div = document.getElementById('divider'), left = document.getElementById('left');
div.onmousedown = () => { window.onmousemove = e => { left.style.width = Math.max(220, e.clientX) + 'px'; }; window.onmouseup = () => { window.onmousemove = null; }; };
async function unlockWithPassword() {
  const pw = document.getElementById('auth-pw').value;
  const r = await fetch(API_BASE + '/auth', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
  if (r.ok) { document.getElementById('auth-pw').value = ''; document.getElementById('auth-err').textContent = ''; loadAll(); startSSE(); }
  else { document.getElementById('auth-err').textContent = 'Senha invÃ¡lida'; }
}
function startSSE() {
  try {
    const es = new EventSource(API_BASE + '/events');
    es.addEventListener('queue', () => loadQueue());
    es.addEventListener('chats', () => loadAll());
  } catch {}
}
async function tryAutoAuth() {
  const r0 = await fetch(API_BASE + '/models', { credentials: 'same-origin' });
  if (r0.ok && (r0.headers.get('content-type') || '').includes('application/json')) { loadAll(); startSSE(); return; }
  document.getElementById('auth-bar').style.display = 'flex';
}
tryAutoAuth();
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
  let urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/top') urlPath = '/';
  else if (urlPath.startsWith('/top/')) urlPath = urlPath.slice(4);

  if (urlPath === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(HTML);
  }
  if (urlPath === '/manifest.webmanifest') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json' });
    return res.end(MANIFEST);
  }
  if (urlPath === '/api/auth' && req.method === 'POST') {
    if (isRateLimited(ip)) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Too Many Failed Auth Attempts' }));
    }
    const body = await readBody(req).catch(() => ({}));
    let ok = verifyGatewayPassword(body.password) || verifyOpenClawDeviceToken(body.deviceId, body.deviceToken);
    if (!ok && Array.isArray(body.candidates)) {
      for (const c of body.candidates.slice(0, 10)) {
        if (!c || typeof c.token !== 'string') continue;
        if (verifyGatewayPassword(c.token) || verifyOpenClawDeviceToken(c.deviceId, c.token)) { ok = true; break; }
      }
    }
    if (!ok) {
      recordAuthFail(ip);
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false }));
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': `top_session=${encodeURIComponent(signSession())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000; Secure`
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (!checkAuth(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Unauthorized' }));
  }

  if (urlPath === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write('event: connected\ndata: {}\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }
  if (urlPath === '/api/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(readSanitizedModels()));
  }
  if (urlPath === '/api/telemetry') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(readTelemetry()));
  }
  if (urlPath === '/api/missions' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(readMissions()));
  }
  if (urlPath === '/api/missions/action' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    if (body.action === 'propose' && body.title) {
      const { stdout } = await execFileAsync(NODE_EXE, [MISSION_ENGINE, 'propose', '--title', String(body.title), '--scope', String(body.scope || 'C:\\ai-server\\workspaces\\minipc-ai-server')]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(stdout);
    }
    if (!['approve', 'reject', 'revoke'].includes(body.action) || !body.id) {
      res.writeHead(400); return res.end(JSON.stringify({ error: 'Invalid action' }));
    }
    const { stdout } = await execFileAsync(NODE_EXE, [MISSION_ENGINE, body.action, '--id', String(body.id)]);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(stdout);
  }
  if (urlPath === '/api/chats' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(loadChats()));
  }
  if (urlPath === '/api/chats/new' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const sid = String(body.name || 'top-' + Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    const chats = loadChats();
    if (!chats[sid]) chats[sid] = [];
    saveChats(chats);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, sessionId: sid }));
  }
  if (urlPath === '/api/queue' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(loadQueue()));
  }
  if (urlPath === '/api/queue/enqueue' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const item = {
      id: crypto.randomUUID(),
      sessionId: String(body.sessionId || 'top-left').replace(/[^a-zA-Z0-9_-]/g, ''),
      model: String(body.model || 'freelm/tools'),
      goal: String(body.goal || '').trim(),
      state: 'aguardando',
      createdAt: new Date().toISOString()
    };
    const q = loadQueue();
    q.push(item);
    saveQueue(q);
    broadcastEvent('queue', q);
    processQueue();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, item }));
  }
  if (urlPath === '/api/queue/action' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    let q = loadQueue();
    if (body.action === 'clear') {
      q = q.filter(x => !['concluido', 'falhou', 'cancelado'].includes(x.state));
    } else {
      const item = q.find(x => x.id === body.id);
      if (item) {
        if (body.action === 'pause' && item.state === 'aguardando') item.state = 'pausado';
        if (body.action === 'resume' && item.state === 'pausado') item.state = 'aguardando';
        if (body.action === 'cancel' && ['aguardando', 'pausado'].includes(item.state)) item.state = 'cancelado';
      }
    }
    saveQueue(q);
    broadcastEvent('queue', q);
    processQueue();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }
  if (urlPath === '/api/jarvis/workers' && req.method === 'GET') {
    const r = await fetch('http://127.0.0.1:7756/workers').then(x => x.text());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(r);
  }
  if (urlPath === '/api/jarvis/missions' && req.method === 'GET') {
    const r = await fetch('http://127.0.0.1:7756/missions').then(x => x.text());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(r);
  }
  if (urlPath === '/api/jarvis/missions' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const r = await fetch('http://127.0.0.1:7756/missions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.text());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(r);
  }
  if (urlPath === '/api/jarvis/missions/action' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const r = await fetch(`http://127.0.0.1:7756/missions/${encodeURIComponent(body.id || '')}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: body.action }) }).then(x => x.text());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(r);
  }
  if (urlPath === '/api/jarvis/provision' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const r = await fetch('http://127.0.0.1:7756/provision', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.text());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(r);
  }
  if (urlPath === '/api/chat/stream' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const sid = String(body.sessionId || 'top-left').replace(/[^a-zA-Z0-9_-]/g, '');
    const msg = String(body.message || '').trim();
    if (!msg) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Empty message' })); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    try {
      const upstream = await fetch('http://127.0.0.1:7756/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg })
      });
      const reader = upstream.body.getReader();
      const dec = new TextDecoder();
      let fullReply = '', metaInfo = null;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunkStr = dec.decode(value, { stream: true });
        res.write(chunkStr);
        for (const m of chunkStr.matchAll(/event:\s*done\ndata:\s*(.+)/g)) {
          try { metaInfo = JSON.parse(m[1]); fullReply = metaInfo.reply || ''; } catch {}
        }
      }
      if (fullReply) {
        const chats = loadChats();
        chats[sid] = chats[sid] || [];
        const hdr = metaInfo ? `[Jarvis via ${metaInfo.worker} | ${metaInfo.model}${metaInfo.gen_tps ? ' | ' + metaInfo.gen_tps + ' t/s' : ''}]\n` : '';
        chats[sid].push({ role: 'user', text: msg }, { role: 'bot', text: hdr + fullReply });
        saveChats(chats);
      }
    } catch (e) {
      res.write(`event: error\ndata: ${JSON.stringify({ ok: false, error: e.message })}\n\n`);
    }
    return res.end();
  }
  if (urlPath === '/api/chat' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const sid = String(body.sessionId || 'top-left').replace(/[^a-zA-Z0-9_-]/g, '');
    const msg = String(body.message || '').trim();
    if (!msg) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Empty message' })); }
    if (!body.model || body.model === 'auto') {
      try {
        let reply = '';
        if (msg.startsWith('/mission ') || msg.startsWith('/jarvis ')) {
          const obj = msg.replace(/^\/(mission|jarvis)\s+/, '').trim();
          const jm = await fetch('http://127.0.0.1:7756/missions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: obj.slice(0, 40), objective: obj }) }).then(x => x.json());
          reply = `MissÃ£o Jarvis criada (${jm.mission_id}) com ${jm.tasks_count} subtarefas em paralelo.`;
        } else {
          const jc = await fetch('http://127.0.0.1:7756/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: msg }) }).then(x => x.json());
          if (!jc.ok) throw new Error(jc.error || 'Jarvis chat error');
          reply = `[Jarvis via ${jc.worker} | ${jc.model}${jc.gen_tps ? ' | ' + jc.gen_tps + ' t/s' : ''}]\n${jc.reply}`;
        }
        const chats = loadChats();
        chats[sid] = chats[sid] || [];
        chats[sid].push({ role: 'user', text: msg }, { role: 'bot', text: reply });
        saveChats(chats);
        broadcastEvent('chats', { sessionId: sid });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, reply }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    }
    if (msg.startsWith('/goal ')) {
      const goalText = msg.slice(6).trim();
      const q = loadQueue();
      const item = {
        id: crypto.randomUUID(),
        sessionId: sid,
        model: String(body.model || 'freelm/tools'),
        goal: goalText,
        state: 'aguardando',
        createdAt: new Date().toISOString()
      };
      q.push(item);
      saveQueue(q);
      const chats = loadChats();
      chats[sid] = chats[sid] || [];
      chats[sid].push({ role: 'user', text: msg }, { role: 'bot', text: `Objetivo enfileirado (#${item.id.slice(0, 8)}): ${goalText}` });
      saveChats(chats);
      broadcastEvent('queue', q);
      processQueue();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, reply: `Objetivo enfileirado (#${item.id.slice(0, 8)}): ${goalText}` }));
    }
    try {
      const { reply } = await runAgentTop(sid, body.model, msg);
      const chats = loadChats();
      chats[sid] = chats[sid] || [];
      chats[sid].push({ role: 'user', text: msg }, { role: 'bot', text: reply });
      saveChats(chats);
      broadcastEvent('chats', { sessionId: sid });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, reply }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, HOST, () => {
  console.log(`TOP_COMMAND_CENTER_LISTENING=http://${HOST}:${PORT}`);
  processQueue();
});

