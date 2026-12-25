# Command Center — `/cc` e `/top` (`docs/COMMAND_CENTER.md`)
**Última atualização:** 2026-12-25
**Escopo:** Arquitetura, autenticação, endpoints HTTP/SSE e operação das interfaces web `/cc` (`7754`) e `/top` (`7755`).

---

## 1. Visão Geral e Portas

| Interface | Script | Bind Local | Rota Tailscale Funnel | Script de Inicialização |
|---|---|---|---|---|
| **Command Center (`/cc`)** | `C:\ai-server\scripts\command-center-server.mjs` | `127.0.0.1:7754` | `https://<TAILSCALE_HOST>.ts.net/cc` | `C:\ai-server\scripts\Start-CommandCenter.ps1` |
| **TOP Command Center (`/top`)** | `C:\ai-server\scripts\top-command-center-server.mjs` | `127.0.0.1:7755` | `https://<TAILSCALE_HOST>.ts.net/top` | `C:\ai-server\scripts\Start-TopCommandCenter.ps1` |
| **TOP Redirect (Legado)** | `C:\ai-server\scripts\top-redirect-server.mjs` | `127.0.0.1:7755` | (Substituído pelo `/top` completo) | — |

> **Observação de estado:** Em 2026-12-25, o Tailscale Funnel aponta `/cc -> http://127.0.0.1:7754` e `/top -> http://127.0.0.1:7755`, porém os processos `7754` e `7755` não estavam em `LISTENING` no momento da auditoria (são iniciados sob demanda via `Start-CommandCenter.ps1` e `Start-TopCommandCenter.ps1`).

---

## 2. Autenticação e Segurança

Ambos os servidores validam acesso usando **um dos três métodos**:
1. **Cookie de sessão assinado** (`cc_session` no `/cc`, `top_session` no `/top`, HMAC-SHA256 derivado de `OPENCLAW_GATEWAY_PASSWORD`, validade de 30 dias).
2. **HTTP Basic Auth** com a senha `OPENCLAW_GATEWAY_PASSWORD` (lida de `C:\ai-server\secrets\.env`).
3. **Device Token do OpenClaw** validado em modo somente leitura contra `C:\Users\<WINDOWS_USER>\.openclaw\state\openclaw.sqlite` (`device_pairing_paired`).

- **Rate limiter:** máximo de **5 tentativas inválidas em 60 segundos** por IP, resultando em bloqueio de **60 segundos**.

---

## 3. Endpoints HTTP

### Endpoints do `/cc` (`127.0.0.1:7754`)
| Rota | Método | Função |
|---|---|---|
| `/` | `GET` | Interface HTML do Command Center |
| `/api/auth` | `POST` | Login por senha ou device token; emite cookie `cc_session` |
| `/api/models` | `GET` | Lista modelos configurados em `openclaw.json` |
| `/api/telemetry` | `GET` | Lê métricas de `C:\ai-server\state\telemetry.sqlite` |
| `/api/missions` | `GET` | Lista missões de `C:\ai-server\state\missions.sqlite` |
| `/api/missions/action` | `POST` | Executa ações em missões via `mission-engine.mjs` |
| `/api/chats` | `GET` | Histórico em `C:\ai-server\state\cc-chats.json` |
| `/api/chat` | `POST` | Envia mensagem ao agente/modelo selecionado |

### Endpoints do `/top` (`127.0.0.1:7755`)
Inclui os endpoints do `/cc` (usando `top-chats.json` e `top-queue.json`) mais integração nativa com o **Jarvis (`127.0.0.1:7756`)** e streaming SSE:

| Rota | Método | Função |
|---|---|---|
| `/api/events` | `GET` | Stream/lista de eventos recentes |
| `/api/chats/new` | `POST` | Cria nova conversa em `top-chats.json` |
| `/api/queue` | `GET` | Lista fila de prompts (`top-queue.json`) |
| `/api/queue/enqueue` / `/api/queue/action` | `POST` | Enfileira ou controla itens da fila |
| `/api/jarvis/workers` | `GET` | Proxy para `http://127.0.0.1:7756/workers` |
| `/api/jarvis/missions` | `GET` / `POST` | Proxy para listar ou criar missões Jarvis |
| `/api/jarvis/missions/action` | `POST` | Proxy para `pause`/`resume`/`cancel` no Jarvis |
| `/api/jarvis/provision` | `POST` | Proxy para `api/pull` em workers remotos |
| `/api/chat/stream` | `POST` | Streaming SSE de respostas (com Jarvis como padrão) |

---

## 4. Uso e Troubleshooting

```powershell
# Iniciar /cc (7754) e /top (7755)
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Start-CommandCenter.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Start-TopCommandCenter.ps1

# Verificar se estão escutando
netstat -ano | findstr "7754 7755"
```

- Se `/top` retornar `502 Bad Gateway` pelo Tailscale Funnel, verifique se `Start-TopCommandCenter.ps1` foi executado e se `Start-JarvisOrchestrator.ps1` está ativo na porta `7756`.

