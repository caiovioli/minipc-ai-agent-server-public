# Benchmark & Homologação — Xiaomi Redmi Note 12 4G (Termux + llama.cpp)

**Data:** 2026-12-17  
**Dispositivo:** Xiaomi Redmi Note 12 4G (`192.168.31.137`, `aarch64 Android`, 8 GB RAM, Adreno 610)  
**Timeout OpenClaw:** `agents.defaults.timeoutSeconds = 300`

---

## 1. Otimização de Hardware (CPU vs GPU vs CPU+GPU)

Testado com `LFM2.5-1.2B-Q4_K_M.gguf` (`694.76 MiB`):

| Runtime / Backend | Threads | `ngl` | Prompt (`pp`) | Geração (`tg`) | Resultado |
|---|---:|---:|---:|---:|---|
| `b13385-generic` (CPU-only) | 1 | 0 | `5.55 t/s` (`pp64`) | `4.30 t/s` (`tg32`) | OK |
| `b13385-generic` (CPU-only) | 4 | 0 | `9.58 t/s` (`pp128`) | `3.22 t/s` (`tg32`) | OK |
| **`b13385-generic` (CPU-only)** | **6** | **0** | **`10.87 t/s` (`pp128`)** | **`12.60 t/s` (`tg32`)** | **Vencedor** |
| `b13385-opencl-wg64-r3` (GPU OpenCL) | 1 | 99 | `0.76 t/s` (`pp8`) | `0.62 t/s` (`tg4`) | Muito lento |
| `b13385-opencl-wg64-r3` (CPU+GPU híbrido) | 4 | 4 | — | — | Timeout / falha |
| `Vulkan0` (Adreno 610) | 1 | 99 | — | — | Segfault (`no 16-bit storage`) |

**Conclusão de hardware:** `b13385-generic` **CPU-only com `-t 6`** é a configuração ideal no Redmi Note 12 4G.

---

## 2. Benchmark dos 5 Modelos (`CPU -t 6`)

| Modelo | Arquivo GGUF | Tamanho | `pp128` | `tg32` |
|---|---|---:|---:|---:|
| `llama3.2-1b` | `Llama-3.2-1B-Instruct-Q4_K_M.gguf` | 771 MB | **21.35 t/s** | 11.15 t/s |
| `qwen2.5-coder-1.5b` | `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf` | 1.1 GB | 16.65 t/s | 8.82 t/s |
| `qwen2.5-1.5b` | `Qwen2.5-1.5B-Instruct-Q4_K_M.gguf` | 1.1 GB | 16.53 t/s | 9.14 t/s |
| `lfm2.5-1.2b` | `LFM2.5-1.2B-Q4_K_M.gguf` | 698 MB | 10.87 t/s | **12.60 t/s** |
| `qwen2.5-3b` | `Qwen2.5-3B-Instruct-Q4_K_M.gguf` | 2.0 GB | 7.31 t/s | 4.71 t/s |

---

## 3. Teste Real no OpenClaw `/top` (`timeout = 300s`, `redor.app` + `exec` + GitHub)

| Modelo | Resultado no `/top` (`300s`) | Motivo |
|---|---|---|
| `xiaomi-llm/llama3.2-1b` | **TIMEOUT** (`308.8s`) | Prompt de sistema do OpenClaw (~5.5K tokens) + tool-calling excede 300s na CPU móvel |
| `xiaomi-llm/qwen2.5-1.5b` | **TIMEOUT** (`308.9s`) | Idem |
| `xiaomi-llm/qwen2.5-coder-1.5b` | **TIMEOUT** (`306.8s`) | Idem |
| `xiaomi-llm/lfm2.5-1.2b` | **TIMEOUT** (`306.9s`) | Idem |
| `xiaomi-llm/qwen2.5-3b` | **TIMEOUT** (`305.7s`) | Idem |

**Vencedores no critério OpenClaw `/top` (`<= 300s` com `redor.app` + GitHub):** **Nenhum dos 5 modelos** concluiu o turno completo do OpenClaw `/top` dentro de `300s`, devido ao tamanho do prompt de sistema do `/top` (~5.500 tokens). Pela API direta (`http://192.168.31.137:8080`), o Xiaomi responde em ~1,2s para prompts curtos.
