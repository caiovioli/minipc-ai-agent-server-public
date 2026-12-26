# Auditoria IA_FIRST — Jarvis/OpenClaw (2026-12-25 21:51)

Escopo: `scripts/jarvis-orchestrator.mjs`, `scripts/freelm-server.mjs`, `docs/regras.md`, `openclaw.json`, logs `C:\ai-server\logs\handoffs`.
Método: grep direcionado + leitura de linhas (economia de tokens).

## Notas (0–10)
| Quesito | Nota | Motivo curto |
|---|---|---|
| Estrutura de código | 6 | Arquivo único (~1.9k linhas), handler monolítico |
| Otimização | 6 | spawn de processo por heartbeat; bigcontext por turno |
| Layout (saída no chat) | 7 | Roadmap 3 trilhas, mas parte estática |
| Frontend (chat.inject) | 6 | sessionKey fixa como fallback |
| Backend | 7 | Failover OK, 11434 nunca chamado (só comentários L478/L1754) |
| UX | 6 | Trilhas sempre 🟢 mesmo sem execução real |
| Copy | 7 | regras.md com aprendizados truncados |
| Mobile (render do chat) | 7 | Markdown curto, sem tabelas largas nos heartbeats |
| **Geral** | **6.5** | |

## Achados (por severidade)
| # | Sev | Arquivo:linha | Doc |
|---|---|---|---|
| 1 | Alto | jarvis-orchestrator.mjs:1652-1653 | [01-score-fallback.md](01-score-fallback.md) |
| 2 | Alto | jarvis-orchestrator.mjs:785,805-821 | [02-inject-session.md](02-inject-session.md) |
| 3 | Alto | freelm-server.mjs (PID 7208 elevado) | [03-freelm-restart.md](03-freelm-restart.md) |
| 4 | Médio | jarvis-orchestrator.mjs:1309-1310 | [04-secret-redaction.md](04-secret-redaction.md) |
| 5 | Médio | jarvis-orchestrator.mjs:974,978 | [05-bigcontext-dedupe.md](05-bigcontext-dedupe.md) |
| 6 | Baixo | jarvis-orchestrator.mjs (buildMandatoryRoadmapBlock) | [06-static-tracks.md](06-static-tracks.md) |
| 7 | Baixo | docs/regras.md:70-71 | [07-regras-garbage.md](07-regras-garbage.md) |
| 8 | Baixo | jarvis-orchestrator.mjs (monólito) | [08-modularize.md](08-modularize.md) |

## Verificado OK
- `11434` não é chamado em nenhum script (só comentários).
- `regras.md` não expõe a meta secreta `>9/10` ao DeepSeek (único `9/10` é dentro de `QA 10/10`).
