import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const mode = (process.argv[2] || '').toLowerCase(); // 'local' | 'vps'
const targetPath = (process.argv[3] || '').trim();
if (!['local', 'vps'].includes(mode) || !targetPath) {
  console.error('Uso: node preedit-backup.mjs <local|vps> "<caminho_arquivo>"');
  process.exit(1);
}

const BACKUP_REPO = 'C:\\ai-server\\workspaces\\ia-first\\projects\\jarvis-preedit-backups';
const GIT_EXE = 'C:\\Program Files\\Git\\cmd\\git.exe';
const SSH_KEY = path.join(process.env.USERPROFILE || 'C:\\Users\\Violi ctg 1', '.ssh', 'topwanted_vps');
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const baseName = path.basename(targetPath.replace(/\\/g, '/'));

const isSensitiveName = /\.(?:env|key|pem|pub|pfx|p12)$/i.test(baseName) ||
  /secrets|rcon|password|token|credential|id_ed25519|id_rsa|topwanted_vps|topwanted_lab/i.test(targetPath);

const hasSensitiveContent = (buf) => {
  const txt = buf.toString('utf8');
  return /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|rcon_password\s+\S+|(?:ghp_|gho_|ghu_|ghs_|github_pat_|gsk_|nvapi-|cfut_|AIza|sk-)[A-Za-z0-9_\-]{8,}|\b(?:PASSWORD|TOKEN|API_KEY|SECRET|PASS|SENHA)\s*[=:]\s*[^\s"'`]{6,}/i.test(txt);
};

let fileBuf = null;
if (mode === 'local') {
  if (!fs.existsSync(targetPath)) {
    console.log(`NEW_FILE_NO_BACKUP_NEEDED: ${targetPath}`);
    process.exit(0);
  }
  fileBuf = fs.readFileSync(targetPath);
  const localBak = `${targetPath}.${ts}.bak`;
  fs.writeFileSync(localBak, fileBuf);
  console.log(`LOCAL_BACKUP_OK: ${localBak}`);
} else {
  // vps mode: pull file via ssh/scp to local .jarvis-backups first
  const vpsLocalDir = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-backups\\vps', ts);
  fs.mkdirSync(vpsLocalDir, { recursive: true });
  const localCopy = path.join(vpsLocalDir, baseName);
  // Also create .bak directly on VPS
  execFileSync('ssh', [
    '-i', SSH_KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
    'Administrador@179.0.177.146',
    `powershell.exe -NoProfile -Command "if (Test-Path '${targetPath.replace(/'/g, "''")}') { Copy-Item '${targetPath.replace(/'/g, "''")}' '${targetPath.replace(/'/g, "''")}.${ts}.bak' -Force }"`
  ], { stdio: 'inherit', timeout: 15000 });
  execFileSync('scp', [
    '-i', SSH_KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
    `Administrador@179.0.177.146:${targetPath}`, localCopy
  ], { stdio: 'inherit', timeout: 15000 });
  fileBuf = fs.readFileSync(localCopy);
  console.log(`VPS_AND_LOCAL_BACKUP_OK: ${localCopy}`);
}

if (isSensitiveName || hasSensitiveContent(fileBuf)) {
  console.log('GITHUB_BACKUP_SKIPPED: credenciais detectadas (backup mantido apenas localmente por seguranca).');
  process.exit(0);
}

// Double backup: copy into dedicated private GitHub repo jarvis-preedit-backups and push
const destDir = path.join(BACKUP_REPO, mode, ts.slice(0, 10));
fs.mkdirSync(destDir, { recursive: true });
const repoFile = path.join(destDir, `${ts}-${baseName}`);
fs.writeFileSync(repoFile, fileBuf);
execFileSync(GIT_EXE, ['-C', BACKUP_REPO, 'add', '-A'], { timeout: 10000 });
execFileSync(GIT_EXE, ['-C', BACKUP_REPO, 'commit', '-m', `backup(${mode}): ${baseName} @ ${ts}`], { timeout: 10000 });
execFileSync(GIT_EXE, ['-C', BACKUP_REPO, 'push', 'origin', 'HEAD'], { timeout: 25000 });
console.log(`GITHUB_BACKUP_OK: caiovioli/jarvis-preedit-backups -> ${path.relative(BACKUP_REPO, repoFile)}`);
