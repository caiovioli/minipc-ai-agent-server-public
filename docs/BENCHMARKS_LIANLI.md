# Benchmarks Locais GPU/CPU — LIAN-LI (`DESKTOP-GHRDRAG`)

Documento canônico da infraestrutura de benchmarks reproduzíveis no nó **LIAN-LI**, equipado com **NVIDIA GeForce RTX 2060 (6 GB VRAM)**, **AMD Ryzen 5 4600G** e **16 GB de RAM**.

---

## 1. Infraestrutura e Armazenamento no Disco `Z:`

- **Motor Local:** Ollama `v0.40.22` (`127.0.0.1:11434`, `OLLAMA_CONTEXT_LENGTH=32768`, `OLLAMA_KV_CACHE_TYPE=q8_0`, `OLLAMA_FLASH_ATTENTION=1`).
- **Armazenamento sem duplicação:** Todos os blobs e manifests foram migrados para `Z:\AI\ia-first\ollama-models` (`OLLAMA_MODELS=Z:\AI\ia-first\ollama-models`) com junction em `C:\Users\VIOLI\.ollama\models`, reutilizando o modelo `qwen3.5:4b` pré-existente.
- **Preservação de Serviços:** OpenClaw Gateway (`127.0.0.1:18789`), túnel SSH do MINI-PC e processos do proprietário mantidos intactos. O modelo padrão do OpenClaw **não** foi alterado automaticamente.
- **Executor Reutilizável:** Implementado em Node.js ESM puro sem dependências externas:
  - [benchmarks/lian-li/run-benchmark.mjs](../benchmarks/lian-li/run-benchmark.mjs)
  - [benchmarks/lian-li/lib/telemetry.mjs](../benchmarks/lian-li/lib/telemetry.mjs) (coleta `nvidia-smi`, contadores WDDM `Dedicated Usage` vs `Shared Usage` da RTX 2060, RAM total/incremental, RAM de processos `ollama`/`llama-server`, CPU %, split CPU/GPU via `/api/ps` e guarda térmica/RAM).
  - [benchmarks/lian-li/lib/suites.mjs](../benchmarks/lian-li/lib/suites.mjs) (conversação PT-BR, raciocínio com JSON, `tools` positivo/negativo, programação JS com 6 testes unitários executáveis e probe de contexto).

---

## 2. Catálogo Oficial Confirmado (11 Modelos, Sem Variantes Cloud)

| Modelo | Tag Oficial Ollama | Quantização | Tamanho (GiB) | Parâmetros |
|---|---|---|---:|---|
| LFM2.5 Thinking 1.2B | `lfm2.5-thinking:1.2b` | `Q4_K_M` | 0.68 | 1.2B |
| Qwen3.5 0.8B | `qwen3.5:0.8b` | `Q8_0` | 1.23 | 0.8B |
| Qwen2.5 Coder 3B | `qwen2.5-coder:3b` | `Q4_K_M` | 1.80 | 3.1B |
| Qwen3.5 2B | `qwen3.5:2b` | `Q8_0` | 2.50 | 1.9B |
| Nemotron 3 Nano 4B | `nemotron-3-nano:4b` | `Q4_K_M` | 2.64 | 4.0B |
| Qwen3.5 4B | `qwen3.5:4b` | `Q4_K_M` | 3.10 | 4.2B |
| Gemma 4 E2B | `gemma4:e2b` | `Q4_K_M` | 4.27 | 4.6B |
| Qwen2.5 Coder 7B | `qwen2.5-coder:7b` | `Q4_K_M` | 4.36 | 7.6B |
| LFM2.5 8B-A1B | `lfm2.5:8b-a1b-q4_K_M` | `Q4_K_M` | 4.80 | 8.5B (1.5B ativo) |
| Qwen3.5 9B | `qwen3.5:9b` | `Q4_K_M` | 6.10 | 9.0B |
| Gemma 4 E4B | `gemma4:e4b` | `Q4_K_M` | 6.13 | 7.5B |

