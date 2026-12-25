# IA_FIRST — Canonical AI Agent Knowledge Base (`minipc-ai-agent-server-public`)

> **Purpose:** Public, sanitized **IA-FIRST** knowledge base for the OpenClaw + OpenCode + FreeLM + Jarvis autonomous multi-agent server architecture on Windows. Designed so any AI agent or developer can understand how the system works, its topology, scripts, benchmarks, schedules, and security guardrails without exposing private credentials or personal identifiers.
>
> **Security Rule:** All passwords, API keys, tokens, SSH private keys, personal usernames, and private hostnames are omitted or replaced with `<PLACEHOLDER>` values.

---

## 1. System Overview & Architecture

The server runs an **R$ 0 (zero-cost)** autonomous multi-agent development and orchestration stack on a Windows Mini-PC, with optional GPU worker nodes connected over SSH tunnels and remote access over Tailscale Funnel.

### Core Components

| Component | Version / Implementation | Default Bind / Port | Purpose |
|---|---|---|---|
| **OpenClaw Gateway** | `2026.12.13` (`openclaw.cmd gateway run`) | `0.0.0.0:7753` (HTTPS TLS) | Primary multi-agent gateway, Control UI, agents `main` & `jarvis` |
| **OpenCode Server** | `v2.5.1` (`opencode.exe`) | `0.0.0.0:4096` (HTTP Basic Auth) | Web UI + API v2 + multi-session PowerShell execution |
| **FreeLM Router** | `v0.7.2` + `scripts/freelm-server.mjs` | `127.0.0.1:4000` (Bearer Auth) | Local OpenAI-compatible (`/v1`) free-tier router (Kilo + OVHcloud) |
| **Remote GPU Worker 1 (AVELL)** | SSH Tunnel (`-L 127.0.0.1:11435:127.0.0.1:11434`) | `127.0.0.1:11435` | Forwards to notebook GPU Ollama (`ollama-avell`, 16 models) |
| **Remote GPU Worker 2 (LIAN-LI)** | SSH Tunnel (`127.0.0.1:11436`) | `127.0.0.1:11436` | Forwards to workstation RTX 2060 Ollama (`ollama-2060`) |
| **Command Center (`/cc`)** | `scripts/command-center-server.mjs` | `127.0.0.1:7754` (on-demand) | Web Command Center UI ([docs/COMMAND_CENTER.md](docs/COMMAND_CENTER.md)) |
| **TOP Command Center (`/top`)** | `scripts/top-command-center-server.mjs` | `127.0.0.1:7755` (on-demand) | Rebuilt Command Center + Jarvis UI ([docs/COMMAND_CENTER.md](docs/COMMAND_CENTER.md)) |
| **Jarvis Orchestrator** | `scripts/jarvis-orchestrator.mjs` | `127.0.0.1:7756` (on-demand) | Autonomous multi-node orchestrator ([docs/JARVIS.md](docs/JARVIS.md)) |
| **Hermes Integration** | `scripts/hermes-task.ps1` | Local CLI / Wrapper | Task delegation & learning integration |
| **Local Mini-PC Ollama** | `v0.40.22` | `127.0.0.1:11434` | **SUSPENDED / DISABLED** by default to conserve CPU/RAM |

---

## 2. Network & Access Topology

- **Public Remote Access (Tailscale Funnel → `https://<TAILSCALE_HOST>.ts.net`):**
  - `/` → `https+insecure://127.0.0.1:7753` (OpenClaw Gateway HTTPS + password + device pairing)
  - `/cc` → `http://127.0.0.1:7754` (Command Center)
  - `/top` → `http://127.0.0.1:7755` (TOP Command Center)
- **LAN Access:**
  - OpenClaw Gateway: `https://<MINIPC_LAN_IP>:7753`
  - OpenCode Web UI / API: `http://<MINIPC_LAN_IP>:4096` (Firewall restricted to LAN subnet)
- **Loopback-Only (Never exposed to LAN/Internet):**
  - FreeLM (`127.0.0.1:4000`), SSH inference tunnels (`127.0.0.1:11435`, `127.0.0.1:11436`).

---

## 3. OpenClaw Configuration & Agents (`config/openclaw.example.json`)

- **Default Model Routing:**
  - Primary: `freelm/tools`
  - Fallbacks: `freelm/auto`, `freelm/fast`
  - Subagents: `maxConcurrent = 2`, `model = freelm/tools`
- **Registered Agents:**
  1. `main` — General-purpose workspace (`C:\ai-server\workspaces\ia-first`)
  2. `jarvis` — Autonomous multi-node orchestrator (`C:\ai-server\workspaces\jarvis`, model `freelm/tools`)
- **Providers:**
  - `freelm` (`http://127.0.0.1:4000/v1`, `openai-completions`): `tools`, `auto`, `fast`, `reasoning`
  - `ollama-avell` (`http://127.0.0.1:11435`, `ollama`): 16 small/medium models (`qwen2.5`, `llama3.2`, `nemotron`, `gemma3`, `deepseek-r1`, `exaone-deep`, etc.)
  - `ollama-2060` (`http://127.0.0.1:11436`, `ollama`): `nemotron-3-nano:4b`, `qwen3.5:4b`

---

## 4. Standard Directory Layout

