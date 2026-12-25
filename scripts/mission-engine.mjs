import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const stateDir = 'C:\\ai-server\\state';
if (!fs.existsSync(stateDir)) fs.mkdirSync(stateDir, { recursive: true });
const db = new DatabaseSync(path.join(stateDir, 'missions.sqlite'));

db.exec(`
CREATE TABLE IF NOT EXISTS missions (
  mission_id TEXT PRIMARY KEY,
  plan_version INTEGER NOT NULL DEFAULT 1,
  plan_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  scope_json TEXT NOT NULL,
  allowed_models_json TEXT NOT NULL,
  target_host TEXT NOT NULL DEFAULT 'DESKTOP-H99S3IU',
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS approvals (
  approval_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  plan_version INTEGER NOT NULL,
  plan_hash TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS task_queue (
  task_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  description TEXT NOT NULL,
  model_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'ENFILEIRADA',
  result_summary TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mission_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mission_id TEXT NOT NULL,
  ts_iso TEXT NOT NULL,
  event_type TEXT NOT NULL,
  detail TEXT NOT NULL
);
`);

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = (i + 1 < argv.length && !argv[i + 1].startsWith('--')) ? argv[++i] : 'true';
      out[k] = v;
    } else {
      out._.push(a);
    }
  }
  return out;
}

function computeHash(missionId, planVersion, scopeJson, allowedModelsJson, targetHost) {
  return crypto.createHash('sha256')
    .update(`${missionId}|${planVersion}|${scopeJson}|${allowedModelsJson}|${targetHost}`)
    .digest('hex');
}

