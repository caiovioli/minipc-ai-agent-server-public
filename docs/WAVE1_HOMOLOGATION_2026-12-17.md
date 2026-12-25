# Wave 1 Homologation Report â€” IA-FIRST (`2026-12-17`)

Baseado em `docs/ANTIGRAVITY_EXECUTION_HANDOFF.md` e `docs/OPENCLAW_MULTI_AGENT_ARCHITECTURE.md`.

## 1. Entregas Implementadas e Homologadas

1. **Wave 1A â€” Context Safety & Non-Tool Model Hardening (`openclaw.json`):**
   - `nemotron-mini:4b` ajustado para sua capacidade nativa real (`4096/4096/1024`).
   - `tools.byProvider` com perfil mÃ­nimo sem ferramentas (`allow: []`) para modelos sem suporte a tools (`gemma3:270m`, `gemma3:1b`, `exaone-deep:2.4b`).
   - `openclaw config validate` -> `VALIDATE_EXIT=0` (backup em `C:\ai-server\backups\wave1-*`).
2. **Wave 1B â€” Acesso GitHub Transversal (`scripts/gh-safe.ps1`):**
   - `gh-safe.ps1` homologado diretamente pelo OpenClaw Gateway em `ollama-avell/qwen2.5:1.5b` (`AVELL_GH_EXIT=0` -> `0204b6e`) e `freelm/tools` (`FREELM_GH_EXIT=0` -> `0204b6e`).
   - Teste negativo de path traversal (`..\..\..\secrets\.env`) bloqueado com `exit 126`.
3. **Wave 1C â€” Telemetria Passiva (`scripts/telemetry-store.mjs` â€” MissÃ£o 012 Â§5.1):**
   - Banco transacional `C:\ai-server\state\telemetry.sqlite` (`node:sqlite`).
   - `harvest-freelm` ingeriu `209` eventos reais sem disparar inferÃªncia.
   - Fixture AVELL validado (`gen_tps: 20`, `pp_tps: 200`), sÃ©ries separadas por `node + provider + model_id`.
4. **Wave 1D â€” GovernanÃ§a de MissÃµes & Gate DeterminÃ­stico (`scripts/mission-engine.mjs` â€” 003A/B/C) + Hardening do Hermes:**
   - Banco transacional `C:\ai-server\state\missions.sqlite` com hash SHA-256 vinculado Ã  versÃ£o do plano, escopo, modelos e host.
   - Gates negativos (nÃ£o aprovada, escopo adulterado `<PROTECTED_GAME_SERVER>`, modelo nÃ£o autorizado `openai/gpt-5`) retornaram `exit 126`.
   - Fluxo completo (`propose` -> `approve` -> `verify-gate` -> `enqueue` -> `complete-task` -> `supervisor-review`) concluÃ­do com estado `CONCLUIDA`.
   - `scripts/hermes-task.ps1` endurecido: removida chave de argumento CLI (passagem apenas via `OPENAI_API_KEY` em memÃ³ria) e validaÃ§Ã£o estrita de `WorkDir` em `C:\ai-server\workspaces\`.

## 2. PrÃ³ximas Ondas (Wave 2 â€” Pendentes)

- Interface Command Center 50/50 + pÃ¡gina dedicada "Modelos e Benchmarks" + telemetria ao vivo na UI (005/007/008/012 Â§5.2).
- Curadoria e instalaÃ§Ã£o seletiva de skills GitHub (011).
- Gatilho sob demanda LIAN-LI RTX 2060 (004) e adaptadores oficiais Codex/Antigravity (009).

