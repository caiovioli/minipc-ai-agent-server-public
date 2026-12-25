# OpenClaw Gateway â€” HTTPS Direto na LAN (`https://<MINIPC_LAN_IP>:7753`)

## 1. Causa Raiz Identificada

1. **Porta hardcoded no inicializador:** `C:\ai-server\scripts\Start-OpenClaw.ps1` executava `openclaw.cmd gateway run --port 18789 --bind lan`, sobrescrevendo `gateway.port` definido em `openclaw.json`.
2. **Chave incompatÃ­vel com o schema `2026.12.13`:** `gateway.controlUi.allowInsecureAuth` Ã© rejeitada pelo schema (`additionalProperties: false`), causando `VALIDATION_EXIT=1`.
3. **TLS 1.3 obrigatÃ³rio no OpenClaw vs. Windows 10 Schannel:** O listener HTTPS do OpenClaw `2026.12.13` impÃµe `minVersion: "TLSv1.3"`. Clientes baseados no Schannel do Windows 10 (`Invoke-WebRequest`, `curl.exe`) recebem alerta `ProtocolVersion`, enquanto **Chrome (BoringSSL)** e **Node.js 24 (OpenSSL 3)** negociam `TLSv1.3` normalmente.

## 2. Arquitetura Final

- **URL de acesso:** `https://<MINIPC_LAN_IP>:7753` (bind `0.0.0.0:7753`, `gateway.bind: "lan"`, `gateway.publicOrigin: "https://<MINIPC_LAN_IP>:7753"`).
- **TLS:** CA local (`CN=MiniPC-AI-Local-CA`) + certificado folha de 365 dias com IP SAN `<MINIPC_LAN_IP>` e DNS `DESKTOP-H99S3IU`, armazenados em `C:\ai-server\secrets\tls\` (ACL restrita a `SYSTEM` e `<WINDOWS_USER>`).
- **AutenticaÃ§Ã£o:** `gateway.auth.mode = "password"` via `SecretRef` (`source: "env"`, `provider: "default"`, `id: "OPENCLAW_GATEWAY_PASSWORD"`), carregado em memÃ³ria pelo `Start-OpenClaw.ps1` a partir de `C:\ai-server\secrets\.env`.
- **Firewall:** Regra `MiniPC-AI-OpenClaw-7753-LAN` permite TCP `7753` apenas para `192.168.31.0/24`; regra `MiniPC-AI-OpenClaw-LAN` (`18789`) desabilitada.
- **Autostart:** Tarefa agendada `MiniPC-AI-OpenClaw` (`MSFT_TaskBootTrigger`, `S4U`, `Highest`).

## 3. EvidÃªncias de HomologaÃ§Ã£o (2026-12-17)

- `HOST_IDENTITY=PASS` (`DESKTOP-H99S3IU`)
- `CONFIG_SCHEMA_VALIDATION=PASS` (`openclaw config validate` exit `0`)
- `GATEWAY_PROCESS_IDENTITY=PASS` (`C:\ai-server\node24\node.exe` + `openclaw.mjs`)
- `PORT_7753=PASS` (`0.0.0.0:7753` Listen)
- `OLD_PORT_18789_CLOSED=PASS`
- `HTTPS_HANDSHAKE=PASS` (`HTTP=200|PROTO=TLSv1.3`)
- `CERTIFICATE_IP_SAN=PASS` (`IP Address:<MINIPC_LAN_IP>, DNS:DESKTOP-H99S3IU`)
- `CERTIFICATE_TRUST=PASS` (`MiniPC-AI-Local-CA` em `Cert:\LocalMachine\Root` no Mini-PC)
- `PASSWORD_AUTH=PASS` & `INVALID_PASSWORD_REJECTED=PASS` (`InvalidPass_999!` rejeitada com `unauthorized: gateway password mismatch`; senha vÃ¡lida aceita na autenticaÃ§Ã£o e encaminhada para pareamento de dispositivo)
- `LAN_RESTRICTION=PASS` (`192.168.31.0/24`)
- `AUTOSTART_CONFIGURATION=PASS` (`MiniPC-AI-OpenClaw` Running)
- `GATEWAY_RESTART_TEST=PASS` (`oldPID=12572` -> `newPID=8560`, `HTTP=200|PROTO=TLSv1.3`)
- `EXISTING_DATA_PRESERVED=PASS`, `OTHER_SERVICES_PRESERVED=PASS` (`4000`, `4096`, `3307`), `NO_PERSISTENT_TUNNEL=PASS`

## 4. ManutenÃ§Ã£o e RecuperaÃ§Ã£o

- **RenovaÃ§Ã£o de certificado (antes de 365 dias):** executar `pwsh -NoProfile -File C:\ai-server\scripts\Generate-OpenClaw-TLS.ps1 -Force` e reiniciar a tarefa `MiniPC-AI-OpenClaw`.
- **Rollback:** executar em PowerShell elevado `pwsh -NoProfile -File C:\ai-server\scripts\Rollback-OpenClaw-7753.ps1`.

## 5. PendÃªncias no PC Principal (`DESKTOP-GHRDRAG`)

1. Importar `C:\ai-server\config\minipc-local-ca.cer` em `Cert:\LocalMachine\Root` no PC principal para confianÃ§a no Chrome.
2. Acessar `https://<MINIPC_LAN_IP>:7753` no Chrome, informar a senha configurada e, se solicitado pareamento de dispositivo, aprovar via `openclaw devices approve <requestId>`.

