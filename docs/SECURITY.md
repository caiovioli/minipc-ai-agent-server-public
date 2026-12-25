# Controles de SeguranÃ§a Implantados

> **Adendo de auditoria documental â€” 2026-12-17:** a seÃ§Ã£o de rede abaixo documenta a polÃ­tica anterior de Serve privado, mas [OPENCLAW-HTTPS-7753.md](OPENCLAW-HTTPS-7753.md) registra implantaÃ§Ã£o posterior de Funnel pÃºblico para o OpenClaw, com senha, TLS, rate-limit configurado e pareamento obrigatÃ³rio. Esta divergÃªncia nÃ£o Ã© autorizaÃ§Ã£o para ampliar exposiÃ§Ã£o nem remover controles. Tratar como exceÃ§Ã£o de acesso historicamente solicitada pelo proprietÃ¡rio, confirmar condiÃ§Ã£o atual/adequaÃ§Ã£o em futura auditoria de seguranÃ§a; se polÃ­tica exigir acesso exclusivamente privado, pedir decisÃ£o especÃ­fica antes de alterar o serviÃ§o. NÃ£o presumir validaÃ§Ã£o de todos os dispositivos ou rate-limit nesta revisÃ£o. FreeLM e Ollama continuam restritos a loopback/tÃºneis documentados; nÃ£o publicar novas portas.
>
> A futura [orquestraÃ§Ã£o por missÃ£o](OPENCLAW_MULTI_AGENT_ARCHITECTURE.md) exige autorizaÃ§Ã£o humana autenticada e vinculada Ã  versÃ£o do plano, independente da autenticaÃ§Ã£o/pareamento. Nenhum agente, skill, Hermes ou supervisor pode substituir os gates tÃ©cnicos, obter segredos ou ampliar allowlist. AutorizaÃ§Ã£o geral de missÃ£o nÃ£o permite produÃ§Ã£o protegida, destruiÃ§Ã£o, alteraÃ§Ã£o de polÃ­tica, envio a provedor nÃ£o autorizado ou custos adicionais. O wrapper Hermes exige auditoria de isolamento antes de ampliar escopo. NÃ£o houve alteraÃ§Ã£o da polÃ­tica efetiva ou runtime nesta revisÃ£o.

## 1. Rede e Firewall

- **Sem exposiÃ§Ã£o Ã  internet:** Nenhuma regra de entrada libera portas do servidor IA para fora da LAN. **Tailscale Funnel Ã© proibido**; o acesso remoto privado utiliza exclusivamente **Tailscale Serve (`tailnet only`)** em `https://<TAILSCALE_HOST>.ts.net` (`127.0.0.1:18789`, OpenClaw) e `https://<TAILSCALE_HOST>.ts.net:8443` (`127.0.0.1:4096`, OpenCode), preservando token/device pairing do OpenClaw, `allowedOrigins`, `trustedProxies` (`127.0.0.1`, `::1`) e HTTP Basic Auth do OpenCode.
- **Regra de Firewall `MiniPC-AI-OpenCode-LAN`:**
  - `Direction: Inbound`, `Action: Allow`, `Protocol: TCP`, `LocalPort: 4096`
  - `RemoteAddress: 192.168.31.0/24`
  - `Profile: Any` (necessÃ¡rio porque a interface `Wi-Fi 4` do mini-PC opera no perfil `Public`)
- **Isolamento do Roteador:** FreeLM escuta somente em `127.0.0.1:4000`. Teste TCP a partir de `<LIANLI_LAN_IP>` confirmou `PORT_4000_LAN_OPEN=False`.

## 2. AutenticaÃ§Ã£o

- OpenCode (`0.0.0.0:4096`) protegido por `OPENCODE_PASSWORD` (32 caracteres aleatÃ³rios criptogrÃ¡ficos) via HTTP Basic Auth (`opencode:<OPENCODE_PASSWORD>`). RequisiÃ§Ãµes sem credencial ou com senha incorreta recebem HTTP `401`.
- FreeLM (`127.0.0.1:4000`) protegido por `FREELM_SERVER_KEY` (32 caracteres aleatÃ³rios) via Bearer Token. RequisiÃ§Ãµes sem token recebem HTTP `401`.

## 3. ProteÃ§Ã£o de Segredos no Disco e Ambiente

- `C:\ai-server\secrets\` e `C:\ai-server\secrets\.env` possuem heranÃ§a NTFS removida (`/inheritance:r`), com acesso exclusivo a `NT AUTHORITY\SYSTEM` e `DESKTOP-H99S3IU\<WINDOWS_USER>`.
- `Start-OpenCode.ps1` injeta no processo do OpenCode **apenas** `OPENCODE_PASSWORD` e `FREELM_SERVER_KEY` (chaves externas de provedores ficam isoladas no processo do FreeLM).

## 4. PolÃ­ticas e PermissÃµes do OpenCode (NÃ­vel de Sistema)

O arquivo `C:\ProgramData\opencode\opencode.json` (precedÃªncia mÃ¡xima no Windows) aplica:

1. **Bloqueio de provedores pagos (`policies`):**
   - Nega `provider.use` para `*` e permite apenas `freelm`.
   - `OPENCODE_DISABLE_FREE_MODELS=1` tambÃ©m oculta modelos embutidos `opencode`/`opencode-go`.
   - Resultado verificado via `opencode models --server http://127.0.0.1:4096`: lista exclusivamente os 4 modelos `freelm/*`.
2. **ProteÃ§Ã£o de leitura (`permissions`):**
   - `read` negado (`deny`) para `*.env`, `*\.env*`, `*secrets*`, `*\.ssh*`, `*id_ed25519*`, `*<prod_vps_key>*`.
3. **Isolamento de ediÃ§Ã£o e proteÃ§Ã£o de produÃ§Ã£o:**
   - `edit` restrito a `ask` globalmente, com `allow` apenas dentro de `C:\ai-server\workspaces\*`.
   - `shell` exige `ask` para comandos destrutivos (`Remove-Item`, `rm `, `del `, `Format-Volume`, `git push`, `git reset --hard`, `Stop-Service`, `Restart-Computer`, `Stop-Computer`, `Remove-ScheduledTask`, `<PROTECTED_GAME_SERVER>`).
   - `shell` **negado (`deny`)** para `<PROD_VPS_IP>` e `<prod_vps_key>` (VPS de produÃ§Ã£o TopWanted).

