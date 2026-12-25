# Regras Operacionais para Agentes (`AGENTS.md`)

Este documento define os limites de atuaÃ§Ã£o dos agentes de IA na infraestrutura **IA-FIRST**, cobrindo o nÃ³ de desenvolvimento **LIAN-LI (`DESKTOP-GHRDRAG`)** e o servidor **MINI-PC (`DESKTOP-H99S3IU`)**.

---

## 1. DiretÃ³rios de Trabalho Isolados

- **No MINI-PC (`DESKTOP-H99S3IU`):**
  - **Permitido para leitura e ediÃ§Ã£o autÃ´noma (`edit: allow`):** `C:\ai-server\workspaces\*` (ex.: `sandbox-alpha`, `sandbox-beta`, repositÃ³rios clonados em `workspaces\`).
  - **Exige aprovaÃ§Ã£o humana (`edit: ask`):** qualquer caminho fora de `C:\ai-server\workspaces\`.
  - **Bloqueado (`read: deny`):** `*.env`, `*.env*`, `*secrets*` (incluindo `C:\ai-server\secrets\.env`), `*\.ssh*`, `*id_ed25519*`, `*<prod_vps_key>*`.
- **No LIAN-LI (`DESKTOP-GHRDRAG`):**
  - **Permitido para desenvolvimento autÃ´nomo:** `z:\AI\ia-first\*` (scripts, workspace, `repo-minipc`, `scratch`, `docs`).
  - **Bloqueado para leitura/ediÃ§Ã£o autÃ´noma por agentes:** `C:\Users\VIOLI\.openclaw\openclaw.json`, `C:\Users\VIOLI\.openclaw\client\credentials.sqlite`, `*.env*`, `*secrets*`, `*\.ssh*`, `*id_ed25519*`, `*<prod_vps_key>*`.

---

## 2. PolÃ­tica Nativa de PermissÃµes do OpenClaw LIAN-LI (`2026.12.13`)

Para eliminar aprovaÃ§Ãµes individuais repetitivas sem conceder acesso irrestrito, o OpenClaw LIAN-LI opera com polÃ­tica escopada por **binÃ¡rio + `argPattern` + destino/finalidade** (detalhes em [docs/PERMISSIONS.md](docs/PERMISSIONS.md)):

- **`tools.profile`**: `coding`
- **`tools.elevated.enabled`**: `false`
- **`tools.exec`**: `host = gateway`, `mode = allowlist`, `strictInlineEval = true`
- **Store nativo (`exec_approvals_config`)**: `security = allowlist`, `ask = off`, `askFallback = deny`, `autoAllowSkills = false`
- **HeranÃ§a de subagentes (`agents["*"]`)**: Todas as regras estÃ£o registradas em `agents["*"].allowlist`, sendo herdadas automaticamente por `main` e por todos os subagentes (`sessions_spawn`).

### Escopos Autorizados sem Prompt Individual
- **Scripts auditados IA-FIRST:** `z:\AI\ia-first\scripts\*` (`ia-first.ps1`, `resource-guard.ps1`, `delegate-opencode.ps1`, `opencode-async.ps1`, `gh-readonly.ps1`, `gh-iafirst.ps1`, `git-cred-github.ps1`, `admin-minipc.ps1`).
- **Desenvolvimento e testes locais:** `pwsh.exe`, `powershell.exe`, `node.exe`, `npm.cmd/.ps1` (`install`, `ci`, `test`, `run`, `list`, `ls`, `outdated`, `audit`, `exec`, `--version`), `npx.cmd/.ps1`, `python.exe`, `ollama.exe` (`list`, `ps`, `show`, `run`, `pull`, `stop`, `--version`), `nvidia-smi.exe`.
- **Git e GitHub:** `git.exe` (operaÃ§Ãµes rotineiras; bloqueia `reset --hard`, `push --force/-f`, `clean -f`, `filter-branch`), `gh.exe` (`status`, `auth status`, `repo list/view/clone`, `issue`, `pr`, `run`, `workflow`, `api` GET; bloqueia `auth token`, `repo delete`, `secret`, `ssh-key`, `gpg-key`, `DELETE`). OperaÃ§Ãµes multi-conta nas 7 contas autenticadas usam `gh-iafirst.ps1` + `git-cred-github.ps1` (`useHttpPath=true`, resoluÃ§Ã£o automÃ¡tica da conta proprietÃ¡ria/autorizada em escopo de processo, preservando a conta ativa `topwantedrpg` e sem expor tokens em argumentos CLI `http.extraheader`). Ã‰ proibido usar `web_fetch` em URLs `github.com` e pipes `|` com `gh`.
- **AdministraÃ§Ã£o remota do MINI-PC:** `ssh.exe` e `scp.exe` restritos exclusivamente ao destino `<MINIPC_LAN_IP>` (preferencialmente via `admin-minipc.ps1`).
- **DelegaÃ§Ã£o e OpenClaw CLI:** `opencode.cmd/.ps1` (`run`, `--version`, `models`), `openclaw.cmd/.ps1` (`health`, `status`, `sessions`, `memory`, `skills`, `agents`, `config get/validate`, `approvals get/pending/grants`, `exec-policy show`, `gateway status`, `agent`, `security audit`).

---

## 3. ProteÃ§Ã£o da Infraestrutura Existente e ProduÃ§Ã£o

O MINI-PC e a rede tambÃ©m hospedam serviÃ§os prÃ©-existentes que **nÃ£o podem ser alterados sem aprovaÃ§Ã£o explÃ­cita**:

- **FiveM Lab/Staging/Original:** `<PROTECTED_GAME_SERVER>` (portas `30120`, `30121`, `30122`, `40121`, `40122`) e tarefas `<PROTECTED_SERVICE>-*`, `<PROTECTED_LAB>-*`.
- **MariaDB local:** `127.0.0.1:3307` (`<PROTECTED_SERVICE>-MariaDB-3307-Autostart`).
- **GitHub Actions Runner / Backups:** `C:\actions-runner`, `C:\<PROTECTED_SERVICE>-Backups`.
- **Node existente:** `C:\node_env\node-v20.11.1-win-x64` (preservado intacto).

### Bloqueio Absoluto da VPS de ProduÃ§Ã£o TopWanted

- Qualquer comando contendo `<PROD_VPS_IP>`, `<prod_vps_key>` ou `id_ed25519` estÃ¡ **explicitamente negado (`deny` / bloqueio por `argPattern` e `admin-minipc.ps1`)** tanto no OpenCode (`C:\ProgramData\opencode\opencode.json`) quanto no OpenClaw LIAN-LI.

---

## 4. OperaÃ§Ãµes Destrutivas e AlteraÃ§Ã£o de PolÃ­tica (Bloqueadas / Exigem AprovaÃ§Ã£o Humana)

As seguintes operaÃ§Ãµes sÃ£o bloqueadas da execuÃ§Ã£o autÃ´noma no OpenClaw LIAN-LI (`askFallback = deny`) e exigem aprovaÃ§Ã£o explÃ­cita do proprietÃ¡rio:
- RemoÃ§Ã£o de arquivos e formataÃ§Ã£o (`Remove-Item`, `rm `, `del `, `rmdir`, `Format-Volume`, `Clear-Disk`)
- AlteraÃ§Ãµes irreversÃ­veis de Git (`git push --force`, `git reset --hard`, `git clean -f`, `git filter-branch`)
- Controle de serviÃ§os/sistema (`Stop-Service`, `Restart-Computer`, `Stop-Computer`, `shutdown`, `Remove-ScheduledTask`, `Unregister-ScheduledTask`)
- OfuscaÃ§Ã£o / execuÃ§Ã£o dinÃ¢mica (`Invoke-Expression`, `iex`, `-EncodedCommand`, `-enc`)
- Auto-alteraÃ§Ã£o da polÃ­tica de seguranÃ§a (`openclaw approvals set`, `openclaw exec-policy set`, `openclaw config set`, `openclaw reset`, `openclaw uninstall`)
- Qualquer referÃªncia a `<PROTECTED_GAME_SERVER>`, `<PROTECTED_SERVICE>-`, `<PROTECTED_LAB>-`, `MariaDB`, `3307`, `actions-runner`, `<PROTECTED_SERVICE>-Backups`.

---

## 5. Higiene de Segredos e Privacidade

- Nunca leia, imprima ou envie `OPENCODE_PASSWORD`, `FREELM_SERVER_KEY`, tokens `gho_*`, tokens de gateway ou chaves SSH privadas em prompts, commits ou respostas.
- Os provedores keyless atualmente ativos (`Kilo Gateway` e `OVHcloud` anÃ´nimo) **podem registrar prompts** segundo os avisos oficiais do FreeLM. NÃ£o envie cÃ³digo proprietÃ¡rio ou dados sensÃ­veis sem antes configurar chaves gratuitas com polÃ­tica adequada (ver [docs/PROVIDERS.md](docs/PROVIDERS.md)).


## 5. TERMINAL-60 â€” Protocolo permanente de execuÃ§Ã£o eficiente

Escopo: todos os agentes IA-FIRST (OpenClaw, OpenCode, Hermes e futuros nÃ³s Android), no LIAN-LI e MINI-PC. Nenhum agente deve permanecer bloqueado aguardando um comando por mais de 60 segundos.

1. Avaliar previamente duraÃ§Ã£o, dependÃªncias e risco de bloqueio; comandos rotineiros devem ter timeout mÃ¡ximo de 60 s.
2. Usar timeout de conexÃ£o de rede preferencialmente inferior a 15 s, quando suportado.
3. Iniciar operaÃ§Ãµes previsivelmente longas em segundo plano, com identificador, logs e prazo proporcional.
4. Aos 60 s, devolver o controle ao agente e verificar progresso real, bloqueio ou falha; nÃ£o aguardar passivamente.
5. Encerrar processos bloqueados com seguranÃ§a, diagnosticar e corrigir; preservar processos legÃ­timos em andamento.
6. Dividir comandos complexos quando isso aumentar a confiabilidade.
7. Antes de repetir uma operaÃ§Ã£o, verificar processos ativos e efeitos parciais, evitando duplicaÃ§Ã£o.
8. Evitar polling excessivo; continuar atividades independentes e manter a conversa disponÃ­vel.
9. Resolver timeouts rotineiros autonomamente, sem solicitar intervenÃ§Ã£o humana desnecessÃ¡ria.
10. Registrar falhas recorrentes e soluÃ§Ãµes verificadas na documentaÃ§Ã£o canÃ´nica.

O limite Ã© de espera bloqueante, nÃ£o de duraÃ§Ã£o total de instalaÃ§Ãµes, compilaÃ§Ãµes ou benchmarks legÃ­timos. Nenhuma autorizaÃ§Ã£o de seguranÃ§a existente Ã© alterada por esta regra.

Teto absoluto: nenhum comando de terminal, teste ou consulta individual pode ultrapassar **300 segundos** (`tools.exec.timeoutSeconds = 300`).

**Estado:** regra permanente aprovada e documentada em 2026-12-16. AplicaÃ§Ã£o tÃ©cnica nos executores e homologaÃ§Ã£o ainda pendentes. Preferir mecanismos nativos; testar comando curto, processo legÃ­timo acima de 60 s, comando bloqueado e continuidade de conversa, sem duplicar efeitos ou contornar permissÃµes.

---

## 6. Arquitetura-alvo e autorizaÃ§Ã£o por missÃ£o (decisÃ£o documental â€” 2026-12-17)

Consultar [arquitetura multiagente](docs/OPENCLAW_MULTI_AGENT_ARCHITECTURE.md), [ROADMAP](ROADMAP.md) e [Command Center](docs/OPENCLAW_COMMAND_CENTER_ROADMAP_2026-12-17.md). MINI-PC Ã© central permanente; prÃ©-orquestrador conversa e registra intenÃ§Ã£o, orquestrador valida e propÃµe plano/modelos, proprietÃ¡rio aprova versÃ£o exata antes de executar missÃ£o, especialistas executam somente escopo autorizado, supervisor verifica e Hermes propÃµe aprendizados. Esta regra nÃ£o instala orquestrador, nÃ£o modifica allowlist nem concede novas permissÃµes. NÃ£o confundir execuÃ§Ã£o autorizada por missÃ£o com `ask=off` de comandos rotineiros jÃ¡ escopados. Fallback fora do plano, mudanÃ§a material, custos, dados externos ou alteraÃ§Ãµes sensÃ­veis exigem nova aprovaÃ§Ã£o; operaÃ§Ãµes negadas continuam negadas. NÃ£o realizar em runtime nenhuma alteraÃ§Ã£o necessÃ¡ria para implantar a arquitetura sem etapa prÃ³pria autorizada e rollback. Preferir evidÃªncia recente e especÃ­fica a estados histÃ³ricos; skills sob demanda, nÃ£o restaurar todas globalmente. Nunca copiar segredo ou histÃ³rico privado para GitHub.


## Acesso ao GitHub (`gh` + `git` via `exec`)
- **NÃ£o dependa da ferramenta `github_publish`** (ela nÃ£o estÃ¡ configurada no Gateway). Use `gh` (`C:\Program Files\GitHub CLI\gh.exe`) e `git` (`C:\Program Files\Git\cmd\git.exe`) diretamente via `exec`.
- Conta GitHub ativa no `gh`: `caiovioli` (escopos: `repo`, `workflow`, `gist`, `read:org`, `delete_repo`).
- RepositÃ³rio canÃ´nico deste workspace: `C:\ai-server\workspaces\minipc-ai-server` (`origin` -> `https://github.com/caiovioli/minipc-ai-agent-server.git`).
- Para listar, clonar, editar, commitar ou abrir PRs em qualquer repositÃ³rio acessÃ­vel da conta `caiovioli`, execute `gh repo list`, `gh repo clone`, `git add`, `git commit` e `git push`.
- **Importante â€” repositÃ³rios de outras contas:** nunca use apenas `gh repo list caiovioli` (que oculta repositÃ³rios externos). Para listar **todos** os repositÃ³rios acessÃ­veis (prÃ³prios, colaborador em outras contas como `topwantedrpg/*` e `violination/*`, e organizaÃ§Ãµes), use:
  `gh api "user/repos?per_page=100&affiliation=owner,collaborator,organization_member" --jq '.[].full_name'`
- Para verificar e aceitar novos convites de colaboraÃ§Ã£o pendentes: `gh api user/repository_invitations`.
- Antes de escrever via API em qualquer repositÃ³rio, consulte sua `default_branch` (nem todos usam `main`).

