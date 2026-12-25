# Arquitetura e Auditoria de Projetos

> **AtualizaÃ§Ã£o canÃ´nica 2026-12-17:** [Arquitetura multiagente por missÃ£o](OPENCLAW_MULTI_AGENT_ARCHITECTURE.md) define o alvo e a matriz de evidÃªncias. A topologia abaixo retrata a instalaÃ§Ã£o original OpenCode/FreeLM; as URLs antigas 18789/18790 e Serve tÃªm carÃ¡ter histÃ³rico. A evidÃªncia posterior de [HTTPS LAN 7753/Funnel pÃºblico](OPENCLAW-HTTPS-7753.md) registra o endereÃ§o mais recente; pairing preservado. NÃ£o aplicar configuraÃ§Ãµes antigas a partir deste documento. MINI-PC Ã© a central, AVELL/LIAN-LI workers opcionais por tÃºneis loopback 11435/11436; 11434 CPU local. A arquitetura de orquestraÃ§Ã£o ainda nÃ£o foi implantada.

## 1. Auditoria dos Projetos Candidatos

Antes da instalaÃ§Ã£o, foram auditados os 5 repositÃ³rios candidatos (repositÃ³rios GitHub, releases, dependÃªncias, suporte a `tools`/streaming e compatibilidade com Windows):

| Projeto | Linguagem / Release | DecisÃ£o | Justificativa TÃ©cnica |
|---|---|---|---|
| **OpenCode** (`anomalyco/opencode`) | Rust / TS (`v2.5.1`) | **Selecionado (Core + Web UI)** | BinÃ¡rio nativo Windows (`opencode-windows-x64.zip`), servidor Web + API v2 integrado (`opencode serve`), autenticaÃ§Ã£o `OPENCODE_PASSWORD`, multi-sessÃ£o, agentes paralelos, execuÃ§Ã£o nativa de PowerShell, permissÃµes V2 e polÃ­ticas globais (`C:\ProgramData\opencode\opencode.json`). |
| **FreeLM** (`shihabshahrier/freelm`) | Node.js / Python (`v0.7.2`) | **Selecionado (Roteador Ãšnico + Wrapper `freelm-server.mjs`)** | Pacote Node zero-dependÃªncias, OpenAI-compatible (`/v1/chat/completions`), streaming SSE, tool calling e guarda `freeOnly`. O wrapper `C:\ai-server\scripts\freelm-server.mjs` corrige a descoberta anÃ´nima problemÃ¡tica (excluindo `~z-ai/glm-latest:free`), habilita `tools` nos 6 modelos OVHcloud verificados, ativa `wait: true` (`maxWait: 55s`) e `hedge: 8s`. |
| **OpenChamber** (`openchamber/openchamber`) | TypeScript (`v2.10.2`) | **NÃ£o instalado** | Exige Node `>= 24.14` na versÃ£o CLI/Web e duplicaria a interface Web nativa do OpenCode v2.5.1. |
| **Free LLM Proxy Router** (`kaiser-data/free-llm-proxy-router`) | Go (`v0.1.18`) | **NÃ£o instalado (Runner-up)** | BinÃ¡rio Go leve, porÃ©m provedores keyless vÃªm desabilitados por padrÃ£o e a missÃ£o define apenas um roteador. |
| **LiteLLM** (`BerriAI/litellm`) | Python / Rust (`v1.114.0`) | **NÃ£o instalado** | Requer Python ou Docker (ausentes no mini-PC), consome mais RAM e Ã© focado em gateways pagos/corporativos. |

## 2. Topologia Implantada (`DESKTOP-H99S3IU`)

