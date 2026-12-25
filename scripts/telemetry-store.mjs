import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const stateDir = 'C:\\ai-server\\state';
if (!fs.existsSync(stateDir)) fs.mkdirSync(stateDir, { recursive: true });
const dbPath = path.join(stateDir, 'telemetry.sqlite');
const db = new DatabaseSync(dbPath);

db.exec(`
CREATE TABLE IF NOT EXISTS inference_events (
  event_id TEXT PRIMARY KEY,
  ts_iso TEXT NOT NULL,
  node TEXT NOT NULL,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  digest TEXT DEFAULT '',
  measurement_type TEXT NOT NULL DEFAULT 'real_usage',
  context_configured INTEGER DEFAULT 0,
  eval_count INTEGER DEFAULT 0,
  eval_duration_ns INTEGER DEFAULT 0,
  gen_tps REAL,
  prompt_eval_count INTEGER DEFAULT 0,
  prompt_eval_duration_ns INTEGER DEFAULT 0,
  pp_tps REAL,
  ttft_ms REAL,
  total_ms REAL,
  load_ms REAL,
  status TEXT NOT NULL DEFAULT 'ok',
  low_confidence INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_telemetry_series ON inference_events(node, provider, model_id, measurement_type, ts_iso);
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

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || 'summary';

if (cmd === 'record') {
  const evalCount = Number(args.eval_count || 0);
  const evalNs = Number(args.eval_duration_ns || 0);
  const promptCount = Number(args.prompt_eval_count || 0);
  const promptNs = Number(args.prompt_eval_duration_ns || 0);
  const status = args.status || 'ok';
  const genTps = (status === 'ok' && evalCount > 0 && evalNs > 0) ? (evalCount * 1e9) / evalNs : null;
  const ppTps = (status === 'ok' && promptCount > 0 && promptNs > 0) ? (promptCount * 1e9) / promptNs : null;
  const lowConf = (evalCount > 0 && evalCount < 16) ? 1 : 0;
  const eventId = args.event_id || crypto.randomUUID();
  const tsIso = args.ts_iso || new Date().toISOString();

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO inference_events
    (event_id, ts_iso, node, provider, model_id, digest, measurement_type, context_configured,
     eval_count, eval_duration_ns, gen_tps, prompt_eval_count, prompt_eval_duration_ns, pp_tps,
     ttft_ms, total_ms, load_ms, status, low_confidence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const res = stmt.run(
    eventId, tsIso, args.node || 'mini-pc', args.provider || 'unknown', args.model_id || 'unknown',
    args.digest || '', args.measurement_type || 'real_usage', Number(args.context_configured || 0),
    evalCount, evalNs, genTps, promptCount, promptNs, ppTps,
    args.ttft_ms !== undefined ? Number(args.ttft_ms) : null,
    args.total_ms !== undefined ? Number(args.total_ms) : null,
    args.load_ms !== undefined ? Number(args.load_ms) : null,
    status, lowConf
  );
  console.log(JSON.stringify({ ok: true, inserted: res.changes, event_id: eventId, gen_tps: genTps, pp_tps: ppTps }));
} else if (cmd === 'harvest-freelm') {
  const logPath = args.log || 'C:\\ai-server\\logs\\freelm.log';
  if (!fs.existsSync(logPath)) {
    console.log(JSON.stringify({ ok: false, error: 'freelm.log not found' }));
    process.exit(1);
  }
  const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO inference_events
    (event_id, ts_iso, node, provider, model_id, measurement_type, total_ms, status)
    VALUES (?, ?, 'mini-pc', ?, ?, 'real_usage', ?, 'ok')
  `);
  let inserted = 0;
  for (const line of lines) {
    const m = line.match(/^\[([^\]]+)\]\s+POST\s+\/v1\/chat\/completions\s+200\s+stream\/([^\s]+)\s+(\d+)ms$/);
    if (m) {
      const [, ts, model, ms] = m;
      const eid = crypto.createHash('sha256').update(`${ts}|freelm|${model}|${ms}`).digest('hex').slice(0, 24);
      const res = stmt.run(eid, ts, 'freelm', model, Number(ms));
      inserted += res.changes;
    }
  }
  console.log(JSON.stringify({ ok: true, harvested: inserted }));
} else if (cmd === 'summary') {
  const groups = db.prepare(`
    SELECT DISTINCT node, provider, model_id, measurement_type FROM inference_events
    ORDER BY node, provider, model_id
  `).all();
  const nowMs = Date.now();
  const out = [];
  for (const g of groups) {
    const rows = db.prepare(`
      SELECT ts_iso, eval_count, eval_duration_ns, gen_tps, ttft_ms, total_ms, status
      FROM inference_events
      WHERE node=? AND provider=? AND model_id=? AND measurement_type=? AND status='ok'
      ORDER BY ts_iso DESC LIMIT 20
    `).all(g.node, g.provider, g.model_id, g.measurement_type);
    if (rows.length === 0) continue;
    const sumEval = rows.reduce((s, r) => s + (r.eval_count || 0), 0);
    const sumNs = rows.reduce((s, r) => s + (r.eval_duration_ns || 0), 0);
    const weightedTps = (sumEval > 0 && sumNs > 0) ? Number(((sumEval * 1e9) / sumNs).toFixed(2)) : null;
    const ttfts = rows.map(r => r.ttft_ms).filter(v => v !== null).sort((a, b) => a - b);
    const medianTtft = ttfts.length ? ttfts[Math.floor(ttfts.length / 2)] : null;
    const p95Ttft = ttfts.length ? ttfts[Math.min(ttfts.length - 1, Math.floor(ttfts.length * 0.95))] : null;
    const latestTs = rows[0].ts_iso;
    const stale = (nowMs - Date.parse(latestTs)) > 7 * 86400 * 1000;
    out.push({
      node: g.node, provider: g.provider, model_id: g.model_id, measurement_type: g.measurement_type,
      samples_n: rows.length, latest_ts: latestTs, stale,
      latest_tps: rows[0].gen_tps !== null ? Number(rows[0].gen_tps.toFixed(2)) : null,
      weighted_avg_tps: weightedTps,
      median_ttft_ms: medianTtft, p95_ttft_ms: p95Ttft
    });
  }
  console.log(JSON.stringify(out, null, 2));
}
