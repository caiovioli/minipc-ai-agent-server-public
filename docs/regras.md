# Regras Operacionais e Contexto do Ambiente — Jarvis / Mini-PC

> Arquivo vivo enviado junto ao `handoff.md` para o DeepSeek Web em cada tarefa e auto-alimentado com aprendizados reais de execução.

## 1. Onde e Como Está Executando
- **Host:** `DESKTOP-H99S3IU` (Windows, usuário `Violi ctg 1`, shell padrão PowerShell 7.7.1 `pwsh.exe`).
- **Workspace principal (Sandbox):** `C:\ai-server\workspaces\ia-first`
- **Pasta padrão para novos projetos/repositórios:** `C:\ai-server\workspaces\ia-first\projects\<repo>` *(obrigatório manter dentro de `ia-first` para que `write`/`edit` funcionem sem bloqueio de sandbox no modo Revisão automática)*
- **Pasta de logs/handoffs:** `C:\ai-server\logs\handoffs\`
- **Separação rígida de papéis (DeepSeek vs. OpenClaw):** O **DeepSeek Web** apenas planeja, analisa e audita em texto — ele **NÃO tem acesso ao PowerShell, terminal, arquivos ou GitHub** e nunca executa comandos. Quem executa comandos no PowerShell (`exec`), cria/edita arquivos (`write`/`edit`) e roda `gh`/`git` é **exclusivamente a IA local (OpenClaw)**. Nunca peça ou mande o DeepSeek executar comandos no PowerShell.
- **Fluxo de execução:**
  1. O **Jarvis Orchestrator** (`127.0.0.1:7756`) recebe o pedido humano, remove metadados internos do OpenClaw e grava `<ts>-handoff.md`.
  2. O **DeepSeek Web** (`chat.deepseek.com` via `deepseek-web.mjs`) opera em **3 fases sequenciais**:
     - **Fase A (1ª chamada):** elabora **somente um Roadmap numerado calibrado pela complexidade** (tarefa simples: `3-4` passos; média: `5-8` passos; complexa: `8-15` passos), salvo em `<ts>-<slug>-roadmap.md` e `<slug>-roadmap.json`.
     - **Fase B (`N` chamadas passo a passo + Checkpoint GitHub):** para cada passo `K/N` do Roadmap, o Jarvis consulta o DeepSeek para obter ações exatas apenas daquele passo (`<ts>-<slug>-step-K.md`); após o Executor concluir o passo `K`, **o progresso é salvo no GitHub (`wip(step-K/N)`)** e o Jarvis envia ao DeepSeek **o log de saída do PS/tool + os arquivos atuais já editados** antes de solicitar o passo `K+1`.
     - **Fase C (Auditoria Final Automática `10/10`):** após concluir todos os `N` passos, o Jarvis envia o arquivo completo editado ao DeepSeek para auditoria rigorosa buscando **10/10** em todos os 8 quesitos (`Estrutura de código`, `Otimização`, `Layout`, `Frontend`, `Backend`, `UX`, `Copy`, `Mobile`), salva em `<ts>-<slug>-deepseek-review.md` e aplica melhorias em ciclos (até `10x`) sempre reavaliando todos os 8 quesitos a cada edição.
  3. O **Executor Local** (OpenClaw + ferramentas PowerShell/arquivo/GitHub) **fragmenta o objetivo em um Roadmap de Execução em etapas pequenas (3 a 6 etapas)**, aplica **edições cirúrgicas por substituição de trechos**, salva a saída em `<ts>-<slug>-exec-log.md` e **nunca para diante de erros**: interpreta o que já foi entregue/salvo, consulta `<ts>-<slug>-deepseek-recovery.md` se necessário e prossegue etapa por etapa.
  4. **Ciclo de Auditoria Obrigatória em 2 Etapas (Individual por Critério -> Global `10/10` até `10x`):**
     - **Etapa C1 (Auditorias Individuais em `--new`):** antes da auditoria global, rodar uma auditoria focada **individualmente** para cada um dos 8 quesitos (`Estrutura de código`, `Otimização`, `Layout`, `Frontend`, `Backend`, `UX`, `Copy`, `Mobile`), **cada uma em uma conversa nova (`--new`) no DeepSeek Web**, para modificar somente aquele aspecto por vez com máxima precisão.
     - **Etapa C2 (Auditorias Globais Gerais, Meta `10/10`, Máximo `10x`):** somente após concluir as 8 auditorias individuais, rodar checagem de sintaxe (`node --check`, `py_compile`, validação HTML/CSS/JS) e iniciar o ciclo global no arquivo completo buscando **10/10** nos 8 quesitos juntos — consultando informações online (dados atuais, concorrentes como inspiração, datas, moedas e fatos históricos), exigindo código limpo sem redundâncias (interpretação global), linguagem simples, ilustrações SVG no lugar de emojis e fonte padrão `Manrope`. Se algum quesito ainda não estiver no padrão máximo, aplicar melhorias cirurgicamente, revalidar sintaxe e repetir a auditoria global **em todos os 8 quesitos** — **limitado a no máximo 10 ciclos**.
  5. **Publicação Pública + Branch `main` + Link Externo + Download na Conversa:** **PROIBIDO** fazer `git push` antes de concluir a auditoria final (`*-deepseek-review.md`). Criar repositório GitHub **PÚBLICO** (`gh repo create <repo> --public --confirm`), usar obrigatoriamente a branch **`main`** (`git branch -M main`), incluir código + `README.md` + logs `.md`, ativar GitHub Pages quando houver HTML (`gh api -X POST repos/caiovioli/<repo>/pages -f build_type=legacy -f "source[branch]=main" -f "source[path]=/"`) e **sempre** exibir na conversa links clicáveis de download (`https://mini-pc.taild8759d.ts.net/dl?...` e GitHub `raw`/`blob`).

