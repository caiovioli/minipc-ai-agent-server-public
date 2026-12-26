# 04 — exec-log grava saída bruta de tools (MÉDIO / segurança)
- **Onde:** `jarvis-orchestrator.mjs:1309-1310` (também bigcontext, step, recovery).
- **Causa:** sem redação; logs vão para GitHub público na entrega.
- **Impacto:** se uma tool ler `.env`/token, o valor vai para `logs/handoffs` e para o repo público.
- **Correção:** função única `redact(s)` aplicada antes de qualquer `writeFileSync`/push:
  `/(ghp_|gho_|sk-|xox[bp]-)[A-Za-z0-9_\-]{10,}/g`, `/(PASSWORD|TOKEN|KEY|SECRET)\s*[=:]\s*\S+/gi` → `***`.
  Bloquear push de qualquer arquivo contendo `secrets\\.env`.
