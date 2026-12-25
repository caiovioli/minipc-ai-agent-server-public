import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const execFileAsync = promisify(execFile);
const HOST = '127.0.0.1';
const PORT = 7754;
const NODE_EXE = 'C:\\ai-server\\node24\\node.exe';
const OPENCLAW_MJS = 'C:\\ai-server\\openclaw\\node_modules\\openclaw\\openclaw.mjs';
const MISSION_ENGINE = 'C:\\ai-server\\scripts\\mission-engine.mjs';
const TELEMETRY_DB = 'C:\\ai-server\\state\\telemetry.sqlite';
const MISSIONS_DB = 'C:\\ai-server\\state\\missions.sqlite';
const CHATS_FILE = 'C:\\ai-server\\state\\cc-chats.json';
const OPENCLAW_CFG = 'C:\\Users\\<WINDOWS_USER>\\.openclaw\\openclaw.json';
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
const SESSION_SECRET = crypto.createHmac('sha256', GATEWAY_PW || 'fallback').update('cc-session-v1').digest();
function signSession() {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}
function verifySession(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)cc_session=([^;]+)/);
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
const OPENCLAW_SQLITE = 'C:\\Users\\<WINDOWS_USER>\\.openclaw\\state\\openclaw.sqlite';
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
      const nodeLabel = provName === 'freelm' ? 'NUVEM'
        : provName === 'ollama-avell' ? 'AVELL - GPU'
        : provName === 'ollama-2060' ? 'LIAN-LI - RTX 2060' : provName.toUpperCase();
      for (const m of (prov.models || [])) {
        out.push({
          provider: provName, node: nodeLabel, id: m.id, full_id: `${provName}/${m.id}`,
          contextWindow: m.contextWindow || 0, maxTokens: m.maxTokens || 0, reasoning: Boolean(m.reasoning)
        });
      }
    }
    return out;
  } catch { return []; }
}

function readTelemetry() {
  if (!fs.existsSync(TELEMETRY_DB)) return [];
  const db = new DatabaseSync(TELEMETRY_DB, { readOnly: true });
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
      latest_ttft_ms: rows[0].ttft_ms
    });
  }
  db.close();
  return out;
}

function readMissions() {
  if (!fs.existsSync(MISSIONS_DB)) return { missions: [], tasks: [] };
  const db = new DatabaseSync(MISSIONS_DB, { readOnly: true });
  const missions = db.prepare('SELECT mission_id, plan_version, state, title, target_host, updated_at FROM missions ORDER BY updated_at DESC LIMIT 30').all();
  const tasks = db.prepare('SELECT task_id, mission_id, description, model_id, state, result_summary, updated_at FROM task_queue ORDER BY updated_at DESC LIMIT 30').all();
  db.close();
  return { missions, tasks };
}

function loadChats() {
  if (!fs.existsSync(CHATS_FILE)) return { 'cc-left': [], 'cc-right': [] };
  try { return JSON.parse(fs.readFileSync(CHATS_FILE, 'utf8')); } catch { return { 'cc-left': [], 'cc-right': [] }; }
}
function saveChats(chats) {
  fs.writeFileSync(CHATS_FILE, JSON.stringify(chats, null, 2), 'utf8');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1e6) reject(new Error('Body too large')); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

