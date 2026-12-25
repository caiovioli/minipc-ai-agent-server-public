# Guia de InstalaÃ§Ã£o e OperaÃ§Ã£o

Este documento descreve a instalaÃ§Ã£o verificada em `DESKTOP-H99S3IU` (Windows 10 Pro Build 19045, x64).

## 1. Estrutura de DiretÃ³rios e Segredos

DiretÃ³rios criados em `C:\ai-server\`:
- `bin`, `node`, `freelm`, `config`, `scripts`, `logs`, `secrets`, `workspaces\sandbox-alpha`, `workspaces\sandbox-beta`.

O arquivo `C:\ai-server\secrets\.env` (template em `config/.env.example`) contÃ©m `OPENCODE_PASSWORD`, `FREELM_SERVER_KEY`, `FREELM_KEYLESS=1` e `FREELM_PERSIST=0`, protegido por NTFS ACL:

```powershell
icacls C:\ai-server\secrets /inheritance:r /grant:r "<WINDOWS_USER>:(OI)(CI)F" "SYSTEM:(OI)(CI)F"
icacls C:\ai-server\secrets\.env /inheritance:r /grant:r "<WINDOWS_USER>:F" "SYSTEM:F"
```

## 2. Node.js Isolado e FreeLM Resiliente (`freelm-server.mjs`)

O sistema jÃ¡ possuÃ­a Node `v20.11.1` em `C:\node_env`, porÃ©m `freelm serve` requer Node `>= 20.16 / 22.3`. Para preservar `C:\node_env` intacto:
1. ExtraÃ­do o Node portÃ¡til `v22.24.0` (`node-v22.24.0-win-x64.zip`) em `C:\ai-server\node`.
2. Instalado `freelm@0.7.2` via `npm install --omit=dev freelm@0.7.2` em `C:\ai-server\freelm`.
3. Implantado `C:\ai-server\scripts\freelm-server.mjs`, que instancia o roteador `FreeLLM` com listas curadas de modelos gratuitos (Kilo + OVH com `tools`), `wait: true` (`maxWait: 55`), `hedge: 8`, logs estruturados de eventos e recuperaÃ§Ã£o conservadora de falhas transitÃ³rias, servindo em `127.0.0.1:4000`.
4. `C:\ai-server\scripts\Start-FreeLM.ps1` importa `C:\ai-server\secrets\.env`, rotaciona `freelm.log` > 5 MB e mantÃ©m `C:\ai-server\node\node.exe C:\ai-server\scripts\freelm-server.mjs` em loop de recuperaÃ§Ã£o (respeitando `C:\ai-server\logs\freelm.stop`).

## 3. OpenCode v2.5.1

1. ExtraÃ­do `opencode.exe` (`v2.5.1` de `opencode-windows-x64.zip`) para `C:\ai-server\bin\opencode.exe`.
2. Aplicado `config/opencode.json.example` (apontando para `http://127.0.0.1:4000/v1`) em `C:\ai-server\config\opencode.json` e `C:\ProgramData\opencode\opencode.json` (nÃ­vel de sistema).
3. `C:\ai-server\scripts\Start-OpenCode.ps1` injeta apenas `OPENCODE_PASSWORD`, `FREELM_SERVER_KEY` e `OPENCODE_DISABLE_FREE_MODELS=1` e inicia:
   `opencode.exe serve --hostname 0.0.0.0 --port 4096 --print-logs --log-level info`

## 4. Autostart (Task Scheduler)

Foram registradas duas tarefas agendadas com `Principal: <WINDOWS_USER>`, `LogonType: S4U`, `RunLevel: Highest`, `Trigger: AtStartup`, `RestartCount: 3`, executando via `C:\WINDOWS\System32\WindowsPowerShell\v1.0\powershell.exe`:
- `MiniPC-AI-FreeLM` (inÃ­cio imediato no boot)
- `MiniPC-AI-OpenCode` (atraso de 15s no boot apÃ³s FreeLM)

## 5. VerificaÃ§Ã£o e Rollback

- **HealthCheck:** `pwsh -NoProfile -File C:\ai-server\scripts\HealthCheck.ps1`
- **Rollback seguro:** `pwsh -NoProfile -File C:\ai-server\scripts\Rollback.ps1`

