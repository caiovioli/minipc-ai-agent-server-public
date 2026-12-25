# IA-FIRST — Benchmark Adaptativo em NVMe e Armazenamento Inteligente (LIAN-LI)

**Data de atualização:** 2026-12-17  
**Host:** `LIAN-LI` (Windows 11, 16 GB RAM, NVIDIA RTX 2060 6 GB VRAM, NVMe `C:` + HDD `Z:`)  
**Repositório canônico:** `caiovioli/minipc-ai-agent-server`

---

## 1. Arquitetura de Armazenamento Inteligente (NVMe `C:` + Arquivo HDD `Z:`)

- **NVMe Principal (`C:\Users\VIOLI\.ollama\models`)**: diretório real no NVMe (antiga junção NTFS removida com segurança preservando o conteúdo do `Z:`), com `OLLAMA_MODELS=C:\Users\VIOLI\.ollama\models` e carregamento automático atualizado em `scripts/ia-first.ps1`.
- **Reserva Mínima Garantida**: `MIN_C_FREE_GIB = 40` GiB livres no `C:` (atualmente **181,32 GiB livres**). Qualquer download ou hidratação que viole a reserva de 40 GiB é bloqueado com `DISK_RESERVE_BLOCKED`.
- **Arquivo Secundário HDD (`Z:\AI\ia-first\ollama-models`)**: preserva integralmente os 4 modelos já baixados (`qwen3.5:4b`, `lfm2.5-thinking:1.2b`, `qwen3.5:0.8b`, `qwen2.5-coder:3b`, totalizando `520,46 GiB` livres no `Z:`), evitando re-downloads e sem exclusão definitiva de pesos.
- **Módulo Seguro `benchmark/lib/storage.mjs`**:
  - Validação de manifest + tamanho + **SHA-256** em streaming (`verifyModelIntegrity`) antes de qualquer limpeza no NVMe.
  - Proteção de blobs compartilhados entre manifests (`referencedBlobs` em `archiveAndPruneFromNvme`) e verificação de processos `llama-server.exe` / `/api/ps` antes de mover ou remover arquivos.
  - Hidratação sob demanda do `Z:` para o `C:` (`hydrateFromArchive` e comando `node run-benchmark.mjs restore --model <id>`).
  - Reconciliação automática (`reconcileNvmeStorage`): mantém no NVMe apenas os pesos necessários aos campeões provisórios (sem duplicação quando um modelo vence mais de uma categoria).

---

## 2. Evolução da Suíte e Classificação Dinâmica

- **Separação de `think_mode`**: `think: false` explicitado nas suítes padrão (`conv_pt`, `reasoning`, `tools_call`, `tools_no_call`, `coding`, `supervisor_delegation`), registrando `think_mode: "forced_on"` quando o modelo emite tokens de raciocínio mesmo com `think: false` (caso de `lfm2.5-thinking:1.2b`).
- **Nova Suíte `supervisor_delegation`**: avalia interpretação de comando, detecção de erro operacional (`disk_c_free_gb: 38 < 40`), consulta aos modelos disponíveis, delegação ao `opencode/mimo-v2.6-flash-free` e relatório em PT-BR.
- **Avaliação Exclusivamente CPU (`exec_mode: "cpu_only"`, `num_gpu: 0`)**: executada para modelos até 3,5 GiB com as suítes de supervisor IA-FIRST (`getSupervisorCpuSuites()`).
- **Classificação Dinâmica (`benchmark/results/champions.json`)**: atualizada a cada modelo avaliado, mantendo dois campeões provisórios no NVMe (Inteligência e Economia/Supervisor).

---

## 3. Resultados Coletados até o Momento (Contexto 4096)

### Triagem GPU (`exec_mode = gpu`)

