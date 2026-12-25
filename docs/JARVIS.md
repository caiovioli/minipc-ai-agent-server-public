# Jarvis Orchestrator (`docs/JARVIS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Arquitetura, roteamento multi-nó, API HTTP, CLI e persistência do orquestrador autônomo Jarvis (`C:\ai-server\scripts\jarvis-orchestrator.mjs`).

---

## 1. Visão Geral

O **Jarvis** é um orquestrador autônomo multi-nó em Node.js (`127.0.0.1:7756`) que decompõe objetivos em subtarefas com grafo de dependências (`depends_on_json`), distribui execução concorrente entre workers remotos/nuvem e sincroniza artefatos de missão no repositório Git.

- **Script principal:** `C:\ai-server\scripts\jarvis-orchestrator.mjs`
- **Inicialização:** `C:\ai-server\scripts\Start-JarvisOrchestrator.ps1` (sobe via `Win32_Process.Create` usando `C:\ai-server\node24\node.exe`)
- **CLI:** `C:\ai-server\scripts\jarvis-cli.mjs`
- **Banco de dados:** `C:\ai-server\state\jarvis.sqlite` (`jarvis_missions`, `jarvis_tasks`, `jarvis_workers`, `jarvis_events`) + registro de telemetria em `C:\ai-server\state\telemetry.sqlite`
- **Artefatos de missão:** `C:\ai-server\workspaces\minipc-ai-server\jarvis\missions\<mission_id>\` (`MISSION.md`, `state.json`, `tasks/<seq>-<task_id>.md`)

---

## 2. Workers e Critérios de Roteamento

O Jarvis mantém 5 workers registrados na inicialização e **bloqueia explicitamente** o Ollama local do MINI-PC (`ollama` / `127.0.0.1:11434`):

| `worker_id` | Nó | Provedor | Endpoint |
|---|---|---|---|
| `avell-gpu` | `avell` | `ollama-avell` | `http://127.0.0.1:11435` |
| `lianli-rtx2060` | `lian-li` | `ollama-2060` | `http://127.0.0.1:11436` |
| `xiaomi-termux` | `xiaomi` | `xiaomi-llm` | `http://<XIAOMI_LAN_IP>:8080/v1` |
| `nuvem-1` | `nuvem` | `freelm` | `http://127.0.0.1:4000/v1` |
| `nuvem-2` | `nuvem` | `freelm` | `http://127.0.0.1:4000/v1` |

### Seleção de Modelos (`PREFERRED_MODELS`)

| Provedor | `code` | `reasoning` | `general` |
|---|---|---|---|
| `ollama-avell` | `qwen2.5-coder:3b`, `qwen2.5-coder:1.5b`, `qwen2.5:1.5b` | `exaone-deep:2.4b`, `deepseek-r1:1.5b`, `nemotron-mini:4b` | `qwen2.5:1.5b`, `llama3.2:3b`, `gemma3:1b`, `llama3.2:1b` |
| `ollama-2060` | `nemotron-3-nano:4b`, `qwen3.5:4b` | `nemotron-3-nano:4b`, `qwen3.5:4b` | `nemotron-3-nano:4b`, `qwen3.5:4b` |
| `xiaomi-llm` | `lfm2.5-1.2b` (ou primeiro modelo de `/v1/models`) | `lfm2.5-1.2b` | `lfm2.5-1.2b` |
| `freelm` | `tools`, `auto`, `fast` | `reasoning`, `tools`, `auto` | `tools`, `auto`, `fast` |

### Fluxo de Execução
1. **Reconciliação:** na subida, tarefas presas em `running` voltam para `pending`.
2. **Loop (`tick` a cada 2500 ms):** libera workers cujo `cooldown_until` expirou, seleciona tarefas `pending` com todas as dependências concluídas e dispara `runTaskOnWorker` em paralelo entre workers ociosos.
3. **Grounding web:** URLs/domínios detectados no prompt são buscados em tempo real via `web-browse.mjs` (`fetchWebContext`).
4. **Inferência:** streaming SSE (`/api/chat` com `keep_alive: 0` para Ollama; `/chat/completions` para OpenAI-compatible) com `idleTimeoutMs = 120000` (sem timeout total rígido).
5. **Backoff:** falhas colocam o worker em `cooldown` exponencial (`30s * 2^(fails-1)`, teto `300s`) e devolvem a tarefa para `pending`.
6. **Sync Git:** ao concluir subtarefa, grava `MISSION.md`/`state.json` e faz `git add/commit/push` em `jarvis/missions/`.

---

## 3. API HTTP (`127.0.0.1:7756`) e CLI

| Método / Rota | Descrição |
|---|---|
| `GET /health` | Status do orquestrador (`minipc_local_blocked: true`) |
| `GET /workers` | Lista `jarvis_workers` + aviso do worker local suspenso |
| `GET /missions` | Lista últimas 30 missões e subtarefas |
| `GET /missions/:id` | Detalhes de uma missão e suas tarefas |
| `POST /missions` | Cria missão (`{ title, objective, tasks? }`; sem `tasks`, decompõe em 3 subtarefas via LLM) |
| `POST /missions/:id/action` | Ações `pause`, `resume`, `cancel` |
| `GET /events` | Últimos 50 eventos em `jarvis_events` |
| `POST /chat` / `POST /chat/stream` | Chat direto (`smartChat`) com fallback entre workers ociosos (SSE em `/chat/stream`) |
| `GET /v1/models` | Lista modelo OpenAI-compatible `auto` para integração nativa no OpenClaw |
| `POST /v1/chat/completions` | Endpoint OpenAI-compatible (streaming SSE e JSON) usado pelo OpenClaw (`jarvis/auto`); encaminha chamadas com `tools` nativos para `freelm/tools` e demais chats para `smartChat` |
| `POST /provision` | Faz `api/pull` apenas em `ollama-avell` ou `ollama-2060` (timeout `240s`) |

### Comandos CLI (`jarvis-cli.mjs`)

```powershell
C:\ai-server\node24\node.exe C:\ai-server\scripts\jarvis-cli.mjs workers
C:\ai-server\node24\node.exe C:\ai-server\scripts\jarvis-cli.mjs status
C:\ai-server\node24\node.exe C:\ai-server\scripts\jarvis-cli.mjs create --title "Auditoria" --objective "Validar logs"
C:\ai-server\node24\node.exe C:\ai-server\scripts\jarvis-cli.mjs pause --id j-0a9431b5
C:\ai-server\node24\node.exe C:\ai-server\scripts\jarvis-cli.mjs resume --id j-0a9431b5
```

---

## 4. Como Acionar e Estender

```powershell
# Iniciar o serviço Jarvis em background na porta 7756
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ai-server\scripts\Start-JarvisOrchestrator.ps1
```

Para adicionar um novo worker, inclua uma entrada no array `WORKERS` e seu mapa de modelos em `PREFERRED_MODELS` dentro de `C:\ai-server\scripts\jarvis-orchestrator.mjs`, mantendo a trava contra `provider === 'ollama'` local.

