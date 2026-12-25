# Erros Encontrados e SoluÃ§Ãµes Verificadas (`KNOWN_ERRORS.md`)

Registro factual de falhas reais observadas durante a implantaÃ§Ã£o e homologaÃ§Ã£o, com suas respectivas mitigaÃ§Ãµes aplicadas.

## 1. Falha crÃ­tica apÃ³s ~8 chamadas Shell: `kilo: disabled (disabled)` (`last_error: null`)
- **Sintoma:** Durante uso manual no Chrome, apÃ³s 8 chamadas Shell, todas as requisiÃ§Ãµes subsequentes falharam em 1â€“2 ms com `503 NoProvidersAvailable: all providers/keys exhausted after 0 attempt(s): none ready. Provider status: kilo: disabled (disabled)`, mesmo com `FREELM_PERSIST=0`, e o `ovh` nunca assumiu a tarefa.
- **InvestigaÃ§Ã£o forense (3 causas combinadas):**
  1. **Gatilho do `disabled: true` no Kilo:** A descoberta automÃ¡tica do Kilo incluÃ­a `~z-ai/glm-latest:free` (2Âº item da lista). Ao ser chamado anonimamente, ele retorna `HTTP 401 {"error":{"code":"PAID_MODEL_AUTH_REQUIRED",...}}`. O `classify(401)` do FreeLM trata 401 como `AuthError` global da chave (`k.disabled = true` permanente em memÃ³ria). Em paralelo, o stream jÃ¡ em andamento em `nvidia/nemotron-3.5-super-vl:free` concluiu e chamou `applySuccess()`, limpando `k.lastError = null` sem limpar `k.disabled` â€” explicando `disabled (disabled)` com `last_error: null`.
  2. **Por que o OVHcloud nÃ£o assumiu:** No FreeLM v0.7.2, nenhum dos 21 modelos descobertos do OVH recebia a tag `"tools"`, entÃ£o requisiÃ§Ãµes do OpenCode (`model: "chat:tools"`) excluÃ­am o OVH por completo. Em sonda direta, 6 modelos OVH suportam `tool_calls` nativamente (`HTTP 200`).
  3. **Loop agressivo de `503`:** O `freelm serve` padrÃ£o usa `wait: false`, devolvendo `503` imediato em 1 ms quando hÃ¡ cooldown.
- **SoluÃ§Ã£o comprovada (`C:\ai-server\scripts\freelm-server.mjs`):**
  - Desabilitada a descoberta cega nos endpoints keyless (`discover: false`) com listas curadas: 8 modelos gratuitos validados no Kilo (excluindo `~z-ai/glm-latest:free`) + 6 modelos OVH validados com tag `"tools"`.
  - Ativado `wait: true` (`maxWait: 55`), `hedge: 8` e recuperaÃ§Ã£o conservadora de 120s para desabilitaÃ§Ã£o acidental em provedor keyless.
  - Validado em sessÃ£o contÃ­nua com **22+ chamadas reais de ferramentas** (`ses_d7f3de427ffelHzoKsu4UU2vDF`) sem nenhuma ocorrÃªncia de `kilo: disabled` e com failover real para o OVHcloud (`rpd_used=6`).

## 2. `freelm serve` rejeitou Node.js v20.11.1 prÃ©-instalado
- **Erro:** `config error: freelm serve needs Node.js (node:http) â€” >= 20.16 / 22.3, or Bun` (exit code 2).
- **SoluÃ§Ã£o:** Instalado Node.js portÃ¡til `v22.24.0` isolado em `C:\ai-server\node`, mantendo `C:\node_env` intacto.

## 3. Task Scheduler S4U falhou ao resolver `pwsh.exe`
- **Erro:** `LastTaskResult: 2147942402` (`0x80070002`).
- **SoluÃ§Ã£o:** AÃ§Ãµes das tarefas `MiniPC-AI-FreeLM` e `MiniPC-AI-OpenCode` configuradas para `C:\WINDOWS\System32\WindowsPowerShell\v1.0\powershell.exe`.

## 4. `opencode serve --log-level INFO` falhou com cÃ³digo 1
- **SoluÃ§Ã£o:** Alterado para `--log-level info` em `Start-OpenCode.ps1`.

## 5. `opencode models` sem `--server` iniciou daemon paralelo na porta `28894`
- **SoluÃ§Ã£o:** Encerrado via `opencode service stop`; chamadas CLI devem passar `--server http://127.0.0.1:4096`.

