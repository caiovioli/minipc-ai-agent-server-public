# Benchmarks AVELL — GTX 1650 4 GB (`16/16` Modelos Homologados, `2026-12-17`)

- **Host:** `AVELL-CAIO` (i5-10300H, 32 GB RAM, NVIDIA GTX 1650 4 GB, Ollama `0.40.23` via túnel `127.0.0.1:11435`).
- **Metodologia:** Execução sequencial (`benchmark-avell.mjs`), `num_ctx: 4096`, `num_predict: 128`, prompt fixo em PT-BR, descarga imediata (`keep_alive: 0`) após cada modelo (`0` modelos presos em VRAM ao final).

| Modelo | Gen T/s | PP T/s | TTFT (ms) | VRAM (MB) | GPU % |
|---|---:|---:|---:|---:|---:|
| `lfm2.5-thinking:1.2b` | **155.00** | 151.20 | 13276 | 811 | 100% |
| `functiongemma:270m` | **132.85** | 293.63 | 7414 | 310 | 100% |
| `gemma3:270m` | **117.79** | 0.63 | 79884 | 310 | 100% |
| `llama3.2:1b` | **104.63** | 278.41 | 29339 | 1448 | 100% |
| `gemma3:1b` | **103.22** | 2.53 | 27124 | 839 | 100% |
| `deepseek-r1:1.5b` | **100.71** | 124.83 | 22023 | 1115 | 100% |
| `qwen2.5:1.5b` | **98.51** | 189.12 | 2407 | 1115 | 100% |
| `qwen3.5:0.8b` | **97.82** | 97.71 | 27213 | 519 | 100% |
| `qwen2.5-coder:1.5b` | **89.30** | 154.82 | 19180 | 1115 | 100% |
| `exaone-deep:2.4b` | **76.46** | 123.11 | 30212 | 1790 | 100% |
| `qwen2.5-coder:3b` | **59.91** | 117.87 | 2681 | 2063 | 100% |
| `llama3.2:3b` | **45.83** | 113.64 | 44155 | 2239 | 80% |
| `gemma4:e2b` | **44.82** | 118.06 | 88259 | 318 | 100% |
| `nemotron-mini:4b` | **32.27** | 58.91 | 35804 | 2236 | 70% |
| `qwen3.5:2b` | **30.27** | 73.50 | 52082 | 1777 | 63% |
| `nemotron-3-nano:4b` | **21.86** | 40.58 | 43532 | 2249 | 73% |
