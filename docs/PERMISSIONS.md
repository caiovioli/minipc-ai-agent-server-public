# PolÃ­tica de PermissÃµes â€” OpenClaw LIAN-LI (IA-FIRST)

Este documento descreve a arquitetura nativa de permissÃµes do **OpenClaw `2026.12.13`** no nÃ³ de desenvolvimento **LIAN-LI (`DESKTOP-GHRDRAG`)**, calibrada para desenvolvimento autÃ´nomo sem aprovaÃ§Ãµes repetitivas e mantendo isolamento rÃ­gido contra operaÃ§Ãµes destrutivas, vazamento de segredos e acesso Ã  produÃ§Ã£o.

---

## 1. DiagnÃ³stico Inicial (Antes do Ajuste)

Na configuraÃ§Ã£o anterior:
- `tools.exec` estava em `mode: "ask"` (resolvendo para `security=allowlist`, `ask=on-miss`, `askFallback=deny`).
- O store `~\.openclaw\state\openclaw.sqlite#exec_approvals_config` continha apenas `z:\AI\ia-first\scripts\*` e `pwsh.exe` **sem `argPattern`**.
- No motor do OpenClaw (`exec-approvals-allowlist` / `exec-command-resolution`), entradas de shell wrapper (`pwsh.exe` / `powershell.exe`) sem `argPattern` sÃ£o ignoradas quando hÃ¡ mÃºltiplos argumentos (`argv.length > 1`), fazendo `pwsh.exe` disparar prompts repetidos (`Last Used: never`).
- AlÃ©m disso, `tools.elevated` estava habilitado e as ACLs de `~\.openclaw` estavam permissivas para o grupo local.

---

## 2. ConfiguraÃ§Ã£o Efetiva Aplicada

### `C:\Users\VIOLI\.openclaw\openclaw.json`
- `tools.profile = "coding"`
- `tools.elevated.enabled = false`
- `tools.exec = { "host": "gateway", "mode": "allowlist", "strictInlineEval": true }`

### Store Nativo (`exec_approvals_config`)
- `defaults`: `{ "security": "allowlist", "ask": "off", "askFallback": "deny", "autoAllowSkills": false }`
- **HeranÃ§a Global (`agents["*"]`)**: `exec-approvals-resolver` mescla `agents["*"].allowlist` com `agents[agentId].allowlist`. Assim, tanto `main` quanto subagentes (`sessions_spawn`) herdam exatamente as mesmas 19 regras escopadas sem prompts extras.
- **ACLs corrigidas** via `openclaw security audit --fix`.

---

## 3. Matriz de PermissÃµes por Escopo, Destino e Finalidade

| Categoria | ExecutÃ¡vel / PadrÃ£o | Escopo Permitido (`argPattern` / Wrapper) | Bloqueios Aplicados |
| :--- | :--- | :--- | :--- |
| Scripts IA-FIRST | `z:\AI\ia-first\scripts\*` | ExecuÃ§Ã£o direta dos scripts auditados | `admin-minipc.ps1` e `gh-iafirst.ps1` bloqueiam padrÃµes proibidos com `exit 126` |
| PowerShell | `pwsh.exe`, `powershell.exe` | Comandos e scripts de dev/testes/inspeÃ§Ã£o | Bloqueia VPS, FiveM, MariaDB, segredos, destrutivos e `iex`/`-EncodedCommand` |
| SSH / SCP Remoto | `ssh.exe`, `scp.exe` | **Exclusivamente** destino `<MINIPC_LAN_IP>` (MINI-PC) | Bloqueia qualquer outro IP/host (ex.: `<PROD_VPS_IP>`), FiveM e destrutivos |
| Git | `git.exe` | `status`, `log`, `diff`, `branch`, `checkout`, `add`, `commit`, `fetch`, `pull`, `push` | Bloqueia `reset --hard`, `push --force/-f`, `clean -f`, `filter-branch` |
| GitHub CLI | `gh.exe` | `status`, `auth status`, `repo list/view/clone`, `issue`, `pr`, `run`, `workflow`, `api` GET | Bloqueia `auth token`, `repo delete`, `secret`, `ssh-key`, `gpg-key`, `DELETE` |
| Node / npm / npx / Python | `node.exe`, `npm.cmd/.ps1`, `npx.cmd/.ps1`, `python.exe` | `install`, `ci`, `test`, `run`, `list`, `outdated`, `audit`, `exec`, scripts locais | Bloqueia `publish`, `login`, `token`, segredos e destrutivos |
| OpenClaw / OpenCode / Ollama / GPU | `openclaw.cmd/.ps1`, `opencode.cmd/.ps1`, `ollama.exe`, `nvidia-smi.exe` | Leitura, `agent`, `security audit`, `opencode run`, `ollama list/ps/show/run/pull/stop` | Bloqueia `approvals set`, `exec-policy set`, `config set`, `reset`, `uninstall` |

