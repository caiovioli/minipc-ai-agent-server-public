# Tarefas Agendadas — Windows Task Scheduler (`docs/TASKS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Inventário completo das tarefas `MiniPC-AI-*` no Agendador de Tarefas do Windows (`<HOSTNAME>`).

---

## 1. Inventário de Tarefas `MiniPC-AI-*`

| Nome da Tarefa | Estado Atual (2026-12-25) | Executável | Argumentos / Script | Working Dir | Dependências |
|---|---|---|---|---|---|
| `MiniPC-AI-OpenClaw` | `Running` (`Em execução`) | `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` | `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\ai-server\scripts\Start-OpenClaw.ps1` | — | `C:\ai-server\secrets\.env`, `MiniPC-AI-FreeLM` |
| `MiniPC-AI-OpenCode` | `Running` (`Em execução`) | `C:\ai-server\scripts\Start-OpenCode.ps1` via `powershell.exe` | `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\ai-server\scripts\Start-OpenCode.ps1"` | `C:\ai-server\workspaces` | `C:\ai-server\secrets\.env`, `MiniPC-AI-FreeLM` |
| `MiniPC-AI-FreeLM` | `Running` (`Em execução`) | `powershell.exe` | `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\ai-server\scripts\Start-FreeLM.ps1"` | `C:\ai-server\freelm` | `C:\ai-server\node`, `C:\ai-server\secrets\.env` |
| `MiniPC-AI-AVELL-Tunnel` | `Running` (`Em execução`) | `C:\WINDOWS\System32\OpenSSH\ssh.exe` | `-n -N -T -i "C:\Users\<WINDOWS_USER>\.ssh\<SSH_KEY_NAME>" -E C:\ai-server\avell-tunnel-error.log ... -L 127.0.0.1:11435:127.0.0.1:11434 <AVELL_USER>@<AVELL_LAN_IP>` | — | Chave SSH `<SSH_KEY_NAME>`, host `<AVELL_LAN_IP>` acessível |
| `MiniPC-AI-Jarvis` | `Running` (`Em execução`, `AtStartup`, `S4U`) | `pwsh.exe` (`PowerShell 7.7.1`) | `-NoProfile -NonInteractive -WindowStyle Hidden -File "C:\ai-server\scripts\Start-JarvisOrchestrator.ps1"` | `C:\ai-server\scripts` | `C:\ai-server\secrets\.env`, `MiniPC-AI-FreeLM`, `node24` |
| `MiniPC-AI-TopCommandCenter` | `Running` (`Em execução`, `AtStartup`, `S4U`) | `pwsh.exe` (`PowerShell 7.7.1`) | `-NoProfile -NonInteractive -WindowStyle Hidden -File "C:\ai-server\scripts\Start-TopCommandCenter.ps1"` | `C:\ai-server\scripts` | `C:\ai-server\secrets\.env`, `MiniPC-AI-Jarvis`, `node24` |
| `MiniPC-AI-Ollama` | `Ready` (`Pronto` — **Suspensa**) | `powershell.exe` | `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File` (ref. `Start-Ollama.ps1`) | `C:\ai-server\scripts\Start-Ollama.ps1` | **Não iniciar** (Ollama local suspenso pelo proprietário) |

---

## 2. Comandos de Consulta e Restauração

```powershell
# Consultar todas as tarefas MiniPC-AI-*
Get-ScheduledTask -TaskName "MiniPC-AI-*" | Select-Object TaskName, State

# Exportar backup XML de uma tarefa
Export-ScheduledTask -TaskName "MiniPC-AI-OpenClaw" | Out-File C:\ai-server\backups\MiniPC-AI-OpenClaw-backup.xml -Encoding UTF8

# Restaurar a partir de backup XML existente (ex.: 2026-12-17)
Register-ScheduledTask -Xml (Get-Content C:\ai-server\backups\MiniPC-AI-OpenClaw-20261217-012849.xml -Raw) -TaskName "MiniPC-AI-OpenClaw" -Force
```

> **Atenção:** Nunca registre ou inicie `MiniPC-AI-Ollama` sem autorização explícita do proprietário.

