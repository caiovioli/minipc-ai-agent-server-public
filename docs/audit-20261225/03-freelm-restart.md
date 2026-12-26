# 03 — Priorização frontier no FreeLM não está ativa (ALTO)
- **Onde:** `freelm-server.mjs` (tags `tools` removidas de modelos pequenos); processo `PID 7208` na porta 4000.
- **Causa:** processo roda elevado; `Stop-Process` retornou *Acesso negado*.
- **Impacto:** `model="tools"` ainda pode escolher `solar-mini`/`gpt-oss-20b` → respostas piores.
- **Correção:**
  1. Reiniciar via Tarefa Agendada elevada existente (ou PowerShell admin): `Stop-Process -Id 7208; Start-FreeLM.ps1`.
  2. Criar task `FreeLM-Restart` (RunLevel Highest) para reinícios futuros sem UAC.
  3. Validar com `POST /v1/chat/completions model=tools` e checar `model` retornado.
