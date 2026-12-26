# 05 — bigcontext salvo a cada compactação sem dedupe (MÉDIO)
- **Onde:** `jarvis-orchestrator.mjs:974,978`.
- **Causa:** `compactWithHermes` roda em quase todo turno de failover; cada chamada grava ~200 KB (1º arquivo: 197.648 b).
- **Impacto:** dezenas de MB por sessão em `logs/handoffs` + cópia no workspace; poluição do repo público.
- **Correção:**
  1. Hash SHA-1 do conteúdo; só grava se mudou desde o último snapshot da sessão.
  2. Gravar **append-only** só as mensagens novas (delta) em `<slug>-bigcontext.md`.
  3. Manter no máximo 3 snapshots por slug; aplicar `redact()` (doc 04).
