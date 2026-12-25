# Regras Operacionais para Agentes (`AGENTS.md`)

Este documento define os limites de atuação dos agentes de IA na infraestrutura **IA-FIRST**, cobrindo o nó de desenvolvimento **LIAN-LI (`<LIANLI_HOSTNAME>`)** e o servidor **MINI-PC (`<HOSTNAME>`)**.

---

## 1. Diretórios de Trabalho Isolados

- **No MINI-PC (`<HOSTNAME>`):**
  - **Permitido para leitura e edição autônoma (`edit: allow`):** `C:\ai-server\workspaces\*` (ex.: `sandbox-alpha`, `sandbox-beta`, repositórios clonados em `workspaces\`).
  - **Exige aprovação humana (`edit: ask`):** qualquer caminho fora de `C:\ai-server\workspaces\`.
  - **Bloqueado (`read: deny`):** `*.env`, `*.env*`, `*secrets*` (incluindo `C:\ai-server\secrets\.env`), `*\.ssh*`, `*id_ed25519*`, `*<prod_vps_key>*`.
- **No LIAN-LI (`<LIANLI_HOSTNAME>`):**
  - **Permitido para desenvolvimento autônomo:** `z:\AI\ia-first\*` (scripts, workspace, `repo-minipc`, `scratch`, `docs`).
  - **Bloqueado para leitura/edição autônoma por agentes:** `C:\Users\VIOLI\.openclaw\openclaw.json`, `C:\Users\VIOLI\.openclaw\client\credentials.sqlite`, `*.env*`, `*secrets*`, `*\.ssh*`, `*id_ed25519*`, `*<prod_vps_key>*`.

---

## 2. Política Nativa de Permissões do OpenClaw LIAN-LI (`2026.12.13`)

Para eliminar aprovações individuais repetitivas sem conceder acesso irrestrito, o OpenClaw LIAN-LI opera com política escopada por **binário + `argPattern` + destino/finalidade** (detalhes em [docs/PERMISSIONS.md](docs/PERMISSIONS.md)):

- **`tools.profile`**: `coding`
- **`tools.elevated.enabled`**: `false`
- **`tools.exec`**: `host = gateway`, `mode = allowlist`, `strictInlineEval = true`
- **Store nativo (`exec_approvals_config`)**: `security = allowlist`, `ask = off`, `askFallback = deny`, `autoAllowSkills = false`
- **Herança de subagentes (`agents["*"]`)**: Todas as regras estão registradas em `agents["*"].allowlist`, sendo herdadas automaticamente por `main` e por todos os subagentes (`sessions_spawn`).

### Escopos Autorizados sem Prompt Individual
- **Scripts auditados IA-FIRST:** `z:\AI\ia-first\scripts\*` (`ia-first.ps1`, `resource-guard.ps1`, `delegate-opencode.ps1`, `opencode-async.ps1`, `gh-readonly.ps1`, `gh-iafirst.ps1`, `git-cred-github.ps1`, `admin-minipc.ps1`).
- **Desenvolvimento e testes locais:** `pwsh.exe`, `powershell.exe`, `node.exe`, `npm.cmd/.ps1` (`install`, `ci`, `test`, `run`, `list`, `ls`, `outdated`, `audit`, `exec`, `--version`), `npx.cmd/.ps1`, `python.exe`, `ollama.exe` (`list`, `ps`, `show`, `run`, `pull`, `stop`, `--version`), `nvidia-smi.exe`.
- **Git e GitHub:** `git.exe` (operações rotineiras; bloqueia `reset --hard`, `push --force/-f`, `clean -f`, `filter-branch`), `gh.exe` (`status`, `auth status`, `repo list/view/clone`, `issue`, `pr`, `run`, `workflow`, `api` GET; bloqueia `auth token`, `repo delete`, `secret`, `ssh-key`, `gpg-key`, `DELETE`). Operações multi-conta nas 7 contas autenticadas usam `gh-iafirst.ps1` + `git-cred-github.ps1` (`useHttpPath=true`, resolução automática da conta proprietária/autorizada em escopo de processo, preservando a conta ativa `topwantedrpg` e sem expor tokens em argumentos CLI `http.extraheader`). É proibido usar `web_fetch` em URLs `github.com` e pipes `|` com `gh`.
- **Administração remota do MINI-PC:** `ssh.exe` e `scp.exe` restritos exclusivamente ao destino `<MINIPC_LAN_IP>` (preferencialmente via `admin-minipc.ps1`).
- **Delegação e OpenClaw CLI:** `opencode.cmd/.ps1` (`run`, `--version`, `models`), `openclaw.cmd/.ps1` (`health`, `status`, `sessions`, `memory`, `skills`, `agents`, `config get/validate`, `approvals get/pending/grants`, `exec-policy show`, `gateway status`, `agent`, `security audit`).

---

## 3. Proteção da Infraestrutura Existente e Produção

O MINI-PC e a rede também hospedam serviços pré-existentes que **não podem ser alterados sem aprovação explícita**:

- **FiveM Lab/Staging/Original:** `<PROTECTED_GAME_SERVER>` (portas `30120`, `30121`, `30122`, `40121`, `40122`) e tarefas `<PROTECTED_SERVICE>-*`, `<PROTECTED_LAB>-*`.
- **MariaDB local:** `127.0.0.1:3307` (`<PROTECTED_SERVICE>-MariaDB-3307-Autostart`).
- **GitHub Actions Runner / Backups:** `C:\actions-runner`, `C:\<PROTECTED_SERVICE>-Backups`.
- **Node existente:** `C:\node_env\node-v20.11.1-win-x64` (preservado intacto).

### Bloqueio Absoluto da VPS de Produção TopWanted

- Qualquer comando contendo `<PROD_VPS_IP>`, `<prod_vps_key>` ou `id_ed25519` está **explicitamente negado (`deny` / bloqueio por `argPattern` e `admin-minipc.ps1`)** tanto no OpenCode (`C:\ProgramData\opencode\opencode.json`) quanto no OpenClaw LIAN-LI.

---

## 4. Operações Destrutivas e Alteração de Política (Bloqueadas / Exigem Aprovação Humana)

As seguintes operações são bloqueadas da execução autônoma no OpenClaw LIAN-LI (`askFallback = deny`) e exigem aprovação explícita do proprietário:
- Remoção de arquivos e formatação (`Remove-Item`, `rm `, `del `, `rmdir`, `Format-Volume`, `Clear-Disk`)
- Alterações irreversíveis de Git (`git push --force`, `git reset --hard`, `git clean -f`, `git filter-branch`)
- Controle de serviços/sistema (`Stop-Service`, `Restart-Computer`, `Stop-Computer`, `shutdown`, `Remove-ScheduledTask`, `Unregister-ScheduledTask`)
- Ofuscação / execução dinâmica (`Invoke-Expression`, `iex`, `-EncodedCommand`, `-enc`)
- Auto-alteração da política de segurança (`openclaw approvals set`, `openclaw exec-policy set`, `openclaw config set`, `openclaw reset`, `openclaw uninstall`)
- Qualquer referência a `<PROTECTED_GAME_SERVER>`, `<PROTECTED_SERVICE>-`, `<PROTECTED_LAB>-`, `MariaDB`, `3307`, `actions-runner`, `<PROTECTED_SERVICE>-Backups`.

---

## 5. Higiene de Segredos e Privacidade

- Nunca leia, imprima ou envie `OPENCODE_PASSWORD`, `FREELM_SERVER_KEY`, tokens `gho_*`, tokens de gateway ou chaves SSH privadas em prompts, commits ou respostas.
- Os provedores keyless atualmente ativos (`Kilo Gateway` e `OVHcloud` anônimo) **podem registrar prompts** segundo os avisos oficiais do FreeLM. Não envie código proprietário ou dados sensíveis sem antes configurar chaves gratuitas com política adequada (ver [docs/PROVIDERS.md](docs/PROVIDERS.md)).


## 5. TERMINAL-60 — Protocolo permanente de execução eficiente

Escopo: todos os agentes IA-FIRST (OpenClaw, OpenCode, Hermes e futuros nós Android), no LIAN-LI e MINI-PC. Nenhum agente deve permanecer bloqueado aguardando um comando por mais de 60 segundos.

1. Avaliar previamente duração, dependências e risco de bloqueio; comandos rotineiros devem ter timeout máximo de 60 s.
2. Usar timeout de conexão de rede preferencialmente inferior a 15 s, quando suportado.
3. Iniciar operações previsivelmente longas em segundo plano, com identificador, logs e prazo proporcional.
4. Aos 60 s, devolver o controle ao agente e verificar progresso real, bloqueio ou falha; não aguardar passivamente.
5. Encerrar processos bloqueados com segurança, diagnosticar e corrigir; preservar processos legítimos em andamento.
6. Dividir comandos complexos quando isso aumentar a confiabilidade.
7. Antes de repetir uma operação, verificar processos ativos e efeitos parciais, evitando duplicação.
8. Evitar polling excessivo; continuar atividades independentes e manter a conversa disponível.
9. Resolver timeouts rotineiros autonomamente, sem solicitar intervenção humana desnecessária.
10. Registrar falhas recorrentes e soluções verificadas na documentação canônica.

O limite é de espera bloqueante, não de duração total de instalações, compilações ou benchmarks legítimos. Nenhuma autorização de segurança existente é alterada por esta regra.

Teto absoluto: nenhum comando de terminal, teste ou consulta individual pode ultrapassar **300 segundos** (`tools.exec.timeoutSeconds = 300`).

**Estado:** regra permanente aprovada e documentada em 2026-12-16. Aplicação técnica nos executores e homologação ainda pendentes. Preferir mecanismos nativos; testar comando curto, processo legítimo acima de 60 s, comando bloqueado e continuidade de conversa, sem duplicar efeitos ou contornar permissões.

---

## 6. Arquitetura-alvo e autorização por missão (decisão documental — 2026-12-17)

Consultar [arquitetura multiagente](docs/OPENCLAW_MULTI_AGENT_ARCHITECTURE.md), [ROADMAP](ROADMAP.md) e [Command Center](docs/OPENCLAW_COMMAND_CENTER_ROADMAP_2026-12-17.md). MINI-PC é central permanente; pré-orquestrador conversa e registra intenção, orquestrador valida e propõe plano/modelos, proprietário aprova versão exata antes de executar missão, especialistas executam somente escopo autorizado, supervisor verifica e Hermes propõe aprendizados. Esta regra não instala orquestrador, não modifica allowlist nem concede novas permissões. Não confundir execução autorizada por missão com `ask=off` de comandos rotineiros já escopados. Fallback fora do plano, mudança material, custos, dados externos ou alterações sensíveis exigem nova aprovação; operações negadas continuam negadas. Não realizar em runtime nenhuma alteração necessária para implantar a arquitetura sem etapa própria autorizada e rollback. Preferir evidência recente e específica a estados históricos; skills sob demanda, não restaurar todas globalmente. Nunca copiar segredo ou histórico privado para GitHub.


## Acesso ao GitHub (`gh` + `git` via `exec`)
- **Não dependa da ferramenta `github_publish`** (ela não está configurada no Gateway). Use `gh` (`C:\Program Files\GitHub CLI\gh.exe`) e `git` (`C:\Program Files\Git\cmd\git.exe`) diretamente via `exec`.
- Conta GitHub ativa no `gh`: `caiovioli` (escopos: `repo`, `workflow`, `gist`, `read:org`, `delete_repo`).
- Repositório canônico deste workspace: `C:\ai-server\workspaces\minipc-ai-server` (`origin` -> `https://github.com/caiovioli/minipc-ai-agent-server.git`).
- Para listar, clonar, editar, commitar ou abrir PRs em qualquer repositório acessível da conta `caiovioli`, execute `gh repo list`, `gh repo clone`, `git add`, `git commit` e `git push`.
- **Importante — repositórios de outras contas:** nunca use apenas `gh repo list caiovioli` (que oculta repositórios externos). Para listar **todos** os repositórios acessíveis (próprios, colaborador em outras contas como `topwantedrpg/*` e `violination/*`, e organizações), use:
  `gh api "user/repos?per_page=100&affiliation=owner,collaborator,organization_member" --jq '.[].full_name'`
- Para verificar e aceitar novos convites de colaboração pendentes: `gh api user/repository_invitations`.
- Antes de escrever via API em qualquer repositório, consulte sua `default_branch` (nem todos usam `main`).

---

## 7. Regra Permanente: OpenClaw Original Intacto + Jarvis como Modelo Padrão

- **Nunca desativar recursos nativos do OpenClaw:** todas as extensões (Jarvis, `/cc`, `/top`, túneis, novos provedores) devem ser **adicionadas em cima** da instalação original do OpenClaw (`127.0.0.1:7753`, ponto de entrada principal `https://<TAILSCALE_HOST>.ts.net/`).
- **Jarvis como modelo selecionável e padrão:** o orquestrador Jarvis (`127.0.0.1:7756/v1`) é registrado como provedor `jarvis` (`jarvis/auto`) em `openclaw.json` e definido como modelo primário padrão para novas conversas (`agents.defaults.model.primary = "jarvis/auto"`), mantendo todos os demais modelos (`freelm/*`, `ollama-avell/*`, `ollama-2060/*`) disponíveis para seleção manual.


---

## 8. Regra Obrigatória: Relatório no GitHub por Assunto

- Toda tarefa relevante, desenvolvimento ou investigação concluída deve gerar/atualizar um relatório (.md, **sem** segredos, tokens ou .env) no **repositório GitHub respectivo ao assunto**.
- Caso ainda não exista um repositório para aquele assunto, o agente deve **criar um novo repositório privado** (gh repo create <conta>/<assunto> --private), clonar no workspace e iniciar o armazenamento lá.