```text
[PC Principal - Chrome]  <LIANLI_LAN_IP>
          â”‚
          â”‚ HTTP + Basic Auth (opencode:<OPENCODE_PASSWORD>)
          â”‚ TCP 4096 (Firewall LAN: 192.168.31.0/24, Profile Any)
          â–¼
[OpenCode Server v2.5.1] 0.0.0.0:4096  (MiniPC-AI-OpenCode)
  â”œâ”€â”€ PolÃ­ticas: C:\ProgramData\opencode\opencode.json (nega '*', permite 'freelm')
  â”œâ”€â”€ Workspaces isolados: C:\ai-server\workspaces\{sandbox-alpha, sandbox-beta, ...}
  â”œâ”€â”€ Shell: PowerShell 7.7.0 / Windows PowerShell 5.1
  â””â”€â”€ Git/GitHub: git 2.55.0 + gh 2.106.0 (conta caiovioli)
          â”‚
          â”‚ HTTP OpenAI-compatible + Bearer FREELM_SERVER_KEY
          â”‚ Loopback exclusivo 127.0.0.1:4000 (bloqueado da LAN)
          â–¼
[FreeLM Resilient Wrapper] 127.0.0.1:4000 (C:\ai-server\scripts\freelm-server.mjs)
  â”œâ”€â”€ strategy="smart" | hedge=8s | wait=true (maxWait=55s) | persist=false
  â”œâ”€â”€ DiferenciaÃ§Ã£o de erros:
  â”‚     â”œâ”€â”€ TransitÃ³rios (429 / 5xx / timeout) -> cooldown por modelo / breaker / wait suave
  â”‚     â”œâ”€â”€ Auth permanente com chave (401/403) -> desabilita chave + log [AUTH_PERMANENT]
  â”‚     â””â”€â”€ DesabilitaÃ§Ã£o acidental em keyless -> timer Ãºnico conservador de 120s [KEYLESS_RECOVERY]
  â”œâ”€â”€ Kilo Gateway (keyless, 8 modelos verificados, sem ~z-ai/glm-latest:free)
  â”œâ”€â”€ OVHcloud AI Endpoints (keyless, 6 modelos verificados com tool_calls)
  â””â”€â”€ Slots prontos para chaves gratuitas oficiais via providersFromEnv({ keyless: false })
```

---

## IdentificaÃ§Ã£o Visual Nativa das Interfaces Web (`gateway.controlUi.environment`)

Para evitar confusÃ£o operacional entre os dois Gateways OpenClaw (`2026.12.13`), ambos utilizam a configuraÃ§Ã£o nativa `gateway.controlUi.environment`:

| NÃ³ | URL de Acesso | `environment.label` | `environment.color` | TÃ­tulo Renderizado |
| :--- | :--- | :--- | :--- | :--- |
| **LIAN-LI** (`DESKTOP-GHRDRAG`) | `http://127.0.0.1:18789/` | `LIAN-LI` | `blue` | `OpenClaw Control Â· LIAN-LI` |
| **MINI-PC** (`DESKTOP-H99S3IU`) | `http://127.0.0.1:18790/` (tÃºnel SSH) / `https://<TAILSCALE_HOST>.ts.net` (Tailscale Serve) | `MINI-PC` | `green` | `OpenClaw Control Â· MINI-PC` |

- **Contexto Seguro e Pareamento (MINI-PC)**: o script `z:\AI\ia-first\scripts\connect-minipc-ui.ps1` mantÃ©m o tÃºnel SSH autenticado `127.0.0.1:18790 -> 127.0.0.1:18789`, reutiliza o pareamento existente (`openclaw-control-ui`) sem gerar novo `bootstrapToken` desnecessariamente (gerando apenas quando nÃ£o pareado ou com `-ForceRepair`) e suprime saÃ­das CLIXML. Para operaÃ§Ã£o 100% independente do LIAN-LI (incluindo celular em 4G/5G), o MINI-PC utiliza Tailscale `v1.104.7` em modo Unattended (`ForceDaemon=True`) com `allowedOrigins` incluindo `https://<TAILSCALE_HOST>.ts.net` e `MiniPC-AI-Ollama` (`AtStartup`, `S4U`) somado Ã s tarefas `MiniPC-AI-FreeLM`, `MiniPC-AI-OpenCode` e `MiniPC-AI-OpenClaw`.
- **Hot-reload**: a alteraÃ§Ã£o de `gateway.controlUi.environment` foi aplicada sem reiniciar os Gateways, preservando sessÃµes, tokens, `allowedOrigins`, permissÃµes e tarefas ativas.

