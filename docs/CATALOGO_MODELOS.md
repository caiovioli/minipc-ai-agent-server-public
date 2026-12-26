# Catálogo de Modelos Ativos e Categorização (2026-12-26)

## 1. Hierarquia de Roteamento (4 Níveis)

1. **Nível 1 — Local / Trabalho Braçal (`0` cota online):** Avell GPU (`127.0.0.1:11435`), LianLi RTX 2060 (`127.0.0.1:11436`), Xiaomi Termux (`192.168.31.137:8080`). *(Mini-PC porta 11434 permanece suspensa.)*
2. **Nível 2 — Nuvem Rápida (`fast` / `mini` / `cheap`):** tarefas simples, triagem, resumos curtos e handoffs.
3. **Nível 3 — Planejador Secundário & Ferramentas (`reasoning` / `large` / `tools` — 70B a 550B):** planejamentos técnicos médios/complexos, tool calls multi-arquivo e recuperação de erros antes de gastar DeepSeek Web.
4. **Nível 4 — Super Cérebro Vital (`DeepSeek Web`):** acionado apenas por necessidade vital (`assessDeepSeekVitality`: arquitetura complexa inédita, impasse recorrente ou auditoria final de entrega).

---

## 2. Modelos Ativos no FreeLM (`127.0.0.1:4000` — 56 entradas)

### A. Gigantes / Planejadores Secundários (70B a 550B)
| Modelo | Provedor | Uso Recomendado |
|---|---|---|
| `nvidia/nemotron-3-ultra-550b-a55b` / `:free` | `nim` / `openrouter` | Planejamento complexo, arquitetura, auditoria |
| `nvidia/nemotron-3.5-super-vl-120b-a12b` / `:free` | `nim` / `openrouter` | Tool calling avançado, código, visão + raciocínio |
| `openai/gpt-oss-120b` / `gpt-oss-120b` / `@cf/openai/gpt-oss-120b` | `groq` / `ovh` / `cloudflare` | Raciocínio pesado e planejamento secundário |
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | `cloudflare` | Planejamento geral e síntese rápida 70B |
| `DeepSeek-V4.1-Flash-1017` | `ovh` | Planejamento, código e tool calling |

### B. Intermediários / Código & Ferramentas (17B a 32B)
| Modelo | Provedor | Uso Recomendado |
|---|---|---|
| `qwen/qwen3.8-27b` / `Qwen3.8-27B` / `@cf/qwen/qwen3.8-27b` | `groq` / `ovh` / `cloudflare` | Código, tool calls e análise |
| `Qwen3.6-27B` | `ovh` | Código e ferramentas |
| `google/gemma-4-31b-it:free` | `openrouter` | Raciocínio e texto estruturado |
| `google/gemma-4-26b-a4b-it:free` / `@cf/google/gemma-4-26b-a4b-it` | `openrouter` / `cloudflare` | Tarefas médias gerais |
| `Mistral-Small-3.2-24B-Instruct-2506` / `@cf/mistralai/mistral-small-3.1-24b-instruct` | `ovh` / `cloudflare` | Tool calls confiáveis e rápidas |
| `nvidia/nemotron-3.5-lightning-30b-a3b` / `:free` | `nim` / `openrouter` | Respostas rápidas com bom raciocínio |
| `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` / `:free` | `nim` / `openrouter` | Raciocínio + multimodal |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | `cloudflare` | Tarefas médias e contexto longo |
| `z-ai/glm-5.3:free` / `@cf/zai-org/glm-4.7-flash` | `openrouter` / `cloudflare` | Tool calling e texto |
| `recursive/flint-v1.1:free` / `~recursive/flint-latest:free` | `openrouter` | Código e ferramentas |
| `prime-intellect/intellect-4:free` | `openrouter` | Raciocínio |
| `particle-ai/particle-1:free` | `openrouter` | Geral |
| `upstage/solar-mini-4-5-free` | `kilo` | Rápido / texto |

### C. Pequenos & Ultra-Rápidos (1.7B a 20B — Tarefas Menores)
| Modelo | Provedor | Uso Recomendado |
|---|---|---|
| `openai/gpt-oss-20b` / `gpt-oss-20b` / `@cf/openai/gpt-oss-20b` | `groq` / `ovh` / `cloudflare` | Subtarefas rápidas e classificação |
| `allam-2-7b` | `groq` | Tarefas simples |
| `nvidia/nemotron-3.5-bolt-e4b` | `nim` | Triagem e respostas ultrarrápidas |
| `liquid/lfm-3-1.7b:free` | `openrouter` | Micro-tarefas de texto |
| `minimaxai/minimax-m3.1-flash` | `nim` | Respostas rápidas |
| `poolside/laguna-xs-2.1` | `nim` | Snippets pequenos de código |
| `thinkingmachines/inkling-2-small` | `nim` | Micro-raciocínio rápido |

### D. Aliases / Roteadores Automáticos
- **FreeLM:** `auto`, `default`, `chat`, `best`, `big`, `large`, `reasoning`, `tools`, `fast`, `mini`, `small`, `cheap`, `lite`, `vision`
- **Gateways automáticos:** `kilo-auto/free` (`kilo`), `openrouter/free` (`openrouter`), `~z-ai/glm-latest:free` (`openrouter`)

---

## 3. Workers Locais (`jarvis.sqlite`)
| Worker | Provider | Endpoint | Velocidade Medida | Modelos Configurados |
|---|---|---|---|---|
| `avell-gpu` | `ollama-avell` | `http://127.0.0.1:11435` | ~59.65 t/s | `qwen2.5-coder:3b`, `qwen2.5-coder:1.5b`, `qwen2.5:1.5b`, `deepseek-r1:1.5b`, `lfm2.5-thinking:1.2b`, `gemma3:1b` |
| `lianli-rtx2060` | `ollama-2060` | `http://127.0.0.1:11436` | ~79.18 t/s | `nemotron-3-nano:4b`, `qwen3.5:4b` |
| `xiaomi-termux` | `xiaomi-llm` | `http://192.168.31.137:8080/v1` | — | `lfm2.5-1.2b` |
