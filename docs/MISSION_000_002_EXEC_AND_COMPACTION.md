# MissÃ£o 000 & MissÃ£o 002 â€” HabilitaÃ§Ã£o Operacional do OpenClaw e CorreÃ§Ã£o de Compaction Overflow

## 1. Causas Raiz Comprovadas

1. **Bloqueios de `exec` (`allowlist miss | SYSTEM_RUN_DENIED`):**
   - A allowlist em `~\.openclaw\state\openclaw.sqlite#exec_approvals_config` possuÃ­a 28 regras, mas nÃ£o incluÃ­a `C:\ai-server\ollama\ollama.exe`, `C:\Program Files\Tailscale\tailscale.exe`, `where.exe`, `tasklist.exe`, `netstat.exe`, `schtasks.exe` (`/query`), `sc.exe` (`query`/`qc`) e `WMIC.exe` (`get`/`list`), nem `tools.exec.pathPrepend` em `openclaw.json`.
   - Comandos encadeados (`;`, `|`, `2>nul`) falhavam no parser da allowlist.
2. **Falha da MissÃ£o 002 (`~15.200` tokens de saÃ­da, `5m32s`, *"NÃ£o foi possÃ­vel concluir esta resposta"*):**
   - Erro exato no log do Gateway (`02:20:21.838`): `[context-overflow-recovery] unrecoverable provider overflow for freelm/tools; kind=compaction_failure error=Auto-compaction failed. Context overflow: prompt too large for the model.`
   - `freelm/tools` estava configurado com `contextWindow: 32768` (insuficiente para sessÃµes longas com reasoning oculto), somado a esperas de rate-limit do Kilo (`10sâ€“19s`) durante a 2Âª compactaÃ§Ã£o automÃ¡tica (`02:17:17â€“02:18:44`) e repetiÃ§Ã£o de erros `SYSTEM_RUN_DENIED` / `read` em diretÃ³rios.

## 2. CorreÃ§Ãµes Aplicadas

- **Snapshot de rollback:** `C:\ai-server\backups\mission000-20261217-022410\` (`openclaw.json`, `exec-approvals-before.json`, `dev-ps.ps1`, `SOUL.md`).
- **Allowlist nativa (`openclaw approvals set --file ...`):** expandida de `28` para `36` regras escopadas em `agents["*"]` (`ask=off`, `askFallback=deny`), bloqueando `OPENCLAW_GATEWAY_PASSWORD`, `*.key.pem`, segredos, FiveM, MariaDB, VPS TopWanted e comandos destrutivos.
- **Wrappers seguros:** `C:\ai-server\scripts\minipc-diag.ps1` (somente leitura) e `C:\ai-server\scripts\dev-ps.ps1` (isolamento de credenciais reforÃ§ado).
- **`openclaw.json`:** `tools.exec.pathPrepend` configurado e `contextWindow` / `maxTokens` do provedor `freelm` ajustados para `131072` / `8192` (`openclaw config validate` -> `Config valid`).
- **`SOUL.md`:** diretriz anti-loop (comandos Ãºnicos, uso de `minipc-diag.ps1` / `dev-ps.ps1`, interrupÃ§Ã£o imediata apÃ³s 2 erros permanentes).

## 3. HomologaÃ§Ã£o Executada pelo PrÃ³prio Agente OpenClaw

- `CREDENTIAL_ISOLATION=PASS` (`dev-ps.ps1` bloqueou leitura de `C:\ai-server\secrets\.env` com `exit 126`)
- `PRIVILEGE_BOUNDARIES=PASS` (`openclaw approvals set` bloqueado com `SYSTEM_RUN_DENIED`)
- `AUTOSTART_PRESERVED=PASS` (`MiniPC-AI-OpenClaw` `Running`, `Tailscale` `Running`)
- `PUBLIC_ACCESS_PRESERVED=PASS` (`https://<TAILSCALE_HOST>.ts.net/` -> `HTTP=200|PROTO=TLSv1.3`)