## 6. `opencode run` travou indefinidamente quando invocado via SSH sem fechar `stdin`
- **SoluÃ§Ã£o:** Redirecionar `stdin` para entrada vazia fechada em execuÃ§Ãµes automatizadas.

## 7. Perfil de Rede `Public` no Wi-Fi 4 e Throttling de CDN do GitHub
- **SoluÃ§Ã£o:** Regra de firewall `MiniPC-AI-OpenCode-LAN` configurada com `-Profile Any -RemoteAddress 192.168.31.0/24`; download do `opencode-windows-x64.zip` feito no PC principal e transferido via `scp` pela LAN.

## 8. `DevToolsActivePort` ausente no Chrome do PC principal
- **Impacto:** Impediu automaÃ§Ã£o via `chrome_devtools` MCP; acesso visual validado manualmente pelo usuÃ¡rio ao receber o prompt de autenticaÃ§Ã£o em `http://<MINIPC_LAN_IP>:4096` e todos os assets validados via HTTP `200`.

## 9. `gh repo view` funciona em `caiovioli/minipc-ai-agent-server`, mas `git clone/pull` falha com `Repository not found`
- **Causa raiz:** O `~/.gitconfig` global usa `credential.helper=manager` com `user.name=topwantedrpg` e a conta ativa no `gh` Ã© `topwantedrpg`. Sem `credential.helper=` vazio + `http.extraheader` ou helper local em `.git/config`, o Git autentica como `topwantedrpg` no repositÃ³rio privado de `caiovioli` e recebe `404`.
- **SoluÃ§Ã£o:** Criado `z:\AI\ia-first\scripts\git-cred-caiovioli.ps1`, configurado `.git/config` local de `z:\AI\ia-first\repo-minipc` para `caiovioli` e atualizado `gh-iafirst.ps1` para usar `-c credential.helper= -c http.https://github.com/.extraheader=...` em `clone-or-pull`, `branch-create`, `push-branch` e `commit-push-docs`, preservando `topwantedrpg` como conta ativa.

## 10. Interface apresenta `"NÃ£o foi possÃ­vel concluir esta resposta"` apÃ³s vÃ¡rias chamadas de ferramentas
- **Causa raiz:** Logs reais (`openclaw-2026-12-16.log`) mostraram falha de auto-compaction (`reasonClass="summary_failed"`) seguida de `failoverReason="context_overflow"` / `unrecoverable provider overflow` em `ollama/qwen3.5:4b` (56 mensagens, `120.046` bytes). Agravado por `OLLAMA_CONTEXT_LENGTH=4096` no ambiente do usuÃ¡rio vs `contextTokens=32768` sem margem para compaction, e repetidos `SYSTEM_RUN_DENIED` com `;` em `dev-ps.ps1`.
- **SoluÃ§Ã£o:** Ajustado `OLLAMA_CONTEXT_LENGTH=32768`, `contextTokens=24576` (margem de 8k para compaction) e `maxTokens=4096` no `openclaw.json`, e reforÃ§ado uso de `read`/`edit`/`write` nativos em `SOUL.md`/`AGENTS.md`.

## 11. ConfusÃ£o de identidade (`LIAN-LI` vs `MINI-PC`) e existÃªncia do repositÃ³rio
- **Causa raiz:** `IDENTITY.md` estava quase vazio e falhas de `git pull`/`git status` no diretÃ³rio pai induziam o modelo 4B a concluir que o repositÃ³rio nÃ£o existia.
- **SoluÃ§Ã£o:** Preenchido `IDENTITY.md` com o mapa canÃ´nico (`LIAN-LI` `DESKTOP-GHRDRAG` `<LIANLI_LAN_IP>` vs `MINI-PC` `DESKTOP-H99S3IU` `<MINIPC_LAN_IP>` e repo `z:\AI\ia-first\repo-minipc`) e regra anti-alucinaÃ§Ã£o em `SOUL.md`.

