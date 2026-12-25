# Wave 3 â€” Entrega Final Integrada (Sem Benchmarks Adicionais) (`2026-12-17`)

## 1. URLs Permanentes de Acesso (HTTPS / TLS 1.3 / Let's Encrypt)

- **OpenClaw Control UI:** `https://<TAILSCALE_HOST>.ts.net/`
- **IA-FIRST Command Center (Dual Chat 50/50 + MissÃµes + Modelos/Benchmarks + PWA):** `https://<TAILSCALE_HOST>.ts.net/cc/`
  - Protegido por HTTP Basic Auth obrigatÃ³ria (`OPENCLAW_GATEWAY_PASSWORD`, `timingSafeEqual`, rate limit de 5 tentativas/60s -> bloqueio 60s).

## 2. Estado Consolidado das MissÃµes (`000â€“012`)

| MissÃ£o | Estado | EvidÃªncia / ObservaÃ§Ã£o |
|---|---|---|
| **000** | **HOMOLOGADO** | Allowlist 36 regras, `gh-safe.ps1`, `minipc-diag.ps1`, `dev-ps.ps1`, `exit 126` |
| **002 / 002B** | **HOMOLOGADO** | `skills.allowBundled=[]`, `tools.byProvider`, `16384` ctx; Mini-PC local Ollama desativado conforme pedido |
| **003 (A/B/C/D/E)** | **HOMOLOGADO** | `mission-engine.mjs` (`missions.sqlite`), gate SHA-256 (`exit 126` em negativos), fila persistente |
| **004** | **IMPLEMENTADO (Go)** | `tools/lianli-ondemand/main.go` + `main_test.go` (aguarda Go SDK para compilaÃ§Ã£o) |
| **005 / 007 / 008** | **HOMOLOGADO** | Command Center v2 (`127.0.0.1:7754` + `/cc`), Dual Chat 50/50, grÃ¡ficos SVG inline `ia-chart`, Manrope, mobile + PWA |
| **009** | **AUDITADO** | OpenCode (`v2.5.1`) e Hermes (`FreeLM`) homologados; Codex aguarda credencial |
| **011** | **HOMOLOGADO** | 3 skills curadas (`obra/superpowers@522986d`, `anthropics/skills@c82f95b`), regressÃ£o `SKILLS_REG_EXIT=0` |
| **012** | **PARCIAL (Telemetria OK)** | `telemetry-store.mjs` (`telemetry.sqlite`, 209 eventos FreeLM + 2 AVELL), tabela e grÃ¡fico SVG ao vivo; benchmarks restantes adiados |

---

## 3. AtualizaÃ§Ã£o Final (Sem Benchmarks)

- **Rota PÃºblica `/cc/` (`https://<TAILSCALE_HOST>.ts.net/cc/`):** `HTTP=401` sem credenciais, `HTTP=200|PROTO=TLSv1.3` com senha (`OPENCLAW_GATEWAY_PASSWORD`), `/cc/api/models` `HTTP=200`. OpenClaw em `/` preservado (`HTTP=200|PROTO=TLSv1.3`).
- **Go SDK & MissÃ£o 004:** `go1.27.5 windows/amd64` instalado em `C:\ai-server\go`, `go test -v ./...` (`TestCacheHitDoesNotHitBackend`) **PASS**, binÃ¡rio `C:\ai-server\bin\lianli-ondemand.exe` compilado (`9,04 MB`).
- **Mini-PC Local Ollama:** Mantido desativado (`PORT_11434_OPEN=False`, zero benchmarks executados).

