# Logs e Diagnóstico de Incidentes (`docs/LOGS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Localização, formato, retenção e correlação de logs do OpenClaw, FreeLM, OpenCode, túneis SSH e Jarvis.

---

## 1. Mapa de Logs na Máquina

| Componente | Caminho | Formato | Observações |
|---|---|---|---|
| **OpenClaw Gateway (diário)** | `C:\Users\<WINDOWS_USER>\.openclaw\tmp\openclaw\openclaw-YYYY-MM-DD.log` | JSONL / texto estruturado | Rotação diária automática (`openclaw-2026-12-24.log` ~148 KB, `openclaw-2026-12-25.log` ~401 KB) |
| **OpenClaw Restart Log** | `C:\Users\<WINDOWS_USER>\.openclaw\logs\gateway-restart.log` | Texto | Registro de reinícios do Gateway |
| **FreeLM Router** | `C:\ai-server\logs\freelm.log` | Texto | Log de requisições, cooldowns e failover (`~135 KB`) |
| **OpenCode Server** | `C:\ai-server\logs\opencode.log` | Texto | Log de sessões e API HTTP (`~24 KB`) |
| **Tarefas Assíncronas** | `C:\ai-server\logs\async-tasks\` | Texto / JSON | Saídas de `opencode-async.ps1` |
| **Túnel SSH AVELL** | `C:\ai-server\avell-tunnel-error.log` | Texto (`LogLevel=ERROR`) | Erros do túnel `127.0.0.1:11435 -> <AVELL_LAN_IP>:11434` |
| **Eventos Jarvis** | `C:\ai-server\state\jarvis.sqlite` (`jarvis_events`) | SQLite | Eventos estruturados (`ts_iso`, `mission_id`, `task_id`, `level`, `message`) |

---

## 2. Correlação e Diagnóstico Rápido

```powershell
# Últimas 50 linhas do log diário do OpenClaw
$today = Get-Date -Format 'yyyy-MM-dd'
Get-Content "$env:USERPROFILE\.openclaw\tmp\openclaw\openclaw-$today.log" -Tail 50

# Últimas 40 linhas do FreeLM e OpenCode
Get-Content C:\ai-server\logs\freelm.log -Tail 40
Get-Content C:\ai-server\logs\opencode.log -Tail 40

# Verificar erros no túnel AVELL
Get-Content C:\ai-server\avell-tunnel-error.log -Tail 30

# Eventos recentes do Jarvis (via API)
Invoke-RestMethod -Uri http://127.0.0.1:7756/events -TimeoutSec 5
```

---

## 3. Rotação e Limpeza

- `openclaw-YYYY-MM-DD.log`: cria um arquivo novo por dia; arquivos com mais de 14 dias podem ser arquivados ou removidos com segurança.
- `freelm.log` e `opencode.log`: não possuem rotação automática nativa no script; caso ultrapassem `50 MB`, truncar ou arquivar durante janela de manutenção.
- **Regra:** Nunca commitar arquivos `.log` maiores que 1 MB ou logs contendo headers `Authorization` / tokens.