## 12. DelegaÃ§Ã£o ao OpenCode travava e violava `TERMINAL-60`
- **Causa raiz:** `delegate-opencode.ps1` era sÃ­ncrono (`240s`) e invocava `opencode` com `opencode/nemotron-3.5-lightning-free` sem fechar `stdin`, travando `> 55s`.
- **SoluÃ§Ã£o:** Criado `z:\AI\ia-first\scripts\opencode-async.ps1` (`start`/`status`/`result`/`list`/`cancel`) invocando `opencode.exe ... < NUL` com modelo online padrÃ£o `opencode/mimo-v2.6-flash-free` (`< 3s` no `start`, `~5.4s` em prompt simples). Homologado E2E na sessÃ£o `homolog-e2e-real` com conversa contÃ­nua ativa enquanto o job executava em background.

## 13. `allowlist miss` em `python`, `bun`, `cmd` e `~\.openclaw\tmp\agent-cli\openclaw.cmd`
- **Causa raiz:** `python` apontava para o stub `WindowsApps\python.exe` (cÃ³digo `9009`), e `bun.exe`, `dotnet.exe`, `cmd.exe`, utilitÃ¡rios Windows e `~\.openclaw\tmp\agent-cli\openclaw.cmd` nÃ£o constavam na allowlist. AlÃ©m disso, builtin `cd ... && ...` exige `git -C` ou script `.ps1` em `mode=allowlist`.
- **SoluÃ§Ã£o:** Instalado Python `3.12.10` (`winget`), expandida a allowlist nativa em `agents["*"]` para `38` regras escopadas (com `argPattern` + `askFallback=deny`), e homologado E2E em `homolog-allowlist-deny` (`6/6` bloqueios) e `homolog-dev-autonomous` (Python 3.12, Bun 1.4.5, Node v26.13.1, Git, MINI-PC e OpenCode assÃ­ncrono).

## 14. Falha de acesso ao GitHub em missÃ£o real no OpenClaw LIAN-LI (`web_fetch` 404, pipe `SYSTEM_RUN_DENIED`, wrapper mono-conta e exposiÃ§Ã£o em `http.extraheader`)
- **Sintoma:** Na sessÃ£o real `f8aac452-e41c-497c-b687-b20edebff52e` (2026-12-16 21:20 BRT), o OpenClaw usou `web_fetch` em `https://github.com/caiovioli/minipc-ai-agent-server` e recebeu **HTTP 404**. Na sessÃ£o `2449700c-4c68-4fd6-8e67-564fce8a8b0d` (20:42 BRT), `gh repo view ... | Select-Object -First 30` falhou com `SYSTEM_RUN_DENIED` (`allowlist miss`) devido ao pipe PowerShell em `mode=allowlist`.
- **Causa raiz:**
  1. `web_fetch` faz requisiÃ§Ãµes nÃ£o autenticadas (repositÃ³rios privados retornam 404).
  2. `gh` direto usa a conta global ativa (`topwantedrpg`), falhando nos repositÃ³rios privados das outras 6 contas, e pipes `|` com cmdlets PowerShell sÃ£o bloqueados pelo `allowlist`.
  3. `gh-iafirst.ps1` e `git-cred-caiovioli.ps1` estavam limitados a `caiovioli/minipc-ai-agent-server`, nÃ£o listavam/resolviam as 7 contas nem liam arquivos privados, e `gh-iafirst.ps1` passava `-c http.https://github.com/.extraheader=AUTHORIZATION: basic <base64>` em argumentos do `git.exe` (expondo token em linha de comando de processo).
- **SoluÃ§Ã£o definitiva:**
  - Criado `z:\AI\ia-first\scripts\git-cred-github.ps1` com `useHttpPath=true` para resolver automaticamente a conta autorizada entre as 7 contas do `gh` (`topwantedrpg`, `captalvo-tech`, `caiovioli`, `zapotente`, `f2pteyvat`, `redorapp`, `violination`) em processo, sem trocar a conta ativa global.
  - Refatorado `z:\AI\ia-first\scripts\gh-iafirst.ps1` para multi-conta (`accounts`, `repo-list`, `resolve-account`, `file-read`, `clone-or-pull`, `branch-create`, `commit-branch`, `push-branch`, `commit-push-docs`), removendo completamente `http.extraheader` dos argumentos CLI do `git.exe`.
  - Atualizados `repo-minipc\.git\config`, `workspace\AGENTS.md` e `workspace\SOUL.md` (proibindo `web_fetch` em `github.com` e pipes com `gh`).
  - Homologado em sessÃµes reais do prÃ³prio OpenClaw apÃ³s restart do Gateway (`homolog-github-20261216`, `homolog-github-rw-20261216` e nova sessÃ£o `homolog-github-continuity-20261216`).

