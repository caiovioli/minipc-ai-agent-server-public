---
name: quality-gate-9-10
description: Exige revisão rigorosa de cada passo, validação na internet quando necessário e nota mínima 9/10 de confiança antes de executar comandos ou entregar a resposta final.
---

# Quality Gate >= 9/10 (Jarvis & OpenClaw)

1. **Antes de executar qualquer comando (`exec`, `write`, `edit`):**
   - Verifique mentalmente (ou via subagente revisor em tarefas críticas): caminho exato, argumentos, impacto e segurança.
   - Se houver dúvida sobre sintaxe, versão, API ou documentação externa, **valide antes na internet** (`web_search`, `web_fetch` ou `node C:\ai-server\scripts\web-browse.mjs <url>`).
   - Só execute o passo se a confiança for **`>= 9/10`**. Se for `< 9/10`, pesquise/ajuste o plano primeiro.

2. **Antes de entregar a resposta final:**
   - Revise se tudo foi verificado na prática (arquivos existem, comandos passaram, nada inventado).
   - Garanta nível **`>= 9/10`** de precisão, clareza e completude.