---

## 6. Acesso Remoto Permanente via Tailscale Funnel (`https://<TAILSCALE_HOST>.ts.net`)

- **Hostname Tailscale:** `mini-pc` (`<TAILSCALE_HOST>.ts.net`), sem alterar o nome do computador Windows (`DESKTOP-H99S3IU`).
- **Proxy Funnel:** `https://<TAILSCALE_HOST>.ts.net/` -> `https+insecure://127.0.0.1:7753` (`--bg`, persistente).
- **Certificado PÃºblico:** Emitido automaticamente pelo Tailscale via **Let's Encrypt (`YE2`)**, `TLSv1.3`, confiÃ¡vel em qualquer navegador/Android sem instalar certificados ou aplicativos.
- **Endurecimento Adicional:**
  - `gateway.publicOrigin`: `https://<TAILSCALE_HOST>.ts.net`
  - `gateway.controlUi.allowedOrigins`: `https://<TAILSCALE_HOST>.ts.net`, `https://<MINIPC_LAN_IP>:7753`, `https://127.0.0.1:7753`, `https://localhost:7753`
  - `gateway.auth.rateLimit`: `maxAttempts: 5`, `windowMs: 60000`, `lockoutMs: 60000`, `exemptLoopback: false`
- **Rollback do Funnel:** executar em PowerShell elevado `pwsh -NoProfile -File C:\ai-server\scripts\Rollback-OpenClaw-Funnel.ps1`.

---

## 7. LimitaÃ§Ã£o do OpenClaw `2026.12.13`: Pareamento ObrigatÃ³rio de Dispositivos

- **LimitaÃ§Ã£o comprovada no cÃ³digo-fonte (`legacy-config-migrations-CnJNp4p7.mjs`):** A chave `gateway.controlUi.dangerouslyDisableDeviceAuth` foi **aposentada e Ã© ignorada** em tempo de execuÃ§Ã£o no OpenClaw `2026.12.13` (*"gateway.controlUi.dangerouslyDisableDeviceAuth is retired and ignored. Control UI browsers pair through the normal device flow"*).
- **Resultado do teste sem pareamento:** O teste WebSocket simulando um navegador sem `device` identity foi **rejeitado** (`web app requires device identity (use HTTPS or localhost secure context)`).
- **RotaÃ§Ã£o de senha:** A senha anteriormente exposta foi substituÃ­da em `C:\ai-server\secrets\.env` (`OPENCLAW_GATEWAY_PASSWORD`) por uma senha forte gerada criptograficamente.
- **Alternativa segura suportada:** Acessar `https://<TAILSCALE_HOST>.ts.net` em navegador persistente (nÃ£o anÃ´nimo) no PC e no Android e aprovar cada dispositivo **uma Ãºnica vez** via `openclaw devices approve <requestId>`.

