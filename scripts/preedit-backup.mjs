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
const LOCAL_REVERTS_DIR = 'C:\\ai-server\\workspaces\\ia-first\\.jarvis-backups\\reverts';
const GIT_EXE = 'C:\\Program Files\\Git\\cmd\\git.exe';
const SSH_KEY = path.join(process.env.USERPROFILE || 'C:\\Users\\Violi ctg 1', '.ssh', 'topwanted_vps');
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const baseName = path.basename(targetPath.replace(/\\/g, '/'));
const safeBase = baseName.replace(/[^A-Za-z0-9_.-]/g, '_');

const isSensitiveName = /\.(?:env|key|pem|pub|pfx|p12)$/i.test(baseName) ||
  /secrets|rcon|password|token|credential|id_ed25519|id_rsa|topwanted_vps|topwanted_lab/i.test(targetPath);

const hasSensitiveContent = (buf) => {
  const txt = buf.toString('utf8');
  return /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|rcon_password\s+\S+|(?:ghp_|gho_|ghu_|ghs_|github_pat_|gsk_|nvapi-|cfut_|AIza|sk-)[A-Za-z0-9_\-]{8,}|\b(?:PASSWORD|TOKEN|API_KEY|SECRET|PASS|SENHA)\s*[=:]\s*[^\s"'`]{6,}/i.test(txt);
};

let fileBuf = null;
let backupSourcePath = '';
if (mode === 'local') {
  if (!fs.existsSync(targetPath)) {
    console.log(`NEW_FILE_NO_BACKUP_NEEDED: ${targetPath}`);
    process.exit(0);
  }
  fileBuf = fs.readFileSync(targetPath);
  const localBak = `${targetPath}.${ts}.bak`;
  fs.writeFileSync(localBak, fileBuf);
  backupSourcePath = localBak;
  console.log(`LOCAL_BACKUP_OK: ${localBak}`);
} else {
  const vpsLocalDir = path.join('C:\\ai-server\\workspaces\\ia-first\\.jarvis-backups\\vps', ts);
  fs.mkdirSync(vpsLocalDir, { recursive: true });
  const localCopy = path.join(vpsLocalDir, baseName);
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
  backupSourcePath = localCopy;
  console.log(`VPS_AND_LOCAL_BACKUP_OK: ${localCopy}`);
}

const buildRevertScript = (srcFile) => {
  if (mode === 'local') {
    return [
      `$ErrorActionPreference = 'Stop'`,
      `Copy-Item -LiteralPath '${srcFile.replace(/'/g, "''")}' -Destination '${targetPath.replace(/'/g, "''")}' -Force`,
      `Write-Output "REVERT_LOCAL_OK: ${targetPath.replace(/"/g, '\\"')}"`
    ].join('\r\n') + '\r\n';
  }
  const vpsDest = `Administrador@179.0.177.146:${targetPath}`.replace(/'/g, "''");
  return [
    `$ErrorActionPreference = 'Stop'`,
    `$k = Join-Path $env:USERPROFILE '.ssh\\topwanted_vps'`,
    `scp -i $k -o BatchMode=yes -o ConnectTimeout=8 '${srcFile.replace(/'/g, "''")}' '${vpsDest}'`,
    `Write-Output "REVERT_VPS_OK: ${targetPath.replace(/"/g, '\\"')}"`
  ].join('\r\n') + '\r\n';
};

const sensitive = isSensitiveName || hasSensitiveContent(fileBuf);
if (sensitive) {
  fs.mkdirSync(LOCAL_REVERTS_DIR, { recursive: true });
  const localRev = path.join(LOCAL_REVERTS_DIR, `revert-${ts}-${safeBase}.ps1`);
  const localLatest = path.join(LOCAL_REVERTS_DIR, 'revert-latest.ps1');
  const scriptTxt = buildRevertScript(backupSourcePath);
  fs.writeFileSync(localRev, scriptTxt, 'utf8');
  fs.writeFileSync(localLatest, scriptTxt, 'utf8');
  console.log(`REVERT_LOCAL_READY: ${localRev}`);
  console.log('GITHUB_BACKUP_SKIPPED: credenciais detectadas (backup e reversao mantidos somente localmente por seguranca).');
  process.exit(0);
}

// Double backup + easy rollback script inside dedicated private repo caiovioli/jarvis-preedit-backups
const destDir = path.join(BACKUP_REPO, mode, ts.slice(0, 10));
const revertsDir = path.join(BACKUP_REPO, 'reverts');
fs.mkdirSync(destDir, { recursive: true });
fs.mkdirSync(revertsDir, { recursive: true });
const repoFile = path.join(destDir, `${ts}-${baseName}`);
fs.writeFileSync(repoFile, fileBuf);
const revertScript = buildRevertScript(repoFile);
const revFile = path.join(revertsDir, `revert-${ts}-${safeBase}.ps1`);
const revLatest = path.join(revertsDir, 'revert-latest.ps1');
fs.writeFileSync(revFile, revertScript, 'utf8');
fs.writeFileSync(revLatest, revertScript, 'utf8');

execFileSync(GIT_EXE, ['-C', BACKUP_REPO, 'add', '-A'], { timeout: 10000 });
execFileSync(GIT_EXE, ['-C', BACKUP_REPO, 'commit', '-m', `backup(${mode}): ${baseName} + revert script @ ${ts}`], { timeout: 10000 });
execFileSync(GIT_EXE, ['-C', BACKUP_REPO, 'push', 'origin', 'HEAD'], { timeout: 25000 });
console.log(`GITHUB_BACKUP_OK: caiovioli/jarvis-preedit-backups -> ${path.relative(BACKUP_REPO, repoFile)}`);
console.log(`REVERT_READY: pwsh -NoProfile -File "${revLatest}"`);