function logEvent(missionId, eventType, detail) {
  db.prepare('INSERT INTO mission_events (mission_id, ts_iso, event_type, detail) VALUES (?, ?, ?, ?)')
    .run(missionId, new Date().toISOString(), eventType, detail);
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || 'list';
const now = new Date().toISOString();

if (cmd === 'propose') {
  const id = args.id || `m-${Date.now()}`;
  const scope = args.scope || '["C:\\\\ai-server\\\\workspaces\\\\ia-first"]';
  const models = args.models || '["freelm/tools"]';
  const host = args.host || 'DESKTOP-H99S3IU';
  const ver = Number(args.version || 1);
  const hash = computeHash(id, ver, scope, models, host);
  db.prepare(`INSERT OR REPLACE INTO missions (mission_id, plan_version, plan_hash, title, scope_json, allowed_models_json, target_host, state, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'AGUARDANDO_AUTORIZACAO', ?, ?)`)
    .run(id, ver, hash, args.title || id, scope, models, host, now, now);
  logEvent(id, 'PROPOSED', `plan_version=${ver} hash=${hash.slice(0, 12)}`);
  console.log(JSON.stringify({ ok: true, mission_id: id, state: 'AGUARDANDO_AUTORIZACAO', plan_hash: hash }));
} else if (cmd === 'approve') {
  const m = db.prepare('SELECT * FROM missions WHERE mission_id=?').get(args.id);
  if (!m) { console.error('Mission not found'); process.exit(1); }
  const aid = crypto.randomUUID();
  db.prepare('INSERT INTO approvals (approval_id, mission_id, plan_version, plan_hash, approved_by, approved_at, revoked) VALUES (?, ?, ?, ?, ?, ?, 0)')
    .run(aid, m.mission_id, m.plan_version, m.plan_hash, args.by || 'owner', now);
  db.prepare('UPDATE missions SET state=?, updated_at=? WHERE mission_id=?').run('AUTORIZADA', now, m.mission_id);
  logEvent(m.mission_id, 'APPROVED', `by=${args.by || 'owner'} hash=${m.plan_hash.slice(0, 12)}`);
  console.log(JSON.stringify({ ok: true, mission_id: m.mission_id, state: 'AUTORIZADA', approval_id: aid }));
} else if (cmd === 'reject') {
  db.prepare('UPDATE missions SET state=?, updated_at=? WHERE mission_id=?').run('REJEITADA', now, args.id);
  logEvent(args.id, 'REJECTED', args.reason || 'owner_rejected');
  console.log(JSON.stringify({ ok: true, mission_id: args.id, state: 'REJEITADA' }));
} else if (cmd === 'revoke') {
  db.prepare('UPDATE approvals SET revoked=1 WHERE mission_id=?').run(args.id);
  db.prepare('UPDATE missions SET state=?, updated_at=? WHERE mission_id=?').run('CANCELADA', now, args.id);
  logEvent(args.id, 'REVOKED', 'approval_revoked');
  console.log(JSON.stringify({ ok: true, mission_id: args.id, state: 'CANCELADA' }));
} else if (cmd === 'verify-gate') {
  const m = db.prepare('SELECT * FROM missions WHERE mission_id=?').get(args.id);
  if (!m) { console.error('BLOCKED (exit 126): mission not found'); process.exit(126); }
  if (!['AUTORIZADA', 'ENFILEIRADA', 'EXECUTANDO'].includes(m.state)) {
    console.error(`BLOCKED (exit 126): mission state is ${m.state}`);
    process.exit(126);
  }
  const expectedHash = computeHash(m.mission_id, m.plan_version, args.scope || m.scope_json, args.models || m.allowed_models_json, args.host || m.target_host);
  const app = db.prepare('SELECT * FROM approvals WHERE mission_id=? AND plan_version=? AND plan_hash=? AND revoked=0 ORDER BY approved_at DESC LIMIT 1')
    .get(m.mission_id, m.plan_version, expectedHash);
  if (!app) {
    console.error('BLOCKED (exit 126): missing, revoked, or tampered approval hash');
    process.exit(126);
  }
  if (args.model) {
    const allowed = JSON.parse(m.allowed_models_json);
    if (!allowed.includes(args.model)) {
      console.error(`BLOCKED (exit 126): model ${args.model} not in approved list`);
      process.exit(126);
    }
  }
  console.log(JSON.stringify({ ok: true, gate: 'PASS', mission_id: m.mission_id, approval_id: app.approval_id }));
} else if (cmd === 'enqueue') {
  const tid = args.task_id || `t-${Date.now()}`;
  db.prepare('INSERT INTO task_queue (task_id, mission_id, description, model_id, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(tid, args.id, args.desc || 'task', args.model || 'freelm/tools', 'ENFILEIRADA', now, now);
  db.prepare('UPDATE missions SET state=?, updated_at=? WHERE mission_id=?').run('ENFILEIRADA', now, args.id);
  logEvent(args.id, 'TASK_ENQUEUED', tid);
  console.log(JSON.stringify({ ok: true, task_id: tid, state: 'ENFILEIRADA' }));
} else if (cmd === 'complete-task') {
  db.prepare('UPDATE task_queue SET state=?, result_summary=?, updated_at=? WHERE task_id=?').run('CONCLUIDA', args.result || 'OK', now, args.task_id);
  db.prepare('UPDATE missions SET state=?, updated_at=? WHERE mission_id=?').run('EM_VALIDACAO', now, args.id);
  logEvent(args.id, 'TASK_COMPLETED', args.task_id);
  console.log(JSON.stringify({ ok: true, task_id: args.task_id, mission_state: 'EM_VALIDACAO' }));
} else if (cmd === 'supervisor-review') {
  const pass = args.pass === 'true';
  const nextState = pass ? 'CONCLUIDA' : 'BLOQUEADA';
  db.prepare('UPDATE missions SET state=?, updated_at=? WHERE mission_id=?').run(nextState, now, args.id);
  logEvent(args.id, 'SUPERVISOR_REVIEW', `pass=${pass}`);
  console.log(JSON.stringify({ ok: true, mission_id: args.id, state: nextState }));
} else if (cmd === 'list') {
  const rows = db.prepare('SELECT mission_id, plan_version, state, title, updated_at FROM missions ORDER BY updated_at DESC').all();
  console.log(JSON.stringify(rows, null, 2));
}