const MANIFEST = JSON.stringify({
  name: 'IA-FIRST Command Center',
  short_name: 'IA-FIRST',
  start_url: '/cc/',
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
<title>IA-FIRST Command Center</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700&display=swap" rel="stylesheet"/>
<style>
:root{--bg:#0f172a;--card:#1e293b;--fg:#f8fafc;--muted:#94a3b8;--accent:#38bdf8;--border:#334155;}
.light{--bg:#f8fafc;--card:#ffffff;--fg:#0f172a;--muted:#64748b;--accent:#0284c7;--border:#cbd5e1;}
*{box-sizing:border-box;font-family:'Manrope',system-ui,sans-serif;}
body{margin:0;background:var(--bg);color:var(--fg);display:flex;flex-direction:column;height:100vh;}
header{display:flex;justify-content:space-between;align-items:center;padding:8px 14px;border-bottom:1px solid var(--border);background:var(--card);gap:8px;flex-wrap:wrap;}
.tabs{display:flex;gap:6px;}
.tab.active{background:var(--accent);color:#0f172a;font-weight:700;}
.view{display:none;flex:1;overflow:hidden;}
.view.active{display:flex;}
.split{display:flex;flex:1;overflow:hidden;}
.pane{padding:10px;overflow:auto;min-width:240px;display:flex;flex-direction:column;gap:8px;}
#left{width:50%;} #right{flex:1;}
#divider{width:6px;cursor:col-resize;background:var(--border);}
.chat-box{flex:1;overflow:auto;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;}
.msg{padding:8px 10px;border-radius:8px;max-width:92%;white-space:pre-wrap;font-size:13px;}
.msg.user{align-self:flex-end;background:var(--accent);color:#0f172a;}
.msg.bot{align-self:flex-start;background:var(--card);border:1px solid var(--border);}
.row{display:flex;gap:6px;}
.row input{flex:1;}
.card{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;width:100%;overflow:auto;}
table{width:100%;border-collapse:collapse;font-size:13px;}
th,td{padding:6px 8px;border-bottom:1px solid var(--border);text-align:left;}
button,select,input{background:var(--bg);color:var(--fg);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px;cursor:pointer;}
@media(max-width:860px){.split{flex-direction:column;}#left{width:100%;height:50%;}#divider{width:100%;height:6px;cursor:row-resize;}}
</style>
</head>
<body>
<header>
  <strong>IA-FIRST Command Center</strong>
  <div class="tabs">
    <button class="tab active" onclick="showTab('chats',this)">Chats 50/50</button>
    <button class="tab" onclick="showTab('missions',this)">Missões</button>
    <button class="tab" onclick="showTab('models',this)">Modelos & Benchmarks</button>
  </div>
  <div>
    <button onclick="document.body.classList.toggle('light')">Tema</button>
    <button onclick="loadAll()">Atualizar</button>
  </div>
</header>
<div id="auth-bar" style="display:none;align-items:center;gap:8px;padding:10px 14px;background:#1e293b;border-bottom:1px solid var(--border)">
  <span>Sessão não autenticada (<a href="/" style="color:var(--accent)">Entrar no OpenClaw</a> ou digite a senha):</span>
  <input id="auth-pw" type="password" placeholder="Senha do OpenClaw" onkeydown="if(event.key==='Enter')unlockWithPassword()" />
  <button onclick="unlockWithPassword()">Desbloquear</button>
  <span id="auth-err" style="color:#f87171"></span>
</div>
<div id="v-chats" class="view active">
  <div class="split">
    <div id="left" class="pane">
      <div class="row"><select id="m-left"></select></div>
      <div id="c-left" class="chat-box"></div>
      <div class="row"><input id="i-left" placeholder="Mensagem (Sessão A)..." onkeydown="if(event.key==='Enter')sendChat('cc-left','m-left','i-left','c-left')"/><button onclick="sendChat('cc-left','m-left','i-left','c-left')">Enviar</button></div>
    </div>
    <div id="divider"></div>
    <div id="right" class="pane">
      <div class="row"><select id="m-right"></select></div>
      <div id="c-right" class="chat-box"></div>
      <div class="row"><input id="i-right" placeholder="Mensagem (Sessão B)..." onkeydown="if(event.key==='Enter')sendChat('cc-right','m-right','i-right','c-right')"/><button onclick="sendChat('cc-right','m-right','i-right','c-right')">Enviar</button></div>
    </div>
  </div>
</div>
<div id="v-missions" class="view" style="padding:14px;overflow:auto;flex-direction:column;">
  <div class="card"><h3>Missões & Governança</h3><div id="missions"></div></div>
</div>
<div id="v-models" class="view" style="padding:14px;overflow:auto;flex-direction:column;">
  <div class="card">
    <h3>Modelos & Benchmarks</h3>
    <input id="filter" placeholder="Filtrar nó/modelo..." oninput="renderModels()"/>
    <div id="chart" style="margin:10px 0;"></div>
    <div id="models"></div>
  </div>
</div>
<script>
const API_BASE=location.pathname.startsWith('/cc')?'/cc/api':'/api';
let state={models:[],telemetry:[],missions:[],chats:{}};
function showTab(id,btn){
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
  document.getElementById('v-'+id).classList.add('active');btn.classList.add('active');
}
function renderInlineChart(text){
  const m=text.match(/\`\`\`ia-chart\\n([\\s\\S]*?)\\n\`\`\`/);
  if(!m)return null;
  try{
    const d=JSON.parse(m[1]);
    if(d.type==='bar'&&Array.isArray(d.items)){
      const max=Math.max(1,...d.items.map(x=>Number(x.value)||0));
      return '<div style="margin-top:6px;"><strong>'+ (d.title||'') +'</strong><svg width="100%" height="'+(d.items.length*24+8)+'">'+
        d.items.map((x,i)=>'<text x="0" y="'+(i*24+15)+'" fill="currentColor" font-size="11">'+x.label+' ('+x.value+')</text><rect x="140" y="'+(i*24+4)+'" width="'+Math.round(((Number(x.value)||0)/max)*180)+'" height="13" fill="var(--accent)" rx="3"/>').join('')+'</svg></div>';
    }
  }catch{}
  return null;
}
function renderChat(boxId,arr){
  const box=document.getElementById(boxId);
  box.innerHTML=(arr||[]).map(m=>{
    const chart=m.role==='bot'?renderInlineChart(m.text):null;
    return '<div class="msg '+m.role+'">'+m.text.replace(/</g,'&lt;')+(chart||'')+'</div>';
  }).join('');
  box.scrollTop=box.scrollHeight;
}
async function sendChat(sid,selId,inpId,boxId){
  const inp=document.getElementById(inpId),txt=inp.value.trim();if(!txt)return;
  const model=document.getElementById(selId).value;inp.value='';
  state.chats[sid]=state.chats[sid]||[];state.chats[sid].push({role:'user',text:txt});
  renderChat(boxId,state.chats[sid]);
  const r=await fetch(API_BASE+'/chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:sid,model,message:txt})}).then(x=>x.json());
  state.chats[sid].push({role:'bot',text:r.reply||r.error||'Sem resposta'});
  renderChat(boxId,state.chats[sid]);
}
async function missionAct(id,action){
  await fetch(API_BASE+'/missions/action',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action})});
  loadAll();
}
async function loadAll(){
  const r0=await fetch(API_BASE+'/models',{credentials:'same-origin'});
  if(r0.status===401){document.getElementById('auth-bar').style.display='flex';return;}
  document.getElementById('auth-bar').style.display='none';
  const [m,t,ms,ch]=await Promise.all([r0.json(),fetch(API_BASE+'/telemetry',{credentials:'same-origin'}).then(r=>r.json()),fetch(API_BASE+'/missions',{credentials:'same-origin'}).then(r=>r.json()),fetch(API_BASE+'/chats',{credentials:'same-origin'}).then(r=>r.json())]);
  state={models:m,telemetry:t,missions:ms.missions||[],chats:ch};
  const opts=m.map(x=>'<option value="'+x.full_id+'">['+x.node+'] '+x.id+'</option>').join('');
  if(!document.getElementById('m-left').innerHTML){document.getElementById('m-left').innerHTML=opts;document.getElementById('m-right').innerHTML=opts;}
  renderChat('c-left',ch['cc-left']);renderChat('c-right',ch['cc-right']);
  renderMissions();renderModels();
}
function renderMissions(){
  document.getElementById('missions').innerHTML='<table><tr><th>ID</th><th>Estado</th><th>Título</th><th>Ações</th></tr>'+
    state.missions.map(x=>'<tr><td>'+x.mission_id+'</td><td>'+x.state+'</td><td>'+x.title+'</td><td><button onclick="missionAct(\\''+x.mission_id+'\\',\\'approve\\')">Aprovar</button> <button onclick="missionAct(\\''+x.mission_id+'\\',\\'reject\\')">Rejeitar</button></td></tr>').join('')+'</table>';
}
function renderModels(){
  const q=(document.getElementById('filter').value||'').toLowerCase();
  const rows=state.models.filter(m=>m.full_id.toLowerCase().includes(q)||m.node.toLowerCase().includes(q));
  const telMap=Object.fromEntries(state.telemetry.map(t=>[t.provider+'/'+t.model_id,t]));
  const bench=state.telemetry.filter(t=>t.latest_tps);
  const maxTps=Math.max(1,...bench.map(b=>b.latest_tps));
  document.getElementById('chart').innerHTML='<svg width="100%" height="'+(bench.length*26+10)+'">'+
    bench.map((b,i)=>'<text x="0" y="'+(i*26+16)+'" fill="currentColor" font-size="11">'+b.model_id+' ('+b.latest_tps+' t/s)</text>'+
    '<rect x="170" y="'+(i*26+5)+'" width="'+Math.round((b.latest_tps/maxTps)*220)+'" height="14" fill="var(--accent)" rx="3"/>').join('')+'</svg>';
  document.getElementById('models').innerHTML='<table><tr><th>Nó</th><th>Modelo</th><th>Ctx</th><th>Últ. T/s</th><th>Média T/s</th></tr>'+
    rows.map(m=>{const t=telMap[m.full_id]||{};return '<tr><td>'+m.node+'</td><td>'+m.id+'</td><td>'+m.contextWindow+'</td><td>'+(t.latest_tps??'N/D')+'</td><td>'+(t.weighted_avg_tps??'N/D')+'</td></tr>';}).join('')+'</table>';
}
const div=document.getElementById('divider'),left=document.getElementById('left');
div.onmousedown=()=>{window.onmousemove=e=>{left.style.width=Math.max(220,e.clientX)+'px';};window.onmouseup=()=>{window.onmousemove=null;};};
async function unlockWithPassword(){
  const pw=document.getElementById('auth-pw').value;
  const r=await fetch(API_BASE+'/auth',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw})});
  if(r.ok){document.getElementById('auth-pw').value='';document.getElementById('auth-err').textContent='';loadAll();}
  else{document.getElementById('auth-err').textContent='Senha inválida';}
}
async function tryAutoAuth(){
  const r0=await fetch(API_BASE+'/models',{credentials:'same-origin'});
  if(r0.ok&&(r0.headers.get('content-type')||'').includes('application/json')){loadAll();return;}
  const candidates=[];
  for(const store of [localStorage,sessionStorage]){
    try{
      for(let i=0;i<store.length;i++){
        const k=store.key(i);
        if(!k||!k.toLowerCase().includes('openclaw'))continue;
        const raw=store.getItem(k);
        if(!raw)continue;
        try{
          const j=JSON.parse(raw);
          const did=(typeof j?.deviceId==='string')?j.deviceId:'';
          if(j?.tokens&&typeof j.tokens==='object'){
            for(const roleObj of Object.values(j.tokens)){
              if(roleObj&&typeof roleObj.token==='string'&&roleObj.token.length>=6){
                candidates.push({deviceId:did,token:roleObj.token});
              }
            }
          }
          for(const tk of [j?.token,j?.password,j?.deviceToken,j?.authToken]){
            if(typeof tk==='string'&&tk.length>=6)candidates.push({deviceId:did,token:tk});
          }
        }catch{
          if(raw.length>=6)candidates.push({deviceId:'',token:raw});
        }
      }
    }catch{}
  }
  if(candidates.length>0){
    const r=await fetch(API_BASE+'/auth',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidates:candidates.slice(0,10)})});
    if(r.ok){loadAll();return;}
  }
  document.getElementById('auth-bar').style.display='flex';
}
tryAutoAuth();
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
  let urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/cc') urlPath = '/';
  else if (urlPath.startsWith('/cc/')) urlPath = urlPath.slice(3);

  if (urlPath === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(HTML);
  }
  if (urlPath === '/manifest.webmanifest') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json' });
    return res.end(JSON.stringify({ name: 'IA-FIRST Command Center', short_name: 'IA-FIRST', start_url: '/cc/', display: 'standalone', background_color: '#0b1020', theme_color: '#38bdf8' }));
  }
  if (urlPath === '/api/auth' && req.method === 'POST') {
    if (isRateLimited(ip)) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Too Many Failed Auth Attempts' }));
    }
    const body = await new Promise((resolve) => {
      let d = ''; req.on('data', (c) => d += c); req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
    });
    let ok = verifyGatewayPassword(body.password) || verifyOpenClawDeviceToken(body.deviceId, body.deviceToken);
    if (!ok && Array.isArray(body.candidates)) {
      for (const c of body.candidates.slice(0, 10)) {
        if (!c || typeof c.token !== 'string') continue;
        if (verifyGatewayPassword(c.token) || verifyOpenClawDeviceToken(c.deviceId, c.token)) {
          ok = true;
          break;
        }
      }
    }
    if (!ok) {
      recordAuthFail(ip);
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false }));
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': `cc_session=${encodeURIComponent(signSession())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000; Secure`
    });
    return res.end(JSON.stringify({ ok: true }));
  }
  if (urlPath === '/dl' && req.method === 'GET') {
    const q = new URL(req.url || '/', 'http://127.0.0.1').searchParams;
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
    const expectedSig = crypto.createHmac('sha256', GATEWAY_PW).update(`${rootKey}:${rel}`).digest('hex').slice(0, 24);
    const sigOk = sig && sig.length === expectedSig.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
    if (!sigOk && !checkAuth(req)) {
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
  if (!checkAuth(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Unauthorized' }));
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
    const body = await readBody(req);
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
  if (urlPath === '/api/chat' && req.method === 'POST') {
    const body = await readBody(req);
    const sid = String(body.sessionId || 'cc-left').replace(/[^a-zA-Z0-9_-]/g, '');
    const msg = String(body.message || '').trim();
    if (!msg) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Empty message' })); }
    const env = { ...process.env, NODE_EXTRA_CA_CERTS: CA_PEM, OPENCLAW_GATEWAY_PASSWORD: GATEWAY_PW };
    try {
      if (body.model) {
        await execFileAsync(NODE_EXE, [OPENCLAW_MJS, 'gateway', 'call', 'sessions.patch', '--params', JSON.stringify({ key: `agent:main:${sid}`, model: String(body.model) })], { env, timeout: 15000 });
      }
      const { stdout } = await execFileAsync(NODE_EXE, [OPENCLAW_MJS, 'agent', '--agent', 'main', '--session-id', sid, '--message', msg], { env, timeout: 90000 });
      const reply = stdout.trim();
      const chats = loadChats();
      chats[sid] = chats[sid] || [];
      chats[sid].push({ role: 'user', text: msg }, { role: 'bot', text: reply });
      saveChats(chats);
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
  console.log(`COMMAND_CENTER_V2_LISTENING=http://${HOST}:${PORT}`);
});

