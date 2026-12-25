# Mini-PC Autonomous Multi-Agent AI Server

> **Estado reconciliado em 2026-12-17 (auditoria de documentaÃ§Ã£o, sem teste ao vivo):** o ponto de entrada documentado mais recente do OpenClaw Ã© [HTTPS/Funnel](docs/OPENCLAW-HTTPS-7753.md) â€” `https://<TAILSCALE_HOST>.ts.net` (pÃºblico com senha e pareamento) e LAN `https://<MINIPC_LAN_IP>:7753`. Os primeiros blocos de instalaÃ§Ã£o/Serve abaixo sÃ£o histÃ³ricos, nÃ£o instruÃ§Ãµes atuais; nÃ£o habilitar acesso adicional. OpenCode e FreeLM permanecem componentes existentes. A arquitetura-alvo coloca MINI-PC como central permanente, com PrÃ©-Orquestrador, Orquestrador principal, autorizaÃ§Ã£o humana por missÃ£o, especialistas, supervisor e Hermes sob demanda; AVELL e LIAN-LI sÃ£o workers de inferÃªncia opcionais. Ver [arquitetura multiagente canÃ´nica](docs/OPENCLAW_MULTI_AGENT_ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md) e [Command Center](docs/OPENCLAW_COMMAND_CENTER_ROADMAP_2026-12-17.md).
>
> **Ãšltimas evidÃªncias especÃ­ficas:** [002B](docs/MISSION_002B_LOCAL_CONTEXT_OVERFLOW.md) cinco testes de gateway corrigiram overflow pontual; [R8](docs/OPENCLAW_AVELL_CATALOG_R8_AND_CONTEXT.md) 29 entradas configuradas, nÃ£o 29 modelos homologados; [Hermes](docs/HERMES_INTEGRATION.md) execuÃ§Ã£o FreeLM e delegaÃ§Ã£o verificadas, memÃ³ria compartilhada pendente. MissÃµes 001/002 sÃ£o parciais. Nenhuma nova arquitetura estÃ¡ implementada por esta revisÃ£o.

Servidor de desenvolvimento autÃ´nomo em rede local baseado em **OpenCode v2.5.1** + **FreeLM v0.7.2** (com wrapper resiliente `freelm-server.mjs`) no mini-PC `DESKTOP-H99S3IU` (`<MINIPC_LAN_IP>`), com custo de assinatura **R$ 0** e bloqueio explÃ­cito de rotas pagas.

## Acesso pela Rede Local (LAN) e Acesso MÃ³vel Privado (Tailscale)

- **URL OpenCode (LAN):** `http://<MINIPC_LAN_IP>:4096` (usuÃ¡rio `opencode`, senha em `C:\ai-server\secrets\.env`).
- **URL OpenClaw Control UI (Tailscale HTTPS privado):** `https://<TAILSCALE_HOST>.ts.net` (proxy para `127.0.0.1:18789`, `allowedOrigins` e `trustedProxies` jÃ¡ configurados).
- **URL OpenCode Web UI (Tailscale HTTPS privado):** `https://<TAILSCALE_HOST>.ts.net:8443` (proxy para `127.0.0.1:4096`, preservando HTTP Basic Auth).
- **Tailscale Unattended:** `v1.104.7` ativo em `<TAILSCALE_HOST>.ts.net` (`<TAILSCALE_IP>`, conta `<tailscale-account>`) com `ForceDaemon=True` (`tailscale set --unattended`) e serviÃ§o Windows `Tailscale` (`Automatic`). **Sem Tailscale Funnel** (acesso restrito Ã  tailnet).
- **PrÃ©-requisito pendente no Admin Console do Tailscale:** habilitar **Serve / HTTPS Certificates** na tailnet (`https://login.tailscale.com/f/serve?node=<TAILSCALE_NODE_ID>`) e executar os dois comandos `tailscale serve --bg` no MINI-PC; no celular, entrar no app Tailscale com `<tailscale-account>` para acessar via Chrome em Wi-Fi ou 4G/5G sem depender do LIAN-LI.
- **RestriÃ§Ã£o de Rede:** Firewall `MiniPC-AI-OpenCode-LAN` libera TCP `4096` apenas para a sub-rede `192.168.31.0/24`. A porta `4000` (FreeLM) escuta somente em `127.0.0.1` e Ã© inacessÃ­vel pela LAN.

