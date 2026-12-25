# Rede, Portas, Firewall e Tailscale Funnel (`docs/NETWORK.md`)
**Última atualização:** 2026-12-25
**Escopo:** Topologia de rede em execução no `<HOSTNAME>`, portas `LISTENING`, regras de firewall e rotas Tailscale Funnel.

---

## 1. Serviços e Portas `LISTENING` (Verificados via `netstat -ano`)

| Endereço / Porta | PID | Processo / Serviço | Exposição |
|---|---|---|---|
| `0.0.0.0:7753` | `11544` | OpenClaw Gateway (HTTPS TLS) | LAN + Tailscale Funnel (`/`) |
| `0.0.0.0:4096` | `12860` | OpenCode Server (`opencode.exe`) | LAN (`192.168.31.0/24` via firewall) |
| `127.0.0.1:4000` | `7208` | FreeLM Resilient Router (`node.exe`) | Loopback exclusivo |
| `127.0.0.1:11435` | `3612` | Túnel SSH AVELL (`ssh.exe` → `<AVELL_LAN_IP>:11434`) | Loopback exclusivo |
| `127.0.0.1:11436` | `10576` | Túnel SSH LIAN-LI (`sshd.exe` → RTX 2060) | Loopback exclusivo |
| `<TAILSCALE_IP>:443` | `6080` | Tailscale (`tailscaled`) | Tailnet + Funnel |

> **Nota sobre divergência documental:** Documentos históricos (`README.md` seção inicial, `SECURITY.md` seção 1) citavam `127.0.0.1:18789`, `18790` e proibição de Funnel. A configuração ativa desde `OPENCLAW-HTTPS-7753.md` usa a porta **`7753` (HTTPS)** e **Tailscale Funnel ativo** em `https://<TAILSCALE_HOST>.ts.net`.

---

## 2. Rotas Tailscale Funnel (`tailscale funnel status`)

Nó: `mini-pc` (`<TAILSCALE_IP>`, conta `<TAILSCALE_ACCOUNT>`, `ForceDaemon=True`).

```text
https://<TAILSCALE_HOST>.ts.net (Funnel on)
|-- /         proxy https+insecure://127.0.0.1:7753   (OpenClaw Gateway — UI original com Jarvis padrão)
|-- /cc       proxy http://127.0.0.1:7754             (Command Center)
|-- /top      proxy http://127.0.0.1:7755             (TOP Command Center)
|-- /openclaw proxy https+insecure://127.0.0.1:7753   (Alias OpenClaw Gateway)
```

---

## 3. Regras de Firewall do Windows (`netsh advfirewall`)

| Regra | Habilitada | Direção | Ação | Porta / Protocolo | Escopo Remoto | Perfis |
|---|---|---|---|---|---|---|
| `MiniPC-AI-OpenCode-LAN` | **Sim** | Entrada | Permitir | TCP `4096` | `192.168.31.0/24` | Domínio, Particular, Público |
| `MiniPC-AI-OpenClaw-7753-LAN` | **Sim** | Entrada | Permitir | TCP `7753` | Qualquer | Domínio, Particular, Público |
| `MiniPC-AI-OpenClaw-LAN` | **Não** (desabilitada) | Entrada | Permitir | TCP `18789` | `192.168.31.0/24` | Domínio, Particular, Público |

---

## 4. Comandos de Verificação

```powershell
netstat -ano | findstr LISTENING
tailscale status
tailscale funnel status
netsh advfirewall firewall show rule name="MiniPC-AI-OpenCode-LAN"
netsh advfirewall firewall show rule name="MiniPC-AI-OpenClaw-7753-LAN"
```

