# Agentes OpenClaw (`docs/AGENTS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Inventário de agentes registrados no OpenClaw (`C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json`), workspaces, modelos e regras de roteamento.

---

## 1. Agentes Registrados (`openclaw agents list`)

| Agente | Padrão | Workspace | Agent Dir | Modelo Primário | Fallbacks | Routing Rules |
|---|---|---|---|---|---|---|
| `main` | Sim (`default`) | `C:\ai-server\workspaces\ia-first` | `C:\Users\<WINDOWS_USER>\.openclaw\agents\main\agent` | `freelm/tools` | `freelm/auto`, `freelm/fast` | `0` (`default`) |
| `jarvis` | Não | `C:\ai-server\workspaces\jarvis` | `C:\Users\<WINDOWS_USER>\.openclaw\agents\jarvis\agent` | `freelm/tools` | `freelm/auto`, `freelm/fast` | `0` (`default`) |

### Configurações Globais (`agents.defaults` em `openclaw.json`)
- **`maxConcurrent`:** `2`
- **`subagents.maxConcurrent`:** `2`
- **`subagents.model`:** `freelm/tools`
- **`bootstrapMaxChars`:** `4000`
- **`bootstrapTotalMaxChars`:** `8000`
- **`systemAgent.agentId`:** `main`
- **`ownership`:** `explicit`

---

## 2. Arquivos de Identidade por Workspace

Tanto `C:\ai-server\workspaces\ia-first` quanto `C:\ai-server\workspaces\jarvis` contêm:
- `AGENTS.md` — regras operacionais do agente
- `IDENTITY.md` — identidade do agente
- `SOUL.md` — diretrizes de comportamento
- `USER.md` — contexto do proprietário
- `skills\` — skills locais do workspace

---

## 3. Como Inspecionar, Adicionar ou Remover Agentes

```powershell
# Listar agentes configurados
C:\ai-server\bin\openclaw.cmd agents list

# Ver bindings/roteamento completo
C:\ai-server\bin\openclaw.cmd agents list --bindings

# Testar execução pontual em um agente
C:\ai-server\bin\openclaw.cmd agent --agent main --message "Responda OK"
```

- **Adicionar agente:** registre uma nova entrada em `agents.entries` no arquivo `C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json` apontando para um `workspace` dedicado em `C:\ai-server\workspaces\<nome>` e um `agentDir` em `C:\Users\<WINDOWS_USER>\.openclaw\agents\<nome>\agent`.
- **Remover agente:** remova a chave correspondente em `agents.entries` (nunca remova `main` enquanto `systemAgent.agentId` apontar para ele) após fazer backup de `openclaw.json`.