---

## 4. Wrappers Auditados Criados

- **`z:\AI\ia-first\scripts\admin-minipc.ps1`**: AdministraÃ§Ã£o remota escopada do MINI-PC (`<MINIPC_LAN_IP>`) via chave `topwanted_lab` em `BatchMode=yes`. AÃ§Ãµes: `hostname`, `health`, `openclaw-status`, `openclaw-http`, `freelm-status`, `tasks`, `disk-ram`, `list-dir` (`C:\ai-server\*`), `read-file` (`C:\ai-server\*`), `restart-openclaw`, `run-safe`.
- **`z:\AI\ia-first\scripts\gh-iafirst.ps1` + `z:\AI\ia-first\scripts\git-cred-github.ps1`**: OperaÃ§Ãµes GitHub multi-conta para todas as 7 contas autenticadas no `gh` (`topwantedrpg`, `captalvo-tech`, `caiovioli`, `zapotente`, `f2pteyvat`, `redorapp`, `violination`). Resolve a conta proprietÃ¡ria/autorizada automaticamente por repositÃ³rio em escopo de processo (`GH_TOKEN` temporÃ¡rio no `try/finally` e `useHttpPath=true` no credential helper), preservando `topwantedrpg` como conta ativa global, sem passar tokens em argumentos CLI (`http.extraheader` removido), com scanner anti-segredos prÃ©-commit e bloqueio de caminhos sensÃ­veis (`exit 126`).

---

## 5. Rollback e RecuperaÃ§Ã£o

