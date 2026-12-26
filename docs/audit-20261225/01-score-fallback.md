# 01 — Fallback de nota 9.5 aprova sem nota (ALTO)
- **Onde:** `jarvis-orchestrator.mjs:1652-1653`
- **Causa:** se o parser não acha nenhuma nota rotulada, `minScore = 9.5` → `passedSecret9 = true`.
- **Impacto:** auditoria vazia/erro do DeepSeek é tratada como aprovada; o ciclo de 10x não roda.
- **Correção:**
  1. Default `0` (reprovado) quando `scoreMatches.length < 8`.
  2. Exigir as 8 chaves (Estrutura, Otimização, Layout, Frontend, Backend, UX, Copy, Mobile); se faltar alguma, reauditar pedindo formato `Quesito: N/10`.
  3. Logar `auditMissing=[...]` no state.
- **Custo tokens:** zero extra (só parsing local).
