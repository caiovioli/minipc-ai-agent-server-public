# Inventário de Skills Curadas — IA-FIRST (`2026-12-17`)

- **Política global preservada:** `skills.allowBundled = []` em `openclaw.json` (nenhuma das 52 skills embutidas é injetada globalmente).
- **Escopo:** `C:\ai-server\workspaces\ia-first\skills\` (carregadas apenas no workspace `ia-first`).

| Skill | Origem / Pin | Licença | Papel Elegível | Regressão 002B (`qwen2.5:1.5b`) |
|---|---|---|---|---|
| `ia-first-evidence` | Interna (`AGENTS.md` + `gh-safe.ps1` + `minipc-diag.ps1`) | MIT / Interno | Todos os agentes | `SKILLS_REG_EXIT=0` |
| `ia-first-tdd-debug` | Adaptada de `obra/superpowers@522986d` | MIT | Código / Debug | `SKILLS_REG_EXIT=0` |
| `ia-first-supervisor` | Interna (`mission-engine.mjs` + `SECURITY.md`) | MIT / Interno | Supervisor | `SKILLS_REG_EXIT=0` |
