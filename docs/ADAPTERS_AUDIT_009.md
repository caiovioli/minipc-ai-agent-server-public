# Auditoria de Adaptadores Oficiais — Missão 009 (`2026-12-17`)

| Adaptador | Estado Real no Mini-PC | Observação |
|---|---|---|
| **OpenCode (`v2.5.1`)** | **HOMOLOGADO** | `http://127.0.0.1:4096`, Basic Auth, `opencode-async.ps1` |
| **Hermes Agent** | **HOMOLOGADO (FreeLM)** | `C:\ai-server\hermes\.venv`, `hermes-task.ps1` endurecido (sem `--api-key` em CLI) |
| **Codex (plugin OpenClaw)** | **DISPONÍVEL (não autenticado)** | Plugin `codex` habilitado no OpenClaw; requer credencial/assinatura própria |
| **Antigravity** | **AUDITORIA / RECUPERAÇÃO** | Mantido como engenheiro/auditor independente |
