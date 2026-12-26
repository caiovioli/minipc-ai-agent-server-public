# 06 — Trilhas do roadmap sempre 🟢 (BAIXO / UX)
- **Onde:** `buildMandatoryRoadmapBlock` em `jarvis-orchestrator.mjs`.
- **Causa:** itens das 3 trilhas são texto fixo com 🟢/🔵.
- **Impacto:** usuário vê "concluído" sem execução real.
- **Correção:** derivar emojis do state (`currentStep`, `auditCycles`, `auditDone`, `editedFiles.length`, último push) — 🟢 só com evidência; ⚪ caso contrário.
