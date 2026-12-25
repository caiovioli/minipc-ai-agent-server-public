# Auditoria TÃ©cnica e OtimizaÃ§Ãµes (`docs/AUDIT_AND_OPTIMIZATIONS.md`)
**Ãšltima atualizaÃ§Ã£o:** 2026-12-25
**Escopo:** Auditoria completa de runtime, roteamento Jarvis, seguranÃ§a/configuraÃ§Ã£o OpenClaw, disco, processos e otimizaÃ§Ãµes aplicadas.

---

## 1. DiagnÃ³stico Inicial (Estado Encontrado)

| Ãrea | Achado | Impacto |
|---|---|---|
| **Roteamento Jarvis (`smartChat`)** | Tentava workers na ordem fixa do SQLite, incluindo nÃ³s offline (`lianli-rtx2060` em `11436`), causando erro/atraso antes de cair em cooldown | LatÃªncia desnecessÃ¡ria no inÃ­cio do chat |
| **Telemetria Jarvis (`hasTools`)** | Chamadas `/v1/chat/completions` com ferramentas do OpenClaw (`hasTools = true`) eram encaminhadas ao FreeLM sem gravar em `telemetry.sqlite` | Cegueira parcial de latÃªncia/status na telemetria |
| **OpenClaw `plugins.entries.anthropic`** | Plugin desabilitado com objeto `config` residual em `openclaw.json` | Gerava `1 warning(s)` em toda validaÃ§Ã£o/subida |
| **OpenClaw `security audit --deep`** | `tools.exec.strictInlineEval` ausente e `gateway.auth.rateLimit.lockoutMs = 60000` (menor que padrÃ£o `300000`) | 2 avisos `WARN` de endurecimento |
| **PowerShell `ExecutionPolicy`** | PolÃ­tica `Restricted` no Windows PowerShell 5.1 | Bloqueava `HealthCheck.ps1` sem `-ExecutionPolicy Bypass` |
| **DiretÃ³rio `C:\ai-server\tmp\`** | 8 pastas temporÃ¡rias de clones antigos (`evo-priv`, `live-pub`, `pt-repo`, etc.) acumuladas | DesperdÃ­cio de espaÃ§o em disco |
| **Recursos do Host (`<HOSTNAME>`)** | 16 GB RAM (`~6,8 GB` livres; Gateway OpenClaw usando `~1,18 GB`), Ollama local (`11434`) suspenso | SaudÃ¡vel, sem pressÃ£o de memÃ³ria |

---

## 2. OtimizaÃ§Ãµes Aplicadas e Por Que Melhoram o Sistema

### 2.1 Jarvis Orchestrator ([scripts/jarvis-orchestrator.mjs](../scripts/jarvis-orchestrator.mjs))
1. **Probe de SaÃºde em Background (`probeWorkers`, a cada `30s`, timeout `2s`):**
   - Verifica proativamente `ollama-avell` (`11435`), `ollama-2060` (`11436`), `xiaomi-termux` (`<XIAOMI_LAN_IP>:8080`) e `freelm` (`4000`), mantendo `127.0.0.1:11434` (Mini-PC) bloqueado.
   - **Por que melhora:** NÃ³s desligados (como `lianli-rtx2060` durante a auditoria) sÃ£o marcados imediatamente como `cooldown (probe_offline)` antes mesmo de vocÃª enviar uma mensagem, e voltam para `idle` automaticamente em atÃ© 30s quando religados.
2. **OrdenaÃ§Ã£o por Velocidade Real (`ORDER BY COALESCE(last_tps, 0) DESC`):**
   - **Por que melhora:** `smartChat()` prioriza automaticamente o worker online com maior taxa de geraÃ§Ã£o medida (`tokens/s`), reduzindo o tempo de resposta percebido.
3. **Telemetria Unificada no Fluxo `hasTools`:**
   - **Por que melhora:** Toda chamada do OpenClaw que aciona ferramentas via Jarvis agora grava `total_ms` e `status` em `C:\ai-server\state\telemetry.sqlite`.

### 2.2 OpenClaw (`openclaw.json`) e Ambiente Windows
1. **RemoÃ§Ã£o de `plugins.entries.anthropic.config` residual:** elimina o warning recorrente de plugin desabilitado no `openclaw config validate`.
2. **`tools.exec.strictInlineEval = true`:** endurece a avaliaÃ§Ã£o inline de interpretadores (`git`, `node`, `python`, `pwsh`) sem bloquear comandos legÃ­timos de desenvolvimento.
3. **`gateway.auth.rateLimit.lockoutMs = 300000`:** restaura o bloqueio padrÃ£o de 5 minutos contra forÃ§a bruta na autenticaÃ§Ã£o do Gateway.
4. **`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`:** permite executar `C:\ai-server\scripts\HealthCheck.ps1` e scripts locais diretamente sem precisar de `-ExecutionPolicy Bypass`.
5. **Limpeza de `C:\ai-server\tmp\`:** removidos os diretÃ³rios temporÃ¡rios residuais de clones Git.

---

## 3. Melhorias Opcionais Futuras (NÃ£o Aplicadas Automaticamente)

- **Chave gratuita oficial OVHcloud / provedor adicional no FreeLM:** o modo anÃ´nimo do OVH rejeita prompts `> 1000` caracteres (`400 Prompt too long`), fazendo o FreeLM gastar ~1,4s antes do failover para o Kilo. Configurar uma chave gratuita oficial no `.env` elimina esse atraso.
- **Limpeza de snapshots antigos em `~\.openclaw\`:** hÃ¡ `21` backups histÃ³ricos `openclaw.json.*`; manter apenas os Ãºltimos 5 reduz ruÃ­do operacional.
- **EspecializaÃ§Ã£o rÃ­gida por papel no Jarvis (`/missions`):** caso queira forÃ§ar `reasoning` exclusivamente na nuvem (`freelm`) e `code` exclusivamente nos PCs locais (`avell-gpu`/`lianli-rtx2060`), adicionar filtro de `provider` em `tick()`.