## Componentes Instalados (Verificados)

| Componente | VersÃ£o | FunÃ§Ã£o | Porta / Bind |
|---|---|---|---|
| OpenCode (`anomalyco/opencode`) | `v2.5.1` | Interface Web, API v2, multi-sessÃ£o, agentes e execuÃ§Ã£o PowerShell | `0.0.0.0:4096` |
| FreeLM (`shihabshahrier/freelm`) + `freelm-server.mjs` | `v0.7.2` | Roteador local OpenAI-compatible (`/v1`) exclusivo para tiers gratuitos, com `wait: true` (`maxWait=55s`), `hedge: 8s`, lista curada de modelos e recuperaÃ§Ã£o de falhas transitÃ³rias | `127.0.0.1:4000` |
| Node.js (portÃ¡til isolado) | `v22.24.0` | Runtime dedicado em `C:\ai-server\node` (exigido pelo `freelm serve >= 20.16`) | â€” |
| PowerShell (`pwsh` / `powershell`) | `7.7.0` / `5.1` | Shell de execuÃ§Ã£o dos agentes e supervisÃ£o via Task Scheduler | â€” |
| Git / GitHub CLI (`gh`) | `2.55.0` / `2.106.0` | Controle de versÃ£o e autenticaÃ§Ã£o GitHub (`caiovioli`) | â€” |

## Matriz de HomologaÃ§Ã£o (EvidÃªncias Reais)

| CritÃ©rio | Status | EvidÃªncia Observada |
|---|---|---|
| `SSH` | PASS | ConexÃ£o via `topwanted_lab` para `<WINDOWS_USER>@<MINIPC_LAN_IP>` validada |
| `WEB_INTERFACE` | PASS | `GET http://<MINIPC_LAN_IP>:4096/` + todos os assets JS/CSS retornaram HTTP `200` com Basic Auth |
| `AUTHENTICATION` | PASS | Sem credenciais e com senha invÃ¡lida retornam HTTP `401`; credencial vÃ¡lida retorna `200` |
| `POWERSHELL_EXECUTION` | PASS | SessÃ£o contÃ­nua `ses_d7f3de427ffelHzoKsu4UU2vDF` executou **22+ chamadas reais de ferramentas** em 3 lotes (`step-01.txt`..`step-16.txt` + `summary.json` com hashes SHA256), sem desabilitaÃ§Ã£o do Kilo |
| `GITHUB_ACCESS` | PASS | `gh api user --jq .login` -> `caiovioli`; criaÃ§Ã£o, clone e push deste repositÃ³rio privado pelo mini-PC |
| `INTERNET_ACCESS` | PASS | `GET https://api.github.com/zen` -> HTTP `200` a partir do mini-PC |
| `FREE_PROVIDER` | PASS | Kilo Gateway (8 modelos curados) + OVHcloud (6 modelos verificados para `tool_calls`) ativos via `freelm-server.mjs` |
| `MULTI_SESSION` | PASS | `/api/session` listou mÃºltiplas sessÃµes independentes (`homolog-ps`, `parallel-alpha`, `parallel-beta`, `homolog-20tools`, `homolog-recovery`) |
| `PARALLEL_AGENTS` | PASS | ExecuÃ§Ã£o simultÃ¢nea em `sandbox-alpha` e `sandbox-beta` com saÃ­da `0` e arquivos isolados |
| `PROVIDER_FAILOVER` | PASS | Failover automÃ¡tico comprovado para OVHcloud durante o Lote 2 (`kilo rpd_used=8`, `ovh rpd_used=6`), alÃ©m de testes diretos com `401` e `429` |
| `INTERRUPTED_TASK_RECOVERY` | PASS | SessÃ£o `ses_d7f39c904ffet8oeI93b4O0zGt` preservada durante indisponibilidade simulada da porta `4000` e retomada apÃ³s restauraÃ§Ã£o gerando `recovery-part2.txt` com `RECOVERED:RECOVERY_TOKEN_20261216` |
| `AUTOSTART` | PASS | Tarefas `MiniPC-AI-FreeLM`, `MiniPC-AI-OpenCode`, `MiniPC-AI-OpenClaw` e `MiniPC-AI-Ollama` (`AtStartup`, `S4U`, `RestartCount=3`) + serviÃ§o `Tailscale` (`Automatic`, `ForceDaemon=True`) + polÃ­tica de energia AC (`standby=0`, `hibernate=0`, `disk=0`) |
| `STANDALONE_OPERATION` | PASS | OperaÃ§Ã£o 100% independente do LIAN-LI validada no MINI-PC: `HealthCheck.ps1` OK (`FreeLM v0.7.2`, `OpenCode v2.5.1`, `OpenClaw 2026.12.13`, `Ollama v0.40.22` com 4 modelos), inferÃªncia local `qwen2.5:1.5b` (`OLLAMA_STANDALONE_OK`), `gh api user` (`caiovioli`) e tarefa real via `openclaw agent` (`homolog-standalone-20261216`) gerando `C:\ai-server\workspaces\sandbox-alpha\standalone-homolog-20261216.txt` |
| `TAILSCALE_SERVE_HTTPS` | PENDING USER ACTION | `ForceDaemon=True` e `openclaw.json` (`allowedOrigins` + `trustedProxies`) configurados e validados; `tailscale serve` aguarda habilitaÃ§Ã£o de Serve/HTTPS Certificates no Admin Console (`https://login.tailscale.com/f/serve?node=<TAILSCALE_NODE_ID>`) |
| `NO_PAID_ROUTES` | PASS | `C:\ProgramData\opencode\opencode.json` nega `provider.use` `*` e libera apenas `freelm`; `opencode models` lista sÃ³ 4 aliases `freelm/*` |
| `BROWSER_ACCESS` | MANUAL USER AUTH / HTTP VERIFIED | UsuÃ¡rio acessou o prompt de login em `http://<MINIPC_LAN_IP>:4096` no Chrome; automaÃ§Ã£o DevTools nÃ£o utilizada sem `DevToolsActivePort` |