---

## 3. Resultados Reais Medidos até o Momento (`ctx = 4096`)

> **Estado atual:** Triagem **parcial** (4 de 11 modelos medidos no LIAN-LI). Dados completos em [benchmarks/lian-li/results.json](../benchmarks/lian-li/results.json) e [benchmarks/lian-li/results.csv](../benchmarks/lian-li/results.csv).

| Modelo | Modo / Tier | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | VRAM (MiB) | Shared GPU (MiB) | GPU % | RAM Incr (MB) | Conv | Reason | Tools | Code | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `qwen3.5:4b` | GPU (`hdd_z`) | 42128.1 | 365.7 | 1036.76 | **56.82** | 4545 | 868.2 | 100% | 1991.2 | **100** | 40 | **100** | **100** (6/6) | `OK` |
| `qwen3.5:0.8b` | GPU (`hdd_z`) | 69112.2 | 171.8 | 2222.94 | **106.18** | 2390 | 926.8 | 100% | 635.0 | **100** | 40 | **100** | 0 | `OK` |
| `qwen2.5-coder:3b` | GPU (`hdd_z`) | 42629.4 | 122.1 | 3515.83 | **76.29** | 2856 | 591.2 | 100% | 3721.6 | **100** | **100** | 50 | 0 | `LOW_RAM (470.1 MB < 900 MB)` |
| `lfm2.5-thinking:1.2b` | GPU (`nvme_c_delta`) | 7945.1 | 142.1 | 1661.80 | **208.78** | 1740 | 1012.2 | 100% | 1168.8 | 0 | 0 | **100** | 0 | `OK` (`thinking` forçado) |
| `lfm2.5-thinking:1.2b` | CPU-only (`nvme_c`) | 14040.9 | 18118.4 | 207.56 | 36.41 | 751 | 610.6 | 0% | -409.1 | 0 | — | **100** | — | `OK` (`thinking` forçado) |

### Achados e Falhas Registradas
1. **Orçamento de `thinking` vs `num_predict`:** No `qwen3.5:4b`, com `thinking` ativado por padrão e `num_predict` curto (`320–2048`), o modelo consumia todo o orçamento em `message.thinking` antes de emitir resposta. Usar `think: false` em tarefas diretas resolveu o problema (`conv=100`, `coding=100` nos 6 testes unitários). Já `lfm2.5-thinking:1.2b` mantém `thinking` forçado (`316–320` tokens).
2. **Pressão de RAM com desktop ativo:** Em `qwen2.5-coder:3b`, o pico de RAM atingiu `15642.2 MB` de `16112.3 MB` (`470.1 MB` livres), acionando corretamente a guarda `LOW_RAM` sem encerrar processos do proprietário.
3. **Cold load em HDD (`Z:`):** Modelos em `Z:\` apresentaram cold load entre `42s` e `69s` (vs `7,9s–14s` em NVMe `C:` para `lfm2.5-thinking:1.2b`).
4. **Interrupção da fila:** A execução em lote parou após `lfm2.5-thinking:1.2b` com erro de arquivo em uso (`Cannot archive lfm2.5-thinking:1.2b: llama-server or Ollama still holds model loaded`), deixando 7 candidatos pendentes (`qwen3.5:2b`, `nemotron-3-nano:4b`, `gemma4:e2b`, `qwen2.5-coder:7b`, `lfm2.5:8b-a1b-q4_K_M`, `qwen3.5:9b`, `gemma4:e4b`).

---

## 4. Próximos Passos (Pendentes)
- Retomar triagem em `4096` para os 7 candidatos restantes no LIAN-LI.
- Eliminar candidatos inviáveis por OOM/spillover severo ou baixa qualidade.
- Executar expansão de contexto (`2048, 8192, 16384, 24576, 32768`) apenas nos modelos homologados.