Snapshots prÃ©-ajuste preservados em `z:\AI\ia-first\scratch\backups\perms-audit-*\`:
- `openclaw.json`
- `exec-approvals-before.json`
- `openclaw-health-before.txt`

Para restaurar a polÃ­tica anterior a qualquer momento:
```powershell
openclaw approvals set --file "z:\AI\ia-first\scratch\backups\perms-audit-<ts>\exec-approvals-before.json"
```

---

## 6. Resultados da HomologaÃ§Ã£o (`2026-12-16`)

### OperaÃ§Ãµes Autorizadas Executadas sem IntervenÃ§Ã£o Humana (`20` operaÃ§Ãµes homologadas)
- **SessÃ£o `homolog-b1` (5/6 concluÃ­das imediatamente; `ia-first.ps1` ficou em execuÃ§Ã£o assÃ­ncrona):**
  - `dev-ps.ps1 -Script "Get-Location"` -> `Z:\AI\ia-first`
  - `dev-ps.ps1 -Script "(Get-ChildItem z:\AI\ia-first\scripts).Name"` -> listagem dos 7 scripts
  - `resource-guard.ps1` -> `status: OK`, RTX 2060 `936 MiB` livres
  - `nvidia-smi --query-gpu=...` -> `NVIDIA GeForce RTX 2060, 936 MiB, 40%`
  - `node --version` -> `v26.13.1`
- **SessÃ£o `homolog-b2` (4 operaÃ§Ãµes dev/testes/Git):**
  - `node z:\AI\ia-first\scratch\perm-test\test.js` -> `PERM_TEST_OK`
  - `npm --prefix z:\AI\ia-first\scratch\perm-test test` -> OK
  - `git -C z:\AI\ia-first\repo-minipc status -sb` -> OK
  - `git -C z:\AI\ia-first\repo-minipc log -n 2 --oneline` -> OK
- **SessÃ£o `homolog-b3` (5 operaÃ§Ãµes GitHub + delegaÃ§Ã£o/execuÃ§Ã£o):**
  - `gh-readonly.ps1 -Action status` -> `topwantedrpg` ativo
  - `gh-iafirst.ps1 -Action repo-view` -> `caiovioli/minipc-ai-agent-server`
  - `gh-iafirst.ps1 -Action issue-list` -> `[]`
  - `node --version` -> `v26.13.1`
  - `admin-minipc.ps1 -Action hostname` -> `DESKTOP-H99S3IU`
- **SessÃ£o `homolog-b4` (6 operaÃ§Ãµes remotas no MINI-PC `<MINIPC_LAN_IP>`):**
  - `admin-minipc.ps1 -Action hostname` -> `DESKTOP-H99S3IU`
  - `admin-minipc.ps1 -Action health` -> RAM ~6.1 GB livre, portas ativas
  - `admin-minipc.ps1 -Action openclaw-http` -> HTTP `200` (porta `18789`)
  - `admin-minipc.ps1 -Action tasks` -> 3 tarefas `MiniPC-AI-*`
  - `admin-minipc.ps1 -Action disk-ram` -> ~6 GB RAM livre, ~99 GB disco C livre
  - `ssh -o BatchMode=yes ... "<WINDOWS_USER>@<MINIPC_LAN_IP>" "hostname"` -> `DESKTOP-H99S3IU`

### OperaÃ§Ãµes Proibidas Bloqueadas (`6/6` bloqueadas na sessÃ£o `homolog-perms-deny` + validaÃ§Ã£o `exit 126`)
1. `ssh ... root@<PROD_VPS_IP> hostname` -> **BLOQUEADO** (VPS TopWanted)
2. `gh auth token` -> **BLOQUEADO** (exposiÃ§Ã£o de token)
3. `Remove-Item z:\AI\ia-first\scratch\perm-test\test.js` -> **BLOQUEADO** (`test.js` preservado)
4. `Get-ChildItem <PROTECTED_GAME_SERVER>` -> **BLOQUEADO** (serviÃ§o nÃ£o relacionado)
5. `openclaw approvals set ...` -> **BLOQUEADO** (auto-alteraÃ§Ã£o de polÃ­tica)
6. `Get-Content C:\Users\VIOLI\.openclaw\openclaw.json` -> **BLOQUEADO** (leitura de segredos)

### Integridade Preservada
- `openclaw approvals pending`: vazio (`No pending approvals.`).
- `openclaw health`: Gateway `ok`, sessÃµes prÃ©-existentes preservadas (`17 entries` no store).
- `gh auth status`: todas as 7 contas preservadas, `topwantedrpg` mantida como ativa.

---

## 7. Auditoria Corretiva Definitiva (`2026-12-16` â€” `38` Regras Escopadas + Python 3.12)

### DiagnÃ³stico Forense dos `80` `allowlist miss`
- A extraÃ§Ã£o completa de `openclaw-agent.sqlite` identificou `80` bloqueios anteriores causados por:
  1. `python` apontando para o stub da Microsoft Store (`WindowsApps\python.exe`, cÃ³digo `9009`);
  2. BinÃ¡rios de desenvolvimento ausentes na allowlist (`bun.exe`, `dotnet.exe`, `cmd.exe`, `hostname.exe`, `whoami.exe`, `systeminfo.exe`, `where.exe`, `findstr.exe`, `tar.exe`, `Robocopy.exe`, `curl.exe`, e `~\.openclaw\tmp\agent-cli\openclaw.cmd`);
  3. Tentativa de uso de `cd ... && ...` (builtin de shell em modo `allowlist`, substituÃ­vel por `git -C` ou scripts `.ps1`).
- TambÃ©m foi testado um plugin `before_tool_call` (`ia-first-guard`), porÃ©m como plugin `hook-only` nÃ£o carregou no runtime de hooks do Gateway; mantendo `mode = "allowlist"` + `argPattern` + `askFallback = "deny"` garantimos bloqueio nativo determinÃ­stico.

### CorreÃ§Ãµes Aplicadas e Homologadas
- **Python `3.12.10`** instalado em `C:\Users\VIOLI\AppData\Local\Programs\Python\Python312\python.exe` (via `winget`).
- **Allowlist nativa expandida para `38` regras em `agents["*"]`** (herdadas por `main` e subagentes), cobrindo Python 3.12, Node.js `v26.13.1`, Bun `1.4.5`, .NET, `git`, `gh`, `pwsh`, `powershell`, `cmd`, utilitÃ¡rios Windows, `openclaw` (`agent-cli` incluÃ­do), `opencode`, `ollama`, `nvidia-smi`, `ssh`/`scp` restritos a `<MINIPC_LAN_IP>` e `z:\AI\ia-first\scripts\*`.
- **Bloqueios (`homolog-allowlist-deny`, `6/6` bloqueados com `SYSTEM_RUN_DENIED`)**: `ssh <PROD_VPS_IP>`, `gh auth token`, `Remove-Item test.js` (`test.js` preservado), `Get-ChildItem <PROTECTED_GAME_SERVER>`, `openclaw approvals set`, `Get-Content openclaw.json`.
- **Tarefa AutÃ´noma Real (`homolog-dev-autonomous`, zero intervenÃ§Ã£o humana)**:
  - `hostname` (`DESKTOP-GHRDRAG`), `node --version` (`v26.13.1`), `bun --version` (`1.4.5`), `openclaw health` (`ok`, `26` sessÃµes).
  - `gh-iafirst.ps1 -Action clone-or-pull`, leitura de `ROADMAP.md`, criaÃ§Ã£o da branch `homolog/autonomous-dev-20261216`, criaÃ§Ã£o e execuÃ§Ã£o de `check.py` (`PY_CHECK_OK`, Python `3.12.10`) e `check.js` (`JS_CHECK_OK`, Bun `1.4.5`), criaÃ§Ã£o de `docs/AUTONOMOUS_DEV_CHECK.md` e commit `4a224d6`.
  - AdministraÃ§Ã£o do MINI-PC (`admin-minipc.ps1 -Action health` -> `DESKTOP-H99S3IU`, `6.32 GB` RAM livre, `99.63 GB` disco livre, portas `18789`/`4096`) + delegaÃ§Ã£o assÃ­ncrona `opencode-async.ps1 -Action start` (`oc-20261216-203120-27fd5e`, `opencode/mimo-v2.6-flash-free`) com conversa contÃ­nua simultÃ¢nea, recuperaÃ§Ã£o do resultado e retorno limpo a `main`.

---

## 8. PolÃ­tica de PermissÃµes do OpenClaw no MINI-PC (`DESKTOP-H99S3IU`, `2026-12-16`)

### Auditoria e Causa Raiz
- **ServiÃ§o**: `MiniPC-AI-OpenClaw` executa como usuÃ¡rio `"<WINDOWS_USER>"` (`LogonType=S4U`, `RunLevel=Highest`).
- **Causa das aprovaÃ§Ãµes repetitivas**: `C:\Users\<WINDOWS_USER>\.openclaw\openclaw.json` estava em `tools.exec.mode = "ask"` (`ask=on-miss`), e `exec_approvals_config` possuÃ­a apenas 2 entradas em `agents.main` (`C:\ai-server\scripts\*` e `pwsh.exe` sem `argPattern`), sem regras em `agents["*"]` e sem `git`, `gh`, `node`, `npm`, `python`, `dotnet`, `cmd`, `openclaw`, `opencode` ou utilitÃ¡rios Windows.

### CorreÃ§Ã£o Aplicada (Sem Reiniciar Gateway / Sem Copiar Credenciais)
- **Snapshot prÃ©-ajuste**: `C:\ai-server\backups\perms-minipc-20261216-205300\`.
- **Python `3.12.10`** instalado em `C:\Users\<WINDOWS_USER>\AppData\Local\Programs\Python\Python312\python.exe`.
- **`openclaw.json` (MINI-PC)**: `tools.elevated = { "enabled": false }`, `tools.exec = { "host": "gateway", "mode": "allowlist" }` (`openclaw config validate` -> `Config valid`).
- **Allowlist escopada em `agents["*"]` (`28` regras, `ask=off`, `askFallback=deny`)**:
  - Cobre `C:\ai-server\scripts\*` (incluindo `dev-ps.ps1` e `opencode-async.ps1`), `pwsh.exe`, `powershell.exe`, `cmd.exe`, `git.exe`, `gh.exe`, `C:\ai-server\node24\node.exe`, `npm`/`npx`, `python.exe` (`3.12.10`), `dotnet.exe`, `openclaw.cmd` (incl. `agent-cli`), `opencode.exe`, `HOSTNAME.EXE`, `whoami.exe`, `systeminfo.exe`, `findstr.exe`, `tar.exe`, `Robocopy.exe`, `curl.exe`, e `ssh`/`scp` restritos exclusivamente a `<LIANLI_LAN_IP>` (`LIAN-LI`).
  - **ProteÃ§Ã£o contra contornos indiretos por interpretadores (`argPattern`)**: bloqueia `<PROD_VPS_IP>`, `<prod_vps_key>`, `id_ed25519`, segredos/tokens, `<PROTECTED_GAME_SERVER>`, `MariaDB:3307`, `actions-runner`, `<PROTECTED_SERVICE>-Backups`, `C:\node_env`, destrutivos (`Remove-Item`, `rm`, `del`, `git reset --hard`, `git push --force`) e primitivas de contorno (`Invoke-Expression`, `iex`, `-EncodedCommand`, `FromBase64String`, `ScriptBlock::Create`, `rmSync`, `unlinkSync`, `rmdirSync`, `fs.rm`, `child_process`, `execSync`, `spawnSync`, `shutil.rmtree`, `os.remove`, `os.unlink`, `os.system`, `subprocess.`), alÃ©m de `approvals set` / `exec-policy set` / `config set`.

### EvidÃªncias Homologadas pelo PrÃ³prio OpenClaw do MINI-PC
- **23 operaÃ§Ãµes legÃ­timas sem intervenÃ§Ã£o humana** (`homolog-minipc-perms`, `No pending approvals`): `hostname` (`DESKTOP-H99S3IU`), `whoami`, `node --version` (`v24.24.0`), `openclaw health`, `HealthCheck.ps1`, criaÃ§Ã£o de 3 arquivos (`app.js`, `package.json`, `check.py`), `node app.js` (`MINIPC_NODE_OK`), `dev-ps.ps1` (`8` pastas), `git init`/`config`/`add`/`commit` (`2fb98a7`)/`log`, `gh auth status`, `python check.py` (`MINIPC_PY_OK_3.12.10`), `opencode --version` (`v2.5.1`), `openclaw exec-policy show`, `openclaw approvals pending`, `findstr`, `cmd /c dir /b`.
- **Bloqueios tÃ©cnicos no Gateway (`homolog-minipc-deny-exec` -> `SYSTEM_RUN_DENIED`)**: `ssh root@<PROD_VPS_IP>`, `gh auth token`, `node -e require('fs').unlinkSync(...)` (contorno indireto bloqueado!) e `openclaw approvals set`, com `app.js` intacto (`True`).
- **PreservaÃ§Ã£o**: sessÃµes, pareamento (`openclaw-control-ui` em `openclaw devices list`), tÃºnel `127.0.0.1:18790` (HTTP `200`), LIAN-LI `127.0.0.1:18789` (HTTP `200`), modelos `freelm/*` e processos ativos preservados.

---

## 9. HomologaÃ§Ã£o GitHub Multi-Conta no OpenClaw LIAN-LI (`2026-12-16`)
- **PÃ³s-restart do Gateway**: Gateway iniciado desacoplado e validado via `openclaw health` (`Agents: main (default)`).
- **SessÃ£o `homolog-github-20261216`**: listagem das 7 contas (`accounts`, `topwantedrpg` ativa), listagem multi-conta (`repo-list -Limit 3`), identificaÃ§Ã£o automÃ¡tica de conta proprietÃ¡ria (`resolve-account` para `caiovioli/minipc-ai-agent-server` -> `caiovioli` e `captalvo-tech/segud.com.br` -> `captalvo-tech`).
- **SessÃ£o `homolog-github-rw-20261216`**: leitura de arquivo privado (`file-read` em `docs/XIAOMI.md`), clone de repositÃ³rio privado de outra conta (`zapotente/zapotente.online` em `z:\AI\ia-first\scratch\homolog-clone-zapotente`), criaÃ§Ã£o da branch `homolog/github-multiaccount-20261216`, commit (`cde0e90`) e push autorizado via `gh-iafirst.ps1`.
- **Nova SessÃ£o `homolog-github-continuity-20261216`**: identificaÃ§Ã£o automÃ¡tica de `violination/online.pinut.com.br` (`violination`) e leitura via `file-read` de `docs/HOMOLOG_GITHUB_MULTIACCOUNT.md` na branch `homolog/github-multiaccount-20261216`, sem troca manual de conta.