> **Aviso de honestidade operacional:** Os endpoints anÃ´nimos gratuitos (`Kilo` ~3 rpm, `OVH` ~2 rpm por modelo) possuem cotas compartilhadas por IP. O servidor trata cooldowns e falhas transitÃ³rias automaticamente dentro desses limites, mas **nÃ£o garante disponibilidade contÃ­nua ilimitada** em modo keyless sem chaves gratuitas oficiais adicionais.

## VerificaÃ§Ã£o RÃ¡pida no Mini-PC

```powershell
pwsh -NoProfile -File C:\ai-server\scripts\HealthCheck.ps1
```

## Benchmarks Locais (IA-FIRST)

- **MINI-PC (CPU-only, PT-BR + OpenClaw):** [docs/BENCHMARKS_MINIPC.md](docs/BENCHMARKS_MINIPC.md) â€” Ollama `v0.40.22` implantado em `C:\ai-server\ollama\`, 4 modelos medidos (`qwen2.5:1.5b` recomendado com `15,56 t/s`, `PT-BR 85/100`, `Tools 100/100`) e 7 modelos integrados no `openclaw.json`.
- **LIAN-LI (RTX 2060 6 GB + Disco `Z:`):** [docs/BENCHMARKS_LIANLI.md](docs/BENCHMARKS_LIANLI.md) â€” Ollama migrado para `Z:\AI\ia-first\ollama-models` (sem duplicaÃ§Ã£o), executor reutilizÃ¡vel em [benchmarks/lian-li/](benchmarks/lian-li/) e triagem parcial em `ctx=4096` (`4/11` modelos medidos).

## OpenClaw Gateway (HTTPS na LAN e Acesso Remoto via Tailscale Funnel)

- **URL PÃºblica (4G/5G / Qualquer Dispositivo):** `https://<TAILSCALE_HOST>.ts.net`
- **URL Local (LAN):** `https://<MINIPC_LAN_IP>:7753`
- **DocumentaÃ§Ã£o completa, causa raiz e rollback:** [docs/OPENCLAW-HTTPS-7753.md](docs/OPENCLAW-HTTPS-7753.md)

