# Provedores e Modelos (`docs/MODELS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Catálogo completo de provedores e modelos configurados no OpenClaw (`openclaw.json`) e FreeLM, com contexto, autenticação e finalidade.

---

## 1. Provedores Configurados (`openclaw.json`)

| Provedor | API / Protocolo | Endpoint | Autenticação | Status |
|---|---|---|---|---|
| `jarvis` | `openai-completions` | `http://127.0.0.1:7756/v1` | Local (`jarvis-local`) | Ativo (**Padrão para novas conversas**) |
| `freelm` | `openai-completions` | `http://127.0.0.1:4000/v1` | Bearer `FREELM_SERVER_KEY` | Ativo |
| `ollama-avell` | `ollama` | `http://127.0.0.1:11435` | Túnel SSH (`MiniPC-AI-AVELL-Tunnel`) | Ativo |
| `ollama-2060` | `ollama` | `http://127.0.0.1:11436` | Túnel SSH (LIAN-LI RTX 2060) | Ativo |
| `ollama` (local) | `ollama` | `http://127.0.0.1:11434` | Local | **SUSPENSO PELO PROPRIETÁRIO** |

---

## 2. Modelos por Provedor

### `freelm` (Nuvem gratuita `R$ 0`, Kilo Gateway + OVHcloud)
| ID | Finalidade | Observação |
|---|---|---|
| `freelm/tools` | Modelo primário (`main`, `jarvis`, subagentes) | Prioriza modelos com suporte verificado a `tool_calls` |
| `freelm/auto` | Fallback 1 | Roteamento inteligente FreeLM (`strategy="smart"`, `hedge=8s`) |
| `freelm/fast` | Fallback 2 | Prioriza menor latência |
| `freelm/reasoning` | Raciocínio | Usado pelo Jarvis em subtarefas `reasoning` |

### `ollama-avell` (`http://127.0.0.1:11435`, 16 modelos)
`lfm2.5-thinking:1.2b`, `gemma3:1b`, `qwen2.5:1.5b`, `qwen3.5:0.8b`, `llama3.2:1b`, `nemotron-mini:4b`, `nemotron-3-nano:4b`, `qwen2.5-coder:3b`, `llama3.2:3b`, `exaone-deep:2.4b`, `gemma4:e2b`, `qwen3.5:2b`, `deepseek-r1:1.5b`, `qwen2.5-coder:1.5b`, `functiongemma:270m`, `gemma3:270m`.
- **Uso recomendado:** `qwen2.5-coder:3b` (código), `exaone-deep:2.4b` / `deepseek-r1:1.5b` (raciocínio), `qwen2.5:1.5b` / `llama3.2:3b` (geral PT-BR).

### `ollama-2060` (`http://127.0.0.1:11436`, 2 modelos)
| Modelo | Contexto (`contextWindow`) | `maxTokens` | Reasoning | Uso Recomendado |
|---|---:|---:|---|---|
| `nemotron-3-nano:4b` | `16384` | `2048` | Sim | Tarefas de código, raciocínio e geral na RTX 2060 |
| `qwen3.5:4b` | `16384` | `2048` | Sim | Fallback/alternativa multimodal/PT-BR na RTX 2060 |

---

## 3. Política de Custo Zero (`OpenCode`)

Em `C:\ProgramData\opencode\opencode.json`, `provider.use` nega `*` e permite exclusivamente `freelm`, garantindo que o OpenCode exponha apenas os 4 aliases `freelm/*` e não faça chamadas pagas.

