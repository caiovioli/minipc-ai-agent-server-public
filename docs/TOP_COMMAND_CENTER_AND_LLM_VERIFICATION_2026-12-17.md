# RelatÃ³rio /top Command Center & VerificaÃ§Ã£o das 27 LLMs (`redor.app`) â€” 2026-12-17

## 1. ReconstruÃ§Ã£o do `/top` (Roadmap `/cc` â€” MissÃµes 000â€“012)
- **URL PÃºblica:** `https://<TAILSCALE_HOST>.ts.net/top/` (porta local `127.0.0.1:7755`, Tailscale Funnel `/top`).
- **Agente:** `top` (`agent:top:*`), com isolamento de estado em `top-chats.json` e `top-queue.json`.
- **Recursos:** AutenticaÃ§Ã£o (`Basic Auth` + cookie `top_session` + device token + rate limit), Chats 50/50 com sidebar de sessÃµes, fila persistente `/goal` + SSE, MissÃµes (`missions.sqlite`), Modelos & Benchmarks (`telemetry.sqlite`), Generative UI declarativa (`ia-chart`, `ia-table`, `ia-cards`, `ia-timeline`), tema claro/escuro e PWA.
- **Mini-PC Ollama Local:** Mantido **desativado** (`PORT_11434_OPEN=False`, provedor `ollama` ausente).

## 2. VerificaÃ§Ã£o das LLMs (12/27 OK no teste `redor.app`)

| Modelo | NÃ³ | Status | Tempo (s) | Gen (t/s) | PP (t/s) | Resumo |
|---|---|---|---:|---:|---:|---|
| `freelm/tools` | nuvem | **FAIL** | 4.34 | N/D | N/D | Empty reply |
| `freelm/auto` | nuvem | **FAIL** | 4.64 | N/D | N/D | Empty reply |
| `freelm/fast` | nuvem | **FAIL** | 3.39 | N/D | N/D | Empty reply |
| `freelm/reasoning` | nuvem | **FAIL** | 13.07 | N/D | N/D | Empty reply |
| `ollama-avell/lfm2.5-thinking:1.2b` | avell | **FAIL** | 16.81 | N/D | N/D | Empty reply |
| `ollama-avell/gemma3:1b` | avell | **OK** | 21.47 | 94.28 | 465.65 | [ollama-avell__gemma3_1b.md](redor-summaries/ollama-avell__gemma3_1b.md) |
| `ollama-avell/qwen2.5:1.5b` | avell | **OK** | 19.23 | 89.62 | 338.52 | [ollama-avell__qwen2.5_1.5b.md](redor-summaries/ollama-avell__qwen2.5_1.5b.md) |
| `ollama-avell/qwen3.5:0.8b` | avell | **FAIL** | 30.25 | N/D | N/D | Empty reply |
| `ollama-avell/llama3.2:1b` | avell | **OK** | 31.80 | 94.88 | 440.08 | [ollama-avell__llama3.2_1b.md](redor-summaries/ollama-avell__llama3.2_1b.md) |
| `ollama-avell/nemotron-mini:4b` | avell | **OK** | 44.28 | 18.05 | 157.65 | [ollama-avell__nemotron-mini_4b.md](redor-summaries/ollama-avell__nemotron-mini_4b.md) |
| `ollama-avell/nemotron-3-nano:4b` | avell | **OK** | 63.53 | 15.84 | 113.91 | [ollama-avell__nemotron-3-nano_4b.md](redor-summaries/ollama-avell__nemotron-3-nano_4b.md) |
| `ollama-avell/qwen2.5-coder:3b` | avell | **OK** | 38.93 | 53.74 | 178.33 | [ollama-avell__qwen2.5-coder_3b.md](redor-summaries/ollama-avell__qwen2.5-coder_3b.md) |
| `ollama-avell/llama3.2:3b` | avell | **OK** | 41.32 | 31.6 | 165.88 | [ollama-avell__llama3.2_3b.md](redor-summaries/ollama-avell__llama3.2_3b.md) |
| `ollama-avell/exaone-deep:2.4b` | avell | **OK** | 34.37 | 66.09 | 230.54 | [ollama-avell__exaone-deep_2.4b.md](redor-summaries/ollama-avell__exaone-deep_2.4b.md) |
| `ollama-avell/gemma4:e2b` | avell | **FAIL** | 90.02 | N/D | N/D | The operation was aborted due to timeout |
| `ollama-avell/qwen3.5:2b` | avell | **FAIL** | 67.19 | N/D | N/D | Empty reply |
| `ollama-avell/deepseek-r1:1.5b` | avell | **OK** | 27.43 | 92.39 | 323.98 | [ollama-avell__deepseek-r1_1.5b.md](redor-summaries/ollama-avell__deepseek-r1_1.5b.md) |
| `ollama-avell/qwen2.5-coder:1.5b` | avell | **OK** | 22.89 | 91.97 | 337.46 | [ollama-avell__qwen2.5-coder_1.5b.md](redor-summaries/ollama-avell__qwen2.5-coder_1.5b.md) |
| `ollama-avell/functiongemma:270m` | avell | **OK** | 8.57 | 216.2 | 1584.43 | [ollama-avell__functiongemma_270m.md](redor-summaries/ollama-avell__functiongemma_270m.md) |
| `ollama-avell/gemma3:270m` | avell | **OK** | 9.05 | 216.65 | 1596.63 | [ollama-avell__gemma3_270m.md](redor-summaries/ollama-avell__gemma3_270m.md) |
| `ollama-2060/nemotron-3-nano:4b` | ollama-2060 | **NOT_TESTED** | - | N/D | N/D | - |
| `ollama-2060/qwen3.5:4b` | ollama-2060 | **NOT_TESTED** | - | N/D | N/D | - |
| `xiaomi-llm/lfm2.5-1.2b` | xiaomi-llm | **NOT_TESTED** | - | N/D | N/D | - |
| `xiaomi-llm/qwen2.5-1.5b` | xiaomi-llm | **NOT_TESTED** | - | N/D | N/D | - |
| `xiaomi-llm/qwen2.5-coder-1.5b` | xiaomi-llm | **NOT_TESTED** | - | N/D | N/D | - |
| `xiaomi-llm/qwen2.5-3b` | xiaomi-llm | **NOT_TESTED** | - | N/D | N/D | - |
| `xiaomi-llm/llama3.2-1b` | xiaomi-llm | **NOT_TESTED** | - | N/D | N/D | - |

