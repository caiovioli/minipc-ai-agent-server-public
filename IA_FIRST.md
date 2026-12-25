# IA_FIRST — Canonical AI Agent Knowledge Base (`minipc-ai-agent-server-private`)

> **Purpose:** Single entry-point for any AI agent (OpenClaw, OpenCode, Antigravity, Hermes, or external coding/ops agents) to understand **everything** about the Mini-PC Autonomous Multi-Agent AI Server, how it works, what is running, where files live, how access/authentication is structured, what is scheduled, and what guardrails apply.
>
> **Security Rule:** Actual passwords, tokens, API keys, and SSH private keys are **never** stored in this repository. Only variable names, file locations, and authentication mechanisms are documented.

---

## 1. System Overview & Current Runtime State

- **Host:** `<HOSTNAME>` (Mini-PC, Windows, LAN IP `<MINIPC_LAN_IP>`, Tailscale IP `<TAILSCALE_IP>`, Tailscale hostname `<TAILSCALE_HOST>.ts.net`, Windows user `<WINDOWS_USER>`).
- **Companion Nodes:**
  - **LIAN-LI (`<LIANLI_HOSTNAME>`):** `<LIANLI_LAN_IP>` — Development workstation + RTX 2060 6GB inference worker (`ollama-2060` via SSH tunnel on `127.0.0.1:11436`).
  - **AVELL Notebook:** `<AVELL_LAN_IP>` — GPU inference worker (`ollama-avell` via SSH tunnel `MiniPC-AI-AVELL-Tunnel` on `127.0.0.1:11435`).
  - **Xiaomi Redmi Note 12 4G:** Edge LLM test node (benchmarked in `docs/XIAOMI.md` and `docs/XIAOMI_REDMI_NOTE_12_BENCHMARK_2026-12-17.md`).
- **Cost Policy:** `R$ 0` subscription/API cost. Paid routes are explicitly blocked in `C:\ProgramData\opencode\opencode.json` and OpenClaw defaults to `freelm/tools`.

### Active Services & Ports

