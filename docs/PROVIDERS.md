# Provedores Gratuitos, Failover e Privacidade

## 1. Provedores Ativos Atualmente (R$ 0, Sem Cartão)

O roteador `C:\ai-server\scripts\freelm-server.mjs` (`freelm v0.7.2`) opera em `127.0.0.1:4000` com listas curadas de modelos e `discover: false` nos endpoints anônimos:

### Kilo Gateway (Keyless — 8 modelos verificados)
Todos os 8 modelos abaixo retornaram `HTTP 200` em sonda direta (excluído explicitamente `~z-ai/glm-latest:free`, que retorna `401 PAID_MODEL_AUTH_REQUIRED`):
- `nvidia/nemotron-3.5-super-vl:free` (`chat`, `large`, `tools`, `reasoning`, `vision`)
- `z-ai/glm-5.3:free` (`chat`, `tools`, `reasoning`)
- `nvidia/nemotron-3.5-lightning:free` (`chat`, `fast`, `tools`, `reasoning`)
- `upstage/solar-mini-4-5-free` (`chat`, `small`, `fast`, `tools`, `reasoning`)
- `recursive/flint-v1.1:free` (`chat`, `tools`, `reasoning`)
- `kilo-auto/free` (`chat`, `tools`, `reasoning`)
- `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` (`chat`, `small`, `fast`, `tools`, `reasoning`, `vision`)
- `nvidia/nemotron-3-ultra-550b-a55b:free` (`chat`, `large`, `tools`, `reasoning`)

Limite observado: `rpm: 3` (~200 req/h por IP).

### OVHcloud AI Endpoints (Keyless anônimo — 6 modelos verificados para `tool_calls`)
Em sonda direta contra `https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions`, os 6 modelos abaixo retornaram `HTTP 200` com `tool_calls` válidos em formato OpenAI:
- `Mistral-Small-3.2-24B-Instruct-2506` (`chat`, `fast`, `tools`)
- `DeepSeek-V4.1-Flash-1017` (`chat`, `tools`, `reasoning`)
- `Qwen3.8-27B` (`chat`, `tools`, `reasoning`)
- `gpt-oss-120b` (`chat`, `large`, `tools`, `reasoning`)
- `gpt-oss-20b` (`chat`, `small`, `fast`, `tools`, `reasoning`)
- `Qwen3.6-27B` (`chat`, `tools`, `reasoning`)

Limite observado: `~2 req/min` por IP por modelo (`rateLimitScope: "model"`), permitindo rotação entre os 6 modelos sem bloquear o provedor inteiro.

## 2. Failover, Espera Suave e Classificação de Erros (Validado)

- **Espera suave (`wait: true`, `maxWait: 55`):** em vez de falhar em 1 ms com `503` durante cooldowns curtos, o roteador aguarda o próximo slot de token-bucket/cooldown respeitando o limite do provedor.
- **Hedging conservador (`hedge: 8`):** evita disparar requisições duplicadas desnecessárias quando o provedor primário responde em 1–5s, acionando corrida paralela apenas se passar de 8s.
- **Diferenciação de falhas:**
  - `429` / `5xx` / timeout: cooldown por modelo/chave e failover automático.
  - `401` / `403` em provedor com chave API: desabilita a chave e registra `[AUTH_PERMANENT]` (não faz retry cego).
  - Desabilitação acidental em provedor keyless: agenda recuperação única após 120s (`[KEYLESS_RECOVERY]`).
- **Evidência em execução real:** Durante o Lote 2 da homologação multi-turn (`ses_d7f3de427ffelHzoKsu4UU2vDF`), o `kilo` atendeu 8 requisições e o `ovh` assumiu automaticamente 6 requisições com rotação por modelo (`rpd_used: 6`).

## 3. Provedores Gratuitos Oficiais Adicionais Suportados

O `freelm-server.mjs` carrega automaticamente via `providersFromEnv({ keyless: false })` qualquer chave gratuita oficial adicionada em `C:\ai-server\secrets\.env` (reiniciando `MiniPC-AI-FreeLM` após editar):

| Variável | Provedor | Como Obter (R$ 0) | Observação de Risco Zero |
|---|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio | `aistudio.google.com/apikey` | Usar projeto sem faturamento vinculado |
| `GROQ_API_KEY` | Groq | `console.groq.com/keys` | Tier gratuito sem cartão; 30 rpm / 1k rpd |
| `OPENROUTER_API_KEY` | OpenRouter | `openrouter.ai/keys` | `freeOnly` bloqueia modelos pagos |
| `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Workers AI | `dash.cloudflare.com` | 10.000 Neurons/dia no plano Free |
| `ZAI_API_KEY` | Z.ai | `z.ai` | `freeOnly` permite apenas modelos `-Flash` gratuitos |
| `COHERE_API_KEY` | Cohere (Trial Key) | `dashboard.cohere.com/api-keys` | Uso não comercial, 1.000 calls/mês |
| `REQUESTY_API_KEY` | Requesty | `app.requesty.ai` | `freeOnly` ativo; 200 req/dia gratuitos |
| `NVIDIA_API_KEY` | NVIDIA NIM | `build.nvidia.com` | Conta gratuita de desenvolvedor |
| `KILO_API_KEY` | Kilo Gateway | `app.kilo.ai` | Eleva o limite anônimo de IP |

> **Nota sobre GitHub Models:** Em teste direto com o token OAuth atual do `gh` em `https://models.github.ai/inference/chat/completions`, a resposta retornada foi literal `"OK"` (sem formato OpenAI `choices`), e `models.inference.ai.azure.com` não resolveu DNS no mini-PC; por isso não foi habilitado como provedor ativo.

## 4. Avaliação de Privacidade e Limites

- Endpoints públicos **keyless** (`Kilo` anônimo e `OVH` anônimo) **podem registrar prompts**; não envie código proprietário, segredos ou dados pessoais antes de configurar chaves gratuitas oficiais com política compatível.
- Mesmo com `wait: true`, cotas anônimas são compartilhadas por IP e limitadas; para uso intenso contínuo, adicione 2+ chaves gratuitas oficiais.