```text
C:\ai-server\
├── bin\          # openclaw.cmd, opencode.exe, lianli-ondemand.exe
├── config\       # opencode.json, TLS CA cert
├── freelm\       # FreeLM v0.7.2
├── hermes\       # Hermes agent
├── node\         # Portable Node.js v22.24.0
├── node24\       # Portable Node.js 24
├── ollama\       # Local Ollama v0.40.22 (suspended)
├── openclaw\     # OpenClaw installation
├── scripts\      # Startup, Jarvis, Command Center, TLS/Funnel & diagnostic scripts
├── secrets\      # NTFS-restricted .env (SYSTEM + Owner only, never committed)
├── state\        # SQLite stores (jarvis.sqlite, missions.sqlite, telemetry.sqlite)
└── workspaces\   # Isolated agent sandboxes (ia-first, jarvis, sandbox-alpha, sandbox-beta)

%USERPROFILE%\.openclaw\
├── openclaw.json # Live OpenClaw config (sanitized template in config/openclaw.example.json)
├── agents\       # Per-agent state (main, jarvis)
└── logs\ state\ media\ plugin-skills\
```

---

## 5. Authentication & Secret Management Pattern

| Credential | Local Storage | Env Variable | Purpose |
|---|---|---|---|
| **OpenCode Basic Auth** | `C:\ai-server\secrets\.env` | `OPENCODE_PASSWORD` | Protects OpenCode Web/API (`opencode:<OPENCODE_PASSWORD>`) |
| **FreeLM Bearer Key** | `C:\ai-server\secrets\.env` | `FREELM_SERVER_KEY` | Protects `127.0.0.1:4000` |
| **OpenClaw Gateway Password** | `C:\ai-server\secrets\.env` | `OPENCLAW_GATEWAY_PASSWORD` | Protects OpenClaw Gateway (`7753`) |
| **FreeLM Flags** | `C:\ai-server\secrets\.env` | `FREELM_KEYLESS`, `FREELM_PERSIST` | Keyless free-tier mode & persistence |
| **Worker SSH Key** | `%USERPROFILE%\.ssh\<key>` | — | Passwordless `BatchMode=yes` SSH tunnel to GPU workers |

See `config/.env.example` for the template.

---

## 6. Windows Task Scheduler Automation

| Task Name | Typical State | Script / Command | Purpose |
|---|---|---|---|
| `MiniPC-AI-OpenClaw` | `Running` | `Start-OpenClaw.ps1` | Loads `.env` and starts `openclaw.cmd gateway run` |
| `MiniPC-AI-OpenCode` | `Running` | `Start-OpenCode.ps1` | Starts OpenCode Server on `0.0.0.0:4096` |
| `MiniPC-AI-FreeLM` | `Running` | `Start-FreeLM.ps1` | Starts `freelm-server.mjs` on `127.0.0.1:4000` |
| `MiniPC-AI-AVELL-Tunnel` | `Running` | `ssh.exe -L 127.0.0.1:11435:127.0.0.1:11434 ...` | Persistent SSH tunnel to remote GPU worker |
| `MiniPC-AI-Ollama` | `Ready` (Suspended) | `Start-Ollama.ps1` | Local CPU Ollama (kept disabled by default) |

### Native OpenClaw Cron (`openclaw cron list`)

| Name | Schedule | Agent | Mode |
|---|---|---|---|
| `Memory Dreaming Promotion` (`memory-core:memory-dreaming`) | `0 3 * * *` (exact) | `main` | `isolated` |

---

## 7. Repository Contents

- **IA-FIRST Guides:** `IA_FIRST.md`, `AGENTS.md`, `README.md`, `ROADMAP.md`, `CHANGELOG.md`
- **Operational & Architecture Docs (`docs/`):** [JARVIS.md](docs/JARVIS.md), [COMMAND_CENTER.md](docs/COMMAND_CENTER.md), [AGENTS.md](docs/AGENTS.md), [MODELS.md](docs/MODELS.md), [TASKS.md](docs/TASKS.md), [NETWORK.md](docs/NETWORK.md), [SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md), [BACKUPS.md](docs/BACKUPS.md), [LOGS.md](docs/LOGS.md), [BENCHMARKS.md](docs/BENCHMARKS.md), [RUNBOOK.md](docs/RUNBOOK.md), plus architecture, installation, security, permissions, providers, HTTPS/7753 + Funnel, multi-agent roadmap, Hermes integration, skills inventory, known errors, and multi-node benchmarks.
- **Scripts (`scripts/`):** PowerShell startup/diagnostic/TLS/Funnel scripts, Node.js Command Center (`/cc`, `/top`), Jarvis Orchestrator, Mission Engine, Telemetry Store, and FreeLM resilient wrapper.
- **Tools & Skills:** `tools/lianli-ondemand/` (Go), `skills/realtime-web-browser/SKILL.md`.
- **Sanitized Configs (`config/`):** `openclaw.example.json`, `opencode.json.example`, `.env.example`.

---

## 8. Mandatory Guardrails for AI Agents

1. **Local Ollama Suspended:** Do not start or query `127.0.0.1:11434` when disabled.
2. **TERMINAL-60 / 300s Cap:** Routine commands should finish within 60s; hard cap of 300s per command.
3. **Secret Hygiene:** Never read, print, or commit `.env`, `.ssh/` private keys, or `gho_*` tokens.
4. **No Paid Routes:** `opencode.json` blocks paid providers (`*`) and allows only `freelm`.
