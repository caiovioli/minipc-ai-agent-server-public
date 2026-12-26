# 02 — chat.inject com sessionKey fixa + spawn por heartbeat (ALTO)
- **Onde:** `jarvis-orchestrator.mjs:785` (fallback `agent:main:dashboard:dual-en-es-clean-20261226`), `805-821`.
- **Causa:** sessionKey não vem no body do OpenClaw; cai na chave fixa. Cada injeção faz `execFile node openclaw.mjs` (~1–2 s CPU, ~60 MB RAM).
- **Impacto:** progresso aparece na conversa errada quando outra sessão estiver ativa; overhead a cada 10 s.
- **Correção:**
  1. Ler header `x-openclaw-session-key` (ou mapear `body.user`/metadata) e **não injetar** se ausente.
  2. Uma conexão WebSocket persistente ao gateway (`ws://127.0.0.1:7753`) reaproveitada.
  3. Throttle: inject só em início, a cada 30 s e no fim.
- **Ganho:** −90% spawns, zero vazamento entre sessões.
