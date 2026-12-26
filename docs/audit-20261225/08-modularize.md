# 08 — Orquestrador monolítico (BAIXO / Estrutura)
- **Onde:** `jarvis-orchestrator.mjs` (~1.9k linhas, handler único de `/v1/chat/completions`).
- **Impacto:** cada correção exige reinício total e arrisca regressões (ex.: reinício derrubou run às 20:27).
- **Correção:** separar em `lib/objective.mjs`, `lib/roadmap.mjs`, `lib/deepseek.mjs`, `lib/stream.mjs`, `lib/audit.mjs`; testes `node --test` para parser de notas e extractHumanObjective; reload sem derrubar streams ativos (drain antes de restart).