| Service | Version / Implementation | Bind / Port | Status | Purpose |
|---|---|---|---|---|
| **OpenClaw Gateway** | `2026.12.13 (f3484c0)` (`C:\ai-server\bin\openclaw.cmd`) | `0.0.0.0:7753` (HTTPS TLS) | Running (`MiniPC-AI-OpenClaw`) | Primary multi-agent gateway, Control UI, agents `main` & `jarvis` |
| **OpenCode Server** | `v2.5.1` (`C:\ai-server\bin\opencode.exe`) | `0.0.0.0:4096` (HTTP Basic Auth) | Running (`MiniPC-AI-OpenCode`) | Web UI + API v2 + multi-session PowerShell execution |
| **FreeLM Router** | `v0.7.2` + `scripts/freelm-server.mjs` | `127.0.0.1:4000` (Bearer Auth) | Running (`MiniPC-AI-FreeLM`) | Local OpenAI-compatible (`/v1`) free-tier router (Kilo + OVHcloud) |
| **AVELL SSH Tunnel** | `ssh.exe` (`-L 127.0.0.1:11435:127.0.0.1:11434`) | `127.0.0.1:11435` | Running (`MiniPC-AI-AVELL-Tunnel`) | Forwards to `<AVELL_USER>@<AVELL_LAN_IP>:11434` (16 Ollama models configured) |
| **LIAN-LI SSH Tunnel** | `sshd` / tunnel | `127.0.0.1:11436` | Listening | `ollama-2060` (`nemotron-3-nano:4b`, `qwen3.5:4b`) |
| **Command Center (`/cc`)** | `scripts/command-center-server.mjs` | `127.0.0.1:7754` (sob demanda) | Tailscale Funnel `/cc` | Web Command Center UI (ver [docs/COMMAND_CENTER.md](docs/COMMAND_CENTER.md)) |
| **TOP Command Center (`/top`)** | `scripts/top-command-center-server.mjs` | `127.0.0.1:7755` | Running (`MiniPC-AI-TopCommandCenter`, `AtStartup`) | Rebuilt Command Center + Jarvis UI (ver [docs/COMMAND_CENTER.md](docs/COMMAND_CENTER.md)) |
| **Jarvis Orchestrator** | `scripts/jarvis-orchestrator.mjs` | `127.0.0.1:7756` | Running (`MiniPC-AI-Jarvis`, `AtStartup`) | Orquestrador autônomo multi-nó + `/v1` OpenAI-compatible para OpenClaw (`jarvis/auto`) (ver [docs/JARVIS.md](docs/JARVIS.md)) |
| **Local Mini-PC Ollama** | `v0.40.22` (`C:\ai-server\ollama\`) | `127.0.0.1:11434` | **SUSPENDED / DISABLED** | Task `MiniPC-AI-Ollama` is `Ready` (not running). **Do NOT start or query port 11434.** |

---

## 2. Tailscale Funnel & Network Access

- **Tailscale Account:** `<TAILSCALE_ACCOUNT>` (`mini-pc`, `<TAILSCALE_IP>`, `ForceDaemon=True`).
- **Public HTTPS Funnel (`https://<TAILSCALE_HOST>.ts.net`):**
  - `/` → `https+insecure://127.0.0.1:7753` (OpenClaw Gateway HTTPS + password + device pairing)
  - `/cc` → `http://127.0.0.1:7754` (Command Center)
  - `/top` → `http://127.0.0.1:7755` (TOP Command Center)
- **LAN Endpoints:**
  - OpenClaw Gateway: `https://<MINIPC_LAN_IP>:7753`
  - OpenCode Web UI / API: `http://<MINIPC_LAN_IP>:4096` (Firewall `MiniPC-AI-OpenCode-LAN` allows TCP `4096` from `192.168.31.0/24` on `Profile: Any`).
- **Loopback-Only Services (Not exposed to LAN):**
  - FreeLM (`127.0.0.1:4000`), AVELL tunnel (`127.0.0.1:11435`), LIAN-LI tunnel (`127.0.0.1:11436`).

---

## 3. OpenClaw Configuration & Agents (`~/.openclaw/openclaw.json`)

A fully redacted snapshot is stored in `config/openclaw.sanitized.json`.

- **Default Model Routing:**
  - Primary: `jarvis/auto` (`[JARVIS] Orquestrador Multi-Nó (Padrão)`) — **Regra permanente:** manter 100% do OpenClaw original intacto sem desativar recursos; Jarvis é modelo selecionável e padrão.
  - Fallbacks: `freelm/tools`, `freelm/auto`, `freelm/fast`
  - Subagents: `maxConcurrent = 2`, `model = jarvis/auto`
- **Registered Agents (`agents.entries`):**
  1. `main` — Workspace: `C:\ai-server\workspaces\ia-first`, AgentDir: `C:\Users\<WINDOWS_USER>\.openclaw\agents\main\agent`
  2. `jarvis` — Workspace: `C:\ai-server\workspaces\jarvis`, AgentDir: `C:\Users\<WINDOWS_USER>\.openclaw\agents\jarvis\agent`, Model: `freelm/tools`
- **Configured Model Providers (`models.providers`):**
  - `freelm` (`http://127.0.0.1:4000/v1`, `openai-completions`): `tools`, `auto`, `fast`, `reasoning`
  - `ollama-avell` (`http://127.0.0.1:11435`, `ollama`): 16 models (`lfm2.5-thinking:1.2b`, `gemma3:1b`, `qwen2.5:1.5b`, `qwen3.5:0.8b`, `llama3.2:1b`, `nemotron-mini:4b`, `nemotron-3-nano:4b`, `qwen2.5-coder:3b`, `llama3.2:3b`, `exaone-deep:2.4b`, `gemma4:e2b`, `qwen3.5:2b`, `deepseek-r1:1.5b`, `qwen2.5-coder:1.5b`, `functiongemma:270m`, `gemma3:270m`)
  - `ollama-2060` (`http://127.0.0.1:11436`, `ollama`): `nemotron-3-nano:4b`, `qwen3.5:4b`

---

## 4. Directory Map (Local Disk)

### `C:\ai-server\`
- `bin\` — Core binaries (`openclaw.cmd`, `opencode.exe`, `lianli-ondemand.exe`)
- `config\` — `opencode.json`, `minipc-local-ca.cer` (system-wide policy also at `C:\ProgramData\opencode\opencode.json`)
- `freelm\` — FreeLM Node package (`v0.7.2`)
- `go\` — Go toolchain / workspace
- `hermes\` — Hermes agent installation & integration (`docs/HERMES_INTEGRATION.md`, `scripts/hermes-task.ps1`)
- `node\` (`v22.24.0`) & `node24\` — Portable Node.js runtimes
- `ollama\` — Local Ollama binary (`v0.40.22`, **suspended**)
- `openclaw\` — OpenClaw npm installation
- `scripts\` — All operational, startup, diagnostic, TLS/Funnel, Jarvis, and Command Center scripts
- `secrets\` — NTFS-restricted (`SYSTEM` + `<WINDOWS_USER>` only) `.env` file (**never commit/read in prompts**)
- `state\` — Runtime state & SQLite databases (`jarvis.sqlite`, `missions.sqlite`, `telemetry.sqlite`, `cc-chats.json`, `top-chats.json`, `redor-verification-results.json`)
- `workspaces\` — Isolated agent workspaces (`ia-first`, `jarvis`, `minipc-ai-server`, `sandbox-alpha`, `sandbox-beta`, `async-test-1..3`, `minipc-perm-test`)
- `backups\` — Config/task/approval backups (`exec-approvals-minipc.json`, `.xml`, `.bak`)
- `benchmarks\` — Benchmark suites & results (`lian-li`, `mini-pc`)
- `logs\` & `tmp\` — Service logs and temporary staging

### `C:\Users\<WINDOWS_USER>\.openclaw\`
- `openclaw.json` (+ `.bak` / `.last-good` / rollback snapshots)
- `agents\{main,jarvis}\` — Per-agent state and auth/profiles
- `state\`, `logs\`, `media\`, `plugin-skills\`, `client\`, `control\`, `migration\`

---

## 5. Accesses, Passwords & Secret Locations (Safe Reference)

| Credential / Secret | Storage Location | Variable / Key Name | Used By |
|---|---|---|---|
| **OpenCode Basic Auth** | `C:\ai-server\secrets\.env` | `OPENCODE_PASSWORD` | OpenCode Web/API (`opencode:<OPENCODE_PASSWORD>`) |
| **FreeLM Bearer Key** | `C:\ai-server\secrets\.env` | `FREELM_SERVER_KEY` | OpenCode & OpenClaw → FreeLM (`127.0.0.1:4000`) |
| **OpenClaw Gateway Password** | `C:\ai-server\secrets\.env` & `openclaw.json` | `OPENCLAW_GATEWAY_PASSWORD` | OpenClaw Gateway (`7753`) & Tailscale Funnel |
| **FreeLM Mode Flags** | `C:\ai-server\secrets\.env` | `FREELM_KEYLESS`, `FREELM_PERSIST` | `freelm-server.mjs` |
| **AVELL SSH Key** | `C:\Users\<WINDOWS_USER>\.ssh\<SSH_KEY_NAME>` | Private key file | `MiniPC-AI-AVELL-Tunnel` (`<AVELL_USER>@<AVELL_LAN_IP>`) |
| **GitHub CLI Auth** | `C:\Users\<WINDOWS_USER>\AppData\Roaming\GitHub CLI\hosts.yml` | Account `caiovioli` | `gh` CLI & `git` credential helper (`topwantedrpg` token is expired/inactive) |

---

## 6. Windows Scheduled Tasks (`Task Scheduler`)

| Task Name | State | Executable / Script | Purpose |
|---|---|---|---|
| `MiniPC-AI-OpenClaw` | `Running` | `powershell.exe` → `C:\ai-server\scripts\Start-OpenClaw.ps1` | Loads `.env` and runs `openclaw.cmd gateway run` |
| `MiniPC-AI-OpenCode` | `Running` | `powershell.exe` → `C:\ai-server\scripts\Start-OpenCode.ps1` | Runs OpenCode Server on `0.0.0.0:4096` |
| `MiniPC-AI-FreeLM` | `Running` | `powershell.exe` → `C:\ai-server\scripts\Start-FreeLM.ps1` | Runs `freelm-server.mjs` on `127.0.0.1:4000` |
| `MiniPC-AI-AVELL-Tunnel` | `Running` | `ssh.exe` → `-L 127.0.0.1:11435:127.0.0.1:11434 <AVELL_USER>@<AVELL_LAN_IP>` | Persistent SSH tunnel to AVELL Ollama |
| `MiniPC-AI-Ollama` | `Ready` (Disabled/Idle) | `powershell.exe` → `C:\ai-server\scripts\Start-Ollama.ps1` | Local CPU Ollama (**suspended by owner rule**) |

### Cron Nativo do OpenClaw (`openclaw cron list`)

| ID | Nome | Expressão | Agente | Último Status |
|---|---|---|---|---|
| `cf87e056-b55f-4de3-b2b0-ee65a327efa6` | `Memory Dreaming Promotion` (`memory-core:memory-dreaming`) | `0 3 * * *` (exact) | `main` (`isolated`) | `skipped` |

---

## 7. Everything Added to This Repository

- **Core AI-FIRST Docs:** `IA_FIRST.md`, `AGENTS.md`, `README.md`, `ROADMAP.md`, `CHANGELOG.md`
- **Operational & Architecture Docs (`docs/`):**
  - [docs/JARVIS.md](docs/JARVIS.md) — Orquestrador Jarvis (`7756`), workers, `PREFERRED_MODELS`, API e CLI
  - [docs/COMMAND_CENTER.md](docs/COMMAND_CENTER.md) — `/cc` (`7754`) e `/top` (`7755`), autenticação, endpoints e SSE
  - [docs/AGENTS.md](docs/AGENTS.md) — Agentes `main` e `jarvis`, workspaces e regras de roteamento
  - [docs/MODELS.md](docs/MODELS.md) — Provedores (`freelm`, `ollama-avell`, `ollama-2060`) e modelos
  - [docs/TASKS.md](docs/TASKS.md) — Tarefas agendadas `MiniPC-AI-*` e restauração XML
  - [docs/NETWORK.md](docs/NETWORK.md) — Portas `LISTENING`, firewall e Tailscale Funnel
  - [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) — Resultado `openclaw security audit --deep` (`0 critical · 6 warn · 2 info`)
  - [docs/BACKUPS.md](docs/BACKUPS.md) — Inventário de backups e restauração
  - [docs/LOGS.md](docs/LOGS.md) — Localização, rotação e correlação de logs
  - [docs/BENCHMARKS.md](docs/BENCHMARKS.md) — Índice consolidado de benchmarks
  - [docs/RUNBOOK.md](docs/RUNBOOK.md) — Procedimentos operacionais e rotação de senha
  - Docs históricos/anteriores: `ARCHITECTURE.md`, `INSTALLATION.md`, `SECURITY.md`, `PERMISSIONS.md`, `PROVIDERS.md`, `KNOWN_ERRORS.md`, `OPENCLAW-HTTPS-7753.md`, `OPENCLAW_MULTI_AGENT_ARCHITECTURE.md`, `OPENCLAW_COMMAND_CENTER_ROADMAP_2026-12-17.md`, `HERMES_INTEGRATION.md`, `SKILLS_INVENTORY.md`, `ADAPTERS_AUDIT_009.md`, `ANTIGRAVITY_EXECUTION_HANDOFF.md`
- **Benchmarks & Homologation (`docs/` & `benchmarks/`):** `BENCHMARKS_MINIPC.md`, `BENCHMARKS_LIANLI.md`, `BENCHMARKS_AVELL.md`, `XIAOMI.md`, `XIAOMI_REDMI_NOTE_12_BENCHMARK_2026-12-17.md`, `WAVE1..WAVE3`, `MISSION_000_002`, `MISSION_002B`, `redor-summaries/`
- **Scripts (`scripts/`):** Startup (`Start-*.ps1`), Command Center (`command-center-server.mjs`, `top-command-center-server.mjs`, `top-redirect-server.mjs`), Jarvis (`jarvis-orchestrator.mjs`, `jarvis-cli.mjs`, `mission-engine.mjs`, `telemetry-store.mjs`), OpenClaw TLS/Funnel/Migration (`Generate-OpenClaw-TLS.ps1`, `Migrate-OpenClaw-7753.ps1`, `Configure-OpenClaw-Funnel.ps1`, `Apply-OpenClaw-NoDevicePairing.ps1`, + Rollbacks), Diagnostics (`HealthCheck.ps1`, `minipc-diag.ps1`, `gh-safe.ps1`, `hermes-task.ps1`, `web-browse.mjs`)
- **Tools & Skills:** `tools/lianli-ondemand/` (Go), `skills/realtime-web-browser/SKILL.md`, `jarvis/missions/j-0a9431b5/`
- **Sanitized Configs (`config/`):** `openclaw.sanitized.json`, `opencode.json.example`, `.env.example`

---

## 8. Mandatory Guardrails for AI Agents

1. **Local Ollama Suspended:** Never start, query, or test `127.0.0.1:11434` on the Mini-PC.
2. **Hard 300s / TERMINAL-60 Rule:** No single command may exceed 300s; routine commands should complete within 60s.
3. **Protected Production/Lab Services:** Never alter `C:\FiveM`, MariaDB (`127.0.0.1:3307`), `C:\actions-runner`, `C:\TopWanted-Backups`, `TopWanted-*`/`QboxOriginal-*` tasks, or the production VPS.
4. **Secret Hygiene:** Never read, print, or commit `C:\ai-server\secrets\.env`, `.ssh/` private keys, or `gho_*` tokens.