| Modelo | Tier | Think | Quant | Disco (GiB) | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | VRAM (MiB) | Shared (MiB) | Temp (C) | Power (W) | RAM Incr (MB) | Conv | Reason | Tools | Code | Deleg | IntelScore | Status |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `qwen3.5:4b` | `hdd_z` (pendente delta NVMe) | `off` | Q4_K_M | 3.10 | 42128.1 | 365.7 | 1036.76 | 56.82 | 4545 | 868.2 | 70.2 | 152.94 | 1991.2 | 100 | 40 | 100 | 100 | — | 70 (provisório) | OK |
| `lfm2.5-thinking:1.2b` | `nvme_c_delta` | `forced_on` | Q4_K_M | 0.68 | 20299.1 (NVMe) | 142.1 | 1661.80 | 208.78 | 1740 | 1012.2 | 68.0 | 147.06 | 1168.8 | 0 | 0 | 100 | 0 | 0 | 20 | OK |
| `qwen3.5:0.8b` | `hdd_z` (pendente delta NVMe) | `off` | Q8_0 | 1.23 | 69112.2 | 171.8 | 2222.94 | 106.18 | 2390 | 926.8 | 57.9 | 101.78 | 635.0 | 100 | 40 | 100 | 0 | — | 45 (provisório) | OK |
| `qwen2.5-coder:3b` | `hdd_z` (será reavaliado no NVMe) | `off` | Q4_K_M | 1.80 | 42629.4 | 122.1 | 3515.83 | 76.29 | 2856 | 591.2 | 64.1 | 124.81 | 3721.6 | 100 | 100 | 50 | 0 | — | — | `LOW_RAM (470.1 MB < 900 MB)` |

### Avaliação Exclusivamente CPU (`exec_mode = cpu_only`, `num_gpu = 0`)

| Modelo | Quant | Cold NVMe (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | CPU % | RAM Total (MB) | RAM Incr (MB) | Conv | Tools | Deleg | SupScore | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `lfm2.5-thinking:1.2b` | Q4_K_M | 14040.9 | 18118.4 | 207.56 | 36.41 | 68% | 16112.3 | -409.1 | 0 | 100 | 0 | 35 | OK |

### Campeões Provisórios Atuais

- **Campeão de Inteligência (provisório):** `qwen3.5:4b` (`IntelScore=70`, `Coding=100`, `Tools=100`, `Conv=100`, `think=off`)
- **Campeão de Economia / Supervisor IA-FIRST:** aguardando conclusão da suíte `supervisor_delegation` pelos candidatos elegíveis (`tool_score >= 80`, `delegation_score >= 70`, `conv_score >= 70`)
- **Melhor Modelo de Programação (provisório):** `qwen3.5:4b` (`Coding=100`)
- **Melhor Modelo Exclusivamente CPU (provisório):** `lfm2.5-thinking:1.2b` (`SupScore=35`, `36.41 t/s`, `26.73 W` GPU ociosa)
- **Melhor Relação Qualidade/Consumo (provisório):** `qwen3.5:0.8b` (`Ratio=25.51`)

---

## 4. Status Operacional e Próximos Passos

- **OpenClaw Gateway:** ativo em `127.0.0.1:18789` (PID `22836`), mantendo `ollama/qwen3.5:4b` como modelo padrão sem alteração automática antes da homologação funcional.
- **Correção aplicada em `storage.mjs`:** `ensureModelUnloaded()` passou a verificar especificamente se algum `llama-server.exe` ativo referencia os blobs do modelo sendo arquivado (com espera de até 25s após `keep_alive: 0`), resolvendo o bloqueio observado ao arquivar `lfm2.5-thinking:1.2b`.
- **Pipeline Adaptativo em Segundo Plano:** retomado para concluir o delta NVMe dos modelos preservados e avaliar os demais candidatos do catálogo (`qwen3.5:2b`, `nemotron-3-nano:4b`, `qwen3.5:4b`, `gemma4:e2b`, `qwen2.5-coder:7b`, `lfm2.5:8b-a1b-q4_K_M`, `qwen3.5:9b`, `gemma4:e4b`).
