# Benchmarks Locais CPU â€” MINI-PC (`DESKTOP-H99S3IU`)

Documento canÃ´nico do benchmark de modelos locais em CPU no servidor **MINI-PC** (`<MINIPC_LAN_IP>`), incluindo instalaÃ§Ã£o do Ollama CPU-only, resultados reais em portuguÃªs do Brasil (PT-BR), suporte a chamadas de ferramentas e integraÃ§Ã£o no OpenClaw.

---

## 1. Ambiente e ConfiguraÃ§Ã£o

- **Host:** `DESKTOP-H99S3IU` (`<MINIPC_LAN_IP>`)
- **CPU:** Intel Core i5-4590T @ 2.00 GHz (4 cores / 4 threads, sem GPU dedicada)
- **RAM:** 15,91 GB totais (`5,93 GB` livres na linha de base, preservando FiveM, MariaDB, OpenCode e FreeLM)
- **Armazenamento:** Disco `C:` (`98,53 GB` livres na linha de base)
- **Motor Local:** Ollama `v0.40.22` (bundle CPU-only implantado em `C:\ai-server\ollama\`, escutando exclusivamente em `127.0.0.1:11434`)
- **VariÃ¡veis de Ambiente (`User`):**
  - `OLLAMA_HOST=127.0.0.1:11434`
  - `OLLAMA_MAX_LOADED_MODELS=1`
  - `OLLAMA_NUM_PARALLEL=1`
  - `OLLAMA_KEEP_ALIVE=3m`
  - `OLLAMA_KV_CACHE_TYPE=q8_0`
  - `OLLAMA_FLASH_ATTENTION=1`

---

## 2. Metodologia (`minipc-bench.mjs`)

- **ExecuÃ§Ã£o:** 1 modelo carregado por vez (`keep_alive: 0` entre modelos), contexto `2048`, `think: false` (com fallback automÃ¡tico quando o modelo nÃ£o suporta o parÃ¢metro).
- **Cold vs Warm:** 1 chamada fria para medir `load_duration` e `cold_ttft_ms`, seguida de 3 repetiÃ§Ãµes quentes em:
  1. `pt_chat`: explicaÃ§Ã£o concisa em portuguÃªs do Brasil (avalia naturalidade, idioma PT-BR e ausÃªncia de vazamento CJK).
  2. `pt_instruct`: resposta estruturada em PT-BR com exatamente 3 itens + recomendaÃ§Ã£o final.
  3. `tools_check`: chamada nativa de ferramenta (`get_system_health`) via `/api/chat`.
- **Artefatos brutos/estruturados:** [benchmarks/mini-pc/results.json](../benchmarks/mini-pc/results.json), [benchmarks/mini-pc/results.csv](../benchmarks/mini-pc/results.csv), [benchmarks/mini-pc/REPORT.md](../benchmarks/mini-pc/REPORT.md) e [benchmarks/mini-pc/minipc-bench.mjs](../benchmarks/mini-pc/minipc-bench.mjs).

---

## 3. Resultados Reais Medidos (2026-12-17)

| Modelo | Disco (GiB) | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | RAM Incr (MB) | Inf RAM (MB) | CPU Pico | PT-BR Score | Tools | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `qwen2.5:1.5b` | 0.92 | 2354.2 | 139.40 | 1077.68 | **15.56** | 978.6 | 1099.3 | 33% | **85** | **100** | `OK` |
| `qwen3.5:0.8b` | 1.23 | 3744.1 | 190.65 | 376.13 | 11.73 | 1540.8 | 1658.6 | 34% | **85** | **100** | `OK` |
| `gemma3:1b` | 0.75 | 2089.0 | 513.95 | 170.68 | 18.45 | 853.5 | 903.7 | 36% | 75 | N/A (nÃ£o suportado) | `OK` |
| `lfm2.5-thinking:1.2b` | 0.68 | 1667.6 | 11246.00 | 92.09 | 21.63 | 906.4 | 813.2 | 34% | 0 | 100 | `OK` (`thinking` forÃ§ado esgotou `num_predict`) |
| `llama3.2:1b` | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | `PULL_FAIL` (DNS `no such host` no R2/registry) |
| `qwen2.5:3b` | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | `PULL_FAIL` (DNS `lookup registry.ollama.ai: no such host`) |
| `qwen3.5:2b` | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | â€” | `PULL_FAIL` (DNS `lookup registry.ollama.ai: no such host`) |

### ObservaÃ§Ãµes Reais das Respostas em PortuguÃªs
- **`qwen2.5:1.5b`:** Respostas claras, gramaticalmente corretas em portuguÃªs e aderentes Ã s instruÃ§Ãµes (`85/100`), com `15,56 t/s`, TTFT quente de `139,4 ms` e `100/100` em chamada de ferramentas.
- **`qwen3.5:0.8b`:** TambÃ©m obteve `85/100` em PT-BR e `100/100` em tools, porÃ©m mais lento em CPU (`11,73 t/s`) e com maior consumo de RAM (`1540,8 MB` incremental) por ser `Q8_0` com projetor multimodal embutido.
- **`gemma3:1b`:** RÃ¡pido (`18,45 t/s`) e econÃ´mico em RAM (`853,5 MB`), bom portuguÃªs conversacional (`75/100`), porÃ©m **nÃ£o suporta `tools` nativas** no Ollama (`N/A`), inviÃ¡vel como agente OpenClaw com ferramentas.
- **`lfm2.5-thinking:1.2b`:** Embora atinja `21,63 t/s` e suporte `tools`, ignora `think: false` e consome o orÃ§amento de tokens no bloco de raciocÃ­nio antes de emitir resposta em conversaÃ§Ã£o curta (`PT-BR Score = 0`).

---

## 4. IntegraÃ§Ã£o no OpenClaw do MINI-PC

- Backup prÃ©vio salvo em `C:\ai-server\backups\openclaw-ollama-20261216-212727\openclaw.json`.
- Provedor `ollama` (`http://127.0.0.1:11434`, `api: "ollama"`, `contextWindow: 8192`, `maxTokens: 1024`, custo `0`) adicionado em `C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json` preservando integralmente `freelm` (`agents.defaults.model.primary = freelm/tools`), FiveM, MariaDB e OpenCode.
- Validado via `openclaw config validate` (`Config valid`) e `openclaw models list --all --provider ollama` (`Local = yes`, `Auth = yes`).

---

## 5. RecomendaÃ§Ã£o para o MINI-PC

1. **Modelo local recomendado (PT-BR + OpenClaw + Tools):** **`ollama/qwen2.5:1.5b`** (`15,56 t/s`, `139 ms` TTFT, `978 MB` RAM incremental, `PT-BR 85/100`, `Tools 100/100`).
2. **Alternativa leve com tools:** `ollama/qwen3.5:0.8b` (`11,73 t/s`, `Tools 100/100`).
3. **Chat simples sem ferramentas:** `ollama/gemma3:1b` (`18,45 t/s`, `853 MB` RAM incremental).
4. **PendÃªncia:** Repetir os pulls de `llama3.2:1b`, `qwen2.5:3b` e `qwen3.5:2b` quando a resoluÃ§Ã£o DNS externa no MINI-PC estiver estÃ¡vel.

