# MINI-PC — Benchmark CPU de Modelos Locais (PT-BR)

Gerado em: 2026-12-17T00:46:35.835Z

| Modelo | Disco (GiB) | Cold Load (ms) | Warm TTFT (ms) | PP (t/s) | TG (t/s) | RAM Incr (MB) | Inf RAM (MB) | PT-BR Score | Tools | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| lfm2.5-thinking:1.2b | 0.68 | 1667.6 | 11246 | 92.09 | 21.63 | 906.4 | 813.2 | 0 | 100 | OK |
| gemma3:1b | 0.75 | 2089 | 513.95 | 170.68 | 18.45 | 853.5 | 903.7 | 75 | N/A | OK |
| qwen2.5:1.5b | 0.92 | 2354.2 | 139.4 | 1077.68 | 15.56 | 978.6 | 1099.3 | 85 | 100 | OK |
| qwen3.5:0.8b | 1.23 | 3744.1 | 190.65 | 376.13 | 11.73 | 1540.8 | 1658.6 | 85 | 100 | OK |
| llama3.2:1b | - | - | - | - | - | - | - | - | N/A | PULL_FAIL: max retries exceeded: Get "https://dd20bb891979d25aebc8bec07b2b3bbc.r2.cloudflarestorage.com/ollama/docker/registry/v2/blobs/sha256/74/74701a8c35f6c8d9a4b91f3f3497643001d63e0c7a84e085bed452548fa88d45/data?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=66040c77ac1b787c3af820529859349a%2F20261217%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261217T004224Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=9ef104fcbcb7482abbfade974ae8124c3d1ef4771463e0058b7a88b7ef4a9ef7": lookup dd20bb891979d25aebc8bec07b2b3bbc.r2.cloudflarestorage.com: no such host |
| qwen2.5:3b | - | - | - | - | - | - | - | - | N/A | PULL_FAIL: pull model manifest: Get "https://registry.ollama.ai/v2/library/qwen2.5/manifests/3b": dial tcp: lookup registry.ollama.ai: no such host |
| qwen3.5:2b | - | - | - | - | - | - | - | - | N/A | PULL_FAIL: pull model manifest: Get "https://registry.ollama.ai/v2/library/qwen3.5/manifests/2b": dial tcp: lookup registry.ollama.ai: no such host |

## Amostras de Resposta em Portugues

- **lfm2.5-thinking:1.2b**: (sem resposta)
- **gemma3:1b**: ## Servidor Local de IA: Uma Explicação Rápida Um servidor local de IA é um computador dedicado para executar modelos de inteligência artificial, como chatbots ou sistemas de reconhecimento de imagem. Ele é usado para tarefas específicas e personalizadas, em v
- **qwen2.5:1.5b**: Um servidor local de IA é um sistema que permite a execução de inteligência artificial em um computador local, em vez de usar um servidor remoto. A vantagem de rodar modelos pequenos na CPU é que isso economiza recursos e permite que o processamento seja feito
- **qwen3.5:0.8b**: Um servidor local de IA é uma máquina dedicada para processamento de dados e geração de conteúdo sem internet. A principal vantagem de usar modelos pequenos na CPU é garantir velocidade de treinamento e inferência, permitindo que o sistema opere em tempo real 
- **llama3.2:1b**: (sem resposta)
- **qwen2.5:3b**: (sem resposta)
- **qwen3.5:2b**: (sem resposta)
