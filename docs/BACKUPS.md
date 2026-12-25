# Política e Inventário de Backups (`docs/BACKUPS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Localização, conteúdo e procedimentos de restauração dos backups de configuração do OpenClaw e do servidor Mini-PC.

---

## 1. Locais de Backup

### `C:\ai-server\backups\`
| Arquivo / Pasta | Origem / Finalidade | Data |
|---|---|---|
| `exec-approvals-minipc.json` | Snapshot das regras de aprovação (`83,9 KB`) | 2026-12-16 |
| `MiniPC-AI-OpenClaw-20261217-012309.xml` / `-012849.xml` | Exportação XML da tarefa agendada `MiniPC-AI-OpenClaw` | 2026-12-17 |
| `Start-OpenClaw.ps1.bak-20261217-012309` / `-012849` | Backup do script de inicialização do OpenClaw | 2026-12-17 |
| `minipc-deny.txt`, `minipc-lote2..4.txt`, `run-oc-minipc.mjs` | Artefatos de homologação e políticas | 2026-12-16 |
| `disable-minipc-ollama-20261217-050104/` | Backup pré-desativação do Ollama local | 2026-12-17 |
| `hermes-20261217-023107/` | Backup pré-integração Hermes | 2026-12-17 |
| `mission000-20261217-022410/`, `mission002b-20261217-043247/` | Snapshots de missões | 2026-12-17 |
| `openclaw-ollama-20261216-212727/`, `openclaw-tailscale-20261216/`, `perms-minipc-20261216-205300/`, `wave1-20261217-050339/` | Snapshots de configurações por marco | 2026-12-16..17 |

### `C:\Users\<WINDOWS_USER>\.openclaw\` (Snapshots automáticos e pré-migração)
- `openclaw.json.bak`, `openclaw.json.bak.1`, `openclaw.json.bak.2`, `openclaw.json.last-good`
- Snapshots pré-alteração: `.before-7753`, `.before-exec-timeout-300`, `.before-funnel-20261217-014728`, `.before-jarvis`, `.before-nopair-20261217-015921`, `.before-web-browser`
- Snapshots de rollback: `.rollback-142640c5...`, `.rollback-24d6bdab...`, `.rollback-88b6ddb7...`

> **Nota:** O diretório `C:\Users\<WINDOWS_USER>\.openclaw\backups\` não existe como pasta separada; os backups nativos do OpenClaw ficam diretamente na raiz de `~\.openclaw\` e em `C:\ai-server\backups\`.

---

## 2. Procedimentos de Restauração

```powershell
# 1. Backup preventivo do openclaw.json atual
Copy-Item "$env:USERPROFILE\.openclaw\openclaw.json" "$env:USERPROFILE\.openclaw\openclaw.json.pre-restore" -Force

# 2. Restaurar último estado válido conhecido
Copy-Item "$env:USERPROFILE\.openclaw\openclaw.json.last-good" "$env:USERPROFILE\.openclaw\openclaw.json" -Force

# 3. Validar sintaxe e esquema antes de reiniciar o Gateway
C:\ai-server\bin\openclaw.cmd config validate

# 4. Rollback específico da migração 7753 ou Funnel (quando aplicável)
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Rollback-OpenClaw-7753.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Rollback-OpenClaw-Funnel.ps1
```

