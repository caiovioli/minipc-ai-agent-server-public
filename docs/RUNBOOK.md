# Runbook Operacional (`docs/RUNBOOK.md`)
**Última atualização:** 2026-12-25
**Escopo:** Procedimentos operacionais padrão para iniciar/parar serviços, recuperar falhas, rotacionar credenciais, adicionar agentes e adicionar modelos.

---

## 1. Verificação Rápida de Saúde

```powershell
# Health check FreeLM (4000) + OpenCode (4096)
powershell -NoProfile -File C:\ai-server\scripts\HealthCheck.ps1

# Diagnóstico completo do Mini-PC
powershell -NoProfile -File C:\ai-server\scripts\minipc-diag.ps1

# Portas em escuta e rotas Tailscale Funnel
netstat -ano | findstr "4000 4096 7753 7754 7755 7756 11435 11436"
tailscale funnel status
```

---

## 2. Iniciar / Reiniciar Serviços

```powershell
# Serviços principais gerenciados pelo Task Scheduler
Start-ScheduledTask -TaskName "MiniPC-AI-FreeLM"
Start-ScheduledTask -TaskName "MiniPC-AI-OpenCode"
Start-ScheduledTask -TaskName "MiniPC-AI-OpenClaw"
Start-ScheduledTask -TaskName "MiniPC-AI-AVELL-Tunnel"

# Serviços sob demanda (/cc, /top, Jarvis)
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Start-CommandCenter.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Start-TopCommandCenter.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Start-JarvisOrchestrator.ps1
```

> **Proibição:** Nunca execute `Start-ScheduledTask -TaskName "MiniPC-AI-Ollama"` nem consulte `127.0.0.1:11434` enquanto o Ollama local estiver suspenso.

---

## 3. Recuperação de Falha do OpenClaw Gateway

1. Verifique o log diário em `C:\Users\<WINDOWS_USER>\.openclaw\tmp\openclaw\openclaw-YYYY-MM-DD.log`.
2. Valide o `openclaw.json`:
   ```powershell
   C:\ai-server\bin\openclaw.cmd config validate
   ```
3. Se `openclaw.json` estiver corrompido, restaure `openclaw.json.last-good` (ver `docs/BACKUPS.md`) e reinicie a tarefa `MiniPC-AI-OpenClaw`.

---

## 4. Rotacionar Senha do OpenClaw Gateway (`OPENCLAW_GATEWAY_PASSWORD`)

1. Gere uma nova senha aleatória de 32+ caracteres.
2. Atualize `OPENCLAW_GATEWAY_PASSWORD=<NOVA_SENHA>` em `C:\ai-server\secrets\.env` (preservando permissões NTFS).
3. Reinicie os serviços dependentes para recarregar a variável de ambiente:
   ```powershell
   Stop-ScheduledTask -TaskName "MiniPC-AI-OpenClaw"
   Start-ScheduledTask -TaskName "MiniPC-AI-OpenClaw"
   ```
4. Caso `/cc` (`7754`) ou `/top` (`7755`) estejam ativos, reinicie seus processos Node para invalidar cookies antigos (`HMAC-SHA256` derivado de `OPENCLAW_GATEWAY_PASSWORD`).

---

## 5. Adicionar Novo Agente ou Modelo no OpenClaw

1. Faça backup de `C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json`.
2. Para **novo agente**, crie o workspace em `C:\ai-server\workspaces\<agente>` e adicione a entrada em `agents.entries` no `openclaw.json`.
3. Para **novo modelo**, adicione o ID em `models.providers.<provedor>.models` no `openclaw.json` (e em `PREFERRED_MODELS` no `jarvis-orchestrator.mjs`, se for usado pelo Jarvis).
4. Execute `C:\ai-server\bin\openclaw.cmd config validate` e verifique com `openclaw agents list` / `openclaw models list`.

---

## 6. Resetar Override de Modelo de Sessão (`/chat/main`) e `Win + X` PowerShell 7.7

- Se uma sessão existente (ex.: `agent:main:main`) permanecer presa a um modelo anterior por override de usuário, aplique o padrão via RPC:
  ```powershell
  C:\ai-server\bin\openclaw.cmd gateway call sessions.patch --params '{\"key\":\"agent:main:main\",\"model\":\"jarvis/auto\"}'
  ```
- Os atalhos `Win + X` (`01a` e `02a` em `%LOCALAPPDATA%\Microsoft\Windows\WinX\Group3\`) foram configurados para abrir o Windows Terminal (`wt.exe`, perfil padrão PowerShell 7.7.1) via `cmd.exe /c start "" wt.exe` com hash `PKEY_Winx_Hash` validado (`0xFF7BEB2E`), mantendo backup original em `C:\ai-server\backups\WinX\`.

