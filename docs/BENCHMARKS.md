# Consolidação de Benchmarks (`docs/BENCHMARKS.md`)
**Última atualização:** 2026-12-25
**Escopo:** Índice consolidado de benchmarks executados nos nós MINI-PC, LIAN-LI, AVELL e Xiaomi Redmi Note 12 4G.

---

## 1. Visão Geral dos Benchmarks

| Nó | Hardware | Suite / Script | Documentação Detalhada |
|---|---|---|---|
| **MINI-PC** (`<HOSTNAME>`) | CPU-only (Ollama `v0.40.22`, **atualmente suspenso**) | `C:\ai-server\benchmarks\minipc-bench.mjs` (`benchmarks/mini-pc/`) | [docs/BENCHMARKS_MINIPC.md](BENCHMARKS_MINIPC.md) |
| **LIAN-LI** (`<LIANLI_HOSTNAME>`) | RTX 2060 6 GB (`ollama-2060`) | `benchmarks/lian-li/run-benchmark.mjs` | [docs/BENCHMARKS_LIANLI.md](BENCHMARKS_LIANLI.md) |
| **AVELL** | GPU Notebook (`ollama-avell`) | `scripts/benchmark-avell.mjs` | [docs/BENCHMARKS_AVELL.md](BENCHMARKS_AVELL.md) |
| **Xiaomi Redmi Note 12 4G** | Mobile Termux (`xiaomi-llm`) | `scripts/verify-all-llms-redor.mjs` | [docs/XIAOMI_REDMI_NOTE_12_BENCHMARK_2026-12-17.md](XIAOMI_REDMI_NOTE_12_BENCHMARK_2026-12-17.md) |

---

## 2. Resultados Chave — MINI-PC CPU (`C:\ai-server\benchmarks\REPORT.md`, 2026-12-17)

| Modelo | Disco (GiB) | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | PT-BR Score | Tools | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `lfm2.5-thinking:1.2b` | 0.68 | 1667.6 | 11246.0 | 92.09 | 21.63 | 0 | 100 | OK |
| `gemma3:1b` | 0.75 | 2089.0 | 513.95 | 170.68 | 18.45 | 75 | N/A | OK |
| `qwen2.5:1.5b` | 0.92 | 2354.2 | 139.40 | 1077.68 | 15.56 | 85 | 100 | OK (Recomendado CPU) |
| `qwen3.5:0.8b` | 1.23 | 3744.1 | 190.65 | 376.13 | 11.73 | 85 | 100 | OK |

> **Nota operacional:** Apesar de `qwen2.5:1.5b` ter sido o melhor modelo CPU no MINI-PC, a inferência local na porta `11434` foi posteriormente **suspensa pelo proprietário**, transferindo cargas locais para `ollama-avell` (`11435`) e `ollama-2060` (`11436`).

---

## 3. Verificação Multi-LLM (`redor.app` + Telemetria)

- Resultados estruturados: `C:\ai-server\state\redor-verification-results.json` e `docs/redor-summaries/`.
- Relatório consolidado: [docs/TOP_COMMAND_CENTER_AND_LLM_VERIFICATION_2026-12-17.md](TOP_COMMAND_CENTER_AND_LLM_VERIFICATION_2026-12-17.md) (27 LLMs não-minipc verificados).