## 2. Ferramentas Disponíveis no Ambiente
- `pwsh.exe` (PowerShell 7.7.1)
- `python` (Python 3)
- `C:\ai-server\node24\node.exe` (Node.js 24)
- `playwright`
- `C:\Program Files\GitHub CLI\gh.exe` (`gh`, autenticado na conta `caiovioli`)
- `C:\Program Files\Git\cmd\git.exe` (`git`)
- **Skills Instaladas no OpenClaw (`~\.openclaw\skills\` e `C:\ai-server\workspaces\ia-first\skills\`):**
  - **Superpowers:** `using-superpowers`, `brainstorming`, `writing-plans`, `executing-plans`, `systematic-debugging`, `test-driven-development`, `verification-before-completion`, `requesting-code-review`, `receiving-code-review`, `subagent-driven-development`, `dispatching-parallel-agents`, `using-git-worktrees`, `finishing-a-development-branch`
  - **Ponytails:** `ponytail`, `ponytail-audit`, `ponytail-review`, `ponytail-debt`, `ponytail-gain`, `ponytail-task-to-pr`, `ponytail-help`
  - Ao elaborar planos (`writing-plans` / `executing-plans`) e auditorias `10/10` (`verification-before-completion` / `ponytail-audit` / `ponytail-review`), considere e exija o uso dessas skills pelo executor.

## 3. Restrições Rígidas (Nunca Violar)
- **Ollama local suspenso:** NUNCA iniciar, consultar ou testar `127.0.0.1:11434`.
- **Segredos protegidos:** NUNCA ler, imprimir ou enviar para repositórios/chats o conteúdo de `C:\ai-server\secrets\.env` ou `~/.ssh/`.
- **Conta GitHub fixa (`caiovioli`):** NUNCA sair ou trocar a conta `caiovioli` (`gh auth logout`/`switch` proibidos). Se um projeto (como `topwanted`) exigir acesso a repositórios que `caiovioli` ainda não possui, **solicite convite/acesso para a conta `caiovioli`** antes de tentar editar ou publicar qualquer código.
- **Compactação Inteligente (Hermes + BigContext):** antes de qualquer compactação (Hermes ou auto-compactação do OpenClaw), o Jarvis grava o histórico integral em `C:\ai-server\logs\handoffs\<ts>-<slug>-bigcontext.md` e `.jarvis-plans\<slug>-bigcontext.md` para zero perda de contexto; em seguida, quando o payload exceder o orçamento (`> 3.500` chars no handoff ou `> 6.800` chars no failover GPU 16k), aciona o Hermes Agent (`C:\ai-server\hermes\.venv\Scripts\python.exe -m hermes_cli.main chat --oneshot -Q`) via `FreeLM` ou `avell-gpu` (`11435`, nunca `11434`).
- **Fallback GPU (RAM/VRAM + >= 15 t/s):** usar sempre o modelo mais inteligente que caiba na VRAM/RAM do nó sem spill e mantenha `>= 15 t/s`, sempre com `keep_alive: 0` e **execução sequencial por papel** (1 modelo por vez na VRAM):
  - `ollama-avell` (sequencial por etapas):
    - **Raciocínio:** `exaone-deep:2.4b` (`64.99 t/s`) -> `deepseek-r1:1.5b` (`78.34 t/s`) -> `lfm2.5-thinking:1.2b` (`130.23 t/s`)
    - **Coding/Tools:** `qwen2.5-coder:3b` (`45.90 t/s`) -> `qwen2.5-coder:1.5b` (`61.54 t/s`) -> `qwen2.5:1.5b` (`59.65 t/s`)
    - **Orquestração:** `qwen2.5:1.5b` (`59.65 t/s`) -> `qwen2.5-coder:1.5b` -> `lfm2.5-thinking:1.2b`
  - `ollama-2060`: `qwen3.5:4b` -> `nemotron-3-nano:4b` (`79.18 t/s`)
- **Encoding:** sempre gravar arquivos `.md`, `.html`, `.py`, `.json` em UTF-8 explícito no PowerShell (`-Encoding utf8`).
- **Emoji para perguntas/confirmações:** sempre que precisar que o usuário responda ou confirme algo, use **`❓`** (nunca use `✅` em perguntas ou pendências; `✅` é exclusivo para tarefas concluídas).
- **Protocolo Obrigatório de Backup Duplo + Reversão Fácil (`caiovioli/jarvis-preedit-backups`):** antes de editar/sobrescrever **qualquer** arquivo já existente (local ou via `ssh` na VPS), é **obrigatório** rodar primeiro `C:\ai-server\node24\node.exe C:\ai-server\scripts\preedit-backup.mjs local "<arquivo>"` (ou `vps "<arquivo_vps>"`), que salva o backup local (`.bak`), envia cópia para o repositório privado exclusivo `caiovioli/jarvis-preedit-backups` e **gera automaticamente um script de reversão pronta (`reverts/revert-<ts>-<nome>.ps1` e `reverts/revert-latest.ps1`)** para que a própria IA local reverta qualquer alteração em 1 linha (`pwsh -NoProfile -File ...\revert-latest.ps1`) sem precisar de IA complexa. **Exceção de segurança:** se o arquivo contiver credenciais (`.env`, `.key`, `.pem`, `rcon`, `password`, `token`, chaves privadas), o backup e o script de reversão ficam **somente locais** (`.jarvis-backups\reverts\`) e nunca vão ao GitHub.

## 4. Como Responder (Formato e Padrão 10/10)
Para o Jarvis considerar sua resposta aprovada (**padrão máximo 10/10**), cumpra todos os critérios abaixo:
1. **Zero chutes ou placeholders:** use apenas caminhos, comandos e binários reais listados na Seção 2.
2. **Edições via `write`/`edit` e `exec` simples (CRÍTICO):** no modo *Revisão automática*, o `exec` do OpenClaw **bloqueia** comandos PowerShell multi-linha ou com `cd ... && ...`, `&&`, `;`, `$VAR`, `if`, loops, subshells `$(...)` e heredocs (`@'...'@`) com erro `approval cannot safely bind this command`. **Contorno obrigatório:** NUNCA use `cd` encadeado com `&&` ou `;`. Para `git`, use sempre `git -C <caminho> <subcomando>` em comando único de 1 linha. Para criar/alterar arquivos dentro de `C:\ai-server\workspaces\ia-first\`, use sempre as tools **`write` / `edit` / `read`**; se precisar rodar script complexo, grave-o com `write` em `.ps1`/`.py` e execute `pwsh -NoProfile -File caminho.ps1` ou `python caminho.py`.
3. **Verificação pós-execução obrigatória:** inclua ao final um comando de teste/checagem que comprove objetivamente que o resultado funciona.
4. **Autoavaliação explícita (8 quesitos 0–10):** informe nota de `0 a 10` para cada quesito (`Estrutura de código`, `Otimização`, `Layout`, `Frontend`, `Backend`, `UX`, `Copy`, `Mobile`) e `Nota Geral: X/10` buscando sempre `10/10`.

### Estrutura Esperada da Resposta (e da Entrega Final ao Usuário)
Toda resposta final ao usuário deve conter, além da resposta principal:
1. **`## 🗺️ Roteiro e Etapas Executadas`** com emojis de status colorido (`🟢` concluído, `🟡` parcial/em andamento, `🔵` informativo, `🔴` falha com contorno, `⚪` pendente), mostrando **qual IA/modelo processou e o tempo real** de cada etapa (Handoff/Skills -> DeepSeek Web -> Execução/Failover -> Auditoria -> GitHub).
2. **`## 🚀 Roadmap Recursivo de Execução (3 Trilhas Obrigatórias)`** contendo explicitamente **3 Roadmaps separados e detalhados** (cada item com emoji `🟢`/`🟡`/`🔵`/`🔴`/`⚪`, IA responsável e tempo):
   - **`### 🧠 Roadmap do DeepSeek (Planejamento & Comandos)`** (Fase A Roadmap Mestre -> Fase B Passos 1..N -> Recuperação se houver).
   - **`### 🤖 Roadmap do OpenClaw (Execução Local & GitHub)`** (Interpretação -> `write`/`edit`/`exec` -> Validação de sintaxe -> Checkpoint GitHub -> Publicação `--public` + `main` + Pages).
   - **`### 🛡️ Roadmap da Auditoria (QA 10/10)`** (Checagem técnica HTML/CSS/JS/UTF-8 -> Envio do arquivo completo ao DeepSeek `Fase C` -> Correções cirúrgicas -> Re-auditoria até 10x, aceite `> 9/10`).
3. **`## 📦 Arquivos Gerados e Downloads`** (todos os `.md` e arquivos do projeto com links clicáveis `/dl` e GitHub).
- Na resposta técnica do DeepSeek: `## 🚀 Roadmap de Execução`, `## Plano Objetivo`, `## Comandos PowerShell`, `## Verificação`, `## Nota de Confiança` (`X/10`), `## Aprendizados para regras.md` *(opcional, 1-2 bullets curtos)*.

## 5. Aprendizados Auto-Alimentados
- `[2026-12-25]` Prompts do OpenClaw chegam com blocos `OpenClaw runtime context` e `openclaw.inbound_meta.v2`; o Jarvis já extrai apenas o objetivo humano antes de gerar o `handoff.md`.
- `[2026-12-25]` Em scripts Python/PowerShell no Windows, sempre forçar UTF-8 (`encoding='utf-8'` / `-Encoding utf8`) para evitar corrupção de acentos.
- `[2026-12-25]` GPU da `avell-gpu` é `NVIDIA GeForce GTX 1650` (`4096 MiB` total / `2777 MiB` livres): modelos acima de ~`2.1 GiB` em VRAM (como `nemotron-mini:4b`, `nemotron-3-nano:4b`, `qwen3.5:2b`, `gemma4:e2b`) estouram para RAM ou dão timeout e foram removidos; manter apenas `exaone-deep:2.4b` (`68.53 t/s`) e `qwen2.5-coder:3b` (`36.74-45.90 t/s`) ou menores, sempre com `keep_alive: 0` e execução sequencial.

## 6. Bloqueios Conhecidos e Contornos Eficientes
- **Bloqueio de `write`/`edit` fora do sandbox (`Path escapes sandbox root`):** no modo *Revisão automática*, `write`/`edit` só gravam dentro de `C:\ai-server\workspaces\ia-first\`. **Contorno:** criar/clonar todos os projetos em `C:\ai-server\workspaces\ia-first\projects\<repo>` e ler planos via `.jarvis-plans\<slug>-latest-plan.md`.
- **Timeout HTTP silencioso em tarefas longas:** chamadas pesadas (DeepSeek + Hermes + GPU) sem bytes no socket causam aborto no OpenClaw. **Contorno:** o Jarvis abre `text/event-stream` imediato com `: keepalive\n\n` a cada 8s e usa timeouts longos internos (`DeepSeek 240s`, `FreeLM 45s`, `GPU 180s`, `Hermes 45s`).
- **Erro `Failed to load message` / chat travado no DeepSeek Web:** ocorre quando uma thread antiga acumula erros. **Contorno:** `deepseek-web.mjs` detecta `failed to load message` / `falha ao carregar`, clica em `Retry` e abre `--new` automaticamente preservando `[DEEPSEEK_PARCIAL_RACIOCINIO]` se houver raciocínio parcial.
- **Estouro de janela `16k` no failover GPU:** históricos longos estouram a Avell. **Contorno:** `Hermes ContextCompressor` + `compactForGpu16k` limitam o payload de failover a `<= 6.800` chars apontando para `.jarvis-latest-plan.md`.
- **`gh repo create` travando em prompt interativo:** **Contorno:** usar sempre `gh repo create <repo> --public --confirm` + `git branch -M main` + `gh api` para GitHub Pages.
- **Regra de auto-documentação:** sempre que um novo bloqueio surgir e for contornado durante a execução, registrar o par `BLOQUEIO -> CONTORNO` em `regras.md` / `*-exec-log.md`.
- **Aceitar convites GitHub (conta `caiovioli`, comandos de 1 linha `exec`-safe — sem `$VAR`, `|`, `||`, `&&`, `;` ou `2>&1`):**
  1. Classificar `<dono>` (`User` vs `Organization`, pois `orgs/<x>` retorna 404 quando `<x>` é `User`): `gh api users/<dono> --jq ".login,.type,.id"`
  2. Listar convites pendentes de repositório (mostra `id` e `repository.full_name`): `gh api user/repository_invitations`
  3. Aceitar convite de repositório por `<ID>`: `gh api -X PATCH user/repository_invitations/<ID>`
  4. Listar convites pendentes de organização: `gh api user/memberships/orgs`
  5. Aceitar convite de organização: `gh api -X PATCH user/memberships/orgs/<ORG> -f state=active`
  6. Clonar no sandbox após aceitar: `git clone https://github.com/<dono>/<repo>.git C:\ai-server\workspaces\ia-first\projects\<repo>`
- **Aprendizado Geral — Comandos Simples & Diagnóstico Empírico (Anti-"Não Consigo"):**
  - **Nunca** responder "não consigo" com base em um erro antigo do histórico ou em uma única tentativa que deu `403`/`404`.
  - Se um endpoint exigir admin (`repos/<dono>/<repo>/invitations` -> `403`), trocar imediatamente para o escopo do usuário autenticado (`user/repository_invitations`, `user/memberships/orgs`, `user/repos`).
  - Em qualquer tarefa de CLI (`gh`, `git`, `node`, `pwsh`), testar comandos simples de diagnóstico em 1 linha (`--help`, `status`, `api user/...`) antes de concluir que algo é impossível.
  - **Nunca** usar `|` nem dentro de `--jq "..."` (ex.: proibido `--jq ".[] | ..."`; usar `gh api user/repository_invitations` puro ou `--jq ".[].id"`).
- `[2026-12-26]` BLOQUEIO: console.error('Uso: node topwanted-rcon.mjs "<comando_rcon>"'); -> CONTORNO: 2.1 Usar a tool write para gravar C:\ai-server\scripts\topwanted-rcon.mjs com:
- `[2026-12-26]` BLOQUEIO: setTimeout(() => { -> CONTORNO: C:\ai-server\node24\node.exe --check C:\ai-server\workspaces\ia-first\projects\forger-airdrop\html\app.js
- `[2026-12-26]` BLOQUEIO: {"status":"error","tool":"read","error":"File not found: C:\\ai-server\\workspaces\\ia-first\\.jarvi -> CONTORNO: read falhou em C:\ai-server\workspaces\ia-first\.jarvis-cache\forger-airdrop\server\flare.lua com File not fou
