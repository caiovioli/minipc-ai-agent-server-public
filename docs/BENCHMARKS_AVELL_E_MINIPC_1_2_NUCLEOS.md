# Aprendizado Empírico: Benchmarks Mini-PC (1 e 2 Núcleos) e Avell GPU (2026-12-26)

## 1. Descoberta sobre Processos e Hardware
- **Mini-PC (`i5-4590T`, 4 núcleos / `15.9 GB` RAM):**
  - Havia 4 processos do FiveM/MariaDB rodando em segundo plano (`cfx-server` nas portas `30120`, `30121`, `30122` e `mariadbd` na `3307`) e 8 Scheduled Tasks com autostart. Todos foram encerrados e desabilitados.
  - A porta `11434` (Ollama Mini-PC) permanece suspensa pela regra global. Testes locais no Mini-PC foram feitos isoladamente via `llama-server.exe` (`llama.cpp b13721`, porta `11438`) com `--threads 1`/`2`, `ProcessorAffinity` travado (`1` ou `3`), `BelowNormal` e watchdog rígido de `180s`.
- **Avell (`192.168.31.224`, túnel `127.0.0.1:11435`):**
  - GPU `NVIDIA GeForce GTX 1650` (`4.096 MiB` VRAM total; `~2.620 MiB` livres), `31,8 GB` RAM (`11,7 GB` livres), `D:` com `239,7 GB` livres e `C:` com apenas `18,5 GB` livres antes da limpeza.

---

## 2. Resultados no Mini-PC (`llama-server.exe`, 10 testes de sanidade)

### Com 1 Núcleo (`--threads 1`, `ProcessorAffinity=1`)
| Modelo | Disco | Sanidade | Velocidade | Latência | RAM Pico |
|---|---:|---:|---:|---:|---:|
| `qwen2.5:1.5b` | `940 MB` | **7/10** | `5.95 t/s` | `3.47s` | `1.693 MB` |
| `gemma3:1b` | `769 MB` | **7/10** | `6.04 t/s` | `3.83s` | — |
| `Llama-3.2-1B-Instruct-Q4_K_M` | `770 MB` | `6/10` | **7.81 t/s** | `3.03s` | `1.394 MB` |
| `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M` | `940 MB` | `6/10` | `6.15 t/s` | `3.47s` | — |
| `SmolLM2-1.7B-Instruct-Q4_K_M` | `1.007 MB` | `5/10` | `5.59 t/s` | `5.39s` | `2.266 MB` |
| `qwen3.5:0.8b` | `774 MB` | `4/10` | `6.88 t/s` | `3.89s` | `1.226 MB` |
| `qwen3.5:2b` | `1.919 MB` | `7/10` | `3.39 t/s` | `7.16s` | `2.447 MB` |
| `lfm2.5-thinking:1.2b` | `697 MB` | `boot_failed` | — | — | — |

### Com 2 Núcleos (`--threads 2`, `ProcessorAffinity=3`, deixando 2 núcleos livres)
| Modelo | Disco | Sanidade | Velocidade | Latência | RAM Pico |
|---|---:|---:|---:|---:|---:|
| **`gemma-4-E2B-it-Q4_K_M`** | `2.963 MB` | **9/10** | `4.23 t/s` | `3.94s` | `3.894 MB` |
| **`Qwen2.5-3B-Instruct-Q4_K_M`** *(Escolhido)* | `1.841 MB` | **9/10** | `3.69 t/s` | `5.03s` | **`2.423 MB`** |
| `gemma3:1b` | `769 MB` | `7/10` | `10.30 t/s` | `2.25s` | `983 MB` |
| `qwen2.5:1.5b` | `940 MB` | `7/10` | `10.22 t/s` | `2.22s` | `1.692 MB` |
| `Qwen3-1.7B-Q4_K_M` | `1.056 MB` | `7/10` | `7.56 t/s` | `4.55s` | `2.066 MB` |
| `Llama-3.2-1B-Instruct-Q4_K_M` | `770 MB` | `6/10` | `11.97 t/s` | `1.87s` | `1.390 MB` |
| `microsoft_Phi-4-mini-instruct-Q4_K_M` | `2.376 MB` | `6/10` | `2.81 t/s` | `6.54s` | `4.022 MB` |

---

## 3. Resultados na Avell GPU (`127.0.0.1:11435`, 11 modelos testados)
- **Top 3 mantido na Avell:**
  1. `qwen2.5-coder:3b` (`1.841 MB`, `7–8/10`, `41.5–58.7 t/s`, `0.43–1.12s`/resp.)
  2. `gemma3:1b` (`769 MB`, `7–8/10`, `92.8–93.9 t/s`, `0.46–1.63s`/resp.)
  3. `qwen2.5:1.5b` (`940 MB`, `7/10`, `74.6–96.0 t/s`, `0.33–1.92s`/resp.)
- **Descartados da Avell (8 modelos):** `exaone-deep:2.4b` (`1–3/10`), `deepseek-r1:1.5b` (`0/10`), `lfm2.5-thinking:1.2b` (`0–5/10`), `qwen2.5-coder:1.5b` (`6/10`), `llama3.2:1b` (`4–6/10`), `qwen3.5:0.8b` (`5/10`), `functiongemma:270m` (`3–4/10`), `gemma3:270m` (`4/10`).

---

## 4. Lições Aprendidas (Regra de Ouro)
1. **Modelos `thinking` pequenos (`1.2B–2.4B`) são péssimos para orquestração rápida:** `deepseek-r1:1.5b`, `exaone-deep:2.4b` e `lfm2.5-thinking:1.2b` consomem os tokens pensando (`<think>`) e falham em respostas curtas (`0–5/10`).
2. **2 núcleos físicos no Mini-PC dobram a velocidade sem travar a máquina:** `gemma3:1b` e `qwen2.5:1.5b` saltaram de `~6 t/s` para `>10 t/s` (`+70%`) deixando 2 núcleos livres.
3. **Na faixa `3B Q4_K_M`, `Qwen2.5-3B-Instruct` é o melhor equilíbrio:** atinge `9/10` de sanidade usando `2,42 GB` de RAM (1,47 GB a menos que `gemma-4-E2B-it`) e cabe inteiro na VRAM livre da `GTX 1650` da Avell (`2,62 GB` livres).
4. **Modelos `1B–1.5B` servem apenas para triagem/extração/JSON:** nenhum acertou Lua FiveM corretamente; código complexo e decisões críticas devem ir para `3B+` / `FreeLM (27B–550B)` / `DeepSeek`.
