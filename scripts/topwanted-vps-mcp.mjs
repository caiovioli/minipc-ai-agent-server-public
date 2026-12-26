import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const VPS_HOST = 'Administrador@179.0.177.146';
const SSH_KEY = path.join(process.env.USERPROFILE || 'C:\\Users\\Violi ctg 1', '.ssh', 'topwanted_vps');
const RESOURCES_ROOT = 'C:\\FiveM\\qbox-full\\txData\\server-data\\resources';
const NODE_EXE = 'C:\\ai-server\\node24\\node.exe';
const PREEDIT_BACKUP = 'C:\\ai-server\\scripts\\preedit-backup.mjs';
const RCON_SCRIPT = 'C:\\ai-server\\scripts\\topwanted-rcon.mjs';
const REVERT_LATEST = 'C:\\ai-server\\workspaces\\ia-first\\projects\\jarvis-preedit-backups\\reverts\\revert-latest.ps1';

const isForbiddenPath = (p) => /(?:rcon\.cfg|\.env|\.key|\.pem|\.pub|secrets|password|token|id_ed25519)/i.test(String(p || ''));
const redact = (s) => String(s || '')
  .replace(/(rcon_password\s+)("?)([^"\r\n\s]{4,})\2/gi, '$1$2***REDACTED***$2')
  .replace(/(ghp_|gho_|gsk_|nvapi-|cfut_|AIza|sk-)[A-Za-z0-9_\-]{8,}/g, '$1***REDACTED***');

function runSshPs(psCmd, timeout = 15000) {
  const encoded = Buffer.from(`$ProgressPreference='SilentlyContinue'; ${psCmd}`, 'utf16le').toString('base64');
  return execFileSync('ssh', [
    '-i', SSH_KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
    VPS_HOST, 'powershell.exe', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded
  ], { encoding: 'utf8', timeout });
}

const TOOLS = [
  {
    name: 'vps_find_resource',
    description: 'Localiza pastas de resources na VPS do TopWanted (C:\\FiveM\\qbox-full\\txData\\server-data\\resources).',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Nome parcial do resource (ex: airdrop, forger)' } },
      required: ['query']
    }
  },
  {
    name: 'vps_list_files',
    description: 'Lista todos os arquivos (incluindo stream/) dentro de um resource na VPS.',
    inputSchema: {
      type: 'object',
      properties: { resource_path: { type: 'string', description: 'Caminho completo da pasta do resource na VPS' } },
      required: ['resource_path']
    }
  },
  {
    name: 'vps_read_file',
    description: 'Lê um arquivo de código/config (não-secreto) diretamente da VPS.',
    inputSchema: {
      type: 'object',
      properties: {
        vps_path: { type: 'string', description: 'Caminho completo do arquivo na VPS' },
        max_lines: { type: 'number', description: 'Máximo de linhas (padrão 250)' }
      },
      required: ['vps_path']
    }
  },
  {
    name: 'vps_pull_to_cache',
    description: 'Baixa scripts (.lua/.json/.js/fxmanifest.lua) de um resource da VPS para C:\\ai-server\\workspaces\\ia-first\\.jarvis-cache\\<cache_subdir> e salva inventário de stream/.',
    inputSchema: {
      type: 'object',
      properties: {
        vps_dir: { type: 'string', description: 'Pasta do resource na VPS' },
        cache_subdir: { type: 'string', description: 'Subpasta em .jarvis-cache (ex: forger-airdrop)' }
      },
      required: ['vps_dir', 'cache_subdir']
    }
  },
  {
    name: 'vps_edit_safe',
    description: 'Edita um arquivo na VPS com BACKUP DUPLO + SCRIPT DE REVERSAO obrigatorios (roda preedit-backup.mjs antes de aplicar).',
    inputSchema: {
      type: 'object',
      properties: {
        vps_path: { type: 'string', description: 'Caminho completo do arquivo na VPS' },
        target: { type: 'string', description: 'Trecho exato atual a substituir' },
        replacement: { type: 'string', description: 'Novo conteúdo substituto' }
      },
      required: ['vps_path', 'target', 'replacement']
    }
  },
  {
    name: 'vps_rcon',
    description: 'Executa um comando RCON no servidor FiveM do TopWanted (ex: "ensure forger-airdrop", "refresh", "status") sem expor senha.',
    inputSchema: {
      type: 'object',
      properties: { command: { type: 'string', description: 'Comando RCON FiveM' } },
      required: ['command']
    }
  },
  {
    name: 'vps_revert_latest',
    description: 'Reverte imediatamente a última alteração feita via preedit-backup usando reverts/revert-latest.ps1.',
    inputSchema: { type: 'object', properties: {} }
  }
];

