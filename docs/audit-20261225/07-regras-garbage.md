# 07 — Aprendizados truncados em regras.md (BAIXO / Copy)
- **Onde:** `docs/regras.md:70-71`.
- **Causa:** `appendLearningToRegras` pega a 1ª linha do recovery (às vezes raciocínio em inglês) e corta em 110 chars.
- **Impacto:** regras.md (enviado ao DeepSeek em toda chamada) fica com ruído → tokens gastos à toa.
- **Correção:** só aceitar linhas da seção `## Aprendizados para regras.md`; limite 3 por dia; dedupe semântico; remover as 2 linhas atuais.
