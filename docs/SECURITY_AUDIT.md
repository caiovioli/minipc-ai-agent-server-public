# Auditoria de Segurança OpenClaw (`docs/SECURITY_AUDIT.md`)
**Última atualização:** 2026-12-25
**Escopo:** Resultado de `openclaw security audit --deep`, mitigações existentes e pendências recomendadas.

---

## 1. Resumo da Execução (`2026-12-25`)

Comando executado (com `FREELM_SERVER_KEY` e `OPENCLAW_GATEWAY_PASSWORD` carregados em memória a partir de `C:\ai-server\secrets\.env`):

```powershell
C:\ai-server\bin\openclaw.cmd security audit --deep
```

- **Resultado:** `0 critical · 6 warn · 2 info`

---

## 2. Achados (`WARN` e `INFO`)

| Severidade | Código | Achado | Mitigação / Recomendação |
|---|---|---|---|
| `WARN` | `gateway.password_too_short` | Senha do Gateway com 17 caracteres | Gerar senha aleatória longa (32+ chars) e atualizar `C:\ai-server\secrets\.env` |
| `WARN` | `gateway.auth_no_rate_limit` | `gateway.auth.rateLimit.lockoutMs=60000` (menor que padrão `300000`) | Restaurar `lockoutMs >= 300000` ou remover override |
| `WARN` | `tools.exec.auto_allow_skills_enabled` | `agents.top.autoAllowSkills` habilitado | Desabilitar `autoAllowSkills` e manter allowlists manuais estritas |
| `WARN` | `tools.exec.allowlist_interpreter_without_strict_inline_eval` | Interpretadores (`git.exe`, `node.exe`, `python.exe`) em `agents.*.allowlist` sem `strictInlineEval` | Definir `tools.exec.strictInlineEval = true` |
| `WARN` | `config.secrets.gateway_password_in_config` | `gateway.auth.password` presente em `openclaw.json` | Migrar para variável de ambiente `OPENCLAW_GATEWAY_PASSWORD` exclusivamente e remover do JSON em disco |
| `WARN` | `gateway.probe_failed` | Probe deep para `127.0.0.1` falhou por SAN do certificado TLS conter apenas `<MINIPC_LAN_IP>` | Incluir `127.0.0.1` e `localhost` nos `subjectAltName` ao regenerar o certificado TLS |
| `INFO` | `summary.attack_surface` | `groups: open=0`, `direct messages: open=0`, `tools.elevated: disabled`, `webhooks: disabled`, `browser control: disabled` | Superfície de ataque externa reduzida; modelo de confiança `personal assistant` |
| `INFO` | `security.trust_model.cross_agent_session_access_default` | `main` e `jarvis` compartilham visibilidade de sessões (`tools.sessions.visibility = "all"`) | Restringir para `"agent"` ou `"self"` se desejar isolamento estrito entre agentes |

---

## 3. Controles já Mitigados na Infraestrutura

- FreeLM (`127.0.0.1:4000`), Jarvis (`127.0.0.1:7756`) e túneis Ollama (`11435`, `11436`) escutam exclusivamente em loopback.
- `C:\ai-server\secrets\.env` protegido por ACL NTFS (`SYSTEM` + `<WINDOWS_USER>`).
- `C:\ProgramData\opencode\opencode.json` bloqueia provedores pagos (`*` negado, apenas `freelm` permitido).