function handleToolCall(name, args = {}) {
  if (name === 'vps_find_resource') {
    const q = String(args.query || '*').replace(/[^a-zA-Z0-9_.*-]/g, '');
    const out = runSshPs(`Get-ChildItem '${RESOURCES_ROOT}' -Directory -Recurse -Depth 2 -Filter '*${q}*' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName`);
    return out.trim() || '(nenhum resource encontrado)';
  }
  if (name === 'vps_list_files') {
    const dir = String(args.resource_path || '').trim();
    if (!dir || isForbiddenPath(dir)) throw new Error('Caminho inválido ou protegido');
    const out = runSshPs(`Get-ChildItem '${dir.replace(/'/g, "''")}' -Recurse -File -ErrorAction SilentlyContinue | Select-Object FullName, Length | Format-Table -AutoSize | Out-String`);
    return out.trim() || '(pasta vazia)';
  }
  if (name === 'vps_read_file') {
    const fp = String(args.vps_path || '').trim();
    const maxL = Math.min(400, Math.max(20, Number(args.max_lines || 250)));
    if (!fp || isForbiddenPath(fp)) throw new Error('Leitura bloqueada para arquivo sensível');
    const out = runSshPs(`Get-Content -LiteralPath '${fp.replace(/'/g, "''")}' -TotalCount ${maxL} -Encoding utf8`);
    return redact(out);
  }
  if (name === 'vps_pull_to_cache') {
    const vpsDir = String(args.vps_dir || '').trim();
    const sub = String(args.cache_subdir || 'vps-resource').replace(/[^a-zA-Z0-9_.-]/g, '-');
    if (!vpsDir || isForbiddenPath(vpsDir)) throw new Error('Pasta inválida ou protegida');
    const localDir = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-cache', sub);
    fs.mkdirSync(localDir, { recursive: true });
    const filesRaw = runSshPs(`Get-ChildItem '${vpsDir.replace(/'/g, "''")}' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName`);
    const allFiles = filesRaw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    fs.writeFileSync(path.join(localDir, '_inventory.txt'), allFiles.join('\n') + '\n', 'utf8');
    const copied = [];
    for (const f of allFiles) {
      if (isForbiddenPath(f) || !/\.(?:lua|json|js|ts|md|txt|html|css)$/i.test(f)) continue;
      const rel = f.toLowerCase().startsWith(vpsDir.toLowerCase()) ? f.slice(vpsDir.length).replace(/^[\\/]+/, '') : path.basename(f);
      const dst = path.join(localDir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      execFileSync('scp', ['-i', SSH_KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', `${VPS_HOST}:${f}`, dst], { timeout: 15000 });
      copied.push(dst);
      if (copied.length >= 20) break;
    }
    return `Baixados ${copied.length} arquivo(s) para ${localDir}:\n${copied.join('\n')}\nInventário: ${path.join(localDir, '_inventory.txt')}`;
  }
  if (name === 'vps_edit_safe') {
    const fp = String(args.vps_path || '').trim();
    const target = String(args.target ?? '');
    const replacement = String(args.replacement ?? '');
    if (!fp || isForbiddenPath(fp)) throw new Error('Edição bloqueada para arquivo sensível');
    if (!target) throw new Error('target vazio');
    // 1) Backup duplo + script de reversao obrigatorios
    const bakOut = execFileSync(NODE_EXE, [PREEDIT_BACKUP, 'vps', fp], { encoding: 'utf8', timeout: 25000 });
    // 2) Baixa copia de trabalho, edita e envia
    const tmpDir = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-tmp';
    fs.mkdirSync(tmpDir, { recursive: true });
    const tmpFile = path.join(tmpDir, `mcp-edit-${Date.now()}-${path.basename(fp)}`);
    execFileSync('scp', ['-i', SSH_KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', `${VPS_HOST}:${fp}`, tmpFile], { timeout: 15000 });
    const content = fs.readFileSync(tmpFile, 'utf8');
    if (!content.includes(target)) throw new Error('Target não encontrado exatamente no arquivo da VPS');
    const updated = content.replace(target, replacement);
    fs.writeFileSync(tmpFile, updated, 'utf8');
    execFileSync('scp', ['-i', SSH_KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', tmpFile, `${VPS_HOST}:${fp}`], { timeout: 15000 });
    try { fs.unlinkSync(tmpFile); } catch {}
    return `EDIT_VPS_OK: ${fp}\n${bakOut.trim()}`;
  }
  if (name === 'vps_rcon') {
    const cmd = String(args.command || '').trim();
    if (!cmd) throw new Error('Comando RCON vazio');
    const out = execFileSync(NODE_EXE, [RCON_SCRIPT, cmd], { encoding: 'utf8', timeout: 15000 });
    return out.trim() || `RCON_SENT_OK: ${cmd}`;
  }
  if (name === 'vps_revert_latest') {
    if (!fs.existsSync(REVERT_LATEST)) throw new Error(`Script de reversão não encontrado: ${REVERT_LATEST}`);
    const out = execFileSync('pwsh', ['-NoProfile', '-File', REVERT_LATEST], { encoding: 'utf8', timeout: 20000 });
    return out.trim() || 'REVERT_OK';
  }
  throw new Error(`Ferramenta desconhecida: ${name}`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');

rl.on('line', (line) => {
  const s = line.trim();
  if (!s) return;
  let req;
  try { req = JSON.parse(s); } catch { return; }
  const { id, method, params } = req;
  if (method === 'notifications/initialized' || id === undefined) return;
  try {
    if (method === 'initialize') {
      return send({
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'topwanted-vps', version: '1.0.0' }
        }
      });
    }
    if (method === 'tools/list') {
      return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    }
    if (method === 'tools/call') {
      const text = handleToolCall(params?.name, params?.arguments || {});
      return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(text) }] } });
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: `ERROR: ${err?.message || err}` }] } });
  }
});
